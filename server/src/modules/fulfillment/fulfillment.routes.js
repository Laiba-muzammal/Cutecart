/**
 * Fulfillment routes (T6.4). Mount at /api/v1/shipments.
 */
import { Router } from 'express';
import { z } from 'zod';
import { getAppPool } from '../../db/pool.js';
import { requireAuth, requireRole, requireTenant } from '../auth/auth.middleware.js';
import { asyncRoute, ok, parseOr400, tenantContextFromUser } from '../payments/payments.http.js';
import { createMockCarrier } from './mockCarrier.js';
import {
  createShipment,
  getShipmentForOrder,
  listShipments,
  toShipmentDto,
  updateShipmentStatus,
} from './fulfillment.service.js';

const STORE_ROLES = ['seller', 'staff', 'platform_admin'];
const createSchema = z.object({ orderId: z.string().uuid() }).strict();
const statusSchema = z
  .object({ status: z.enum(['packed', 'shipped', 'in_transit', 'delivered', 'failed']) })
  .strict();
const listSchema = z.object({
  status: z
    .enum(['pending', 'packed', 'shipped', 'in_transit', 'delivered', 'failed', 'returned'])
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
const idParam = z.object({ id: z.string().uuid() });
const orderParam = z.object({ orderId: z.string().uuid() });

export function createFulfillmentRouter({ pool, carrier } = {}) {
  const router = Router();
  const db = () => pool || getAppPool();
  const activeCarrier = carrier || createMockCarrier();

  router.get(
    '/',
    requireAuth,
    requireRole(...STORE_ROLES),
    requireTenant,
    asyncRoute(async (req, res) => {
      const q = parseOr400(listSchema, req.query);
      const { rows, total } = await listShipments(db(), tenantContextFromUser(req.user), q);
      return ok(
        res,
        rows.map((r) => ({ ...toShipmentDto(r, activeCarrier), orderNumber: r.order_number })),
        { page: q.page, pageSize: q.pageSize, total, totalPages: Math.ceil(total / q.pageSize) },
      );
    }),
  );

  router.post(
    '/',
    requireAuth,
    requireRole(...STORE_ROLES),
    requireTenant,
    asyncRoute(async (req, res) => {
      const body = parseOr400(createSchema, req.body);
      const row = await createShipment(db(), activeCarrier, tenantContextFromUser(req.user), body);
      return ok(res, toShipmentDto(row, activeCarrier), {}, 201);
    }),
  );

  router.patch(
    '/:id/status',
    requireAuth,
    requireRole(...STORE_ROLES),
    requireTenant,
    asyncRoute(async (req, res) => {
      const { id } = parseOr400(idParam, req.params);
      const { status } = parseOr400(statusSchema, req.body);
      const row = await updateShipmentStatus(db(), tenantContextFromUser(req.user), {
        shipmentId: id,
        to: status,
      });
      return ok(res, toShipmentDto(row, activeCarrier));
    }),
  );

  router.get(
    '/order/:orderId',
    requireAuth,
    asyncRoute(async (req, res) => {
      const { orderId } = parseOr400(orderParam, req.params);
      const row = await getShipmentForOrder(db(), tenantContextFromUser(req.user), orderId);
      return ok(res, toShipmentDto(row, activeCarrier));
    }),
  );

  return router;
}
