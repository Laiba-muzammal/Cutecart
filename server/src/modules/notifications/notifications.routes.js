/**
 * In-app notification inbox (T7.1). Mount at /api/v1/notifications.
 * GET    /            ?unreadOnly=true&page&pageSize
 * PATCH  /:id/read
 * POST   /read-all
 */
import { Router } from 'express';
import { z } from 'zod';
import { getAppPool } from '../../db/pool.js';
import { requireAuth } from '../auth/auth.middleware.js';
import { asyncRoute, ok, parseOr400, tenantContextFromUser } from '../payments/payments.http.js';
import { listInbox, markAllRead, markRead } from './notifications.service.js';

const listSchema = z.object({
  unreadOnly: z.enum(['true', 'false']).default('false'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
const idParam = z.object({ id: z.string().uuid() });

export function createNotificationsRouter({ pool } = {}) {
  const router = Router();
  const db = () => pool || getAppPool();
  router.use(requireAuth);

  router.get(
    '/',
    asyncRoute(async (req, res) => {
      const q = parseOr400(listSchema, req.query);
      const { rows, total, unread } = await listInbox(db(), tenantContextFromUser(req.user), {
        ...q,
        unreadOnly: q.unreadOnly === 'true',
      });
      return ok(
        res,
        rows.map((r) => ({
          id: r.id,
          template: r.template,
          subject: r.subject,
          data: r.payload,
          read: Boolean(r.read_at),
          createdAt: new Date(r.created_at).toISOString(),
        })),
        {
          page: q.page,
          pageSize: q.pageSize,
          total,
          unread,
          totalPages: Math.ceil(total / q.pageSize),
        },
      );
    }),
  );

  router.patch(
    '/:id/read',
    asyncRoute(async (req, res) => {
      const { id } = parseOr400(idParam, req.params);
      const row = await markRead(db(), tenantContextFromUser(req.user), id);
      return ok(res, { id: row.id, readAt: new Date(row.read_at).toISOString() });
    }),
  );

  router.post(
    '/read-all',
    asyncRoute(async (req, res) =>
      ok(res, await markAllRead(db(), tenantContextFromUser(req.user))),
    ),
  );

  return router;
}
