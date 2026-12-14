import { describe, expect, it, vi } from 'vitest';
import {
  PAYMENT_STATUSES,
  PaymentStateError,
  assertTransition,
  canTransition,
  isLive,
} from '../src/modules/payments/payments.states.js';
import {
  FAKE_SIGNATURE_HEADER,
  createFakeGateway,
} from '../src/modules/payments/gateways/fake.gateway.js';
import { createGateway } from '../src/modules/payments/gateways/index.js';
import { PAYMENT_EVENTS, paymentEvents, publish } from '../src/modules/payments/payments.events.js';
import { applyGatewayResult } from '../src/modules/payments/payments.webhooks.js';

describe('M6 payment state rules (T6.1)', () => {
  it('matches the payment_status enum in the schema', () => {
    expect(PAYMENT_STATUSES).toEqual(['pending', 'authorized', 'completed', 'failed', 'refunded']);
  });

  it.each([
    ['pending', 'authorized'],
    ['pending', 'completed'],
    ['pending', 'failed'],
    ['authorized', 'completed'],
    ['authorized', 'failed'],
    ['completed', 'refunded'],
  ])('allows %s -> %s', (from, to) => {
    expect(canTransition(from, to)).toBe(true);
    expect(() => assertTransition(from, to)).not.toThrow();
  });

  it.each([
    ['failed', 'completed'],
    ['failed', 'pending'],
    ['refunded', 'completed'],
    ['completed', 'failed'],
    ['completed', 'pending'],
    ['pending', 'refunded'],
    ['pending', 'pending'],
    ['pending', 'paid'],
  ])('rejects %s -> %s', (from, to) => {
    expect(canTransition(from, to)).toBe(false);
    expect(() => assertTransition(from, to)).toThrow(PaymentStateError);
  });

  it('gives a 409 INVALID_PAYMENT_TRANSITION error code', () => {
    try {
      assertTransition('failed', 'completed');
    } catch (err) {
      expect(err.code).toBe('INVALID_PAYMENT_TRANSITION');
      expect(err.status).toBe(409);
    }
  });

  it('treats only pending, authorized and completed as a live payment', () => {
    expect(['pending', 'authorized', 'completed'].every(isLive)).toBe(true);
    expect(isLive('failed')).toBe(false);
    expect(isLive('refunded')).toBe(false);
  });
});

describe('M6 fake payment gateway (T6.1)', () => {
  it('creates a pending payment and returns a hosted page URL', async () => {
    const gateway = createFakeGateway();
    const { providerPaymentId, redirectUrl } = await gateway.createPayment({
      paymentId: 'pay-1',
      amountPkr: '2500.00',
      returnUrl: 'http://localhost:5173/orders/1',
    });
    expect(providerPaymentId).toMatch(/^fake_pay_/);
    expect(redirectUrl).toContain(providerPaymentId);
    expect(await gateway.getPaymentStatus(providerPaymentId)).toBe('pending');
  });

  it.each([2500, '2500', '25.5', '-10.00', '0.00', 'abc'])(
    'rejects invalid amount %s',
    async (amountPkr) => {
      const gateway = createFakeGateway();
      await expect(gateway.createPayment({ paymentId: 'p', amountPkr })).rejects.toMatchObject({
        code: 'INVALID_AMOUNT',
      });
    },
  );

  it('reports a timeout instead of a failure when the gateway does not answer', async () => {
    const gateway = createFakeGateway();
    gateway.failNextCreateWithTimeout();
    await expect(
      gateway.createPayment({ paymentId: 'p', amountPkr: '100.00' }),
    ).rejects.toMatchObject({
      code: 'GATEWAY_TIMEOUT',
    });

    const { providerPaymentId } = await gateway.createPayment({
      paymentId: 'p2',
      amountPkr: '100.00',
    });
    gateway.setOutcome(providerPaymentId, 'timeout');
    await expect(gateway.getPaymentStatus(providerPaymentId)).rejects.toMatchObject({
      code: 'GATEWAY_TIMEOUT',
    });
  });

  it('lets tests force success or failure', async () => {
    const gateway = createFakeGateway();
    const ok = await gateway.createPayment({ paymentId: 'a', amountPkr: '100.00' });
    const bad = await gateway.createPayment({ paymentId: 'b', amountPkr: '100.00' });
    gateway.setOutcome(ok.providerPaymentId, 'completed');
    gateway.setOutcome(bad.providerPaymentId, 'failed');
    expect(await gateway.getPaymentStatus(ok.providerPaymentId)).toBe('completed');
    expect(await gateway.getPaymentStatus(bad.providerPaymentId)).toBe('failed');
  });

  it('accepts a correctly signed webhook', async () => {
    const gateway = createFakeGateway({ webhookSecret: 'test-secret' });
    const { providerPaymentId } = await gateway.createPayment({
      paymentId: 'p',
      amountPkr: '2500.00',
    });
    const { rawBody, headers } = gateway.buildWebhook({
      providerPaymentId,
      type: 'completed',
      eventId: 'evt_1',
    });
    expect(gateway.verifyWebhook(rawBody, headers)).toMatchObject({
      eventId: 'evt_1',
      providerPaymentId,
      type: 'completed',
      amountPkr: '2500.00',
      currency: 'PKR',
    });
  });

  it('keeps refunds idempotent when retried with the same idempotencyKey', async () => {
    const gateway = createFakeGateway();
    const { providerPaymentId } = await gateway.createPayment({
      paymentId: 'p-ref',
      amountPkr: '1000.00',
    });
    gateway.setOutcome(providerPaymentId, 'completed');

    const first = await gateway.refund({
      providerPaymentId,
      amountPkr: '1000.00',
      idempotencyKey: 'refund_123',
    });
    const replay = await gateway.refund({
      providerPaymentId,
      amountPkr: '1000.00',
      idempotencyKey: 'refund_123',
    });
    expect(replay.providerRefundId).toBe(first.providerRefundId);
    await expect(
      gateway.refund({ providerPaymentId, amountPkr: '100.00' }),
    ).rejects.toMatchObject({ code: 'REFUND_TOO_LARGE' });
  });

  it('rejects a webhook signed with the wrong secret (forged)', async () => {
    const gateway = createFakeGateway({ webhookSecret: 'test-secret' });
    const { providerPaymentId } = await gateway.createPayment({
      paymentId: 'p',
      amountPkr: '2500.00',
    });
    const { rawBody, headers } = gateway.buildWebhook({
      providerPaymentId,
      type: 'completed',
      secret: 'attacker',
    });
    expect(() => gateway.verifyWebhook(rawBody, headers)).toThrow(
      expect.objectContaining({ code: 'INVALID_SIGNATURE' }),
    );
  });

  it('rejects a webhook whose body was changed after signing', async () => {
    const gateway = createFakeGateway({ webhookSecret: 'test-secret' });
    const { providerPaymentId } = await gateway.createPayment({
      paymentId: 'p',
      amountPkr: '2500.00',
    });
    const { rawBody, headers } = gateway.buildWebhook({ providerPaymentId, type: 'failed' });
    const tampered = rawBody.replace('"failed"', '"completed"');
    expect(() => gateway.verifyWebhook(tampered, headers)).toThrow(
      expect.objectContaining({ code: 'INVALID_SIGNATURE' }),
    );
  });

  it('rejects a webhook with no signature', () => {
    const gateway = createFakeGateway();
    expect(() => gateway.verifyWebhook('{"type":"completed"}', {})).toThrow(
      expect.objectContaining({ code: 'INVALID_SIGNATURE' }),
    );
    expect(FAKE_SIGNATURE_HEADER).toBe('x-fake-signature');
  });

  it('refunds only completed payments and never more than was paid', async () => {
    const gateway = createFakeGateway();
    const { providerPaymentId } = await gateway.createPayment({
      paymentId: 'p',
      amountPkr: '1000.00',
    });
    await expect(gateway.refund({ providerPaymentId, amountPkr: '100.00' })).rejects.toMatchObject({
      code: 'NOT_REFUNDABLE',
    });

    gateway.setOutcome(providerPaymentId, 'completed');
    await expect(
      gateway.refund({ providerPaymentId, amountPkr: '600.00' }),
    ).resolves.toHaveProperty('providerRefundId');
    await expect(gateway.refund({ providerPaymentId, amountPkr: '400.01' })).rejects.toMatchObject({
      code: 'REFUND_TOO_LARGE',
    });
    await expect(
      gateway.refund({ providerPaymentId, amountPkr: '400.00' }),
    ).resolves.toHaveProperty('providerRefundId');
  });

  it('is selected through PAYMENT_GATEWAY and refuses unknown gateways', () => {
    expect(createGateway('fake').name).toBe('fake');
    expect(() => createGateway('paypal')).toThrow(/Unknown PAYMENT_GATEWAY/);
  });
});

