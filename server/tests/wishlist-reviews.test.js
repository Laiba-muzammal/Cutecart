import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { issueAccessToken } from '../src/modules/auth/auth.service.js';
import { createTestPools, ensureMigratedAndSeeded, closeTestPools } from './helpers/testDb.js';

const CUSTOMER_A_ID = '30000000-0000-4000-8000-000000000007';
const CUSTOMER_B_ID = '30000000-0000-4000-8000-000000000008';

const CUSTOMER_A_COOKIE = () =>
  `access_token=${issueAccessToken({
    id: CUSTOMER_A_ID,
    email: 'customer.ayesha@cutecart.pk',
    full_name: 'Ayesha Noor',
    email_verified: true,
    role: 'customer',
    tenant_id: '10000000-0000-4000-8000-000000000001',
    store_id: null,
  })}`;

const CUSTOMER_B_COOKIE = () =>
  `access_token=${issueAccessToken({
    id: CUSTOMER_B_ID,
    email: 'customer.hamza@cutecart.pk',
    full_name: 'Hamza Raza',
    email_verified: true,
    role: 'customer',
    tenant_id: '10000000-0000-4000-8000-000000000002',
    store_id: null,
  })}`;

const PRODUCT_A_ID = '50000000-0000-4000-8000-000000000001';
const PRODUCT_B_ID = '50000000-0000-4000-8000-000000000004';
const VARIANT_B_ID = '60000000-0000-4000-8000-000000000005';

