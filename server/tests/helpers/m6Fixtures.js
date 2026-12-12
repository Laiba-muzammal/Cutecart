/**
 * Test fixtures for M6 modules (payments, fulfillment, refunds, invoices, reports, notifications).
 * Creates throwaway orders with the migrator pool and removes everything they created afterwards,
 * so seed data used by other members' tests is never changed.
 */
import crypto from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import { TENANTS, USERS } from '../../seeds/seedData.js';
import { optionalAuth } from '../../src/modules/auth/auth.middleware.js';
import { issueAccessToken } from '../../src/modules/auth/auth.service.js';

process.env.JWT_SECRET ||= 'test-only-secret-that-is-long-enough-to-pass-the-security-check';

const byEmail = (email) => USERS.find((u) => u.email === email);
export const STORE_A = { tenantId: TENANTS[0].id, storeId: TENANTS[0].store.id };
export const STORE_B = { tenantId: TENANTS[1].id, storeId: TENANTS[1].store.id };
export const CUSTOMER_A = byEmail('customer.ayesha@cutecart.pk');
export const CUSTOMER_B = byEmail('customer.hamza@cutecart.pk');
export const SELLER_A = byEmail('seller.paperpetal@cutecart.pk');
export const STAFF_A = byEmail('staff.paperpetal@cutecart.pk');
export const SELLER_B = byEmail('seller.kawaii@cutecart.pk');

/** Cookie header for a seeded user, as M3's login would set it. */
export function authCookie(user) {
  const token = issueAccessToken({
    id: user.id,
    email: user.email,
    full_name: user.fullName || 'Test User',
    email_verified: true,
    role: user.role,
    tenant_id: user.tenantId,
    store_id: user.storeId,
  });
  return `access_token=${token}`;
}

/** Express app with M3's auth and the same error format as src/app.js. */
export function createTestApp(mounts, { rawMounts = [] } = {}) {
  const app = express();
  // Same order as src/app.js: webhook routes need the raw body, so they come before express.json().
  for (const [path, router] of rawMounts) app.use(path, router);
  app.use(express.json());
  app.use(cookieParser());
  app.use(optionalAuth);
  for (const [path, router] of mounts) app.use(path, router);
  app.use((err, _req, res, _next) => {
    res.status(err.status || 500).json({
      error: {
        code: err.code || 'INTERNAL_SERVER_ERROR',
        message: err.status ? err.message : err.message,
      },
    });
  });
  return app;
}

/** Finds a variant (with its product) in the store to put in a test order. */
async function anyVariant(pool, storeId) {
  const { rows } = await pool.query(
    `SELECT v.id AS variant_id, v.product_id, v.sku, v.price_pkr, p.name
       FROM variants v JOIN products p ON p.id = v.product_id
      WHERE v.store_id = $1 AND v.deleted_at IS NULL
      ORDER BY v.sku LIMIT 1`,
    [storeId],
  );
  if (!rows[0]) throw new Error('No seeded variant in store; run npm run seed');
  return rows[0];
}

/**
 * Creates an order for `customer` in `store`. Returns the order row.
 * Track it with the returned cleanup list.
 */
export async function createTestOrder(
  migratorPool,
  { store = STORE_A, customer = CUSTOMER_A, status = 'pending_payment', quantity = 2 } = {},
) {
  const v = await anyVariant(migratorPool, store.storeId);
  const id = crypto.randomUUID();
  const subtotal = (Number(v.price_pkr) * quantity).toFixed(2);
  const shipping = '200.00';
  const total = (Number(subtotal) + Number(shipping)).toFixed(2);
  const { rows } = await migratorPool.query(
    `INSERT INTO orders (id, tenant_id, store_id, user_id, order_number, idempotency_key, status,
       subtotal_pkr, shipping_pkr, total_pkr, shipping_address)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
    [
      id,
      store.tenantId,
      store.storeId,
      customer.id,
      `M6-TEST-${id.slice(0, 8)}`,
      `m6-test-${id}`,
      status,
      subtotal,
      shipping,
      total,
      JSON.stringify({
        name: 'Test Customer',
        line1: '1 Test Road',
        city: 'Lahore',
        phone: '03000000000',
      }),
    ],
  );
  await migratorPool.query(
    `INSERT INTO order_items (tenant_id, store_id, order_id, product_id, variant_id, product_name, variant_sku,
       unit_price_pkr, quantity, line_total_pkr)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      store.tenantId,
      store.storeId,
      id,
      v.product_id,
      v.variant_id,
      v.name,
      v.sku,
      v.price_pkr,
      quantity,
      subtotal,
    ],
  );
  return rows[0];
}

/** Deletes test orders and everything that points at them. */
export async function deleteTestOrders(migratorPool, orderIds) {
  if (!orderIds.length) return;
  for (const table of ['refunds', 'shipments', 'payments', 'order_status_history', 'order_items']) {
    await migratorPool.query(`DELETE FROM ${table} WHERE order_id = ANY($1::uuid[])`, [orderIds]);
  }
  await migratorPool.query(
    `DELETE FROM notifications WHERE payload->>'orderId' = ANY($1::text[])`,
    [orderIds],
  );
  await migratorPool.query(`DELETE FROM orders WHERE id = ANY($1::uuid[])`, [orderIds]);
}
