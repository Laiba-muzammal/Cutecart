import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { requestLogger } from './middleware/requestLogger.js';
import { rateLimit } from 'express-rate-limit';
import { checkDatabaseHealth, getAppPool } from './db/pool.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createAdminRouter } from './modules/auth/admin.routes.js';
import { optionalAuth } from './modules/auth/auth.middleware.js';
import { csrfOriginGuard } from './modules/auth/csrf.middleware.js';
import { createSearchRouter } from './modules/search/search.routes.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const packageJson = JSON.parse(readFileSync(resolve(__dirname, '../package.json'), 'utf8'));
export function createApp({ appPool } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(requestLogger);
  app.use(
    cors({
      origin: (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(','),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(optionalAuth);
  app.use(csrfOriginGuard);
  app.get('/api/version', (_req, res) => {
    res.status(200).json({
      data: {
        name: packageJson.name,
        version: packageJson.version,
      },
      meta: { timestamp: new Date().toISOString() },
    });
  });
  app.get('/api/health', async (_req, res) => {
    try {
      const db = await checkDatabaseHealth(appPool || getAppPool());
      return res.status(200).json({
        data: {
          status: db.ok ? 'ok' : 'degraded',
          database: db,
        },
        meta: { timestamp: new Date().toISOString() },
      });
    } catch (err) {
      return res.status(503).json({
        error: {
          code: 'DATABASE_UNAVAILABLE',
          message: err.message,
        },
      });
    }
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/v1/auth/login', authLimiter);
  app.use('/api/v1/auth/register', authLimiter);
  app.use('/api/v1/auth', createAuthRouter({ pool: appPool }));
  app.use('/api/v1/admin', createAdminRouter({ pool: appPool }));
  app.use('/api/v1/products/search', createSearchRouter({ pool: appPool }));

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
      },
    });
  });

  app.use((err, req, res, _next) => {
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'API request failed',
        requestId: req.requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: err.status || 500,
        error: err.message,
        timestamp: new Date().toISOString(),
      }),
    );

    res.status(err.status || 500).json({
      error: {
        code: err.code || (err.status ? 'AUTH_ERROR' : 'INTERNAL_SERVER_ERROR'),
        message: err.status ? err.message : 'Unexpected server error',
        requestId: req.requestId,
      },
    });
  });

  return app;
}
