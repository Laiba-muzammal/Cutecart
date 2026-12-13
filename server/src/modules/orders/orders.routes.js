import express from 'express';
import { getAppPool, withTenantContext } from '../../db/pool.js';
import { validateParams } from '../../middleware/validate.js';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import { idParamSchema } from '../auth/auth.schema.js';

/**
 * Customer & Store Order Read Router (enforces ownership & tenant isolation — T3.2 / T3.8).
 * Mount at `/api/v1/orders`.
 */
export function createOrdersRouter({ pool } = {}) {
  const router = express.Router();
  const db = () => pool || getAppPool();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.use(requireAuth, requireRole('customer', 'staff', 'seller', 'platform_admin'));

  router.get('/', async (req, res, next) => {
    try {
      const orders = await withTenantContext(db(), req.user, async (client) => {
        if (req.user.role === 'platform_admin') {
          return (
            await client.query(
              `SELECT o.id, o.order_number, o.status, o.subtotal_pkr, o.discount_pkr,
                      o.shipping_pkr, o.tax_pkr, o.total_pkr, o.currency, o.placed_at,
                      o.user_id, o.store_id, s.name AS store_name
                 FROM orders o
                 JOIN stores s ON s.id = o.store_id
                ORDER BY o.placed_at DESC
                LIMIT 50`
            )
          ).rows;
        }
        if (req.user.role === 'seller' || req.user.role === 'staff') {
          if (!req.user.storeId || !req.user.tenantId) return [];
          return (
            await client.query(
              `SELECT o.id, o.order_number, o.status, o.subtotal_pkr, o.discount_pkr,
                      o.shipping_pkr, o.tax_pkr, o.total_pkr, o.currency, o.placed_at,
                      o.user_id, o.store_id, s.name AS store_name
                 FROM orders o
                 JOIN stores s ON s.id = o.store_id
                WHERE o.tenant_id = $1 AND o.store_id = $2
                ORDER BY o.placed_at DESC
                LIMIT 50`,
              [req.user.tenantId, req.user.storeId]
            )
          ).rows;
        }
        return (
          await client.query(
            `SELECT o.id, o.order_number, o.status, o.subtotal_pkr, o.discount_pkr,
                    o.shipping_pkr, o.tax_pkr, o.total_pkr, o.currency, o.placed_at,
                    o.user_id, o.store_id, s.name AS store_name
               FROM orders o
               JOIN stores s ON s.id = o.store_id
              WHERE o.user_id = $1
              ORDER BY o.placed_at DESC
              LIMIT 50`,
            [req.user.id]
          )
        ).rows;
      });

      return res.json({ data: { orders } });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/:id', validateParams(idParamSchema), async (req, res, next) => {
    try {
      const result = await withTenantContext(db(), req.user, async (client) => {
        const orderRes = await client.query(
          `SELECT o.id, o.tenant_id, o.store_id, o.user_id, o.order_number, o.status,
                  o.subtotal_pkr, o.discount_pkr, o.shipping_pkr, o.tax_pkr, o.total_pkr,
                  o.currency, o.shipping_method, o.placed_at, s.name AS store_name
             FROM orders o
             JOIN stores s ON s.id = o.store_id
            WHERE o.id = $1`,
          [req.validatedParams.id]
        );
        const order = orderRes.rows[0];
        if (!order) return { status: 404 };

        // Defense-in-depth application-layer ownership & tenant check (T3.2 / T3.8 IDOR/BOLA)
        if (req.user.role === 'customer' && order.user_id !== req.user.id) {
          return { status: 403 };
        }
        if (
          (req.user.role === 'seller' || req.user.role === 'staff') &&
          (order.tenant_id !== req.user.tenantId || order.store_id !== req.user.storeId)
        ) {
          return { status: 403 };
        }

        const itemsRes = await client.query(
          `SELECT id, product_id, variant_id, product_name, variant_sku, unit_price_pkr, quantity, line_total_pkr, currency
             FROM order_items
            WHERE order_id = $1`,
          [order.id]
        );
        return { status: 200, order: { ...order, items: itemsRes.rows } };
      });

      if (result.status === 404) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Order not found' } });
      }
      if (result.status === 403) {
        return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'You can only access your own orders' } });
      }
      return res.json({ data: { order: result.order } });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
