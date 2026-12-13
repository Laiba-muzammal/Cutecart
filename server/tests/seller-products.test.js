import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import sharp from 'sharp';
import { optionalAuth } from '../src/modules/auth/auth.middleware.js';
import { createApp } from '../src/app.js';
import { devAuth } from '../src/middleware/devAuth.js';
import { issueAccessToken } from '../src/modules/auth/auth.service.js';
import { createSellerProductsRouter } from '../src/modules/sellerProducts/sellerProducts.routes.js';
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

const SELLER_B_COOKIE = () =>
  `access_token=${issueAccessToken({
    id: '30000000-0000-4000-8000-000000000004',
    email: 'seller.kawaii@cutecart.pk',
    full_name: 'Hina Siddiqui',
    email_verified: true,
    role: 'seller',
    tenant_id: '10000000-0000-4000-8000-000000000002',
    store_id: '20000000-0000-4000-8000-000000000002',
  })}`;

const CUSTOMER_COOKIE = () =>
  `access_token=${issueAccessToken({
    id: '30000000-0000-4000-8000-000000000007',
    email: 'customer.ayesha@cutecart.pk',
    full_name: 'Ayesha Noor',
    email_verified: true,
    role: 'customer',
    tenant_id: '10000000-0000-4000-8000-000000000001',
    store_id: null,
  })}`;

const CATEGORY_ID = '40000000-0000-4000-8000-000000000001';

