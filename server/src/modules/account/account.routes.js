import express from 'express';
import { getAppPool } from '../../db/pool.js';
import { requireAuth } from '../auth/auth.middleware.js';
import {
  addressIdParamSchema,
  addressSchema,
  updateAddressSchema,
  updateProfileSchema,
} from './account.schema.js';
import {
  createAddress,
  deleteAddress,
  getProfile,
  listAddresses,
  updateAddress,
  updateProfile,
} from './account.service.js';

/**
 * Customer Account Express router (T7.2).
 * Mount at `/api/v1/account`.
 */
export function createAccountRouter({ pool } = {}) {
  const router = express.Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.use(requireAuth);

  router.get('/profile', async (req, res) => {
    try {
      const profile = await getProfile(pool || getAppPool(), req.user.id);
      if (!profile) {
        return res
          .status(404)
          .json({ error: { code: 'NOT_FOUND', message: 'User profile not found' } });
      }
      return res.status(200).json({ data: profile, meta: {} });
    } catch (err) {
      console.error('[account:profile:get]', err.message);
      return res
        .status(500)
        .json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to load profile' } });
    }
  });

  router.patch('/profile', async (req, res) => {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid profile payload',
        },
      });
    }

    try {
      const profile = await updateProfile(pool || getAppPool(), req.user.id, parsed.data);
      return res.status(200).json({ data: profile, meta: {} });
    } catch (err) {
      console.error('[account:profile:update]', err.message);
      return res
        .status(500)
        .json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to update profile' } });
    }
  });

  router.get('/addresses', async (req, res) => {
    try {
      const items = await listAddresses(pool || getAppPool(), req.user);
      return res.status(200).json({ data: items, meta: { total: items.length } });
    } catch (err) {
      console.error('[account:addresses:list]', err.message);
      return res
        .status(500)
        .json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to list addresses' } });
    }
  });

  router.post('/addresses', async (req, res) => {
    const parsed = addressSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid address payload',
        },
      });
    }

    try {
      const created = await createAddress(pool || getAppPool(), req.user, parsed.data);
      return res.status(201).json({ data: created, meta: {} });
    } catch (err) {
      console.error('[account:addresses:create]', err.message);
      return res
        .status(500)
        .json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to save address' } });
    }
  });

  router.patch('/addresses/:id', async (req, res) => {
    const paramParsed = addressIdParamSchema.safeParse(req.params);
    if (!paramParsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: paramParsed.error.issues[0]?.message || 'Invalid address ID',
        },
      });
    }

    const bodyParsed = updateAddressSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: bodyParsed.error.issues[0]?.message || 'Invalid address update',
        },
      });
    }

    try {
      const updated = await updateAddress(
        pool || getAppPool(),
        req.user,
        paramParsed.data.id,
        bodyParsed.data,
      );
      if (!updated) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Address not found' } });
      }
      return res.status(200).json({ data: updated, meta: {} });
    } catch (err) {
      console.error('[account:addresses:update]', err.message);
      return res
        .status(500)
        .json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to update address' } });
    }
  });

  router.delete('/addresses/:id', async (req, res) => {
    const paramParsed = addressIdParamSchema.safeParse(req.params);
    if (!paramParsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: paramParsed.error.issues[0]?.message || 'Invalid address ID',
        },
      });
    }

    try {
      const deleted = await deleteAddress(pool || getAppPool(), req.user, paramParsed.data.id);
      if (!deleted) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Address not found' } });
      }
      return res.status(200).json({ data: { deleted: true, id: paramParsed.data.id }, meta: {} });
    } catch (err) {
      console.error('[account:addresses:delete]', err.message);
      return res
        .status(500)
        .json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to delete address' } });
    }
  });

  return router;
}
