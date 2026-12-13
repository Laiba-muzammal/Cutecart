import { withTenantContext } from '../../db/pool.js';

function normalizeResource(resource) {
  if (!resource) return { resourceType: 'unknown', resourceId: null };
  if (typeof resource === 'string') {
    const [resourceType, resourceId] = resource.split(':');
    return { resourceType: resourceType || 'unknown', resourceId: resourceId || null };
  }
  return {
    resourceType: resource.type || resource.resourceType || 'unknown',
    resourceId: resource.id || resource.resourceId || null,
  };
}

/**
 * Append an immutable audit record to `audit_log` inside transaction-local RLS context.
 *
 * Supports both:
 *   audit.record(pool, { actorId, action, resourceType, resourceId, tenantId, storeId, metadata, req })
 * and positional:
 *   audit.record(pool, actor, action, resource, tenant, extra)
 */
export const audit = {
  async record(pool, actorOrOpts, actionArg, resourceArg, tenantArg, extra = {}) {
    let opts;
    if (typeof actionArg === 'string') {
      const actor =
        typeof actorOrOpts === 'string'
          ? { id: actorOrOpts }
          : actorOrOpts || {};
      const resInfo = normalizeResource(resourceArg);
      const tenant =
        typeof tenantArg === 'string'
          ? { tenantId: tenantArg }
          : tenantArg || {};

      opts = {
        actorId: actor.id || actor.userId || null,
        tenantId: tenant.tenantId ?? actor.tenantId ?? null,
        storeId: tenant.storeId ?? actor.storeId ?? null,
        role: actor.role || extra.req?.user?.role || 'customer',
        action: actionArg,
        resourceType: resInfo.resourceType,
        resourceId: resInfo.resourceId,
        metadata: extra.metadata || {},
        req: extra.req,
      };
    } else {
      opts = actorOrOpts || {};
    }

    const {
      actorId = null,
      tenantId = null,
      storeId = null,
      role = opts.req?.user?.role || 'customer',
      action,
      resourceType,
      resourceId = null,
      metadata = {},
      req = null,
    } = opts;

    const context = {
      tenantId,
      storeId,
      userId: actorId,
      role,
    };

    await withTenantContext(pool, context, (client) =>
      client.query(
        `INSERT INTO audit_log (
           tenant_id, store_id, actor_id, action, resource_type, resource_id, metadata, ip_address, request_id
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)`,
        [
          tenantId,
          storeId,
          actorId,
          action,
          resourceType,
          resourceId,
          JSON.stringify(metadata || {}),
          req?.ip || null,
          req?.requestId || null,
        ]
      )
    );
  },
};

export async function recordAudit(pool, opts) {
  return audit.record(pool, opts);
}
