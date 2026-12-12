import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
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

export function createApp({ appPool } = {}) {
  const app = express();
  app.set('etag', 'weak');
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(','), credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(optionalAuth);
  app.use(csrfOriginGuard);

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
    } catch (err) {
      return res.status(500).type('text/plain').send('Failed to generate sitemap');
    }
  });

  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
  app.use('/api/v1/auth/login', authLimiter);
  app.use('/api/v1/auth/register', authLimiter);
  app.use('/api/v1/auth', createAuthRouter({ pool: appPool }));
  app.use('/api/v1/admin', createAdminRouter({ pool: appPool }));

  // Mount search before /api/v1 catalogue so /products/search is never treated as /products/:id
  app.use('/api/v1/products/search', createSearchRouter({ pool: appPool }));
  // Seller routes before the generic /api/v1 catalogue router
  app.use('/api/v1/seller/products', createSellerProductsRouter({ pool: appPool }));
  app.use('/api/v1/wishlist', createWishlistRouter({ pool: appPool }));
  app.use('/api/v1', createReviewsRouter({ pool: appPool }));
  app.use('/api/v1', createCatalogueRouter({ pool: appPool }));
  app.use('/api/v1/inventory', createInventoryRouter({ pool: appPool }));

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
      },
    });
  });

  app.use((err, _req, res, _next) => {
    console.error('[api:error]', err.message);
    res.status(err.status || 500).json({
      error: { code: err.code || (err.status ? 'AUTH_ERROR' : 'INTERNAL_SERVER_ERROR'), message: err.status ? err.message : 'Unexpected server error' },
    });
  });

  return app;
}