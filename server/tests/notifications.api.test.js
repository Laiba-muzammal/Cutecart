import { EventEmitter } from 'node:events';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestPools, closeTestPools, ensureMigratedAndSeeded } from './helpers/testDb.js';
import {
  CUSTOMER_A,
  CUSTOMER_B,
  SELLER_A,
  STAFF_A,
  STORE_A,
  authCookie,
  createTestApp,
  createTestOrder,
  deleteTestOrders,
} from './helpers/m6Fixtures.js';
import { createPaymentsRouter } from '../src/modules/payments/payments.routes.js';
import { createFulfillmentRouter } from '../src/modules/fulfillment/fulfillment.routes.js';
import { createNotificationsRouter } from '../src/modules/notifications/notifications.routes.js';
import { registerNotificationListeners } from '../src/modules/notifications/notifications.listeners.js';
import {
  deliverPendingEmails,
  notify,
  MAX_EMAIL_ATTEMPTS,
} from '../src/modules/notifications/notifications.service.js';
import { renderTemplate } from '../src/modules/notifications/templates.js';
import { createMailpitMailer } from '../src/modules/notifications/mailer.js';
import { createFakeGateway } from '../src/modules/payments/gateways/fake.gateway.js';

/** Mailer that records sends and can be told to fail. */
function createTestMailer() {
  const sent = [];
  let failuresLeft = 0;
  return {
    name: 'test',
    sent,
    failNext(n) {
      failuresLeft = n;
    },
    async send(message) {
      if (failuresLeft > 0) {
        failuresLeft -= 1;
        throw new Error('SMTP down');
      }
      sent.push(message);
    },
  };
}

