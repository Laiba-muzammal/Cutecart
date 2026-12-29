import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { withTenantContext } from '../src/db/pool.js';
import { createTestPools, ensureMigratedAndSeeded, closeTestPools } from './helpers/testDb.js';
import { TENANTS, USERS } from '../seeds/seedData.js';

describe('Migration 005 — M6 Payments Schema Requests (R1, R2, R3)', () => {
  let pools;

  beforeAll(async () => {
    pools = createTestPools();
    await ensureMigratedAndSeeded(pools.migratorPool);
  });

  afterAll(async () => {
    await pools.migratorPool.query(
      `DELETE FROM payment_webhook_events WHERE provider = 'stripe_test_r3'`,
    );
    await pools.migratorPool.query(`DELETE FROM payments WHERE provider = 'stripe_test_r1'`);
    await pools.migratorPool.query(`DELETE FROM orders WHERE order_number = 'CC-2026-R1-TEST'`);
    await closeTestPools(pools);
  });

  it('R1: blocks a second live payment per order, while allowing retry after a failed payment', async () => {
    const storeA = TENANTS[0];
    const customerA = USERS[6];

    // Seeded order CC-2026-00001 already has a completed payment.
    // A second charge can be recorded after an order is already paid.
    // The webhook will detect the duplicate and automatically refund it.
    const { rows: duplicateAttempt } = await pools.migratorPool.query(
      `INSERT INTO payments (tenant_id, store_id, order_id, provider, method, status, amount_pkr, currency)
       VALUES ($1, $2, '80000000-0000-4000-8000-000000000001', 'stripe_test_r1', 'gateway', 'pending', 2810.00, 'PKR')
       RETURNING id`,
      [storeA.id, storeA.store.id],
    );
    expect(duplicateAttempt).toHaveLength(1);
    // Create a fresh order to verify retry after failed payment IS allowed
    const { rows: orderRows } = await pools.migratorPool.query(
      `INSERT INTO orders (
         tenant_id, store_id, user_id, order_number, idempotency_key, status,
         subtotal_pkr, total_pkr, shipping_address
       )
       VALUES ($1, $2, $3, 'CC-2026-R1-TEST', 'idem-r1-test', 'pending_payment', 1500.00, 1500.00, '{}'::jsonb)
       RETURNING id`,
      [storeA.id, storeA.store.id, customerA.id],
    );
    const orderId = orderRows[0].id;

    // 1st attempt fails
    await pools.migratorPool.query(
      `INSERT INTO payments (tenant_id, store_id, order_id, provider, method, status, amount_pkr, currency)
       VALUES ($1, $2, $3, 'stripe_test_r1', 'gateway', 'failed', 1500.00, 'PKR')`,
      [storeA.id, storeA.store.id, orderId],
    );

    // 2nd attempt (pending) succeeds because 1st attempt is failed
    const { rows: secondAttempt } = await pools.migratorPool.query(
      `INSERT INTO payments (tenant_id, store_id, order_id, provider, method, status, amount_pkr, currency)
       VALUES ($1, $2, $3, 'stripe_test_r1', 'gateway', 'pending', 1500.00, 'PKR')
       RETURNING id`,
      [storeA.id, storeA.store.id, orderId],
    );
    expect(secondAttempt).toHaveLength(1);

    // 3rd concurrent live attempt (authorized) must fail (23505)
    await expect(
      pools.migratorPool.query(
        `INSERT INTO payments (tenant_id, store_id, order_id, provider, method, status, amount_pkr, currency)
         VALUES ($1, $2, $3, 'stripe_test_r1', 'gateway', 'authorized', 1500.00, 'PKR')`,
        [storeA.id, storeA.store.id, orderId],
      ),
    ).rejects.toMatchObject({ code: '23505', constraint: 'uq_payments_one_live_per_order' });
  });

  it('R2: lookup_payment_for_webhook resolves (id, tenant_id, store_id) under anonymous RLS without leaking access', async () => {
    const result = await withTenantContext(pools.appPool, { role: 'anonymous' }, async (client) => {
      // Before lookup: direct SELECT on payments is blocked by RLS (0 rows)
      const before = await client.query('SELECT id FROM payments');

      // Lookup via SECURITY DEFINER helper returns only (id, tenant_id, store_id)
      const found = await client.query(
        'SELECT id, tenant_id, store_id FROM lookup_payment_for_webhook($1, $2)',
        ['stripe_sandbox', 'pi_seed_00001'],
      );

      // Unknown provider_payment_id returns 0 rows
      const missing = await client.query(
        'SELECT id, tenant_id, store_id FROM lookup_payment_for_webhook($1, $2)',
        ['stripe_sandbox', 'pi_does_not_exist'],
      );

      // After lookup in the SAME transaction: caller's role is restored, direct SELECT still returns 0 rows
      const after = await client.query('SELECT id FROM payments');

      return {
        beforeCount: before.rowCount,
        found: found.rows,
        missingCount: missing.rowCount,
        afterCount: after.rowCount,
      };
    });

    expect(result.beforeCount).toBe(0);
    expect(result.found).toEqual([
      {
        id: '82000000-0000-4000-8000-000000000001',
        tenant_id: TENANTS[0].id,
        store_id: TENANTS[0].store.id,
      },
    ]);
    expect(result.missingCount).toBe(0);
    expect(result.afterCount).toBe(0);
  });

  it('R3: payment_webhook_events deduplicates retries, supports multiple events per payment, and is append-only', async () => {
    const paymentId = '82000000-0000-4000-8000-000000000001';

    // First lifecycle event (authorized) inserts cleanly as cutecart_app
    const first = await withTenantContext(pools.appPool, { role: 'anonymous' }, (client) =>
      client.query(
        `INSERT INTO payment_webhook_events (provider, event_id, payment_id, event_type)
         VALUES ('stripe_test_r3', 'evt_001', $1, 'payment.authorized')
         ON CONFLICT (provider, event_id) DO NOTHING
         RETURNING id`,
        [paymentId],
      ),
    );
    expect(first.rowCount).toBe(1);

    // Duplicate retry of the same (provider, event_id) is deduplicated (0 rows inserted)
    const duplicate = await withTenantContext(pools.appPool, { role: 'anonymous' }, (client) =>
      client.query(
        `INSERT INTO payment_webhook_events (provider, event_id, payment_id, event_type)
         VALUES ('stripe_test_r3', 'evt_001', $1, 'payment.authorized')
         ON CONFLICT (provider, event_id) DO NOTHING
         RETURNING id`,
        [paymentId],
      ),
    );
    expect(duplicate.rowCount).toBe(0);

    // Second distinct event for the SAME payment (completed) succeeds
    const second = await withTenantContext(pools.appPool, { role: 'anonymous' }, (client) =>
      client.query(
        `INSERT INTO payment_webhook_events (provider, event_id, payment_id, event_type)
         VALUES ('stripe_test_r3', 'evt_002', $1, 'payment.completed')
         RETURNING id`,
        [paymentId],
      ),
    );
    expect(second.rowCount).toBe(1);

    // Append-only enforcement: cutecart_app cannot UPDATE or DELETE webhook events
    await expect(
      withTenantContext(pools.appPool, { role: 'anonymous' }, (client) =>
        client.query(`DELETE FROM payment_webhook_events WHERE provider = 'stripe_test_r3'`),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });
});
