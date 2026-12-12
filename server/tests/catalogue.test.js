import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createTestPools, ensureMigratedAndSeeded, closeTestPools } from './helpers/testDb.js';

const DRAFT_PRODUCT_ID = '50000000-0000-4000-8000-000000000003';
const PUBLISHED_PRODUCT_ID = '50000000-0000-4000-8000-000000000001';
const UNKNOWN_UUID = '00000000-0000-4000-8000-000000000999';

describe('T4.1 & T4.2 — Catalogue, Categories & Variants API', () => {
  let pools;
  let app;

  beforeAll(async () => {
    pools = createTestPools();
    await ensureMigratedAndSeeded(pools.migratorPool);
    app = createApp({ appPool: pools.appPool });
  });

  afterAll(async () => {
    await closeTestPools(pools);
  });

  it('lists published products with PKR string prices, pagination meta, and excludes draft products', async () => {
    const res = await request(app).get('/api/v1/products?page=1&pageSize=5');
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data.length).toBeLessThanOrEqual(5);
    expect(res.body.meta.page).toBe(1);
    expect(res.body.meta.pageSize).toBe(5);
    expect(res.body.meta.currency).toBe('PKR');

    for (const item of res.body.data) {
      expect(item.id).not.toBe(DRAFT_PRODUCT_ID);
      expect(item.currency).toBe('PKR');
      expect(item.price).toMatch(/^\d+\.\d{2}$/);
    }

    // Draft product must never be returned by ID either
    const draftRes = await request(app).get(`/api/v1/products/${DRAFT_PRODUCT_ID}`);
    expect(draftRes.status).toBe(404);
    expect(draftRes.body.error.code).toBe('NOT_FOUND');
  });

  it('excludes products from suspended stores', async () => {
    const storeId = '20000000-0000-4000-8000-000000000004';
    await pools.migratorPool.query(`UPDATE stores SET status = 'suspended' WHERE id = $1`, [storeId]);
    try {
      const res = await request(app).get('/api/v1/products?store=pastel-desk');
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(0);
    } finally {
      await pools.migratorPool.query(`UPDATE stores SET status = 'active' WHERE id = $1`, [storeId]);
    }
  });

  it('filters by category and PKR price range and sorts by price_asc', async () => {
    const res = await request(app).get(
      '/api/v1/products?category=notebooks&minPrice=500&maxPrice=3000&sort=price_asc'
    );
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    expect(res.body.data.every((p) => p.category.slug === 'notebooks')).toBe(true);

    const prices = res.body.data.map((p) => Number(p.price));
    for (const p of prices) {
      expect(p).toBeGreaterThanOrEqual(500);
      expect(p).toBeLessThanOrEqual(3000);
    }
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  it('returns product detail with variants and stock availability on GET /api/v1/products/:id', async () => {
    const res = await request(app).get(`/api/v1/products/${PUBLISHED_PRODUCT_ID}`);
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(PUBLISHED_PRODUCT_ID);
    expect(res.body.data.currency).toBe('PKR');
    expect(Array.isArray(res.body.data.variants)).toBe(true);
    expect(res.body.data.variants.length).toBeGreaterThanOrEqual(1);
    expect(res.body.data.variants[0].price).toMatch(/^\d+\.\d{2}$/);
    expect(typeof res.body.data.variants[0].availableStock).toBe('number');
    expect(typeof res.body.data.inStock).toBe('boolean');
  });

  it('returns variants on GET /api/v1/products/:id/variants and active categories on GET /api/v1/categories', async () => {
    const varRes = await request(app).get(`/api/v1/products/${PUBLISHED_PRODUCT_ID}/variants`);
    expect(varRes.status).toBe(200);
    expect(varRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(varRes.body.meta.productId).toBe(PUBLISHED_PRODUCT_ID);

    const catRes = await request(app).get('/api/v1/categories');
    expect(catRes.status).toBe(200);
    expect(catRes.body.data.length).toBeGreaterThanOrEqual(10);
    expect(catRes.body.data[0]).toHaveProperty('slug');
    expect(catRes.body.data[0]).toHaveProperty('productCount');
  });

  it('returns 404 for unknown UUID and 400 VALIDATION_ERROR for invalid inputs', async () => {
    const notFound = await request(app).get(`/api/v1/products/${UNKNOWN_UUID}`);
    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe('NOT_FOUND');

    const badId = await request(app).get('/api/v1/products/bad_id!');
    expect(badId.status).toBe(400);
    expect(badId.body.error.code).toBe('VALIDATION_ERROR');

    const badPageSize = await request(app).get('/api/v1/products?pageSize=101');
    expect(badPageSize.status).toBe(400);
    expect(badPageSize.body.error.code).toBe('VALIDATION_ERROR');

    const badRange = await request(app).get('/api/v1/products?minPrice=5000&maxPrice=100');
    expect(badRange.status).toBe(400);
    expect(badRange.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('does not break /api/v1/products/search or /api/health', async () => {
    const searchRes = await request(app).get('/api/v1/products/search?q=sakura');
    expect(searchRes.status).toBe(200);
    expect(Array.isArray(searchRes.body.data)).toBe(true);

    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.data.status).toBe('ok');
  });

  it('orders real photos before .svg placeholders on sort=featured with stable pagination and rejects invalid sort', async () => {
    const badSort = await request(app).get('/api/v1/products?sort=nonsense');
    expect(badSort.status).toBe(400);
    expect(badSort.body.error.code).toBe('VALIDATION_ERROR');

    const badSearchSort = await request(app).get('/api/v1/products/search?q=gel&sort=nonsense');
    expect(badSearchSort.status).toBe(400);
    expect(badSearchSort.body.error.code).toBe('VALIDATION_ERROR');

    const firstPage = await request(app).get('/api/v1/products?page=1&pageSize=12&sort=featured');
    expect(firstPage.status).toBe(200);
    expect(firstPage.body.data).toHaveLength(12);
    for (const item of firstPage.body.data) {
      expect(item.imageUrl).toBeTruthy();
      expect(item.imageUrl).not.toMatch(/\.svg$/i);
    }

    // Walk every page with pageSize=12 and verify: no duplicates, none missing, all placeholders after last real photo
    const allItems = [];
    const totalPages = firstPage.body.meta.totalPages;
    for (let p = 1; p <= totalPages; p += 1) {
      const res = await request(app).get(`/api/v1/products?page=${p}&pageSize=12&sort=featured`);
      expect(res.status).toBe(200);
      allItems.push(...res.body.data);
    }

    const ids = allItems.map((i) => i.id);
    expect(ids).toHaveLength(89);
    expect(new Set(ids).size).toBe(89);

    let seenPlaceholder = false;
    for (const item of allItems) {
      const isSvg = !item.imageUrl || /\.svg$/i.test(item.imageUrl);
      if (isSvg) {
        seenPlaceholder = true;
      } else {
        expect(seenPlaceholder).toBe(false);
      }
    }
  });
});
