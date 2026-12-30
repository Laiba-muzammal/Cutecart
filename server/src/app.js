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
import { createCatalogueRouter } from './modules/catalogue/catalogue.routes.js';
import { generateSitemapXml } from './modules/catalogue/catalogue.service.js';
import { createInventoryRouter } from './modules/inventory/inventory.routes.js';
import { createSellerProductsRouter } from './modules/sellerProducts/sellerProducts.routes.js';
import { createWishlistRouter } from './modules/wishlist/wishlist.routes.js';
import { createReviewsRouter } from './modules/reviews/reviews.routes.js';
import { createOrdersRouter } from './modules/orders/orders.routes.js';
import { createCartRouter } from './modules/cart/cart.routes.js';
import { createCheckoutRouter } from './modules/orders/checkout.routes.js';
import { createCouponsRouter } from './modules/coupons/coupons.routes.js';
import { createAccountRouter } from './modules/account/account.routes.js';
import { createAnalyticsRouter } from './modules/analytics/analytics.routes.js';
import { mountM6Routes, mountM6Webhooks } from './modules/m6/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const packageJson = JSON.parse(readFileSync(resolve(__dirname, '../package.json'), 'utf8'));
export function createApp({ appPool, mailer } = {}) {
  const app = express();
  app.set('etag', 'weak');
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
        },
      },
      hsts: { maxAge: 31536000, includeSubDomains: true },
      noSniff: true,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );
  app.use(requestLogger);
  const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        const err = new Error('Origin not allowed by CORS policy');
        err.status = 403;
        err.code = 'CORS_REJECTED';
        return callback(err);
      },
      credentials: true,
    }),
  );
  mountM6Webhooks(app, { pool: appPool }); // M6: payment webhooks need the raw body, so before express.json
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

  app.get('/sitemap.xml', async (_req, res) => {
    try {
      const dbPool = appPool || getAppPool();
      const baseUrl = process.env.FRONTEND_BASE_URL || 'http://localhost:5173';
      const xml = await generateSitemapXml(dbPool, baseUrl);
      res.set('Content-Type', 'application/xml; charset=utf-8');
      res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
      return res.status(200).send(xml);
    } catch {
      return res.status(500).type('text/plain').send('Failed to generate sitemap');
    }
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.AUTH_RATE_LIMIT || (process.env.NODE_ENV === 'test' ? 200 : 10)),
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please try again shortly.',
      },
    },
  });
  app.use('/api/v1/auth/login', authLimiter);
  app.use('/api/v1/auth/register', authLimiter);
  app.use('/api/v1/auth/forgot-password', authLimiter);
  app.use('/api/v1/auth/reset-password', authLimiter);
  app.use('/api/v1/auth', createAuthRouter({ pool: appPool, mailer }));
  app.use('/api/v1/admin', createAdminRouter({ pool: appPool }));
  app.use('/api/v1/cart', createCartRouter({ pool: appPool }));
  app.use('/api/v1/checkout', createCheckoutRouter({ pool: appPool }));
  app.use('/api/v1/orders', createOrdersRouter({ pool: appPool }));
  app.use('/api/v1/coupons', createCouponsRouter({ pool: appPool }));
  app.use('/api/v1/account', createAccountRouter({ pool: appPool }));
  app.use('/api/v1/analytics', createAnalyticsRouter());

  // Mount search before /api/v1 catalogue so /products/search is never treated as /products/:id
  app.use('/api/v1/products/search', createSearchRouter({ pool: appPool }));
  // Seller routes before the generic /api/v1 catalogue router
  app.use('/api/v1/seller/products', createSellerProductsRouter({ pool: appPool }));
  app.use('/api/v1/wishlist', createWishlistRouter({ pool: appPool }));
  app.use('/api/v1', createReviewsRouter({ pool: appPool }));
  app.use('/api/v1', createCatalogueRouter({ pool: appPool }));
  app.use('/api/v1/inventory', createInventoryRouter({ pool: appPool }));
  mountM6Routes(app, { pool: appPool }); // M6: payments, shipments, returns, invoices, reports, notifications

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