describe('T7.3 — Wishlist & Verified-Buyer Reviews API', () => {
  let pools;
  let app;

  beforeAll(async () => {
    pools = createTestPools();
    await ensureMigratedAndSeeded(pools.migratorPool);
    app = createApp({ appPool: pools.appPool });
  });

  afterAll(async () => {
    await pools.migratorPool.query('DELETE FROM wishlist WHERE user_id IN ($1, $2)', [
      CUSTOMER_A_ID,
      CUSTOMER_B_ID,
    ]);
    await pools.migratorPool.query(
      'DELETE FROM reviews WHERE user_id = $1 AND product_id = $2',
      [CUSTOMER_A_ID, PRODUCT_B_ID]
    );
    await closeTestPools(pools);
  });

  it('persists wishlist per user and blocks cross-user read or delete with 404', async () => {
    // Add by variantId for Customer A
    const addRes = await request(app)
      .post('/api/v1/wishlist')
      .set('Cookie', [CUSTOMER_A_COOKIE()])
      .send({ variantId: VARIANT_B_ID });
    expect(addRes.status).toBe(201);
    const wishlistItemId = addRes.body.data.id;
    expect(addRes.body.data.productId).toBe(PRODUCT_B_ID);

    // Customer A sees it
    const listA = await request(app).get('/api/v1/wishlist').set('Cookie', [CUSTOMER_A_COOKIE()]);
    expect(listA.status).toBe(200);
    expect(listA.body.data.some((w) => w.id === wishlistItemId)).toBe(true);

    // Customer B does NOT see Customer A's item and gets 404 when trying to delete it
    const listB = await request(app).get('/api/v1/wishlist').set('Cookie', [CUSTOMER_B_COOKIE()]);
    expect(listB.status).toBe(200);
    expect(listB.body.data.some((w) => w.id === wishlistItemId)).toBe(false);

    const crossDel = await request(app)
      .delete(`/api/v1/wishlist/${wishlistItemId}`)
      .set('Cookie', [CUSTOMER_B_COOKIE()]);
    expect(crossDel.status).toBe(404);
    expect(crossDel.body.error.code).toBe('NOT_FOUND');

    // Customer A can delete their own item
    const delA = await request(app)
      .delete(`/api/v1/wishlist/${wishlistItemId}`)
      .set('Cookie', [CUSTOMER_A_COOKIE()]);
    expect(delA.status).toBe(200);
    expect(delA.body.data.deleted).toBe(true);
  });

  it('rejects non-buyer reviews (403) and invalid ratings 0 or 6 (400)', async () => {
    const badRatingZero = await request(app)
      .post(`/api/v1/products/${PRODUCT_A_ID}/reviews`)
      .set('Cookie', [CUSTOMER_B_COOKIE()])
      .send({ rating: 0, comment: 'Too low' });
    expect(badRatingZero.status).toBe(400);
    expect(badRatingZero.body.error.code).toBe('VALIDATION_ERROR');

    const badRatingSix = await request(app)
      .post(`/api/v1/products/${PRODUCT_A_ID}/reviews`)
      .set('Cookie', [CUSTOMER_B_COOKIE()])
      .send({ rating: 6, comment: 'Too high' });
    expect(badRatingSix.status).toBe(400);
    expect(badRatingSix.body.error.code).toBe('VALIDATION_ERROR');

    // Customer B never bought Product A -> 403
    const nonBuyer = await request(app)
      .post(`/api/v1/products/${PRODUCT_A_ID}/reviews`)
      .set('Cookie', [CUSTOMER_B_COOKIE()])
      .send({ rating: 5, comment: 'Never bought this' });
    expect(nonBuyer.status).toBe(403);
    expect(nonBuyer.body.error.code).toBe('FORBIDDEN');

    // Customer B only has a CONFIRMED (not delivered) order for Product B -> 403
    const notDelivered = await request(app)
      .post(`/api/v1/products/${PRODUCT_B_ID}/reviews`)
      .set('Cookie', [CUSTOMER_B_COOKIE()])
      .send({ rating: 5, comment: 'Not delivered yet' });
    expect(notDelivered.status).toBe(403);
  });

  it('allows verified buyer to review once (stripping <script> XSS) and rejects second review with 409', async () => {
    // Seed a delivered order for Customer A on Product B so we can test fresh creation + 409 + XSS
    const orderId = '80000000-0000-4000-8000-000000000099';
    await pools.migratorPool.query(
      `INSERT INTO orders (
         id, tenant_id, store_id, user_id, order_number, idempotency_key, status,
         subtotal_pkr, discount_pkr, shipping_pkr, tax_pkr, total_pkr, currency, shipping_address
       ) VALUES (
         $1, '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002',
         $2, 'CC-TEST-DELIV-99', 'test-idem-review-99', 'delivered',
         850.00, 0.00, 0.00, 0.00, 850.00, 'PKR', '{"city":"Lahore"}'::jsonb
       ) ON CONFLICT (id) DO NOTHING`,
      [orderId, CUSTOMER_A_ID]
    );
    await pools.migratorPool.query(
      `INSERT INTO order_items (
         id, tenant_id, store_id, order_id, product_id, variant_id,
         product_name, variant_sku, unit_price_pkr, quantity, line_total_pkr, currency
       ) VALUES (
         '81000000-0000-4000-8000-000000000099',
         '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002',
         $1, $2, $3, 'Bunny Gel Pen Set', 'KC-PN-BNY-06', 850.00, 1, 850.00, 'PKR'
       ) ON CONFLICT (id) DO NOTHING`,
      [orderId, PRODUCT_B_ID, VARIANT_B_ID]
    );

    try {
      const postRes = await request(app)
        .post(`/api/v1/products/${PRODUCT_B_ID}/reviews`)
        .set('Cookie', [CUSTOMER_A_COOKIE()])
        .send({
          rating: 5,
          title: '<b>Smooth</b>',
          comment: '<script>alert(1)</script>Great pastel gel pens!',
        });

      expect(postRes.status).toBe(201);
      expect(postRes.body.data.comment).toBe('Great pastel gel pens!');
      expect(postRes.body.data.comment).not.toContain('<script>');
      expect(postRes.body.data.title).toBe('Smooth');

      // Second review by same user on same product -> 409 CONFLICT
      const dupRes = await request(app)
        .post(`/api/v1/products/${PRODUCT_B_ID}/reviews`)
        .set('Cookie', [CUSTOMER_A_COOKIE()])
        .send({ rating: 4, comment: 'Trying again' });
      expect(dupRes.status).toBe(409);
      expect(dupRes.body.error.code).toBe('CONFLICT');

      // Public GET reviews returns the sanitized review
      const listRes = await request(app).get(`/api/v1/products/${PRODUCT_B_ID}/reviews`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data[0].comment).toBe('Great pastel gel pens!');
    } finally {
      await pools.migratorPool.query('DELETE FROM reviews WHERE order_id = $1', [orderId]);
      await pools.migratorPool.query('DELETE FROM order_items WHERE order_id = $1', [orderId]);
      await pools.migratorPool.query('DELETE FROM orders WHERE id = $1', [orderId]);
    }
  });
});
