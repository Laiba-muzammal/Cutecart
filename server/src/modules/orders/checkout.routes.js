import express from 'express';
import { getAppPool } from '../../db/pool.js';
import { requireAuth } from '../auth/auth.middleware.js';
import { checkoutSchema } from './orders.schema.js';
import { checkout } from './orders.service.js';

/**
 * Checkout Express router (T5.2).
 * Mount at `/api/v1/checkout`.
 */
export function createCheckoutRouter({ pool } = {}) {
  const router = express.Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.post('/', requireAuth, async (req, res) => {
    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid checkout payload',
        },
      });
    }

    const idempotencyKey = req.headers['idempotency-key'] || parsed.data.idempotencyKey;
    try {
      const { order, idempotentReplay } = await checkout(
        pool || getAppPool(),
        req.user,
        parsed.data,
        idempotencyKey,
      );
      return res.status(idempotentReplay ? 200 : 201).json({
        data: order,
        meta: { idempotentReplay, currency: 'PKR' },
      });
    } catch (err) {
      console.error('[checkout]', err.message);
      return res.status(err.status || 500).json({
        error: {
          code: err.code || 'INTERNAL_SERVER_ERROR',
          message: err.message || 'Checkout failed',
        },
      });
    }
  });

  return router;
}
