import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { resolveProductImage } from '../seeds/tools/resolveProductImage.js';
import { defaultProductSeeder } from '../seeds/hooks/productsHook.js';

describe('T4.6 — Product Image Resolution & Idempotent Seeding', () => {
  let tmpDir;
  let productsDir;
  let legacyDir;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cutecart-img-'));
    productsDir = path.join(tmpDir, 'products');
    legacyDir = path.join(tmpDir, 'legacy');
    await fs.mkdir(productsDir, { recursive: true });
    await fs.mkdir(legacyDir, { recursive: true });
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('returns /assets/products/<key>.<ext> when a real photo exists and respects extension priority', async () => {
    await fs.writeFile(path.join(productsDir, 'notebook-dotgrid.png'), 'png');
    expect(resolveProductImage('notebook-dotgrid', { productsDir, legacyDir })).toBe(
      '/assets/products/notebook-dotgrid.png'
    );

    // .jpg has higher priority than .png
    await fs.writeFile(path.join(productsDir, 'notebook-dotgrid.jpg'), 'jpg');
    expect(resolveProductImage('notebook-dotgrid', { productsDir, legacyDir })).toBe(
      '/assets/products/notebook-dotgrid.jpg'
    );
  });

  it('returns /assets/products/<key>.svg when no real photo or legacy fallback exists', async () => {
    await fs.writeFile(path.join(productsDir, 'custom-item.svg'), '<svg/>');
    expect(resolveProductImage('custom-item', { productsDir, legacyDir })).toBe(
      '/assets/products/custom-item.svg'
    );
  });

  it('uses legacy fallback only when no real file is dropped into products/', async () => {
    await fs.writeFile(path.join(legacyDir, 'product-pens.jpg'), 'legacy-jpg');
    expect(resolveProductImage('pens-gel', { productsDir, legacyDir })).toBe(
      '/assets/product-pens.jpg'
    );

    await fs.writeFile(path.join(productsDir, 'pens-gel.webp'), 'real-webp');
    expect(resolveProductImage('pens-gel', { productsDir, legacyDir })).toBe(
      '/assets/products/pens-gel.webp'
    );
  });

  it('seeds twice idempotently using ON CONFLICT (store_id, slug) DO UPDATE with image_url', async () => {
    const storeRows = new Map();
    const mockClient = {
      async query(sql, params) {
        if (sql.includes('INSERT INTO products')) {
          const [, , storeId, , name, slug, , , imageUrl] = params;
          const key = `${storeId}:${slug}`;
          const id = storeRows.get(key)?.id || `prod-${storeRows.size + 1}`;
          storeRows.set(key, { id, name, imageUrl });
          return { rows: [{ id }] };
        }
        if (sql.includes('INSERT INTO variants')) {
          return { rows: [{ id: 'var-1' }] };
        }
        return { rows: [] };
      },
    };

    const categoryBySlug = new Map([
      ['notebooks', 'cat-1'],
      ['pens-markers', 'cat-2'],
      ['stickers', 'cat-3'],
      ['washi-tape', 'cat-4'],
      ['pencil-cases', 'cat-5'],
      ['planners', 'cat-6'],
      ['sticky-notes', 'cat-7'],
      ['art-supplies', 'cat-8'],
      ['desk-organizers', 'cat-9'],
      ['gift-sets', 'cat-10'],
    ]);

    const first = await defaultProductSeeder(mockClient, { categoryBySlug, logger: null });
    const countAfterFirst = storeRows.size;

    const second = await defaultProductSeeder(mockClient, { categoryBySlug, logger: null });
    const countAfterSecond = storeRows.size;

    expect(first.productCount).toBe(90);
    expect(second.productCount).toBe(90);
    expect(countAfterFirst).toBe(90);
    expect(countAfterSecond).toBe(90);
  });
});