describe('T4.3 — Seller Product CRUD, Ownership Isolation & Image Upload', () => {
  let pools;
  let app;
  let uploadApp;
  let uploadDir;
  let createdProductId;

  beforeAll(async () => {
    pools = createTestPools();
    await ensureMigratedAndSeeded(pools.migratorPool);
    uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cutecart-uploads-'));
    app = createApp({ appPool: pools.appPool });
    uploadApp = express();
    uploadApp.use(cookieParser());
    uploadApp.use(optionalAuth);
    uploadApp.use(express.json({ limit: '5mb' }));
    uploadApp.use(
      '/api/v1/seller/products',
      createSellerProductsRouter({ pool: pools.appPool, uploadDir })
    );
  });

  afterAll(async () => {
    if (createdProductId) {
      await pools.migratorPool.query('DELETE FROM products WHERE id = $1', [createdProductId]);
    }
    await fs.rm(uploadDir, { recursive: true, force: true });
    await closeTestPools(pools);
  });

  it('rejects unauthenticated requests with 401, customer role with 403, and refuses devAuth in production', async () => {
    const unauth = await request(app).get('/api/v1/seller/products');
    expect(unauth.status).toBe(401);
    expect(unauth.body.error.code).toBe('UNAUTHENTICATED');

    const cust = await request(app)
      .get('/api/v1/seller/products')
      .set('Cookie', [CUSTOMER_COOKIE()]);
    expect(cust.status).toBe(403);
    expect(cust.body.error.code).toBe('FORBIDDEN');

    const devApp = express();
    devApp.get('/dev', devAuth, (_req, res) => res.status(200).send('ok'));
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const prodRes = await request(devApp).get('/dev');
      expect(prodRes.status).toBe(500);
      expect(prodRes.body.error.code).toBe('DEV_AUTH_DISABLED');
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('rejects float prices and enforces decimal PKR strings', async () => {
    const floatRes = await request(app)
      .post('/api/v1/seller/products')
      .set('Cookie', [SELLER_A_COOKIE()])
      .send({
        categoryId: CATEGORY_ID,
        name: 'Float Price Product',
        status: 'draft',
        variants: [
          {
            sku: `FLT-${Date.now()}`,
            pricePkr: 1250.5,
            stock: 5,
          },
        ],
      });

    expect(floatRes.status).toBe(400);
    expect(floatRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('allows seller to create, list, and update their own product while blocking other stores (404)', async () => {
    const createRes = await request(app)
      .post('/api/v1/seller/products')
      .set('Cookie', [SELLER_A_COOKIE()])
      .send({
        categoryId: CATEGORY_ID,
        name: 'Seller A Pastel Memo Pad',
        description: 'Owned strictly by Store A',
        status: 'draft',
        variants: [
          {
            sku: `SA-TEST-${Date.now()}`,
            title: 'Pink / A5',
            pricePkr: '950.00',
            color: 'Pink',
            size: 'A5',
            stock: 20,
          },
        ],
      });

    expect(createRes.status).toBe(201);
    createdProductId = createRes.body.data.id;
    expect(createRes.body.data.variants[0].price).toBe('950.00');

    // Seller of Store B gets 404 when editing or deleting Store A's product
    const crossEdit = await request(app)
      .patch(`/api/v1/seller/products/${createdProductId}`)
      .set('Cookie', [SELLER_B_COOKIE()])
      .send({ name: 'Hijacked Product' });
    expect([403, 404]).toContain(crossEdit.status);

    const crossDelete = await request(app)
      .delete(`/api/v1/seller/products/${createdProductId}`)
      .set('Cookie', [SELLER_B_COOKIE()]);
    expect([403, 404]).toContain(crossDelete.status);

    const ownEdit = await request(app)
      .patch(`/api/v1/seller/products/${createdProductId}`)
      .set('Cookie', [SELLER_A_COOKIE()])
      .send({ status: 'published', name: 'Seller A Pastel Memo Pad v2' });
    expect(ownEdit.status).toBe(200);
    expect(ownEdit.body.data.status).toBe('published');

    const ownDelete = await request(app)
      .delete(`/api/v1/seller/products/${createdProductId}`)
      .set('Cookie', [SELLER_A_COOKIE()]);
    expect(ownDelete.status).toBe(200);
    expect(ownDelete.body.data.deleted).toBe(true);
  });

  it('resizes valid images to <=800x800 keeping aspect ratio, and rejects non-images and >2MB files', async () => {
    const largePng = await sharp({
      create: {
        width: 1200,
        height: 1000,
        channels: 3,
        background: { r: 255, g: 182, b: 193 },
      },
    })
      .png()
      .toBuffer();

    const validUpload = await request(uploadApp)
      .post('/api/v1/seller/products/upload')
      .set('Cookie', [SELLER_A_COOKIE()])
      .send({ mimeType: 'image/png', dataBase64: largePng.toString('base64') });

    expect(validUpload.status).toBe(201);
    expect(validUpload.body.data.resized).toBe(true);
    expect(validUpload.body.data.imageUrl).toMatch(/^\/assets\/uploads\/.*\.png$/);

    const savedFilename = path.basename(validUpload.body.data.imageUrl);
    const meta = await sharp(path.join(uploadDir, savedFilename)).metadata();
    expect(meta.width).toBe(800);
    expect(meta.height).toBe(667);

    // Non-image file (e.g. text renamed .jpg) rejected with 400
    const badUpload = await request(uploadApp)
      .post('/api/v1/seller/products/upload')
      .set('Cookie', [SELLER_A_COOKIE()])
      .send({
        mimeType: 'image/jpeg',
        dataBase64: Buffer.from('plain text masquerading as photo.jpg').toString('base64'),
      });
    expect(badUpload.status).toBe(400);
    expect(badUpload.body.error.code).toBe('VALIDATION_ERROR');

    // File over 2 MB rejected
    const oversized = Buffer.alloc(2 * 1024 * 1024 + 128, 0);
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;
    const oversizedRes = await request(uploadApp)
      .post('/api/v1/seller/products/upload')
      .set('Cookie', [SELLER_A_COOKIE()])
      .send({
        mimeType: 'image/jpeg',
        dataBase64: oversized.toString('base64'),
      });
    expect([400, 413]).toContain(oversizedRes.status);
  });
});
