import express from 'express';
import { getAppPool } from '../../db/pool.js';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import {
  cancelOrderSchema,
  listOrdersQuerySchema,
  orderIdParamSchema,
  updateOrderStatusSchema,
} from './orders.schema.js';
import {
  cancelOrder,
  getOrderById,
  getOrderHistory,
  listOrders,
  updateOrderStatus,
} from './orders.service.js';

/**
 * Orders Express router (T5.4).
 * Mount at `/api/v1/orders`.
 */
export function createOrdersRouter({ pool } = {}) {
  const router = express.Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.use(requireAuth);

  router.get('/', async (req, res) => {
    const parsed = listOrdersQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid query' },
      });
    }

    try {
      const result = await listOrders(pool || getAppPool(), req.user, parsed.data);
      return res.status(200).json({ data: result.items, meta: result.meta });
    } catch (err) {
      console.error('[orders:list]', err.message);
      return res.status(500).json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to list orders' } });
    }
  });

  router.get('/:id', async (req, res) => {
    const paramParsed = orderIdParamSchema.safeParse(req.params);
    if (!paramParsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: paramParsed.error.issues[0]?.message || 'Invalid order ID' },
      });
    }

    try {
      const order = await getOrderById(pool || getAppPool(), req.user, paramParsed.data.id);
      if (!order) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found' } });
      }
      return res.status(200).json({ data: order, meta: { currency: 'PKR' } });
    } catch (err) {
      console.error('[orders:get]', err.message);
      return res.status(500).json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to load order' } });
    }
  });

  router.get('/:id/history', async (req, res) => {
    const paramParsed = orderIdParamSchema.safeParse(req.params);
    if (!paramParsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: paramParsed.error.issues[0]?.message || 'Invalid order ID' },
      });
    }

    try {
      const history = await getOrderHistory(pool || getAppPool(), req.user, paramParsed.data.id);
      if (!history) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found' } });
      }
      return res.status(200).json({ data: history, meta: { total: history.length } });
    } catch (err) {
      console.error('[orders:history]', err.message);
      return res.status(500).json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to load order history' } });
    }
  });

  router.post('/:id/cancel', async (req, res) => {
    const paramParsed = orderIdParamSchema.safeParse(req.params);
    if (!paramParsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: paramParsed.error.issues[0]?.message || 'Invalid order ID' },
      });
    }

    const bodyParsed = cancelOrderSchema.safeParse(req.body || {});
    if (!bodyParsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: bodyParsed.error.issues[0]?.message || 'Invalid cancel payload' },
      });
    }

    try {
      const order = await cancelOrder(pool || getAppPool(), req.user, paramParsed.data.id, bodyParsed.data.reason);
      if (!order) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found' } });
      }
      return res.status(200).json({ data: order, meta: { currency: 'PKR' } });
    } catch (err) {
      console.error('[orders:cancel]', err.message);
      return res.status(err.status || 500).json({
        error: { code: err.code || 'INTERNAL_SERVER_ERROR', message: err.message || 'Failed to cancel order' },
      });
    }
  });

  router.patch('/:id/status', requireRole('seller', 'staff', 'platform_admin'), async (req, res) => {
    const paramParsed = orderIdParamSchema.safeParse(req.params);
    if (!paramParsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: paramParsed.error.issues[0]?.message || 'Invalid order ID' },
      });
    }

    const bodyParsed = updateOrderStatusSchema.safeParse(req.body);
    if (!bodyParsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: bodyParsed.error.issues[0]?.message || 'Invalid status payload' },
      });
    }

    try {
      const order = await updateOrderStatus(
        pool || getAppPool(),
        req.user,
        paramParsed.data.id,
        bodyParsed.data.status,
        bodyParsed.data.reason,
      );
      if (!order) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found' } });
      }
      return res.status(200).json({ data: order, meta: { currency: 'PKR' } });
    } catch (err) {
      console.error('[orders:status]', err.message);
      return res.status(err.status || 500).json({
        error: { code: err.code || 'INTERNAL_SERVER_ERROR', message: err.message || 'Failed to update order status' },
      });
    }
  });

  return router;
}