describe('M6 notifications (T7.1)', () => {
  let pools;
  let app;
  let mailer;
  let listeners;
  const inventoryEvents = new EventEmitter();
  const orderIds = [];
  const STOCK_MARKER = '99999999-0000-4000-8000-00000000e601';

  beforeAll(async () => {
    pools = createTestPools();
    await ensureMigratedAndSeeded(pools.migratorPool);
    mailer = createTestMailer();
    listeners = registerNotificationListeners({
      pool: pools.appPool,
      mailer,
      inventoryEvents,
      logger: { error() {}, warn() {} },
    });
    app = createTestApp([
      [
        '/api/v1/payments',
        createPaymentsRouter({ pool: pools.appPool, gateway: createFakeGateway() }),
      ],
      ['/api/v1/shipments', createFulfillmentRouter({ pool: pools.appPool })],
      ['/api/v1/notifications', createNotificationsRouter({ pool: pools.appPool })],
    ]);
  });

  afterAll(async () => {
    listeners.stop();
    await deleteTestOrders(pools.migratorPool, orderIds);
    await pools.migratorPool.query(`DELETE FROM notifications WHERE payload->>'variantId' = $1`, [
      STOCK_MARKER,
    ]);
    await closeTestPools(pools);
  });

  it('escapes HTML in templates (no script injection in emails)', () => {
    const out = renderTemplate('payment_completed', {
      orderNumber: '<script>alert(1)</script>',
      amountPkr: '10.00',
    });
    expect(out.html).not.toContain('<script>');
    expect(out.html).toContain('&lt;script&gt;');
  });

  it('sends email and in-app messages through the whole COD journey', async () => {
    const order = await createTestOrder(pools.migratorPool);
    orderIds.push(order.id);
    await request(app)
      .post('/api/v1/payments')
      .set('Cookie', authCookie(CUSTOMER_A))
      .send({ orderId: order.id, method: 'cod' })
      .expect(201);
    const shipment = (
      await request(app)
        .post('/api/v1/shipments')
        .set('Cookie', authCookie(STAFF_A))
        .send({ orderId: order.id })
        .expect(201)
    ).body.data;
    for (const status of ['packed', 'shipped', 'delivered']) {
      await request(app)
        .patch(`/api/v1/shipments/${shipment.id}/status`)
        .set('Cookie', authCookie(STAFF_A))
        .send({ status })
        .expect(200);
    }
    await listeners.drain();

    const mine = mailer.sent.filter((m) => m.subject.includes(order.order_number));
    expect(mine.map((m) => m.subject).sort()).toEqual(
      [
        `Order ${order.order_number} is on its way`,
        `Order ${order.order_number} was delivered`,
        `Payment received for order ${order.order_number}`,
      ].sort(),
    );
    expect(mine.every((m) => m.to === CUSTOMER_A.email)).toBe(true);
    expect(mine.find((m) => m.subject.includes('on its way')).text).toContain(
      shipment.trackingNumber,
    );

    const inbox = await request(app)
      .get('/api/v1/notifications')
      .set('Cookie', authCookie(CUSTOMER_A))
      .expect(200);
    const forOrder = inbox.body.data.filter((n) => n.data.orderId === order.id);
    expect(forOrder).toHaveLength(3);
    expect(inbox.body.meta.unread).toBeGreaterThanOrEqual(3);
  });

  it('users only see and mark their own in-app messages', async () => {
    const order = await createTestOrder(pools.migratorPool);
    orderIds.push(order.id);
    await notify(pools.appPool, mailer, {
      userId: CUSTOMER_A.id,
      ...STORE_A,
      template: 'payment_failed',
      payload: { orderId: order.id, orderNumber: order.order_number },
    });
    const inbox = await request(app)
      .get('/api/v1/notifications?unreadOnly=true')
      .set('Cookie', authCookie(CUSTOMER_A))
      .expect(200);
    const note = inbox.body.data.find((n) => n.data.orderId === order.id);
    expect(note.read).toBe(false);

    const other = await request(app)
      .get('/api/v1/notifications')
      .set('Cookie', authCookie(CUSTOMER_B))
      .expect(200);
    expect(other.body.data.some((n) => n.id === note.id)).toBe(false);
    await request(app)
      .patch(`/api/v1/notifications/${note.id}/read`)
      .set('Cookie', authCookie(CUSTOMER_B))
      .expect(404);

    await request(app)
      .patch(`/api/v1/notifications/${note.id}/read`)
      .set('Cookie', authCookie(CUSTOMER_A))
      .expect(200);
    const after = await request(app)
      .get('/api/v1/notifications?unreadOnly=true')
      .set('Cookie', authCookie(CUSTOMER_A))
      .expect(200);
    expect(after.body.data.some((n) => n.id === note.id)).toBe(false);
  });

  it('retries a failed email later and gives up after the limit', async () => {
    const order = await createTestOrder(pools.migratorPool);
    orderIds.push(order.id);
    const base = { userId: CUSTOMER_A.id, ...STORE_A, template: 'payment_failed' };

    mailer.failNext(1);
    const [, emailRow] = await notify(pools.appPool, mailer, {
      ...base,
      payload: { orderId: order.id, orderNumber: 'RETRY-1' },
    });
    let row = (
      await pools.migratorPool.query('SELECT * FROM notifications WHERE id = $1', [emailRow.id])
    ).rows[0];
    expect(row).toMatchObject({ status: 'pending', attempts: 1, last_error: 'SMTP down' });

    await deliverPendingEmails(pools.appPool, mailer);
    row = (
      await pools.migratorPool.query('SELECT * FROM notifications WHERE id = $1', [emailRow.id])
    ).rows[0];
    expect(row).toMatchObject({ status: 'sent', attempts: 2, last_error: null });

    mailer.failNext(MAX_EMAIL_ATTEMPTS + 5);
    const [, doomed] = await notify(pools.appPool, mailer, {
      ...base,
      payload: { orderId: order.id, orderNumber: 'RETRY-2' },
    });
    for (let i = 0; i < MAX_EMAIL_ATTEMPTS; i += 1)
      await deliverPendingEmails(pools.appPool, mailer);
    row = (await pools.migratorPool.query('SELECT * FROM notifications WHERE id = $1', [doomed.id]))
      .rows[0];
    expect(row).toMatchObject({ status: 'failed', attempts: MAX_EMAIL_ATTEMPTS });
    mailer.failNext(0);
  });

  it("tells the store's seller and staff about low stock (M4's stock.low)", async () => {
    const before = mailer.sent.length;
    inventoryEvents.emit('stock.low', {
      ...STORE_A,
      variantId: STOCK_MARKER,
      sku: 'PP-TEST-SKU',
      available: 2,
      threshold: 5,
    });
    await listeners.drain();
    const lowMails = mailer.sent
      .slice(before)
      .filter((m) => m.subject === 'Low stock: PP-TEST-SKU');
    expect(lowMails.map((m) => m.to).sort()).toEqual([SELLER_A.email, STAFF_A.email].sort());
  });

  it("understands M4's real stock.low payload and adds the product name from the database", async () => {
    const { rows } = await pools.migratorPool.query(
      `SELECT v.id, v.sku, p.name FROM variants v JOIN products p ON p.id = v.product_id
        WHERE v.store_id = $1 ORDER BY v.sku LIMIT 1`,
      [STORE_A.storeId],
    );
    const variant = rows[0];
    const before = mailer.sent.length;
    // Exactly the fields M4's inventory.service.js emits.
    inventoryEvents.emit('stock.low', {
      ...STORE_A,
      variantId: variant.id,
      availableStock: 3,
      lowStockThreshold: 5,
    });
    await listeners.drain();
    const mail = mailer.sent.slice(before).find((m) => m.subject === `Low stock: ${variant.sku}`);
    expect(mail.text).toContain(`${variant.name} has 3 left (alert level 5)`);
    await pools.migratorPool.query(`DELETE FROM notifications WHERE payload->>'variantId' = $1`, [
      variant.id,
    ]);
  });

  it('Mailpit sender uses the HTTP send API', async () => {
    const calls = [];
    const mailpit = createMailpitMailer({
      baseUrl: 'http://mailpit:8025/',
      fetchImpl: async (url, init) => {
        calls.push({ url, body: JSON.parse(init.body) });
        return { ok: true };
      },
    });
    await mailpit.send({ to: 'a@b.pk', subject: 'Hi', text: 't', html: '<p>t</p>' });
    expect(calls[0].url).toBe('http://mailpit:8025/api/v1/send');
    expect(calls[0].body).toMatchObject({ To: [{ Email: 'a@b.pk' }], Subject: 'Hi' });
  });
});
