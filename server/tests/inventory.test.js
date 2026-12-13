import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { withTenantContext } from '../src/db/pool.js';
import {
  decrementStock,
  inventoryEvents,
  releaseExpiredReservations,
  releaseReservation,
  reserveStock,
} from '../src/modules/inventory/inventory.service.js';
import { createTestPools, ensureMigratedAndSeeded, closeTestPools } from './helpers/testDb.js';

const TENANT_ID = '10000000-0000-4000-8000-000000000001';
const STORE_ID = '20000000-0000-4000-8000-000000000001';
const VARIANT_ID = '60000000-0000-4000-8000-000000000001';

describe('T4.4 — Inventory Service, Concurrency, Expiry & stock.low Events', () => {
  let pools;
  let app;

  beforeAll(async () => {
    pools = createTestPools();
    await ensureMigratedAndSeeded(pools.migratorPool);
    app = createApp({ appPool: pools.appPool });
  });

  afterAll(async () => {
    await pools.migratorPool.query(
      `UPDATE inventory SET stock_quantity = 45, reserved_quantity = 0 WHERE variant_id = $1`,
      [VARIANT_ID]
    );
    await pools.migratorPool.query(`DELETE FROM inventory_reservations WHERE variant_id = $1`, [
      VARIANT_ID,
    ]);
    await closeTestPools(pools);
  });

  it('prevents two concurrent buyers from taking the last unit and never goes below zero', async () => {
    await pools.migratorPool.query(
      `UPDATE inventory SET stock_quantity = 1, reserved_quantity = 0 WHERE variant_id = $1`,
      [VARIANT_ID]
    );

    // Server-side checkout transactions execute inventory mutations under store/system context
    // (RLS pol_inventory_tenant_write intentionally blocks direct role='customer' writes to inventory)
    const ctx = { tenantId: TENANT_ID, storeId: STORE_ID, role: 'seller' };
    const [buyerA, buyerB] = await Promise.all([
      withTenantContext(pools.appPool, ctx, (client) =>
        decrementStock(client, {
          tenantId: TENANT_ID,
          storeId: STORE_ID,
          variantId: VARIANT_ID,
          quantity: 1,
        })
      ),
      withTenantContext(pools.appPool, ctx, (client) =>
        decrementStock(client, {
          tenantId: TENANT_ID,
          storeId: STORE_ID,
          variantId: VARIANT_ID,
          quantity: 1,
        })
      ),
    ]);

    const successes = [buyerA, buyerB].filter((r) => r.success);
    const failures = [buyerA, buyerB].filter((r) => !r.success);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    // Further decrement must fail and stock_quantity must remain 0
    const thirdAttempt = await withTenantContext(pools.appPool, ctx, (client) =>
      decrementStock(client, {
        tenantId: TENANT_ID,
        storeId: STORE_ID,
        variantId: VARIANT_ID,
        quantity: 1,
      })
    );
    expect(thirdAttempt.success).toBe(false);

    const { rows } = await pools.migratorPool.query(
      `SELECT stock_quantity, reserved_quantity FROM inventory WHERE variant_id = $1`,
      [VARIANT_ID]
    );
    expect(rows[0].stock_quantity).toBe(0);
    expect(rows[0].reserved_quantity).toBe(0);
  });

  it('emits stock.low event when available stock drops to or below low_stock_threshold', async () => {
    await pools.migratorPool.query(
      `UPDATE inventory SET stock_quantity = 6, reserved_quantity = 0, low_stock_threshold = 5 WHERE variant_id = $1`,
      [VARIANT_ID]
    );

    const events = [];
    const listener = (payload) => events.push(payload);
    inventoryEvents.on('stock.low', listener);

    try {
      // Server-side checkout transactions execute inventory mutations under store/system context
    // (RLS pol_inventory_tenant_write intentionally blocks direct role='customer' writes to inventory)
    const ctx = { tenantId: TENANT_ID, storeId: STORE_ID, role: 'seller' };
      const res = await withTenantContext(pools.appPool, ctx, (client) =>
        decrementStock(client, {
          tenantId: TENANT_ID,
          storeId: STORE_ID,
          variantId: VARIANT_ID,
          quantity: 1,
        })
      );

      expect(res.success).toBe(true);
      expect(events).toHaveLength(1);
      expect(events[0].event).toBe('stock.low');
      expect(events[0].variantId).toBe(VARIANT_ID);
      expect(events[0].availableStock).toBe(5);
      expect(events[0].lowStockThreshold).toBe(5);
    } finally {
      inventoryEvents.off('stock.low', listener);
    }
  });

  it('reserves stock, releases a single reservation, and sweeps expired reservations', async () => {
    await pools.migratorPool.query(
      `UPDATE inventory SET stock_quantity = 10, reserved_quantity = 0 WHERE variant_id = $1`,
      [VARIANT_ID]
    );

    // Server-side checkout transactions execute inventory mutations under store/system context
    // (RLS pol_inventory_tenant_write intentionally blocks direct role='customer' writes to inventory)
    const ctx = { tenantId: TENANT_ID, storeId: STORE_ID, role: 'seller' };

    // 1. Reserve 3 units and release explicitly
    const hold1 = await withTenantContext(pools.appPool, ctx, (client) =>
      reserveStock(client, {
        tenantId: TENANT_ID,
        storeId: STORE_ID,
        variantId: VARIANT_ID,
        quantity: 3,
        ttlMinutes: 15,
      })
    );
    expect(hold1.success).toBe(true);

    const rel1 = await withTenantContext(pools.appPool, ctx, (client) =>
      releaseReservation(client, {
        reservationId: hold1.reservation.id,
        tenantId: TENANT_ID,
        storeId: STORE_ID,
      })
    );
    expect(rel1.success).toBe(true);
    expect(rel1.availableStock).toBe(10);

    // 2. Reserve 4 units, backdate expires_at, and sweep expired reservations
    const hold2 = await withTenantContext(pools.appPool, ctx, (client) =>
      reserveStock(client, {
        tenantId: TENANT_ID,
        storeId: STORE_ID,
        variantId: VARIANT_ID,
        quantity: 4,
        ttlMinutes: 15,
      })
    );
    expect(hold2.success).toBe(true);

    await pools.migratorPool.query(
      `UPDATE inventory_reservations
       SET created_at = NOW() - INTERVAL '20 minutes',
           expires_at = NOW() - INTERVAL '1 minute'
       WHERE id = $1`,
      [hold2.reservation.id]
    );

    const swept = await releaseExpiredReservations(pools.migratorPool);
    expect(swept.expiredCount).toBeGreaterThanOrEqual(1);
    expect(swept.releasedUnits).toBeGreaterThanOrEqual(4);

    const { rows } = await pools.migratorPool.query(
      `SELECT stock_quantity, reserved_quantity FROM inventory WHERE variant_id = $1`,
      [VARIANT_ID]
    );
    expect(rows[0].stock_quantity).toBe(10);
    expect(rows[0].reserved_quantity).toBe(0);
  });

  it('exposes GET /api/v1/inventory/:variantId with validation and 404 handling', async () => {
    const ok = await request(app).get(`/api/v1/inventory/${VARIANT_ID}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.variantId).toBe(VARIANT_ID);
    expect(typeof ok.body.data.availableStock).toBe('number');

    const bad = await request(app).get('/api/v1/inventory/bad-uuid');
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');

    const missing = await request(app).get(
      '/api/v1/inventory/00000000-0000-4000-8000-000000000999'
    );
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });

  it('blocks direct inventory writes under customer RLS context and leaves stock unchanged', async () => {
    await pools.migratorPool.query(
      `UPDATE inventory SET stock_quantity = 12, reserved_quantity = 0 WHERE variant_id = $1`,
      [VARIANT_ID]
    );

    const customerCtx = { tenantId: TENANT_ID, storeId: STORE_ID, role: 'customer' };
    const res = await withTenantContext(pools.appPool, customerCtx, (client) =>
      decrementStock(client, {
        tenantId: TENANT_ID,
        storeId: STORE_ID,
        variantId: VARIANT_ID,
        quantity: 1,
      })
    );

    expect(res.success).toBe(false);

    const { rows } = await pools.migratorPool.query(
      `SELECT stock_quantity, reserved_quantity FROM inventory WHERE variant_id = $1`,
      [VARIANT_ID]
    );
    expect(rows[0].stock_quantity).toBe(12);
    expect(rows[0].reserved_quantity).toBe(0);
  });
});
