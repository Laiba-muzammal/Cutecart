import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestPools, closeTestPools, ensureMigratedAndSeeded } from './helpers/testDb.js';
import {
  CUSTOMER_A,
  CUSTOMER_B,
  SELLER_B,
  STAFF_A,
  authCookie,
  createTestApp,
  createTestOrder,
  deleteTestOrders,
} from './helpers/m6Fixtures.js';
import { createPaymentsRouter } from '../src/modules/payments/payments.routes.js';
import { createReturnsRouter } from '../src/modules/returns/returns.routes.js';
import { createFakeGateway } from '../src/modules/payments/gateways/fake.gateway.js';
import { PAYMENT_EVENTS, paymentEvents } from '../src/modules/payments/payments.events.js';

describe('M6 returns and refunds API (T6.5)', () => {
  let pools;
  let app;
  let gateway;
  const orderIds = [];

  /** A delivered order paid by `method`, as if the full journey already happened. */
  async function deliveredPaidOrder(method = 'gateway') {
    const order = await createTestOrder(pools.migratorPool);
    orderIds.push(order.id);
    const res = await request(app)
      .post('/api/v1/payments')
      .set('Cookie', authCookie(CUSTOMER_A))
      .send({ orderId: order.id, method })
      .expect(201);
    const pay = (
      await pools.migratorPool.query('SELECT * FROM payments WHERE id = $1', [
        res.body.data.payment.id,
      ])
    ).rows[0];
    if (method === 'gateway') gateway.setOutcome(pay.provider_payment_id, 'completed');
    await pools.migratorPool.query(`UPDATE payments SET status = 'completed' WHERE id = $1`, [
      pay.id,
    ]);
    await pools.migratorPool.query(`UPDATE orders SET status = 'delivered' WHERE id = $1`, [
      order.id,
    ]);
    return { order, payment: pay };
  }

  const askReturn = (orderId, extra = {}, user = CUSTOMER_A) =>
    request(app)
      .post('/api/v1/returns')
      .set('Cookie', authCookie(user))
      .send({ orderId, reason: 'Wrong colour', ...extra });
  const approve = (id, user = STAFF_A) =>
    request(app).post(`/api/v1/returns/${id}/approve`).set('Cookie', authCookie(user));
  const row = async (table, id) =>
    (await pools.migratorPool.query(`SELECT * FROM ${table} WHERE id = $1`, [id])).rows[0];

  beforeAll(async () => {
    pools = createTestPools();
    await ensureMigratedAndSeeded(pools.migratorPool);
    gateway = createFakeGateway();
    app = createTestApp([
      ['/api/v1/payments', createPaymentsRouter({ pool: pools.appPool, gateway })],
      ['/api/v1/returns', createReturnsRouter({ pool: pools.appPool, gateway })],
    ]);
  });

  afterAll(async () => {
    await deleteTestOrders(pools.migratorPool, orderIds);
    await closeTestPools(pools);
  });

  it('only allows returns for delivered orders', async () => {
    const order = await createTestOrder(pools.migratorPool, { status: 'shipped' });
    orderIds.push(order.id);
    const res = await askReturn(order.id).expect(409);
    expect(res.body.error.code).toBe('ORDER_NOT_RETURNABLE');
  });

  it("a customer cannot return someone else's order", async () => {
    const { order } = await deliveredPaidOrder();
    await askReturn(order.id, {}, CUSTOMER_B).expect(404);
  });

  it('full gateway refund: payment refunded, order returned, event sent', async () => {
    const { order, payment } = await deliveredPaidOrder('gateway');
    const asked = await askReturn(order.id).expect(201);
    expect(asked.body.data).toMatchObject({ status: 'requested', amountPkr: order.total_pkr });

    const done = vi.fn();
    paymentEvents.once(PAYMENT_EVENTS.REFUND_COMPLETED, done);
    const res = await approve(asked.body.data.id).expect(200);
    expect(res.body.data.status).toBe('completed');

    expect((await row('payments', payment.id)).status).toBe('refunded');
    expect((await row('orders', order.id)).status).toBe('returned');
    expect((await row('refunds', asked.body.data.id)).provider_refund_id).toMatch(/^fake_ref_/);
    expect(done).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: order.id, amountPkr: order.total_pkr }),
    );

    await approve(asked.body.data.id).expect(409); // cannot approve twice
  });

  it('partial refunds never add up to more than was paid', async () => {
    const { order, payment } = await deliveredPaidOrder('gateway');
    const first = await askReturn(order.id, { amountPkr: '100.00' }).expect(201);
    await approve(first.body.data.id).expect(200);
    expect((await row('payments', payment.id)).status).toBe('completed'); // still partly paid
    expect((await row('orders', order.id)).status).toBe('delivered');

    const tooMuch = await askReturn(order.id, { amountPkr: order.total_pkr }).expect(409);
    expect(tooMuch.body.error.code).toBe('REFUND_TOO_LARGE');

    const rest = await askReturn(order.id).expect(201); // default = what is left
    expect(rest.body.data.amountPkr).toBe((Number(order.total_pkr) - 100).toFixed(2));
    await approve(rest.body.data.id).expect(200);
    expect((await row('payments', payment.id)).status).toBe('refunded');
  });

  it('two quick requests cannot both take the full amount', async () => {
    const { order } = await deliveredPaidOrder('gateway');
    const [a, b] = await Promise.all([askReturn(order.id), askReturn(order.id)]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
  });

  it('COD refunds are recorded without calling the gateway', async () => {
    const spy = vi.spyOn(gateway, 'refund');
    const { order, payment } = await deliveredPaidOrder('cod');
    const asked = await askReturn(order.id).expect(201);
    await approve(asked.body.data.id).expect(200);
    expect(spy).not.toHaveBeenCalled();
    expect((await row('payments', payment.id)).status).toBe('refunded');
    spy.mockRestore();
  });

  it('marks the refund failed if the gateway refuses, and leaves the payment paid', async () => {
    const { order, payment } = await deliveredPaidOrder('gateway');
    const asked = await askReturn(order.id).expect(201);
    const spy = vi.spyOn(gateway, 'refund').mockRejectedValueOnce(new Error('bank offline'));
    const res = await approve(asked.body.data.id).expect(502);
    expect(res.body.error.code).toBe('REFUND_FAILED');
    expect((await row('refunds', asked.body.data.id)).status).toBe('failed');
    expect((await row('payments', payment.id)).status).toBe('completed');
    spy.mockRestore();
  });

  it('staff can reject; other stores and customers cannot decide', async () => {
    const { order } = await deliveredPaidOrder('gateway');
    const asked = await askReturn(order.id).expect(201);
    await approve(asked.body.data.id, CUSTOMER_A).expect(403);
    await approve(asked.body.data.id, SELLER_B).expect(409); // invisible to another store
    const res = await request(app)
      .post(`/api/v1/returns/${asked.body.data.id}/reject`)
      .set('Cookie', authCookie(STAFF_A))
      .expect(200);
    expect(res.body.data.status).toBe('rejected');
  });

  it('customers list only their own return requests', async () => {
    const mine = await request(app)
      .get('/api/v1/returns')
      .set('Cookie', authCookie(CUSTOMER_A))
      .expect(200);
    expect(mine.body.meta.total).toBeGreaterThan(0);
    const theirs = await request(app)
      .get('/api/v1/returns')
      .set('Cookie', authCookie(CUSTOMER_B))
      .expect(200);
    expect(theirs.body.data.every((r) => !mine.body.data.some((m) => m.id === r.id))).toBe(true);
  });
});
