import express from 'express';
import { getAppPool, withTenantContext } from '../../db/pool.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { requireAuth, requireRole, requireStoreContext, requireTenant } from './auth.middleware.js';
import {
  idParamSchema,
  inviteSchema,
  memberRoleSchema,
  storeSchema,
  storeSettingsSchema,
  userIdParamSchema,
} from './auth.schema.js';
import { audit, issueFreshSessionForUser } from './auth.service.js';

export function createAdminRouter({ pool } = {}) {
  const router = express.Router();
  const db = () => pool || getAppPool();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  // Audit log read API (T3.6)
  router.get(
    '/audit',
    requireAuth,
    requireRole('seller', 'platform_admin'),
    requireTenant,
    async (req, res, next) => {
      try {
        const actionFilter =
          typeof req.query.action === 'string' && req.query.action.trim()
            ? req.query.action.trim()
            : null;
        const logs = await withTenantContext(db(), req.user, async (client) => {
          const clauses = [];
          const values = [];
          if (req.user.role !== 'platform_admin') {
            values.push(req.user.tenantId);
            clauses.push(`tenant_id = $${values.length}`);
          }
          if (actionFilter) {
            values.push(`${actionFilter}%`);
            clauses.push(`action LIKE $${values.length}`);
          }
          const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
          return (
            await client.query(
              `SELECT id, tenant_id, store_id, actor_id, action, resource_type, resource_id, metadata, ip_address, created_at
               FROM audit_log ${where}
              ORDER BY created_at DESC
              LIMIT 100`,
              values,
            )
          ).rows;
        });
        return res.json({ data: { logs } });
      } catch (error) {
        return next(error);
      }
    },
  );

  // Platform admin: list stores (T3.5)
  router.get('/stores', requireAuth, requireRole('platform_admin'), async (req, res, next) => {
    try {
      const status =
        typeof req.query.status === 'string' && req.query.status.trim()
          ? req.query.status.trim()
          : null;
      const q = typeof req.query.q === 'string' && req.query.q.trim() ? req.query.q.trim() : null;

      const stores = await withTenantContext(db(), req.user, async (client) => {
        const clauses = ['s.deleted_at IS NULL'];
        const values = [];
        if (status && ['active', 'suspended', 'closed'].includes(status)) {
          values.push(status);
          clauses.push(`s.status = $${values.length}::store_status`);
        }
        if (q) {
          values.push(`%${q}%`);
          clauses.push(
            `(s.name ILIKE $${values.length} OR s.slug ILIKE $${values.length} OR COALESCE(s.city, '') ILIKE $${values.length})`,
          );
        }
        return (
          await client.query(
            `SELECT s.id, s.name, s.slug, s.status, s.city, s.description, s.created_at,
                    t.id AS tenant_id, t.name AS tenant_name, t.contact_email
               FROM stores s
               JOIN tenants t ON t.id = s.tenant_id
              WHERE ${clauses.join(' AND ')}
              ORDER BY s.created_at DESC`,
            values,
          )
        ).rows;
      });
      return res.json({ data: { stores } });
    } catch (error) {
      return next(error);
    }
  });

  // Platform admin: create store + tenant (T3.5)
  router.post(
    '/stores',
    requireAuth,
    requireRole('platform_admin'),
    validateBody(storeSchema),
    async (req, res, next) => {
      try {
        const store = await withTenantContext(db(), req.user, async (client) => {
          const tenant = await client.query(
            `INSERT INTO tenants (name, slug, contact_email) VALUES ($1, $2, $3) RETURNING id, name`,
            [req.body.name, req.body.slug, req.body.contactEmail],
          );
          return (
            await client.query(
              `INSERT INTO stores (tenant_id, name, slug, city, description)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id, tenant_id, name, slug, status, city, description`,
              [
                tenant.rows[0].id,
                req.body.name,
                req.body.slug,
                req.body.city,
                req.body.description || null,
              ],
            )
          ).rows[0];
        });
        await audit.record(db(), {
          actorId: req.user.id,
          role: req.user.role,
          action: 'admin.store_created',
          resourceType: 'store',
          resourceId: store.id,
          tenantId: store.tenant_id,
          storeId: store.id,
          metadata: { name: store.name, slug: store.slug },
          req,
        });
        return res.status(201).json({ data: { store } });
      } catch (error) {
        if (error.code === '23505') {
          return res
            .status(409)
            .json({ error: { code: 'CONFLICT', message: 'Store slug already exists' } });
        }
        return next(error);
      }
    },
  );

  // Platform admin: suspend store (T3.5)
  router.patch(
    '/stores/:id/suspend',
    requireAuth,
    requireRole('platform_admin'),
    validateParams(idParamSchema),
    async (req, res, next) => {
      try {
        const store = await withTenantContext(
          db(),
          req.user,
          async (client) =>
            (
              await client.query(
                `UPDATE stores SET status = 'suspended' WHERE id = $1 AND deleted_at IS NULL RETURNING id, tenant_id, name, status`,
                [req.validatedParams.id],
              )
            ).rows[0],
        );
        if (!store)
          return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Store not found' } });
        await audit.record(db(), {
          actorId: req.user.id,
          role: req.user.role,
          action: 'admin.store_suspended',
          resourceType: 'store',
          resourceId: store.id,
          tenantId: store.tenant_id,
          storeId: store.id,
          req,
        });
        return res.json({ data: { store } });
      } catch (error) {
        return next(error);
      }
    },
  );

  // Platform admin: reactivate suspended store (T3.5)
  router.patch(
    '/stores/:id/activate',
    requireAuth,
    requireRole('platform_admin'),
    validateParams(idParamSchema),
    async (req, res, next) => {
      try {
        const store = await withTenantContext(
          db(),
          req.user,
          async (client) =>
            (
              await client.query(
                `UPDATE stores SET status = 'active' WHERE id = $1 AND deleted_at IS NULL RETURNING id, tenant_id, name, status`,
                [req.validatedParams.id],
              )
            ).rows[0],
        );
        if (!store)
          return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Store not found' } });
        await audit.record(db(), {
          actorId: req.user.id,
          role: req.user.role,
          action: 'admin.store_activated',
          resourceType: 'store',
          resourceId: store.id,
          tenantId: store.tenant_id,
          storeId: store.id,
          req,
        });
        return res.json({ data: { store } });
      } catch (error) {
        return next(error);
      }
    },
  );

  // Store onboarding: customer creates their own store and becomes its seller (T3.5)
  router.post('/store/onboard', requireAuth, validateBody(storeSchema), async (req, res, next) => {
    if (req.user.storeId && req.user.role !== 'platform_admin') {
      return res.status(409).json({
        error: { code: 'CONFLICT', message: 'Your account is already linked to a store' },
      });
    }
    try {
      const store = await withTenantContext(
        db(),
        { role: 'platform_admin', userId: req.user.id },
        async (client) => {
          const tenant = await client.query(
            `INSERT INTO tenants (name, slug, contact_email) VALUES ($1, $2, $3) RETURNING id, name`,
            [req.body.name, req.body.slug, req.body.contactEmail],
          );
          const createdStore = (
            await client.query(
              `INSERT INTO stores (tenant_id, name, slug, city, description)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id, tenant_id, name, slug, status, city, description`,
              [
                tenant.rows[0].id,
                req.body.name,
                req.body.slug,
                req.body.city,
                req.body.description || null,
              ],
            )
          ).rows[0];
          await client.query(
            `INSERT INTO memberships (tenant_id, store_id, user_id, role, is_active)
           VALUES ($1, $2, $3, 'seller'::user_role, TRUE)`,
            [createdStore.tenant_id, createdStore.id, req.user.id],
          );
          return createdStore;
        },
      );

      await audit.record(db(), {
        actorId: req.user.id,
        role: 'seller',
        action: 'store.onboarded',
        resourceType: 'store',
        resourceId: store.id,
        tenantId: store.tenant_id,
        storeId: store.id,
        metadata: { name: store.name, slug: store.slug },
        req,
      });

      const session = await issueFreshSessionForUser(db(), req.user.id, req);
      res.cookie('access_token', session.accessToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
        path: '/',
        maxAge: 15 * 60 * 1000,
      });
      res.cookie('refresh_token', session.refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
        path: '/',
        maxAge: Number(process.env.REFRESH_TOKEN_DAYS || 7) * 24 * 60 * 60 * 1000,
      });
      return res.status(201).json({ data: { store, user: session.user } });
    } catch (error) {
      if (error.code === '23505') {
        return res
          .status(409)
          .json({ error: { code: 'CONFLICT', message: 'Store slug already exists' } });
      }
      return next(error);
    }
  });

  // Store admin dashboard: store profile + members (T3.5)
  router.get(
    '/store/dashboard',
    requireAuth,
    requireRole('seller', 'staff'),
    requireTenant,
    requireStoreContext,
    async (req, res, next) => {
      try {
        const data = await withTenantContext(db(), req.user, async (client) => {
          const [store, members] = await Promise.all([
            client.query(
              'SELECT id, tenant_id, name, slug, status, city, description, settings FROM stores WHERE id = $1 AND tenant_id = $2',
              [req.user.storeId, req.user.tenantId],
            ),
            client.query(
              `SELECT u.id, u.full_name, u.email, m.role, m.is_active, m.created_at
                 FROM memberships m
                 JOIN users u ON u.id = m.user_id
                WHERE m.store_id = $1 AND m.tenant_id = $2
                ORDER BY m.created_at ASC`,
              [req.user.storeId, req.user.tenantId],
            ),
          ]);
          return { store: store.rows[0] || null, members: members.rows };
        });
        return res.json({ data });
      } catch (error) {
        return next(error);
      }
    },
  );

  // Store admin: update store settings (T3.5)
  router.patch(
    '/store/settings',
    requireAuth,
    requireRole('seller'),
    requireTenant,
    requireStoreContext,
    validateBody(storeSettingsSchema),
    async (req, res, next) => {
      try {
        const updated = await withTenantContext(db(), req.user, async (client) => {
          const current = await client.query(
            'SELECT name, city, description, settings FROM stores WHERE id = $1 AND tenant_id = $2',
            [req.user.storeId, req.user.tenantId],
          );
          if (!current.rows[0]) return null;
          const prev = current.rows[0];
          const nextSettings = req.body.settings
            ? { ...(prev.settings || {}), ...req.body.settings }
            : prev.settings;

          return (
            await client.query(
              `UPDATE stores
                  SET name = COALESCE($3, name),
                      city = COALESCE($4, city),
                      description = COALESCE($5, description),
                      settings = $6::jsonb
                WHERE id = $1 AND tenant_id = $2
                RETURNING id, tenant_id, name, slug, status, city, description, settings`,
              [
                req.user.storeId,
                req.user.tenantId,
                req.body.name ?? null,
                req.body.city ?? null,
                req.body.description ?? null,
                JSON.stringify(nextSettings || {}),
              ],
            )
          ).rows[0];
        });

        if (!updated)
          return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Store not found' } });

        await audit.record(db(), {
          actorId: req.user.id,
          role: req.user.role,
          action: 'store.settings_updated',
          resourceType: 'store',
          resourceId: updated.id,
          tenantId: req.user.tenantId,
          storeId: req.user.storeId,
          metadata: { updatedFields: Object.keys(req.body) },
          req,
        });
        return res.json({ data: { store: updated } });
      } catch (error) {
        return next(error);
      }
    },
  );

  // Store admin: invite staff or seller (T3.5)
  router.post(
    '/store/invitations',
    requireAuth,
    requireRole('seller'),
    requireTenant,
    requireStoreContext,
    validateBody(inviteSchema),
    async (req, res, next) => {
      try {
        const member = await withTenantContext(db(), req.user, async (client) => {
          const user = await client.query(
            'SELECT id, email, full_name FROM users WHERE LOWER(email) = LOWER($1) AND deleted_at IS NULL',
            [req.body.email],
          );
          if (!user.rows[0]) {
            throw Object.assign(new Error('User must create an account before being invited'), {
              status: 404,
            });
          }
          const existing = await client.query(
            `SELECT id FROM memberships WHERE tenant_id = $1 AND store_id = $2 AND user_id = $3 LIMIT 1`,
            [req.user.tenantId, req.user.storeId, user.rows[0].id],
          );
          let membership;
          if (existing.rows[0]) {
            membership = (
              await client.query(
                `UPDATE memberships SET role = $2::user_role, is_active = TRUE, invited_by = $3
                  WHERE id = $1
                  RETURNING id, user_id, role, is_active`,
                [existing.rows[0].id, req.body.role, req.user.id],
              )
            ).rows[0];
          } else {
            membership = (
              await client.query(
                `INSERT INTO memberships (tenant_id, store_id, user_id, role, invited_by, is_active)
                 VALUES ($1, $2, $3, $4::user_role, $5, TRUE)
                 RETURNING id, user_id, role, is_active`,
                [req.user.tenantId, req.user.storeId, user.rows[0].id, req.body.role, req.user.id],
              )
            ).rows[0];
          }
          return { ...membership, email: user.rows[0].email, full_name: user.rows[0].full_name };
        });

        await audit.record(db(), {
          actorId: req.user.id,
          role: req.user.role,
          action: 'store.staff_invited',
          resourceType: 'membership',
          resourceId: member.id,
          tenantId: req.user.tenantId,
          storeId: req.user.storeId,
          metadata: { invitedUserId: member.user_id, role: member.role },
          req,
        });
        return res.status(201).json({ data: { member } });
      } catch (error) {
        return next(error);
      }
    },
  );

  // Store admin: change member role / active state (T3.5 & T3.6)
  router.patch(
    '/store/members/:userId/role',
    requireAuth,
    requireRole('seller'),
    requireTenant,
    requireStoreContext,
    validateParams(userIdParamSchema),
    validateBody(memberRoleSchema),
    async (req, res, next) => {
      const targetUserId = req.validatedParams.userId;
      try {
        const result = await withTenantContext(db(), req.user, async (client) => {
          const target = await client.query(
            `SELECT id, role, is_active
               FROM memberships
              WHERE tenant_id = $1 AND store_id = $2 AND user_id = $3
              LIMIT 1`,
            [req.user.tenantId, req.user.storeId, targetUserId],
          );
          if (!target.rows[0]) {
            throw Object.assign(new Error('Store member not found'), { status: 404 });
          }
          const prev = target.rows[0];
          const nextActive = req.body.isActive ?? prev.is_active;

          if (prev.role === 'seller' && (req.body.role !== 'seller' || !nextActive)) {
            const sellers = await client.query(
              `SELECT COUNT(*)::int AS count
                 FROM memberships
                WHERE tenant_id = $1 AND store_id = $2 AND role = 'seller' AND is_active = TRUE`,
              [req.user.tenantId, req.user.storeId],
            );
            if (sellers.rows[0].count <= 1) {
              throw Object.assign(new Error('Store must keep at least one active seller admin'), {
                status: 400,
              });
            }
          }

          const updated = (
            await client.query(
              `UPDATE memberships
                  SET role = $4::user_role, is_active = $5
                WHERE tenant_id = $1 AND store_id = $2 AND user_id = $3
                RETURNING id, user_id, role, is_active`,
              [req.user.tenantId, req.user.storeId, targetUserId, req.body.role, nextActive],
            )
          ).rows[0];
          return { previousRole: prev.role, member: updated };
        });

        await audit.record(db(), {
          actorId: req.user.id,
          role: req.user.role,
          action: 'store.member_role_changed',
          resourceType: 'membership',
          resourceId: result.member.id,
          tenantId: req.user.tenantId,
          storeId: req.user.storeId,
          metadata: {
            targetUserId,
            previousRole: result.previousRole,
            newRole: result.member.role,
            isActive: result.member.is_active,
          },
          req,
        });
        return res.json({ data: { member: result.member } });
      } catch (error) {
        return next(error);
      }
    },
  );

  // Store admin: remove/deactivate member (T3.5)
  router.delete(
    '/store/members/:userId',
    requireAuth,
    requireRole('seller'),
    requireTenant,
    requireStoreContext,
    validateParams(userIdParamSchema),
    async (req, res, next) => {
      const targetUserId = req.validatedParams.userId;
      try {
        const membership = await withTenantContext(db(), req.user, async (client) => {
          const target = await client.query(
            `SELECT id, role FROM memberships WHERE tenant_id = $1 AND store_id = $2 AND user_id = $3 AND is_active = TRUE LIMIT 1`,
            [req.user.tenantId, req.user.storeId, targetUserId],
          );
          if (!target.rows[0]) {
            throw Object.assign(new Error('Active store member not found'), { status: 404 });
          }
          if (target.rows[0].role === 'seller') {
            const sellers = await client.query(
              `SELECT COUNT(*)::int AS count
                 FROM memberships
                WHERE tenant_id = $1 AND store_id = $2 AND role = 'seller' AND is_active = TRUE`,
              [req.user.tenantId, req.user.storeId],
            );
            if (sellers.rows[0].count <= 1) {
              throw Object.assign(new Error('Cannot remove the last active seller admin'), {
                status: 400,
              });
            }
          }
          return (
            await client.query(
              `UPDATE memberships SET is_active = FALSE WHERE id = $1 RETURNING id, user_id, role, is_active`,
              [target.rows[0].id],
            )
          ).rows[0];
        });

        await audit.record(db(), {
          actorId: req.user.id,
          role: req.user.role,
          action: 'store.member_removed',
          resourceType: 'membership',
          resourceId: membership.id,
          tenantId: req.user.tenantId,
          storeId: req.user.storeId,
          metadata: { targetUserId },
          req,
        });
        return res.status(204).send();
      } catch (error) {
        return next(error);
      }
    },
  );

  return router;
}
