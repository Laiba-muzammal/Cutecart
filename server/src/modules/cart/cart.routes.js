import express from 'express';
import { randomUUID } from 'node:crypto';
import { getAppPool } from '../../db/pool.js';
import { requireAuth } from '../auth/auth.middleware.js';
import {
  addCartItemSchema,
  cartItemParamSchema,
  cartQuerySchema,
  mergeCartSchema,
  updateCartItemSchema,
} from './cart.schema.js';
import {
  addCartItem,
  clearCart,
  getCarts,
  mergeGuestCarts,
  removeCartItem,
  updateCartItem,
} from './cart.service.js';

const GUEST_COOKIE_NAME = 'cc_guest_token';

function resolveGuestToken(req) {
  return req.cookies?.[GUEST_COOKIE_NAME] || req.headers['x-guest-token'] || null;
}

function setGuestCookie(res, token) {
  res.cookie(GUEST_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 30 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

/**
 * Cart Express router (T5.1).
 * Mount at `/api/v1/cart`.
 */
export function createCartRouter({ pool } = {}) {
  const router = express.Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', async (req, res) => {
    const parsed = cartQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid query' },
      });
    }

    try {
      const data = await getCarts(pool || getAppPool(), {
        userId: req.user?.id || null,
        guestToken: req.user ? null : resolveGuestToken(req),
        storeId: parsed.data.storeId || null,
      });
      return res.status(200).json({ data, meta: { currency: 'PKR' } });
    } catch (err) {
      console.error('[cart:get]', err.message);
      return res.status(err.status || 500).json({
        error: { code: err.code || 'INTERNAL_SERVER_ERROR', message: err.message || 'Failed to load cart' },
      });
    }
  });

  router.post('/items', async (req, res) => {
    const parsed = addCartItemSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid cart item' },
      });
    }

    let guestToken = req.user ? null : resolveGuestToken(req);
    if (!req.user && !guestToken) {
      guestToken = randomUUID();
      setGuestCookie(res, guestToken);
    }

    try {
      const data = await addCartItem(pool || getAppPool(), {
        userId: req.user?.id || null,
        guestToken,
        ...parsed.data,
      });
      return res.status(201).json({ data, meta: { currency: 'PKR' } });
    } catch (err) {
      console.error('[cart:add]', err.message);
      return res.status(err.status || 500).json({
        error: { code: err.code || 'INTERNAL_SERVER_ERROR', message: err.message || 'Failed to add item to cart' },
      });
    }
  });

  router.patch('/items/:itemId', async (req, res) => {
    const paramParsed = cartItemParamSchema.safeParse(req.params);
    if (!paramParsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: paramParsed.error.issues[0]?.message || 'Invalid itemId' },
      });
    }
    const bodyParsed = updateCartItemSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: bodyParsed.error.issues[0]?.message || 'Invalid quantity' },
      });
    }

    try {
      const data = await updateCartItem(pool || getAppPool(), {
        userId: req.user?.id || null,
        guestToken: req.user ? null : resolveGuestToken(req),
        itemId: paramParsed.data.itemId,
        quantity: bodyParsed.data.quantity,
      });
      if (!data) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Cart item not found' } });
      }
      return res.status(200).json({ data, meta: { currency: 'PKR' } });
    } catch (err) {
      console.error('[cart:update]', err.message);
      return res.status(err.status || 500).json({
        error: { code: err.code || 'INTERNAL_SERVER_ERROR', message: err.message || 'Failed to update cart item' },
      });
    }
  });

  router.delete('/items/:itemId', async (req, res) => {
    const paramParsed = cartItemParamSchema.safeParse(req.params);
    if (!paramParsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: paramParsed.error.issues[0]?.message || 'Invalid itemId' },
      });
    }

    try {
      const data = await removeCartItem(pool || getAppPool(), {
        userId: req.user?.id || null,
        guestToken: req.user ? null : resolveGuestToken(req),
        itemId: paramParsed.data.itemId,
      });
      if (!data) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Cart item not found' } });
      }
      return res.status(200).json({ data, meta: { currency: 'PKR' } });
    } catch (err) {
      console.error('[cart:remove]', err.message);
      return res.status(err.status || 500).json({
        error: { code: err.code || 'INTERNAL_SERVER_ERROR', message: err.message || 'Failed to remove cart item' },
      });
    }
  });

  router.delete('/', async (req, res) => {
    const parsed = cartQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid query' },
      });
    }

    try {
      const data = await clearCart(pool || getAppPool(), {
        userId: req.user?.id || null,
        guestToken: req.user ? null : resolveGuestToken(req),
        storeId: parsed.data.storeId || null,
      });
      return res.status(200).json({ data, meta: { currency: 'PKR' } });
    } catch (err) {
      console.error('[cart:clear]', err.message);
      return res.status(err.status || 500).json({
        error: { code: err.code || 'INTERNAL_SERVER_ERROR', message: err.message || 'Failed to clear cart' },
      });
    }
  });

  router.post('/merge', requireAuth, async (req, res) => {
    const parsed = mergeCartSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid merge payload' },
      });
    }

    const guestToken = parsed.data.guestToken || resolveGuestToken(req);
    try {
      const mergeResult = await mergeGuestCarts(pool || getAppPool(), {
        userId: req.user.id,
        guestToken,
      });
      if (req.cookies?.[GUEST_COOKIE_NAME]) {
        res.clearCookie(GUEST_COOKIE_NAME, { path: '/' });
      }
      const cartData = await getCarts(pool || getAppPool(), { userId: req.user.id });
      return res.status(200).json({
        data: { ...cartData, merged: mergeResult },
        meta: { currency: 'PKR' },
      });
    } catch (err) {
      console.error('[cart:merge]', err.message);
      return res.status(err.status || 500).json({
        error: { code: err.code || 'INTERNAL_SERVER_ERROR', message: err.message || 'Failed to merge guest cart' },
      });
    }
  });

  return router;
}
