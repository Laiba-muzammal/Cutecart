import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { issueAccessToken } from '../src/modules/auth/auth.service.js';
import { createTestPools, ensureMigratedAndSeeded, closeTestPools } from './helpers/testDb.js';

const SELLER_A_COOKIE = () =>
  `access_token=${issueAccessToken({
    id: '30000000-0000-4000-8000-000000000002',
    email: 'seller.paperpetal@cutecart.pk',
    full_name: 'Zara Khan',
    email_verified: true,
    role: 'seller',
    tenant_id: '10000000-0000-4000-8000-000000000001',
    store_id: '20000000-0000-4000-8000-000000000001',
  })}`;

describe('T4.8 & T4.9 — SEO (Slugs, Sitemap) & Speed (Cache-Control, ETag)', () => {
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

  it('supports slug lookup on /api/v1/products/:idOrSlug and returns 404 for unknown slug', async () => {
    const ok = await request(app).get('/api/v1/products/sakura-bloom-hardcover-notebook');
    expect(ok.status).toBe(200);
    expect(ok.body.data.slug).toBe('sakura-bloom-hardcover-notebook');
    expect(ok.body.data.currency).toBe('PKR');

    const varRes = await request(app).get(
      '/api/v1/products/sakura-bloom-hardcover-notebook/variants'
    );
    expect(varRes.status).toBe(200);
    expect(varRes.body.data.length).toBeGreaterThanOrEqual(1);

    const missing = await request(app).get('/api/v1/products/does-not-exist-slug');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });

  it('generates /sitemap.xml with only published products of active stores and categories', async () => {
    const res = await request(app).get('/sitemap.xml');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/xml/);
    expect(res.text).toContain('/product/sakura-bloom-hardcover-notebook');
    expect(res.text).toContain('/shop?category=notebooks');
    expect(res.text).not.toContain('unpublished-draft-sketchbook');

    // Suspending a store excludes its products from sitemap.xml
    const storeId = '20000000-0000-4000-8000-000000000004';
    await pools.migratorPool.query(`UPDATE stores SET status = 'suspended' WHERE id = $1`, [storeId]);
    try {
      const suspendedRes = await request(app).get('/sitemap.xml');
      expect(suspendedRes.status).toBe(200);
      expect(suspendedRes.text).not.toContain('acrylic-3-drawer-desk-organizer');
    } finally {
      await pools.migratorPool.query(`UPDATE stores SET status = 'active' WHERE id = $1`, [storeId]);
    }
  });

  it('sets public Cache-Control + ETag on public catalogue endpoints and no-store on seller/inventory', async () => {
    const publicEndpoints = [
      '/api/v1/products?pageSize=2',
      '/api/v1/products/sakura-bloom-hardcover-notebook',
      '/api/v1/products/sakura-bloom-hardcover-notebook/variants',
      '/api/v1/categories',
      '/api/v1/products/search?q=sakura',
    ];

    for (const ep of publicEndpoints) {
      const res = await request(app).get(ep);
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toContain('public');
      expect(res.headers['cache-control']).toContain('stale-while-revalidate');
      expect(res.headers.etag).toBeTruthy();
    }

    const invRes = await request(app).get(
      '/api/v1/inventory/60000000-0000-4000-8000-000000000001'
    );
    expect(invRes.status).toBe(200);
    expect(invRes.headers['cache-control']).toBe('no-store');

    const sellerRes = await request(app)
      .get('/api/v1/seller/products')
      .set('Cookie', [SELLER_A_COOKIE()]);
    expect(sellerRes.status).toBe(200);
    expect(sellerRes.headers['cache-control']).toBe('no-store');
  });
});
