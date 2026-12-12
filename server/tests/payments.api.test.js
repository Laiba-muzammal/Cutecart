import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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
import { createPaymentsRouter } from '../src/modules/payments/payments.routes.js';
import { createFakeGateway } from '../src/modules/payments/gateways/fake.gateway.js';
import { PAYMENT_EVENTS, paymentEvents } from '../src/modules/payments/payments.events.js';

describe('M6 payments API (T6.1)', () => {
  let pools;
  let app;
  let gateway;
  const orderIds = [];

  const newOrder = async (opts) => {
    const order = await createTestOrder(pools.migratorPool, opts);
    orderIds.push(order.id);
    return order;
  };

  beforeAll(async () => {
    pools = createTestPools();
    await ensureMigratedAndSeeded(pools.migratorPool);
    gateway = createFakeGateway({ webhookSecret: 'test-secret' });
    app = createTestApp([
      ['/api/v1/payments', createPaymentsRouter({ pool: pools.appPool, gateway })],
    ]);
  });

  afterAll(async () => {
    await deleteTestOrders(pools.migratorPool, orderIds);
    await closeTestPools(pools);
  });

  it('requires login', async () => {
    await request(app).post('/api/v1/payments').send({}).expect(401);
  });

  it('only lets customers start a payment', async () => {
    const order = await newOrder();
    await request(app)
      .post('/api/v1/payments')
      .set('Cookie', authCookie(SELLER_A))
      .send({ orderId: order.id, method: 'gateway' })
      .expect(403);
  });

  it('uses the database total and rejects an amount sent by the browser', async () => {
    const order = await newOrder();
    const cheat = await request(app)
      .post('/api/v1/payments')
      .set('Cookie', authCookie(CUSTOMER_A))
      .send({ orderId: order.id, method: 'gateway', amountPkr: '1.00' })
      .expect(400);
    expect(cheat.body.error.code).toBe('VALIDATION_ERROR');

    const res = await request(app)
      .post('/api/v1/payments')
      .set('Cookie', authCookie(CUSTOMER_A))
      .send({ orderId: order.id, method: 'gateway' })
      .expect(201);
    expect(res.body.data.payment).toMatchObject({
      status: 'pending',
      amountPkr: order.total_pkr,
      currency: 'PKR',
    });
    expect(res.body.data.redirectUrl).toContain('fake-gateway.local');

    const { rows } = await pools.migratorPool.query(
      'SELECT provider_payment_id FROM payments WHERE order_id = $1',
      [order.id],
    );
    expect(rows[0].provider_payment_id).toMatch(/^fake_pay_/);
  });

  it('never creates two live payments for one order (double click)', async () => {
    const order = await newOrder();
    const send = () =>
      request(app)
        .post('/api/v1/payments')
        .set('Cookie', authCookie(CUSTOMER_A))
        .send({ orderId: order.id, method: 'gateway' });
    const [a, b] = await Promise.all([send(), send()]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(a.body.data.payment.id).toBe(b.body.data.payment.id);
    const { rows } = await pools.migratorPool.query(
      'SELECT COUNT(*)::int AS n FROM payments WHERE order_id = $1',
      [order.id],
    );
    expect(rows[0].n).toBe(1);
  });

  it("hides another customer's order and payment (404, no ID probing)", async () => {
    const order = await newOrder();
    await request(app)
      .post('/api/v1/payments')
      .set('Cookie', authCookie(CUSTOMER_B))
      .send({ orderId: order.id, method: 'gateway' })
      .expect(404);

    const created = await request(app)
      .post('/api/v1/payments')
      .set('Cookie', authCookie(CUSTOMER_A))
      .send({ orderId: order.id, method: 'gateway' })
      .expect(201);
    const paymentId = created.body.data.payment.id;

    await request(app)
      .get(`/api/v1/payments/${paymentId}`)
      .set('Cookie', authCookie(CUSTOMER_A))
      .expect(200);
    await request(app)
      .get(`/api/v1/payments/${paymentId}`)
      .set('Cookie', authCookie(CUSTOMER_B))
      .expect(404);
    await request(app)
      .get(`/api/v1/payments/${paymentId}`)
      .set('Cookie', authCookie(SELLER_A))
      .expect(200);
    await request(app)
      .get(`/api/v1/payments/${paymentId}`)
      .set('Cookie', authCookie(SELLER_B))
      .expect(404);
  });

  it('refuses to pay an order that is not waiting for payment', async () => {
    const order = await newOrder({ status: 'cancelled' });
    const res = await request(app)
      .post('/api/v1/payments')
      .set('Cookie', authCookie(CUSTOMER_A))
      .send({ orderId: order.id, method: 'gateway' })
      .expect(409);
    expect(res.body.error.code).toBe('ORDER_NOT_PAYABLE');
  });

  it('COD creates a pending payment and confirms the order', async () => {
    const order = await newOrder();
    const res = await request(app)
      .post('/api/v1/payments')
      .set('Cookie', authCookie(CUSTOMER_A))
      .send({ orderId: order.id, method: 'cod' })
      .expect(201);
    expect(res.body.data.payment).toMatchObject({
      method: 'cod',
      provider: 'cod',
      status: 'pending',
    });
    expect(res.body.data.redirectUrl).toBeNull();
    const { rows } = await pools.migratorPool.query('SELECT status FROM orders WHERE id = $1', [
      order.id,
    ]);
    expect(rows[0].status).toBe('confirmed');
  });

  it('keeps the payment pending (not failed) when the gateway times out', async () => {
    const order = await newOrder();
    const failed = vi.fn();
    paymentEvents.on(PAYMENT_EVENTS.FAILED, failed);
    gateway.failNextCreateWithTimeout();
    const res = await request(app)
      .post('/api/v1/payments')
      .set('Cookie', authCookie(CUSTOMER_A))
      .send({ orderId: order.id, method: 'gateway' })
      .expect(504);
    expect(res.body.error.code).toBe('GATEWAY_TIMEOUT');
    paymentEvents.off(PAYMENT_EVENTS.FAILED, failed);

    const { rows } = await pools.migratorPool.query(
      'SELECT status FROM payments WHERE order_id = $1',
      [order.id],
    );
    expect(rows[0].status).toBe('pending');
    expect(failed).not.toHaveBeenCalled();
    const order2 = await pools.migratorPool.query('SELECT status FROM orders WHERE id = $1', [
      order.id,
    ]);
    expect(order2.rows[0].status).toBe('pending_payment');
  });
});
