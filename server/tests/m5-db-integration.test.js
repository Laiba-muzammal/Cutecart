import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createPool } from '../src/db/pool.js';
import { migrateUp } from '../src/db/migrator.js';
import { createApp } from '../src/app.js';
import { issueAccessToken } from '../src/modules/auth/auth.service.js';
import { runAbandonedCartJob, runReservationExpiryJob } from '../src/modules/orders/orders.jobs.js';
import { runSeed } from '../seeds/seed.js';
import { CATEGORIES, TENANTS } from '../seeds/seedData.js';

const tenant = TENANTS[0];
const storeId = tenant.store.id;
const runId = randomUUID();
const createdUserIds = [];
const createdVariantIds = [];
const createdGuestTokens = [];
let migratorPool;
let appPool;
let app;
let csrfToken;

function localPostgresUrl(urlEnv, username, password, database, port) {
  const value =
    process.env[urlEnv] ||
    `postgresql://${encodeURIComponent(username)}:${encodeURIComponent(password)}@127.0.0.1:${port}/${encodeURIComponent(database)}`;

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${urlEnv} must be a valid PostgreSQL URL.`);
  }

  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname)) {
    throw new Error(`${urlEnv} must point to a local loopback PostgreSQL host; refusing remote databases.`);
  }

  return value;
}

function userCookie(user) {
  return `access_token=${issueAccessToken(user)}`;
}

function authenticated(req, user, csrf = false) {
  req.set('Cookie', [`${userCookie(user)}`, `cutecart_csrf=${csrfToken}`]);
  if (csrf) req.set('x-csrf-token', csrfToken);
  return req;
}

async function createCustomer(index) {
  const id = randomUUID();
  const user = {
    id,
    email: `m5-integration-${runId}-${index}@example.test`,
    full_name: `M5 Integration Customer ${index}`,
    email_verified: true,
    role: 'customer',
    tenant_id: tenant.id,
    store_id: null,
  };

  await migratorPool.query(
    `INSERT INTO users (id, email, password_hash, full_name, email_verified)
     VALUES ($1, $2, 'integration-test-hash-not-used', $3, TRUE)`,
    [id, user.email, user.full_name],
  );
  await migratorPool.query(
    `INSERT INTO memberships (tenant_id, user_id, role, is_active)
     VALUES ($1, $2, 'customer', TRUE)`,
    [tenant.id, id],
  );

  createdUserIds.push(id);
  return user;
}

async function createProductVariants() {
  const productId = randomUUID();
  const productSuffix = runId.replace(/-/g, '').slice(0, 12);
  await migratorPool.query(
    `INSERT INTO products (
       id, tenant_id, store_id, category_id, name, slug, description, status, published_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, 'M5 database integration fixture', 'published', NOW())`,
    [
      productId,
      tenant.id,
      storeId,
      CATEGORIES[0].id,
      `M5 Integration Fixture ${productSuffix}`,
      `m5-integration-fixture-${productSuffix}`,
    ],
  );

  const specs = [
    ['race', 1],
    ['rollback-valid', 1],
    ['rollback-empty', 0],
    ['idempotency', 1],
    ['idor', 1],
    ['merge-user', 10],
    ['merge-guest', 10],
    ['reservation', 10],
  ];
  const variants = {};

  for (const [key, stock] of specs) {
    const id = randomUUID();
    const sku = `M5IT-${productSuffix}-${key}`;
    await migratorPool.query(
      `INSERT INTO variants (id, tenant_id, store_id, product_id, sku, title, price_pkr)
       VALUES ($1, $2, $3, $4, $5, $6, 100.00)`,
      [id, tenant.id, storeId, productId, sku, key],
    );
    await migratorPool.query(
      `INSERT INTO inventory (tenant_id, store_id, variant_id, stock_quantity, reserved_quantity)
       VALUES ($1, $2, $3, $4, 0)`,
      [tenant.id, storeId, id, stock],
    );
    createdVariantIds.push(id);
    variants[key] = id;
  }

  return { productId, variants };
}

async function addCartItem(user, variantId, quantity = 1) {
  return authenticated(request(app).post('/api/v1/cart/items'), user, true)
    .send({ variantId, quantity })
    .expect(201);
}

function checkoutRequest(user, idempotencyKey) {
  return authenticated(
    request(app).post('/api/v1/checkout').set('Idempotency-Key', idempotencyKey),
    user,
    true,
  ).send({
    storeId,
    shippingMethod: 'pickup',
    paymentMethod: 'cod',
    shippingAddress: {
      recipientName: user.full_name,
      phone: '+92-300-1234567',
      line1: '1 Integration Test Road',
      city: 'Lahore',
      province: 'Punjab',
      country: 'PK',
    },
  });
}

describe('M5 PostgreSQL integration and concurrency (T5.1-T5.4, T5.6)', () => {
  let customers;
  let variants;
  let databaseReady = false;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'm5-local-integration-test-secret-only-2026';
    process.env.DB_SSL = 'false';
    process.env.DB_POOL_MIN = '0';
    process.env.DB_POOL_MAX = '12';

    const port = process.env.M5_LOCAL_POSTGRES_PORT || process.env.POSTGRES_PORT || '5434';
    const database = process.env.M5_LOCAL_POSTGRES_DB || process.env.POSTGRES_DB || 'cutecart';
    const migratorUser = process.env.M5_LOCAL_POSTGRES_USER || process.env.POSTGRES_USER || 'cutecart_migrator';
    const migratorPassword =
      process.env.M5_LOCAL_POSTGRES_PASSWORD || process.env.POSTGRES_PASSWORD || 'cutecart_dev_password';
    const appPassword = process.env.M5_LOCAL_APP_DB_PASSWORD || 'cutecart_app_dev_password';

    process.env.APP_DB_ROLE_PASSWORD = appPassword;

    const migratorUrl = localPostgresUrl(
      'M5_LOCAL_MIGRATOR_DATABASE_URL',
      migratorUser,
      migratorPassword,
      database,
      port,
    );
    const appUrl = localPostgresUrl(
      'M5_LOCAL_APP_DATABASE_URL',
      'cutecart_app',
      appPassword,
      database,
      port,
    );

    migratorPool = createPool({ connectionString: migratorUrl });
    appPool = createPool({ connectionString: appUrl });

    await migrateUp(migratorPool, { logger: null });
    await runSeed(migratorPool, { logger: null });
    databaseReady = true;

    customers = {
      raceA: await createCustomer('race-a'),
      raceB: await createCustomer('race-b'),
      rollback: await createCustomer('rollback'),
      idempotency: await createCustomer('idempotency'),
      idorA: await createCustomer('idor-a'),
      idorB: await createCustomer('idor-b'),
      merge: await createCustomer('merge'),
    };
    const fixture = await createProductVariants();
    variants = fixture.variants;

    app = createApp({ appPool });
    const csrfResponse = await request(app).get('/api/v1/auth/csrf').expect(200);
    csrfToken = csrfResponse.body.data.csrfToken;
  }, 60000);

  afterAll(async () => {
    try {
      if (databaseReady) {
        const userIds = createdUserIds;
        const variantIds = createdVariantIds;
        const guestTokens = createdGuestTokens;

        await migratorPool.query(
          `DELETE FROM refunds WHERE order_id IN (SELECT id FROM orders WHERE user_id = ANY($1::uuid[]))`,
          [userIds],
        );
        await migratorPool.query(
          `DELETE FROM shipments WHERE order_id IN (SELECT id FROM orders WHERE user_id = ANY($1::uuid[]))`,
          [userIds],
        );
        await migratorPool.query(
          `DELETE FROM payments WHERE order_id IN (SELECT id FROM orders WHERE user_id = ANY($1::uuid[]))`,
          [userIds],
        );
        await migratorPool.query(
          `DELETE FROM order_status_history WHERE order_id IN (SELECT id FROM orders WHERE user_id = ANY($1::uuid[]))`,
          [userIds],
        );
        await migratorPool.query(
          `DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE user_id = ANY($1::uuid[]))`,
          [userIds],
        );
        await migratorPool.query(`DELETE FROM orders WHERE user_id = ANY($1::uuid[])`, [userIds]);
        await migratorPool.query(
          `DELETE FROM inventory_reservations
           WHERE variant_id = ANY($1::uuid[])
              OR cart_id IN (
                SELECT id FROM carts
                WHERE user_id = ANY($2::uuid[]) OR guest_token = ANY($3::text[])
              )`,
          [variantIds, userIds, guestTokens],
        );
        await migratorPool.query(
          `DELETE FROM cart_items WHERE cart_id IN (
             SELECT id FROM carts WHERE user_id = ANY($1::uuid[]) OR guest_token = ANY($2::text[])
           )`,
          [userIds, guestTokens],
        );
        await migratorPool.query(
          `DELETE FROM carts WHERE user_id = ANY($1::uuid[]) OR guest_token = ANY($2::text[])`,
          [userIds, guestTokens],
        );
        await migratorPool.query(`DELETE FROM memberships WHERE user_id = ANY($1::uuid[])`, [userIds]);
        await migratorPool.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [userIds]);
        await migratorPool.query(`DELETE FROM inventory WHERE variant_id = ANY($1::uuid[])`, [variantIds]);
        await migratorPool.query(`DELETE FROM variants WHERE id = ANY($1::uuid[])`, [variantIds]);
        await migratorPool.query(
          `DELETE FROM products WHERE slug LIKE $1`,
          [`m5-integration-fixture-${runId.replace(/-/g, '').slice(0, 12)}`],
        );
      }
    } finally {
      await Promise.all([migratorPool?.end(), appPool?.end()]);
    }
  });

  it('allows exactly one concurrent checkout to buy the last unit', async () => {
    await addCartItem(customers.raceA, variants.race);
    await addCartItem(customers.raceB, variants.race);

    const keyA = `m5-db-int-${runId}-race-a`;
    const keyB = `m5-db-int-${runId}-race-b`;
    const responses = await Promise.all([
      checkoutRequest(customers.raceA, keyA),
      checkoutRequest(customers.raceB, keyB),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    const failed = responses.find((response) => response.status === 409);
    expect(failed.body.error.code).toBe('INSUFFICIENT_STOCK');

    const { rows } = await migratorPool.query(
      `SELECT stock_quantity FROM inventory WHERE variant_id = $1`,
      [variants.race],
    );
    expect(rows[0].stock_quantity).toBe(0);
  });

  it('rolls back earlier stock decrements when a later cart item is unavailable', async () => {
    await addCartItem(customers.rollback, variants['rollback-valid']);

    const { rows: cartRows } = await migratorPool.query(
      `SELECT id FROM carts WHERE user_id = $1 AND store_id = $2`,
      [customers.rollback.id, storeId],
    );
    await migratorPool.query(
      `INSERT INTO cart_items (tenant_id, store_id, cart_id, variant_id, quantity, created_at)
       VALUES ($1, $2, $3, $4, 1, NOW() + INTERVAL '1 second')`,
      [tenant.id, storeId, cartRows[0].id, variants['rollback-empty']],
    );

    const key = `m5-db-int-${runId}-rollback`;
    const response = await checkoutRequest(customers.rollback, key);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('INSUFFICIENT_STOCK');

    const { rows: stockRows } = await migratorPool.query(
      `SELECT variant_id, stock_quantity
       FROM inventory
       WHERE variant_id = ANY($1::uuid[])`,
      [[variants['rollback-valid'], variants['rollback-empty']]],
    );
    expect(Object.fromEntries(stockRows.map((row) => [row.variant_id, row.stock_quantity]))).toEqual({
      [variants['rollback-valid']]: 1,
      [variants['rollback-empty']]: 0,
    });

    const { rows: orderRows } = await migratorPool.query(
      `SELECT id FROM orders WHERE user_id = $1 AND idempotency_key = $2`,
      [customers.rollback.id, key],
    );
    expect(orderRows).toHaveLength(0);
  });

  it('replays an idempotent checkout without deducting stock twice', async () => {
    await addCartItem(customers.idempotency, variants.idempotency);
    const key = `m5-db-int-${runId}-idem`;

    const first = await checkoutRequest(customers.idempotency, key);
    const second = await checkoutRequest(customers.idempotency, key);

    expect(first.status).toBe(201);
    expect(first.body.meta.idempotentReplay).toBe(false);
    expect(second.status).toBe(200);
    expect(second.body.meta.idempotentReplay).toBe(true);

    const { rows: stockRows } = await migratorPool.query(
      `SELECT stock_quantity FROM inventory WHERE variant_id = $1`,
      [variants.idempotency],
    );
    expect(stockRows[0].stock_quantity).toBe(0);
  });

  it('merges a guest cart into the customer cart and removes the guest cart', async () => {
    const user = customers.merge;
    await addCartItem(user, variants['merge-user']);

    const guestToken = randomUUID();
    createdGuestTokens.push(guestToken);
    await request(app)
      .post('/api/v1/cart/items')
      .set('Cookie', `cc_guest_token=${guestToken}`)
      .send({ variantId: variants['merge-guest'], quantity: 1 })
      .expect(201);

    const mergeResponse = await authenticated(
      request(app).post('/api/v1/cart/merge'),
      user,
      true,
    )
      .set('Cookie', [
        userCookie(user),
        `cutecart_csrf=${csrfToken}`,
        `cc_guest_token=${guestToken}`,
      ])
      .send({})
      .expect(200);

    expect(mergeResponse.body.data.merged.mergedCarts).toBe(1);
    const { rows: cartRows } = await migratorPool.query(
      `SELECT ci.variant_id
       FROM carts c
       JOIN cart_items ci ON ci.cart_id = c.id
       WHERE c.user_id = $1`,
      [user.id],
    );
    expect(cartRows.map((row) => row.variant_id).sort()).toEqual(
      [variants['merge-user'], variants['merge-guest']].sort(),
    );

    const { rows: guestRows } = await migratorPool.query(
      `SELECT id FROM carts WHERE guest_token = $1`,
      [guestToken],
    );
    expect(guestRows).toHaveLength(0);
  });

  it('returns not found when another customer reads or cancels an order', async () => {
    await addCartItem(customers.idorA, variants.idor);
    const orderResponse = await checkoutRequest(
      customers.idorA,
      `m5-db-int-${runId}-idor`,
    ).expect(201);
    const orderId = orderResponse.body.data.id;

    await authenticated(
      request(app).get(`/api/v1/orders/${encodeURIComponent(orderId)}`),
      customers.idorB,
    ).expect(404);

    await authenticated(
      request(app).post(`/api/v1/orders/${encodeURIComponent(orderId)}/cancel`),
      customers.idorB,
      true,
    )
      .send({ reason: 'IDOR integration test' })
      .expect(404);

    const { rows } = await migratorPool.query(`SELECT status FROM orders WHERE id = $1`, [orderId]);
    expect(rows[0].status).toBe('confirmed');
  });

  it('releases expired reservations and flags stale non-empty carts', async () => {
    const reservationVariantId = variants.reservation;
    await migratorPool.query(
      `UPDATE inventory SET reserved_quantity = 2 WHERE variant_id = $1`,
      [reservationVariantId],
    );
    const { rows: reservationRows } = await migratorPool.query(
      `INSERT INTO inventory_reservations (
         tenant_id, store_id, variant_id, quantity, status, created_at, expires_at
       )
       VALUES ($1, $2, $3, 2, 'active', NOW() - INTERVAL '2 hours', NOW() - INTERVAL '1 hour')
       RETURNING id`,
      [tenant.id, storeId, reservationVariantId],
    );

    const staleGuestToken = randomUUID();
    createdGuestTokens.push(staleGuestToken);
    const { rows: staleCartRows } = await migratorPool.query(
      `INSERT INTO carts (tenant_id, store_id, guest_token, updated_at)
       VALUES ($1, $2, $3, NOW() - INTERVAL '25 hours')
       RETURNING id`,
      [tenant.id, storeId, staleGuestToken],
    );
    await migratorPool.query(
      `INSERT INTO cart_items (tenant_id, store_id, cart_id, variant_id, quantity)
       VALUES ($1, $2, $3, $4, 1)`,
      [tenant.id, storeId, staleCartRows[0].id, reservationVariantId],
    );

    await runReservationExpiryJob(migratorPool);
    await runAbandonedCartJob(migratorPool);

    const { rows: reservationStatusRows } = await migratorPool.query(
      `SELECT status FROM inventory_reservations WHERE id = $1`,
      [reservationRows[0].id],
    );
    expect(reservationStatusRows[0].status).toBe('expired');

    const { rows: inventoryRows } = await migratorPool.query(
      `SELECT reserved_quantity FROM inventory WHERE variant_id = $1`,
      [reservationVariantId],
    );
    expect(inventoryRows[0].reserved_quantity).toBe(0);

    const { rows: staleRows } = await migratorPool.query(
      `SELECT abandoned_notified_at FROM carts WHERE id = $1`,
      [staleCartRows[0].id],
    );
    expect(staleRows[0].abandoned_notified_at).not.toBeNull();
  });
});
