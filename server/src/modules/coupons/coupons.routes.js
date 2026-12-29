import express from 'express';
import { getAppPool } from '../../db/pool.js';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import {
  couponIdParamSchema,
  createCouponSchema,
  listCouponsQuerySchema,
  updateCouponSchema,
  validateCouponSchema,
} from './coupons.schema.js';
import { createCoupon, listCoupons, updateCoupon, validateCoupon } from './coupons.service.js';

/**
 * Coupons Express router (T7.4).
 * Mount at `/api/v1/coupons`.
 */
export function createCouponsRouter({ pool } = {}) {
  const router = express.Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  // Customer / checkout coupon validation
  router.post('/validate', async (req, res) => {
    const parsed = validateCouponSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid coupon payload' },
      });
    }

    try {
      const result = await validateCoupon(pool || getAppPool(), parsed.data);
      return res.status(200).json({ data: result, meta: { currency: 'PKR' } });
    } catch (err) {
      console.error('[coupons:validate]', err.message);
      return res.status(500).json({
        error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to validate coupon' },
      });
    }
  });

  // Store admin / seller / staff routes
  router.get('/', requireAuth, requireRole('seller', 'staff', 'platform_admin'), async (req, res) => {
    const parsed = listCouponsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid query' },
      });
    }

    try {
      const result = await listCoupons(pool || getAppPool(), req.user, parsed.data);
      return res.status(200).json({ data: result.items, meta: result.meta });
    } catch (err) {
      console.error('[coupons:list]', err.message);
      return res.status(500).json({
        error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to list coupons' },
      });
    }
  });

  router.post('/', requireAuth, requireRole('seller', 'platform_admin'), async (req, res) => {
    const parsed = createCouponSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid coupon payload' },
      });
    }

    try {
      const coupon = await createCoupon(pool || getAppPool(), req.user, parsed.data);
      return res.status(201).json({ data: coupon, meta: { currency: 'PKR' } });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({
          error: { code: 'DUPLICATE_COUPON', message: 'A coupon with this code already exists in your store' },
        });
      }
      console.error('[coupons:create]', err.message);
      return res.status(err.status || 500).json({
        error: { code: err.code || 'INTERNAL_SERVER_ERROR', message: err.message || 'Failed to create coupon' },
      });
    }
  });

  router.patch('/:id', requireAuth, requireRole('seller', 'platform_admin'), async (req, res) => {
    const paramParsed = couponIdParamSchema.safeParse(req.params);
    if (!paramParsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: paramParsed.error.issues[0]?.message || 'Invalid coupon ID' },
      });
    }

    const bodyParsed = updateCouponSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: bodyParsed.error.issues[0]?.message || 'Invalid update payload' },
      });
    }

    try {
      const updated = await updateCoupon(pool || getAppPool(), req.user, paramParsed.data.id, bodyParsed.data);
      if (!updated) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Coupon not found' } });
      }
      return res.status(200).json({ data: updated, meta: { currency: 'PKR' } });
    } catch (err) {
      console.error('[coupons:update]', err.message);
      return res.status(err.status || 500).json({
        error: { code: err.code || 'INTERNAL_SERVER_ERROR', message: err.message || 'Failed to update coupon' },
      });
    }
  });

  return router;
}