describe('M6 payment events (T6.1)', () => {
  it('publishes payment.completed with the agreed payload', () => {
    const handler = vi.fn();
    paymentEvents.once(PAYMENT_EVENTS.COMPLETED, handler);
    publish(PAYMENT_EVENTS.COMPLETED, {
      paymentId: 'p',
      orderId: 'o',
      tenantId: 't',
      storeId: 's',
      amountPkr: '2500.00',
      method: 'gateway',
    });
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'o', amountPkr: '2500.00' }),
    );
    expect(handler.mock.calls[0][0].occurredAt).toMatch(/Z$/);
  });

  it('refuses an event with missing fields or an unknown name', () => {
    expect(() => publish(PAYMENT_EVENTS.FAILED, { paymentId: 'p' })).toThrow(/missing/);
    expect(() => publish('payment.paid', {})).toThrow(/Unknown payment event/);
  });

  it('rejects webhook amount and currency mismatches before mutating payment state', async () => {
    const mockClient = {
      query: vi.fn(async (sql) => {
        if (sql.includes('FROM payments WHERE id = $1')) {
          return {
            rows: [
              {
                id: 'pay-1',
                order_id: 'ord-1',
                tenant_id: 'ten-1',
                store_id: 'sto-1',
                provider_payment_id: 'fake_pay_1',
                status: 'pending',
                amount_pkr: '1500.00',
                currency: 'PKR',
              },
            ],
          };
        }
        return { rows: [] };
      }),
      release: vi.fn(),
    };
    const mockPool = { connect: vi.fn(async () => mockClient) };
    const quiet = { error() {}, warn() {} };

    await expect(
      applyGatewayResult(
        mockPool,
        createFakeGateway(),
        {
          paymentId: 'pay-1',
          tenantId: 'ten-1',
          storeId: 'sto-1',
          providerPaymentId: 'fake_pay_1',
          type: 'completed',
          amountPkr: '999.00',
          currency: 'PKR',
        },
        quiet,
      ),
    ).rejects.toMatchObject({ code: 'AMOUNT_MISMATCH', status: 400 });

    await expect(
      applyGatewayResult(
        mockPool,
        createFakeGateway(),
        {
          paymentId: 'pay-1',
          tenantId: 'ten-1',
          storeId: 'sto-1',
          providerPaymentId: 'fake_pay_1',
          type: 'completed',
          amountPkr: '1500.00',
          currency: 'USD',
        },
        quiet,
      ),
    ).rejects.toMatchObject({ code: 'CURRENCY_MISMATCH', status: 400 });
  });
});
