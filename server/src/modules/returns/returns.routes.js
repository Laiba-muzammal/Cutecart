/**
 * Returns and refunds routes (T6.5). Mount at /api/v1/returns.
 */
import { Router } from 'express';
import { z } from 'zod';
import { getAppPool } from '../../db/pool.js';
import { requireAuth, requireRole, requireTenant } from '../auth/auth.middleware.js';
import { createGateway } from '../payments/gateways/index.js';
import { asyncRoute, ok, parseOr400, tenantContextFromUser } from '../payments/payments.http.js';
import {
  approveReturn,
  listReturns,
  rejectReturn,
  requestReturn,
  toRefundDto,
} from './returns.service.js';

const STORE_ROLES = ['seller', 'staff', 'platform_admin'];
const requestSchema = z
  .object({
    orderId: z.string().uuid(),
    reason: z.string().trim().min(3).max(500),
    amountPkr: z
      .string()
      .regex(/^\d{1,10}\.\d{2}$/, 'must look like 2500.00')
      .optional(),
  })
  .strict();
const listSchema = z.object({
  status: z.enum(['requested', 'approved', 'rejected', 'completed', 'failed']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
const idParam = z.object({ id: z.string().uuid() });

export function createReturnsRouter({ pool, gateway } = {}) {
  const router = Router();
  const db = () => pool || getAppPool();
  const activeGateway = gateway || createGateway();

  router.post(
    '/',
    requireAuth,
    requireRole('customer'),
    asyncRoute(async (req, res) => {
      const body = parseOr400(requestSchema, req.body);
      const row = await requestReturn(db(), tenantContextFromUser(req.user), body);
      return ok(res, toRefundDto(row), {}, 201);
    }),
  );

  // Customers see their own requests; staff see their store's (RLS decides).
  router.get(
    '/',
    requireAuth,
    asyncRoute(async (req, res) => {
      const q = parseOr400(listSchema, req.query);
      const { rows, total } = await listReturns(db(), tenantContextFromUser(req.user), q);
      return ok(res, rows.map(toRefundDto), {
        page: q.page,
        pageSize: q.pageSize,
        total,
        totalPages: Math.ceil(total / q.pageSize),
      });
    }),
  );

  router.post(
    '/:id/approve',
    requireAuth,
    requireRole(...STORE_ROLES),
    requireTenant,
    asyncRoute(async (req, res) => {
      const { id } = parseOr400(idParam, req.params);
      const row = await approveReturn(db(), activeGateway, tenantContextFromUser(req.user), id);
      return ok(res, toRefundDto(row));
    }),
  );

  router.post(
    '/:id/reject',
    requireAuth,
    requireRole(...STORE_ROLES),
    requireTenant,
    asyncRoute(async (req, res) => {
      const { id } = parseOr400(idParam, req.params);
      const row = await rejectReturn(db(), tenantContextFromUser(req.user), id);
      return ok(res, toRefundDto(row));
    }),
  );

  return router;
}
