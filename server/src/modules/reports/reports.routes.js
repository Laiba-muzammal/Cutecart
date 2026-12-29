/**
 * Report routes for store admins (T6.7). Mount at /api/v1/reports.
 *
 * GET /sales?from=YYYY-MM-DD&to=YYYY-MM-DD
 * GET /top-products?from&to&limit=10
 * GET /stock?lowOnly=true
 * GET /orders-by-status?from&to
 * Default range: the last 30 days. `to` is inclusive (the whole day).
 */
import { Router } from 'express';
import { z } from 'zod';
import { getAppPool } from '../../db/pool.js';
import { requireAuth, requireRole, requireTenant } from '../auth/auth.middleware.js';
import {
  asyncRoute,
  httpError,
  ok,
  parseOr400,
  tenantContextFromUser,
} from '../payments/payments.http.js';
import {
  ordersByStatusReport,
  salesReport,
  stockReport,
  topProductsReport,
} from './reports.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD');
const rangeSchema = z.object({ from: isoDate.optional(), to: isoDate.optional() });

function resolveRange(query) {
  const { from, to } = parseOr400(rangeSchema, query);
  const toDay = to
    ? new Date(`${to}T00:00:00Z`)
    : new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  const fromDay = from ? new Date(`${from}T00:00:00Z`) : new Date(toDay.getTime() - 29 * DAY_MS);
  if (Number.isNaN(fromDay.getTime()) || Number.isNaN(toDay.getTime()))
    throw httpError(400, 'VALIDATION_ERROR', 'Invalid date');
  if (fromDay > toDay) throw httpError(400, 'VALIDATION_ERROR', '"from" must be on or before "to"');
  if (toDay - fromDay > 366 * DAY_MS)
    throw httpError(400, 'VALIDATION_ERROR', 'Range cannot be longer than one year');
  const toExclusive = new Date(toDay.getTime() + DAY_MS);
  return {
    from: fromDay.toISOString(),
    to: toExclusive.toISOString(),
    meta: {
      from: fromDay.toISOString().slice(0, 10),
      to: toDay.toISOString().slice(0, 10),
      currency: 'PKR',
    },
  };
}

export function createReportsRouter({ pool } = {}) {
  const router = Router();
  const db = () => pool || getAppPool();
  router.use(requireAuth, requireRole('seller', 'staff', 'platform_admin'), requireTenant);

  router.get(
    '/sales',
    asyncRoute(async (req, res) => {
      const range = resolveRange(req.query);
      return ok(res, await salesReport(db(), tenantContextFromUser(req.user), range), range.meta);
    }),
  );

  router.get(
    '/top-products',
    asyncRoute(async (req, res) => {
      const range = resolveRange(req.query);
      const { limit } = parseOr400(
        z.object({ limit: z.coerce.number().int().min(1).max(100).default(10) }),
        { limit: req.query.limit },
      );
      return ok(
        res,
        await topProductsReport(db(), tenantContextFromUser(req.user), { ...range, limit }),
        {
          ...range.meta,
          limit,
        },
      );
    }),
  );

  router.get(
    '/stock',
    asyncRoute(async (req, res) => {
      const { lowOnly } = parseOr400(
        z.object({ lowOnly: z.enum(['true', 'false']).default('false') }),
        {
          lowOnly: req.query.lowOnly,
        },
      );
      const rows = await stockReport(db(), tenantContextFromUser(req.user), {
        lowOnly: lowOnly === 'true',
      });
      return ok(res, rows, { total: rows.length, lowCount: rows.filter((r) => r.isLow).length });
    }),
  );

  router.get(
    '/orders-by-status',
    asyncRoute(async (req, res) => {
      const range = resolveRange(req.query);
      return ok(
        res,
        await ordersByStatusReport(db(), tenantContextFromUser(req.user), range),
        range.meta,
      );
    }),
  );

  return router;
}
