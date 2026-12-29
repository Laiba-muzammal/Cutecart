import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createTestPools, closeTestPools, ensureMigratedAndSeeded } from './helpers/testDb.js';
import {
  CUSTOMER_A,
  STAFF_A,
  authCookie,
  createTestOrder,
  deleteTestOrders,
} from './helpers/m6Fixtures.js';
import { getGateway } from '../src/modules/m6/index.js';

describe('M6 routes mounted in the real app (app.js)', () => {
  let pools;
  let app;
  const orderIds = [];

  beforeAll(async () => {
    process.env.PAYMENT_GATEWAY = 'fake';
    pools = createTestPools();
    await ensureMigratedAndSeeded(pools.migratorPool);
    app = createApp({ appPool: pools.appPool });
  });
  afterAll(async () => {
    await deleteTestOrders(pools.migratorPool, orderIds);
    await closeTestPools(pools);
  });

  it('mounts every M6 route behind login', async () => {
    for (const path of [
      '/api/v1/payments/00000000-0000-4000-8000-000000000000',
      '/api/v1/shipments',
      '/api/v1/returns',
      '/api/v1/reports/sales',
      '/api/v1/notifications',
    ]) {
      const res = await request(app).get(path);
      expect(res.status, path).toBe(401);
    }
  });

  it('runs a card payment end to end through the real app, including the raw-body webhook', async () => {
    const order = await createTestOrder(pools.migratorPool);
    orderIds.push(order.id);
    const started = await request(app)
      .post('/api/v1/payments')
      .set('Cookie', authCookie(CUSTOMER_A))
      .send({ orderId: order.id, method: 'gateway' })
      .expect(201);
    const { rows } = await pools.migratorPool.query(
      'SELECT provider_payment_id FROM payments WHERE id = $1',
      [started.body.data.payment.id],
    );

    const hook = getGateway().buildWebhook({
      providerPaymentId: rows[0].provider_payment_id,
      type: 'completed',
    });
    const res = await request(app)
      .post('/api/v1/payments/webhooks/fake')
      .set('Content-Type', 'application/json')
      .set(hook.headers)
      .send(hook.rawBody)
      .expect(200);
    expect(res.body.data.outcome).toBe('applied');

    const status = await pools.migratorPool.query('SELECT status FROM orders WHERE id = $1', [
      order.id,
    ]);
    expect(status.rows[0].status).toBe('confirmed');

    await request(app)
      .post('/api/v1/shipments')
      .set('Cookie', authCookie(STAFF_A))
      .send({ orderId: order.id })
      .expect(201);
    const invoice = await request(app)
      .get(`/api/v1/invoices/${order.id}`)
      .set('Cookie', authCookie(CUSTOMER_A))
      .expect(200);
    expect(invoice.headers['content-type']).toContain('application/pdf');
  });
});
