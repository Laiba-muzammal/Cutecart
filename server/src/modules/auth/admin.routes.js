import express from 'express';
import { getAppPool, withTenantContext } from '../../db/pool.js';
import { requireAuth, requireRole } from './auth.middleware.js';
import { inviteSchema, storeSchema } from './auth.schema.js';
import { recordAudit } from './auth.service.js';

function invalid(res, parsed) {
  return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid request' } });
}

export function createAdminRouter({ pool } = {}) {
  const router = express.Router();
  const db = () => pool || getAppPool();

  router.get('/audit', requireAuth, requireRole('seller', 'platform_admin'), async (req, res, next) => {
    try {
      const logs = await withTenantContext(db(), req.user, async (client) => {
        const values = req.user.role === 'platform_admin' ? [] : [req.user.tenantId];
        const where = values.length ? 'WHERE tenant_id = $1' : '';
        return (await client.query(`SELECT id, actor_id, action, resource_type, resource_id, metadata, created_at FROM audit_log ${where} ORDER BY created_at DESC LIMIT 100`, values)).rows;
      });
      return res.json({ data: { logs } });
    } catch (error) { return next(error); }
  });

  router.get('/stores', requireAuth, requireRole('platform_admin'), async (req, res, next) => {
    try {
      const stores = await withTenantContext(db(), req.user, async (client) => (await client.query(
        `SELECT s.id, s.name, s.slug, s.status, s.city, t.id AS tenant_id, t.name AS tenant_name
           FROM stores s JOIN tenants t ON t.id = s.tenant_id WHERE s.deleted_at IS NULL ORDER BY s.created_at DESC`
      )).rows);
      return res.json({ data: { stores } });
    } catch (error) { return next(error); }
  });

  router.post('/stores', requireAuth, requireRole('platform_admin'), async (req, res, next) => {
    const parsed = storeSchema.safeParse(req.body);
    if (!parsed.success) return invalid(res, parsed);
    try {
      const store = await withTenantContext(db(), req.user, async (client) => {
        const tenant = await client.query(`INSERT INTO tenants (name, slug, contact_email) VALUES ($1, $2, $3) RETURNING id, name`, [parsed.data.name, parsed.data.slug, parsed.data.contactEmail]);
        return (await client.query(`INSERT INTO stores (tenant_id, name, slug, city) VALUES ($1, $2, $3, $4) RETURNING id, tenant_id, name, slug, status, city`, [tenant.rows[0].id, parsed.data.name, parsed.data.slug, parsed.data.city])).rows[0];
      });
      await recordAudit(db(), { actorId: req.user.id, action: 'admin.store_created', resourceType: 'store', resourceId: store.id, tenantId: store.tenant_id, storeId: store.id, req });
      return res.status(201).json({ data: { store } });
    } catch (error) { return next(error); }
  });

  router.patch('/stores/:id/suspend', requireAuth, requireRole('platform_admin'), async (req, res, next) => {
    try {
      const store = await withTenantContext(db(), req.user, async (client) => (await client.query(`UPDATE stores SET status = 'suspended' WHERE id = $1 AND deleted_at IS NULL RETURNING id, tenant_id, name, status`, [req.params.id])).rows[0]);
      if (!store) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Store not found' } });
      await recordAudit(db(), { actorId: req.user.id, action: 'admin.store_suspended', resourceType: 'store', resourceId: store.id, tenantId: store.tenant_id, storeId: store.id, req });
      return res.json({ data: { store } });
    } catch (error) { return next(error); }
  });

  router.get('/store/dashboard', requireAuth, requireRole('seller', 'staff'), async (req, res, next) => {
    try {
      const data = await withTenantContext(db(), req.user, async (client) => {
        const [store, members] = await Promise.all([
          client.query('SELECT id, name, slug, status, city, settings FROM stores WHERE id = $1 AND tenant_id = $2', [req.user.storeId, req.user.tenantId]),
          client.query('SELECT u.id, u.full_name, u.email, m.role, m.is_active FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.store_id = $1 AND m.tenant_id = $2 ORDER BY m.created_at', [req.user.storeId, req.user.tenantId]),
        ]);
        return { store: store.rows[0], members: members.rows };
      });
      return res.json({ data });
    } catch (error) { return next(error); }
  });

  router.post('/store/invitations', requireAuth, requireRole('seller'), async (req, res, next) => {
    const parsed = inviteSchema.safeParse(req.body);
    if (!parsed.success) return invalid(res, parsed);
    try {
      const member = await withTenantContext(db(), req.user, async (client) => {
        const user = await client.query('SELECT id, email, full_name FROM users WHERE LOWER(email) = LOWER($1) AND deleted_at IS NULL', [parsed.data.email]);
        if (!user.rows[0]) throw Object.assign(new Error('User must create an account before being invited'), { status: 404 });
        return (await client.query(
          `INSERT INTO memberships (tenant_id, store_id, user_id, role, invited_by, is_active)
           VALUES ($1, $2, $3, $4::user_role, $5, TRUE)
           ON CONFLICT (tenant_id, store_id, user_id, role) WHERE store_id IS NOT NULL DO UPDATE SET is_active = TRUE
           RETURNING id, user_id, role, is_active`,
          [req.user.tenantId, req.user.storeId, user.rows[0].id, parsed.data.role, req.user.id]
        )).rows[0];
      });
      await recordAudit(db(), { actorId: req.user.id, action: 'store.staff_invited', resourceType: 'membership', resourceId: member.id, tenantId: req.user.tenantId, storeId: req.user.storeId, req });
      return res.status(201).json({ data: { member } });
    } catch (error) { return next(error); }
  });

  return router;
}
