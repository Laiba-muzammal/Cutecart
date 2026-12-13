import express from 'express';
import { getAppPool } from '../../db/pool.js';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import {
  createReviewSchema,
  listReviewsQuerySchema,
  productIdOrSlugParamSchema,
} from './reviews.schema.js';
import { createProductReview, listProductReviews } from './reviews.service.js';

/**
 * Reviews Express router (T7.3).
 * Mount at `/api/v1` (before catalogue router, or alongside `/products/:id/reviews`).
 */
export function createReviewsRouter({ pool } = {}) {
  const router = express.Router();

  router.get('/products/:id/reviews', async (req, res) => {
    const paramCheck = productIdOrSlugParamSchema.safeParse(req.params);
    if (!paramCheck.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: paramCheck.error.issues[0]?.message },
      });
    }

    const queryCheck = listReviewsQuerySchema.safeParse(req.query);
    if (!queryCheck.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: queryCheck.error.issues[0]?.message },
      });
    }

    try {
      const result = await listProductReviews(
        pool || getAppPool(),
        paramCheck.data.id,
        queryCheck.data
      );
      if (!result) {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Product not found' },
        });
      }
      res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
      return res.status(200).json(result);
    } catch (err) {
      console.error('[reviews:list]', err.message);
      return res.status(500).json({
        error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to load reviews' },
      });
    }
  });

  router.post(
    '/products/:id/reviews',
    (_req, res, next) => {
      res.set('Cache-Control', 'no-store');
      next();
    },
    requireAuth,
    requireRole(['customer']),
    async (req, res) => {
      const paramCheck = productIdOrSlugParamSchema.safeParse(req.params);
      if (!paramCheck.success) {
        return res.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: paramCheck.error.issues[0]?.message },
        });
      }

      const bodyCheck = createReviewSchema.safeParse(req.body);
      if (!bodyCheck.success) {
        return res.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: bodyCheck.error.issues[0]?.message },
        });
      }

      try {
        const result = await createProductReview(
          pool || getAppPool(),
          req.user,
          paramCheck.data.id,
          bodyCheck.data
        );
        if (result?.notFound) {
          return res.status(404).json({
            error: { code: 'NOT_FOUND', message: 'Product not found' },
          });
        }
        return res.status(201).json(result);
      } catch (err) {
        if (err.status) {
          return res.status(err.status).json({
            error: { code: err.code || 'ERROR', message: err.message },
          });
        }
        console.error('[reviews:create]', err.message);
        return res.status(500).json({
          error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to submit review' },
        });
      }
    }
  );

  return router;
}
