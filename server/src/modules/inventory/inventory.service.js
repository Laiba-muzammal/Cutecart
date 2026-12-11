import {
  decrementStockAtomically,
  releaseExpiredReservations as releaseExpiredHelper,
  reserveStockAtomically,
} from '../../db/inventoryHelpers.js';
import { withTenantContext } from '../../db/pool.js';
import { inventoryEvents } from './inventory.events.js';
import {
  releaseReservationSchema,
  reserveStockSchema,
  stockMutationSchema,
} from './inventory.schema.js';

function emitLowStockIfNeeded({ tenantId, storeId, variantId, inventory }) {
  if (!inventory) return false;
  const availableStock = inventory.stock_quantity - inventory.reserved_quantity;
  const threshold = inventory.low_stock_threshold ?? 5;
  if (availableStock <= threshold) {
    inventoryEvents.emit('stock.low', {
      event: 'stock.low',
      tenantId,
      storeId,
      variantId,
      availableStock,
      lowStockThreshold: threshold,
      occurredAt: new Date().toISOString(),
    });
    return true;
  }
  return false;
}

/**
 * Atomically decrement stock for a variant inside an active transaction (T4.4).
 * Emits `stock.low` if remaining available stock <= low_stock_threshold.
 */
export async function decrementStock(client, input) {
  const params = stockMutationSchema.parse(input);
  const result = await decrementStockAtomically(client, params);
  if (result.success) {
    emitLowStockIfNeeded({
      tenantId: params.tenantId,
      storeId: params.storeId,
      variantId: params.variantId,
      inventory: result.inventory,
    });
  }
  return result;
}

/**
 * Atomically reserve stock with a TTL inside an active transaction (T4.4).
 * Emits `stock.low` if remaining available stock <= low_stock_threshold.
 */
export async function reserveStock(client, input) {
  const params = reserveStockSchema.parse(input);
  const result = await reserveStockAtomically(client, params);
  if (result.success) {
    const { rows } = await client.query(
      `SELECT stock_quantity, reserved_quantity, low_stock_threshold
       FROM inventory WHERE id = $1`,
      [result.inventory.id]
    );
    if (rows[0]) {
      const isLowStock = emitLowStockIfNeeded({
        tenantId: params.tenantId,
        storeId: params.storeId,
        variantId: params.variantId,
        inventory: rows[0],
      });
      return { ...result, isLowStock };
    }
  }
  return result;
}

/**
 * Atomically release a single active inventory reservation (e.g., on checkout cancel/failure).
 */
export async function releaseReservation(client, input) {
  const { reservationId, tenantId, storeId } = releaseReservationSchema.parse(input);

  const { rows } = await client.query(
    `WITH released AS (
       UPDATE inventory_reservations
       SET status = 'released',
           updated_at = NOW()
       WHERE id = $1::uuid
         AND tenant_id = $2::uuid
         AND store_id = $3::uuid
         AND status = 'active'
       RETURNING id, tenant_id, store_id, variant_id, quantity
     ),
     restored AS (
       UPDATE inventory i
       SET reserved_quantity = GREATEST(0, i.reserved_quantity - r.quantity),
           updated_at = NOW()
       FROM released r
       WHERE i.tenant_id = r.tenant_id
         AND i.store_id = r.store_id
         AND i.variant_id = r.variant_id
       RETURNING i.variant_id, i.stock_quantity, i.reserved_quantity
     )
     SELECT
       r.id AS reservation_id,
       r.variant_id,
       r.quantity AS released_quantity,
       rs.stock_quantity,
       rs.reserved_quantity
     FROM released r
     JOIN restored rs ON rs.variant_id = r.variant_id`,
    [reservationId, tenantId, storeId]
  );

  if (rows.length === 0) {
    return { success: false };
  }

  return {
    success: true,
    reservationId: rows[0].reservation_id,
    variantId: rows[0].variant_id,
    releasedQuantity: rows[0].released_quantity,
    availableStock: rows[0].stock_quantity - rows[0].reserved_quantity,
  };
}

/**
 * Release all expired active inventory reservations (used by pg-boss scheduled job).
 */
export async function releaseExpiredReservations(client) {
  return releaseExpiredHelper(client);
}

/**
 * Public read-only stock availability lookup for a variant of a published product in an active store.
 */
export async function getVariantStock(pool, variantId) {
  const rows = await withTenantContext(pool, { role: 'anonymous' }, async (client) => {
    const res = await client.query(
      `SELECT
         v.id AS variant_id,
         v.sku,
         i.stock_quantity,
         i.reserved_quantity,
         GREATEST(0, i.stock_quantity - i.reserved_quantity)::int AS available_stock,
         i.low_stock_threshold,
         i.updated_at
       FROM variants v
       INNER JOIN products p ON p.id = v.product_id AND p.tenant_id = v.tenant_id AND p.store_id = v.store_id
       INNER JOIN stores s ON s.id = p.store_id AND s.tenant_id = p.tenant_id
       INNER JOIN inventory i ON i.variant_id = v.id AND i.tenant_id = v.tenant_id AND i.store_id = v.store_id
       WHERE v.id = $1::uuid
         AND v.is_active = TRUE
         AND v.deleted_at IS NULL
         AND p.status = 'published'
         AND p.deleted_at IS NULL
         AND s.status = 'active'
         AND s.deleted_at IS NULL
       LIMIT 1`,
      [variantId]
    );
    return res.rows;
  });

  if (rows.length === 0) {
    return null;
  }

  const row = rows[0];
  return {
    data: {
      variantId: row.variant_id,
      sku: row.sku,
      availableStock: row.available_stock,
      inStock: row.available_stock > 0,
      isLowStock: row.available_stock > 0 && row.available_stock <= row.low_stock_threshold,
      updatedAt: new Date(row.updated_at).toISOString(),
    },
    meta: {},
  };
}

export { inventoryEvents };
