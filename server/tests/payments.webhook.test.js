import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestPools, closeTestPools, ensureMigratedAndSeeded } from './helpers/testDb.js';
import {
  CUSTOMER_A,
  authCookie,
  createTestApp,
  createTestOrder,
  deleteTestOrders,
} from './helpers/m6Fixtures.js';
import { createPaymentsRouter } from '../src/modules/payments/payments.routes.js';
import { createPaymentWebhookRouter } from '../src/modules/payments/payments.webhook.routes.js';
import { reconcilePendingPayments } from '../src/modules/payments/payments.webhooks.js';
import { createFakeGateway } from '../src/modules/payments/gateways/fake.gateway.js';
import { PAYMENT_EVENTS, paymentEvents } from '../src/modules/payments/payments.events.js';

const quiet = { error() {}, warn() {} };

describe('M6 payment webhook and edge cases (T6.2 + T6.3)', () => {
  let pools;
  let app;
  let gateway;
  const orderIds = [];

  const q = async (sql, params) => (await pools.migratorPool.query(sql, params)).rows;
  const paymentRow = async (id) => (await q('SELECT * FROM payments WHERE id = $1', [id]))[0];
  const orderStatus = async (id) =>
    (await q('SELECT status FROM orders WHERE id = $1', [id]))[0].status;

  /** Order + gateway payment started through the real API. */
  async function startPayment(orderOpts) {
    const order = await createTestOrder(pools.migratorPool, orderOpts);
    orderIds.push(order.id);
    const res = await request(app)
      .post('/api/v1/payments')
      .set('Cookie', authCookie(CUSTOMER_A))
      .send({ orderId: order.id, method: 'gateway' })
      .expect(201);
    return { order, payment: await paymentRow(res.body.data.payment.id) };
  }

  const sendWebhook = ({ rawBody, headers }, provider = 'fake') =>
    request(app)
      .post(`/api/v1/payments/webhooks/${provider}`)
      .set('Content-Type', 'application/json')
      .set(headers)
      .send(rawBody);

  beforeAll(async () => {
    pools = createTestPools();
    await ensureMigratedAndSeeded(pools.migratorPool);
    gateway = createFakeGateway({ webhookSecret: 'test-secret' });
    app = createTestApp(
      [['/api/v1/payments', createPaymentsRouter({ pool: pools.appPool, gateway })]],
      {
        rawMounts: [
          [
            '/api/v1/payments/webhooks',
            createPaymentWebhookRouter({ pool: pools.appPool, gateway, logger: quiet }),
          ],
        ],
      },
    );
  });

  afterAll(async () => {
    await deleteTestOrders(pools.migratorPool, orderIds);
    await closeTestPools(pools);
  });

  it('rejects a forged webhook and changes nothing', async () => {
    const { payment } = await startPayment();
    const forged = gateway.buildWebhook({
      providerPaymentId: payment.provider_payment_id,
      type: 'completed',
      secret: 'attacker',
    });
    const res = await sendWebhook(forged).expect(400);
    expect(res.body.error.code).toBe('INVALID_SIGNATURE');
    expect((await paymentRow(payment.id)).status).toBe('pending');
  });

  it('completes the payment, confirms the order, and processes a repeated event only once', async () => {
    const { order, payment } = await startPayment();
    const paid = vi.fn();
    paymentEvents.on(PAYMENT_EVENTS.COMPLETED, paid);
    const hook = gateway.buildWebhook({
      providerPaymentId: payment.provider_payment_id,
      type: 'completed',
      eventId: `evt_${crypto.randomUUID()}`,
    });

    const first = await sendWebhook(hook).expect(200);
    expect(first.body.data.outcome).toBe('applied');
    const again = await sendWebhook(hook).expect(200);
    expect(again.body.data.outcome).toBe('duplicate');
    paymentEvents.off(PAYMENT_EVENTS.COMPLETED, paid);

    const row = await paymentRow(payment.id);
    expect(row.status).toBe('completed');
    expect(row.verified_at).not.toBeNull();
    expect(await orderStatus(order.id)).toBe('confirmed');
    expect(paid).toHaveBeenCalledTimes(1);
    const history = await q(
      `SELECT 1 FROM order_status_history WHERE order_id = $1 AND to_status = 'confirmed'`,
      [order.id],
    );
    expect(history).toHaveLength(1);
  });

  it('ignores an old event that arrives after a newer one', async () => {
    const { payment } = await startPayment();
    await sendWebhook(
      gateway.buildWebhook({ providerPaymentId: payment.provider_payment_id, type: 'completed' }),
    ).expect(200);
    const late = await sendWebhook(
      gateway.buildWebhook({ providerPaymentId: payment.provider_payment_id, type: 'authorized' }),
    ).expect(200);
    expect(late.body.data.outcome).toBe('ignored_out_of_order');
    expect((await paymentRow(payment.id)).status).toBe('completed');
  });

  it('failed payment: order stays unpaid and the customer can try again', async () => {
    const { order, payment } = await startPayment();
    const failed = vi.fn();
    paymentEvents.once(PAYMENT_EVENTS.FAILED, failed);
    await sendWebhook(
      gateway.buildWebhook({
        providerPaymentId: payment.provider_payment_id,
        type: 'failed',
        reason: 'Card declined',
      }),
    ).expect(200);
    const row = await paymentRow(payment.id);
    expect(row).toMatchObject({ status: 'failed', failure_reason: 'Card declined' });
    expect(await orderStatus(order.id)).toBe('pending_payment');
    expect(failed).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: order.id, reason: 'Card declined' }),
    );

    const retry = await request(app)
      .post('/api/v1/payments')
      .set('Cookie', authCookie(CUSTOMER_A))
      .send({ orderId: order.id, method: 'gateway' })
      .expect(201);
    expect(retry.body.data.payment.id).not.toBe(payment.id);
  });

  it('rejects a webhook whose amount does not match the order', async () => {
    const { payment } = await startPayment();
    const res = await sendWebhook(
      gateway.buildWebhook({
        providerPaymentId: payment.provider_payment_id,
        type: 'completed',
        amountPkr: '1.00',
      }),
    ).expect(400);
    expect(res.body.error.code).toBe('AMOUNT_MISMATCH');
    expect((await paymentRow(payment.id)).status).toBe('pending');
  });

  it('late payment after the order was cancelled is refunded automatically', async () => {
    const { order, payment } = await startPayment();
    await pools.migratorPool.query(`UPDATE orders SET status = 'cancelled' WHERE id = $1`, [
      order.id,
    ]);
    const refunded = vi.fn();
    paymentEvents.once(PAYMENT_EVENTS.REFUND_COMPLETED, refunded);
    const res = await sendWebhook(
      gateway.buildWebhook({ providerPaymentId: payment.provider_payment_id, type: 'completed' }),
    ).expect(200);
    expect(res.body.data.outcome).toBe('auto_refunded');
    expect((await paymentRow(payment.id)).status).toBe('refunded');
    expect(await orderStatus(order.id)).toBe('cancelled');
    const [refund] = await q('SELECT * FROM refunds WHERE payment_id = $1', [payment.id]);
    expect(refund).toMatchObject({ status: 'completed', amount_pkr: payment.amount_pkr });
    expect(refund.reason).toMatch(/after the order was cancelled/);
    expect(refunded).toHaveBeenCalledOnce();
  });

  it('money captured after we marked the payment failed is refunded, never a paid order', async () => {
    const { order, payment } = await startPayment();
    await sendWebhook(
      gateway.buildWebhook({ providerPaymentId: payment.provider_payment_id, type: 'failed' }),
    ).expect(200);
    const res = await sendWebhook(
      gateway.buildWebhook({ providerPaymentId: payment.provider_payment_id, type: 'completed' }),
    ).expect(200);
    expect(res.body.data.outcome).toBe('auto_refunded');
    expect((await paymentRow(payment.id)).status).toBe('failed');
    expect(await orderStatus(order.id)).toBe('pending_payment');
    const [refund] = await q('SELECT status, reason FROM refunds WHERE payment_id = $1', [
      payment.id,
    ]);
    expect(refund.status).toBe('completed');
  });

  it('a duplicate payment for an already paid order is refunded automatically', async () => {
    const { order, payment } = await startPayment();
    await sendWebhook(
      gateway.buildWebhook({ providerPaymentId: payment.provider_payment_id, type: 'completed' }),
    ).expect(200);

    // A second charge for the same order (for example the customer paid again in another tab).
    const second = await gateway.createPayment({
      paymentId: 'second',
      amountPkr: payment.amount_pkr,
    });
    const [dup] = await q(
      `INSERT INTO payments (tenant_id, store_id, order_id, provider, method, status, amount_pkr, provider_payment_id)
       VALUES ($1, $2, $3, 'fake', 'gateway', 'pending', $4, $5) RETURNING *`,
      [payment.tenant_id, payment.store_id, order.id, payment.amount_pkr, second.providerPaymentId],
    );
    const hook = gateway.buildWebhook({
      providerPaymentId: second.providerPaymentId,
      type: 'completed',
      metadata: { paymentId: dup.id, tenantId: dup.tenant_id, storeId: dup.store_id },
    });
    const res = await sendWebhook(hook).expect(200);
    expect(res.body.data.outcome).toBe('auto_refunded');
    expect((await paymentRow(payment.id)).status).toBe('completed'); // the first payment stays
    const [refund] = await q('SELECT status, reason FROM refunds WHERE payment_id = $1', [dup.id]);
    expect(refund.status).toBe('completed');
  });

  it('rejects an unknown provider and webhooks without signed metadata', async () => {
    const { payment } = await startPayment();
    await sendWebhook(
      gateway.buildWebhook({ providerPaymentId: payment.provider_payment_id, type: 'completed' }),
      'paypal',
    ).expect(404);
    const noMeta = gateway.buildWebhook({
      providerPaymentId: payment.provider_payment_id,
      type: 'completed',
      metadata: {},
    });
    expect((await sendWebhook(noMeta).expect(400)).body.error.code).toBe('INVALID_WEBHOOK');
  });

  it('reconciliation finds missed webhooks, abandons never-created payments, and survives timeouts', async () => {
    const missed = await startPayment();
    const neverCreated = await startPayment();
    const slow = await startPayment();
    await q(
      `UPDATE payments SET created_at = NOW() - INTERVAL '2 hours' WHERE id = ANY($1::uuid[])`,
      [[missed.payment.id, neverCreated.payment.id, slow.payment.id]],
    );
    await q(`UPDATE payments SET provider_payment_id = NULL WHERE id = $1`, [
      neverCreated.payment.id,
    ]);
    gateway.setOutcome(missed.payment.provider_payment_id, 'completed');
    gateway.setOutcome(slow.payment.provider_payment_id, 'timeout');

    const summary = await reconcilePendingPayments(pools.appPool, gateway, { logger: quiet });
    expect(summary.updated).toBeGreaterThanOrEqual(1);
    expect(summary.abandoned).toBeGreaterThanOrEqual(1);
    expect(summary.errors).toBeGreaterThanOrEqual(1);

    expect((await paymentRow(missed.payment.id)).status).toBe('completed');
    expect(await orderStatus(missed.order.id)).toBe('confirmed');
    expect((await paymentRow(neverCreated.payment.id)).status).toBe('failed');
    expect((await paymentRow(slow.payment.id)).status).toBe('pending'); // timeout is not failure
  });
});
