import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestPools, closeTestPools, ensureMigratedAndSeeded } from './helpers/testDb.js';
import {
  CUSTOMER_A,
  CUSTOMER_B,
  SELLER_A,
  SELLER_B,
  authCookie,
  createTestApp,
  createTestOrder,
  deleteTestOrders,
} from './helpers/m6Fixtures.js';
import { createInvoicesRouter } from '../src/modules/invoices/invoices.routes.js';
import { createReportsRouter } from '../src/modules/reports/reports.routes.js';
import { buildPdf } from '../src/modules/invoices/pdf.js';

function hasPdftotext() {
  try {
    execFileSync('pdftotext', ['-v'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** Supertest helper that keeps the binary PDF body. */
const binary = (res, cb) => {
  const chunks = [];
  res.on('data', (c) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

describe('M6 invoices (T6.6)', () => {
  let pools;
  let app;
  const orderIds = [];

  beforeAll(async () => {
    pools = createTestPools();
    await ensureMigratedAndSeeded(pools.migratorPool);
    app = createTestApp([['/api/v1/invoices', createInvoicesRouter({ pool: pools.appPool })]]);
  });
  afterAll(async () => {
    await deleteTestOrders(pools.migratorPool, orderIds);
    await closeTestPools(pools);
  });

  it('builds a structurally valid PDF with a correct xref table', () => {
    const pdf = buildPdf([{ text: 'Hello (world) \\ test' }], { title: 'T' }).toString('latin1');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
    const xrefAt = Number(pdf.match(/startxref\n(\d+)/)[1]);
    expect(pdf.slice(xrefAt, xrefAt + 4)).toBe('xref');
    const firstObj = Number(pdf.match(/xref\n0 \d+\n0000000000 65535 f \n(\d{10})/)[1]);
    expect(pdf.slice(firstObj, firstObj + 7)).toBe('1 0 obj');
  });

  it('gives the owner a PDF invoice with the order number and total', async () => {
    const order = await createTestOrder(pools.migratorPool, { status: 'confirmed' });
    orderIds.push(order.id);
    const res = await request(app)
      .get(`/api/v1/invoices/${order.id}`)
      .set('Cookie', authCookie(CUSTOMER_A))
      .buffer(true)
      .parse(binary)
      .expect(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.body.subarray(0, 5).toString()).toBe('%PDF-');

    if (hasPdftotext()) {
      const file = path.join(os.tmpdir(), `m6-invoice-${order.id}.pdf`);
      fs.writeFileSync(file, res.body);
      const text = execFileSync('pdftotext', ['-layout', file, '-']).toString();
      fs.unlinkSync(file);
      expect(text).toContain(order.order_number);
      expect(text).toContain('TAX INVOICE');
      expect(text).toMatch(/Total\s+PKR/);
    }
  });

  it("refuses another customer's invoice and unconfirmed orders", async () => {
    const order = await createTestOrder(pools.migratorPool, { status: 'confirmed' });
    const unpaid = await createTestOrder(pools.migratorPool);
    orderIds.push(order.id, unpaid.id);
    await request(app)
      .get(`/api/v1/invoices/${order.id}`)
      .set('Cookie', authCookie(CUSTOMER_B))
      .expect(404);
    await request(app)
      .get(`/api/v1/invoices/${order.id}`)
      .set('Cookie', authCookie(SELLER_B))
      .expect(404);
    await request(app)
      .get(`/api/v1/invoices/${order.id}`)
      .set('Cookie', authCookie(SELLER_A))
      .expect(200);
    const res = await request(app)
      .get(`/api/v1/invoices/${unpaid.id}`)
      .set('Cookie', authCookie(CUSTOMER_A))
      .expect(409);
    expect(res.body.error.code).toBe('INVOICE_NOT_READY');
  });
});

describe('M6 store reports (T6.7)', () => {
  let pools;
  let app;
  const orderIds = [];
  const get = (url, user = SELLER_A) => request(app).get(url).set('Cookie', authCookie(user));

  beforeAll(async () => {
    pools = createTestPools();
    await ensureMigratedAndSeeded(pools.migratorPool);
    app = createTestApp([['/api/v1/reports', createReportsRouter({ pool: pools.appPool })]]);
  });
  afterAll(async () => {
    await deleteTestOrders(pools.migratorPool, orderIds);
    await closeTestPools(pools);
  });

  it('is for store admins only', async () => {
    await request(app).get('/api/v1/reports/sales').expect(401);
    await get('/api/v1/reports/sales', CUSTOMER_A).expect(403);
  });

  it('counts a new confirmed order in sales, top products and orders by status', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const before = await get(`/api/v1/reports/sales?from=${today}&to=${today}`).expect(200);
    const order = await createTestOrder(pools.migratorPool, { status: 'confirmed', quantity: 3 });
    orderIds.push(order.id);
    const after = await get(`/api/v1/reports/sales?from=${today}&to=${today}`).expect(200);

    expect(after.body.data.totals.orders).toBe(before.body.data.totals.orders + 1);
    const diff =
      Number(after.body.data.totals.revenuePkr) - Number(before.body.data.totals.revenuePkr);
    expect(diff.toFixed(2)).toBe(order.total_pkr);
    expect(after.body.data.totals.revenuePkr).toMatch(/^\d+\.\d{2}$/);
    expect(after.body.meta).toMatchObject({ from: today, to: today, currency: 'PKR' });

    const top = await get(`/api/v1/reports/top-products?from=${today}&to=${today}&limit=5`).expect(
      200,
    );
    expect(top.body.data[0].unitsSold).toBeGreaterThanOrEqual(3);

    const byStatus = await get(`/api/v1/reports/orders-by-status?from=${today}&to=${today}`).expect(
      200,
    );
    expect(byStatus.body.data.find((r) => r.status === 'confirmed').orders).toBeGreaterThanOrEqual(
      1,
    );
  });

  it("never shows another store's orders", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const before = await get(`/api/v1/reports/sales?from=${today}&to=${today}`, SELLER_B).expect(
      200,
    );
    const order = await createTestOrder(pools.migratorPool, { status: 'confirmed' });
    orderIds.push(order.id);
    const after = await get(`/api/v1/reports/sales?from=${today}&to=${today}`, SELLER_B).expect(
      200,
    );
    expect(after.body.data.totals.orders).toBe(before.body.data.totals.orders);
  });

  it('lists stock with low-stock flags', async () => {
    const all = await get('/api/v1/reports/stock').expect(200);
    expect(all.body.data.length).toBeGreaterThan(0);
    expect(all.body.data[0]).toHaveProperty('available');
    const low = await get('/api/v1/reports/stock?lowOnly=true').expect(200);
    expect(low.body.data.every((r) => r.isLow)).toBe(true);
  });

  it('validates the date range', async () => {
    await get('/api/v1/reports/sales?from=2026-12-31&to=2026-01-01').expect(400);
    await get('/api/v1/reports/sales?from=12-01-2026').expect(400);
  });
});
