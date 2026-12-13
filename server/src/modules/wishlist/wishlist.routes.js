import express from 'express';
import { getAppPool } from '../../db/pool.js';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import { addWishlistSchema, wishlistIdParamSchema } from './wishlist.schema.js';
import { addToWishlist, listWishlist, removeFromWishlist } from './wishlist.service.js';

/**
 * Wishlist Express router (T7.3).
 * Mount at `/api/v1/wishlist`.
 */
export function createWishlistRouter({ pool } = {}) {
  const router = express.Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.use(requireAuth, requireRole(['customer']));

  router.get('/', async (req, res) => {
    try {
      const result = await listWishlist(pool || getAppPool(), req.user);
      return res.status(200).json(result);
    } catch (err) {
      console.error('[wishlist:list]', err.message);
      return res.status(500).json({
        error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to load wishlist' },
      });
    }
  });

  router.post('/', async (req, res) => {
    const parsed = addWishlistSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid wishlist payload',
        },
      });
    }

    try {
      const result = await addToWishlist(pool || getAppPool(), req.user, parsed.data);
      if (!result) {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Product or variant not found' },
        });
      }
      return res.status(201).json(result);
    } catch (err) {
      console.error('[wishlist:add]', err.message);
      return res.status(500).json({
        error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to add item to wishlist' },
      });
    }
  });

  router.delete('/:id', async (req, res) => {
    const parsed = wishlistIdParamSchema.safeParse(req.params);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid wishlist ID',
        },
      });
    }

    try {
      const result = await removeFromWishlist(pool || getAppPool(), req.user, parsed.data.id);
      if (!result) {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Wishlist item not found' },
        });
      }
      return res.status(200).json(result);
    } catch (err) {
      console.error('[wishlist:remove]', err.message);
      return res.status(500).json({
        error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to remove wishlist item' },
      });
    }
  });

  return router;
}
