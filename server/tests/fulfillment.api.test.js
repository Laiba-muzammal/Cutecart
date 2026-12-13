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
import { createFulfillmentRouter } from '../src/modules/fulfillment/fulfillment.routes.js';
import { createFakeGateway } from '../src/modules/payments/gateways/fake.gateway.js';
import { SHIPMENT_EVENTS, shipmentEvents } from '../src/modules/fulfillment/fulfillment.events.js';
import { PAYMENT_EVENTS, paymentEvents } from '../src/modules/payments/payments.events.js';

describe('M6 fulfillment API (T6.4)', () => {
  let pools;
  let app;
  const orderIds = [];
  const newOrder = async (opts) => {
    const order = await createTestOrder(pools.migratorPool, opts);
    orderIds.push(order.id);
    return order;
  };
  const staff = () => authCookie(STAFF_A);
  const orderStatus = async (id) =>
    (await pools.migratorPool.query('SELECT status FROM orders WHERE id = $1', [id])).rows[0]
      .status;

  beforeAll(async () => {
    pools = createTestPools();
    await ensureMigratedAndSeeded(pools.migratorPool);
    app = createTestApp([
      [
        '/api/v1/payments',
        createPaymentsRouter({ pool: pools.appPool, gateway: createFakeGateway() }),
      ],
      ['/api/v1/shipments', createFulfillmentRouter({ pool: pools.appPool })],
    ]);
  });

  afterAll(async () => {
    await deleteTestOrders(pools.migratorPool, orderIds);
    await closeTestPools(pools);
  });

  it('customers cannot create shipments', async () => {
    const order = await newOrder({ status: 'confirmed' });
    await request(app)
      .post('/api/v1/shipments')
      .set('Cookie', authCookie(CUSTOMER_A))
      .send({ orderId: order.id })
      .expect(403);
  });

  it('refuses to ship an unpaid order', async () => {
    const order = await newOrder();
    const res = await request(app)
      .post('/api/v1/shipments')
      .set('Cookie', staff())
      .send({ orderId: order.id })
      .expect(409);
    expect(res.body.error.code).toBe('ORDER_NOT_SHIPPABLE');
  });

  it("another store's staff cannot see or ship this order", async () => {
    const order = await newOrder({ status: 'confirmed' });
    await request(app)
      .post('/api/v1/shipments')
      .set('Cookie', authCookie(SELLER_B))
      .send({ orderId: order.id })
      .expect(404);
  });

  it('runs the full COD journey: ship, deliver, cash collected', async () => {
    const order = await newOrder();
    await request(app)
      .post('/api/v1/payments')
      .set('Cookie', authCookie(CUSTOMER_A))
      .send({ orderId: order.id, method: 'cod' })
      .expect(201);
    expect(await orderStatus(order.id)).toBe('confirmed');

    const created = await request(app)
      .post('/api/v1/shipments')
      .set('Cookie', staff())
      .send({ orderId: order.id })
      .expect(201);
    const shipment = created.body.data;
    expect(shipment).toMatchObject({ status: 'pending', carrier: 'mock_carrier' });
    expect(shipment.trackingNumber).toMatch(/^MOCK-/);
    expect(await orderStatus(order.id)).toBe('processing');

    await request(app)
      .post('/api/v1/shipments')
      .set('Cookie', staff())
      .send({ orderId: order.id })
      .expect(409);

    const shipped = vi.fn();
    const delivered = vi.fn();
    const paid = vi.fn();
    shipmentEvents.once(SHIPMENT_EVENTS.SHIPPED, shipped);
    shipmentEvents.once(SHIPMENT_EVENTS.DELIVERED, delivered);
    paymentEvents.once(PAYMENT_EVENTS.COMPLETED, paid);

    const move = (status) =>
      request(app)
        .patch(`/api/v1/shipments/${shipment.id}/status`)
        .set('Cookie', staff())
        .send({ status });

    expect((await move('delivered')).status).toBe(409); // cannot skip packing
    expect((await move('packed')).status).toBe(200);
    expect((await move('shipped')).status).toBe(200);
    expect(await orderStatus(order.id)).toBe('shipped');
    expect((await move('in_transit')).status).toBe(200);
    const done = await move('delivered');
    expect(done.status).toBe(200);
    expect(done.body.data.deliveredAt).toBeTruthy();
    expect(await orderStatus(order.id)).toBe('delivered');

    const pay = await pools.migratorPool.query('SELECT status FROM payments WHERE order_id = $1', [
      order.id,
    ]);
    expect(pay.rows[0].status).toBe('completed');
    expect(shipped).toHaveBeenCalledOnce();
    expect(delivered).toHaveBeenCalledOnce();
    expect(paid).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: order.id, method: 'cod' }),
    );

    const history = await pools.migratorPool.query(
      'SELECT to_status FROM order_status_history WHERE order_id = $1 ORDER BY created_at',
      [order.id],
    );
    expect(history.rows.map((r) => r.to_status)).toEqual([
      'confirmed',
      'processing',
      'shipped',
      'delivered',
    ]);
  });

  it('lets the customer track their own order but not someone else', async () => {
    const order = await newOrder({ status: 'confirmed' });
    await request(app)
      .post('/api/v1/shipments')
      .set('Cookie', staff())
      .send({ orderId: order.id })
      .expect(201);
    const mine = await request(app)
      .get(`/api/v1/shipments/order/${order.id}`)
      .set('Cookie', authCookie(CUSTOMER_A))
      .expect(200);
    expect(mine.body.data.trackingUrl).toContain('mock-carrier.local');
    await request(app)
      .get(`/api/v1/shipments/order/${order.id}`)
      .set('Cookie', authCookie(CUSTOMER_B))
      .expect(404);
  });

  it('lists shipments for the staff screen with pagination', async () => {
    const res = await request(app)
      .get('/api/v1/shipments?pageSize=2')
      .set('Cookie', staff())
      .expect(200);
    expect(res.body.data.length).toBeLessThanOrEqual(2);
    expect(res.body.meta).toMatchObject({ page: 1, pageSize: 2 });
    expect(res.body.meta.total).toBeGreaterThanOrEqual(2);
  });
});
