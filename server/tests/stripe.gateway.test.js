import crypto from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createGateway } from '../src/modules/payments/gateways/index.js';
import { createStripeGateway } from '../src/modules/payments/gateways/stripe.gateway.js';

function signStripeWebhook(rawBody, secret, timestamp = Math.floor(Date.now() / 1000)) {
  const sig = crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  return `t=${timestamp},v1=${sig}`;
}

describe('M6 Stripe Test Mode gateway adapter (T6.1/T6.2)', () => {
  it('registers stripe in createGateway()', () => {
    const gw = createGateway('stripe');
    expect(gw.name).toBe('stripe');
  });

  it('creates a Stripe Checkout Session in PKR paisa with metadata and idempotency key', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        id: 'cs_test_123',
        url: 'https://checkout.stripe.com/c/pay/cs_test_123',
      }),
    }));

    const gw = createStripeGateway({
      secretKey: 'sk_test_dummy',
      webhookSecret: 'whsec_dummy',
      fetchImpl,
    });

    const res = await gw.createPayment({
      paymentId: 'pay-uuid-1',
      amountPkr: '2500.00',
      returnUrl: 'http://localhost:5173/orders/ord-1/confirmation',
      metadata: { paymentId: 'pay-uuid-1', tenantId: 't1', storeId: 's1' },
    });

    expect(res).toEqual({
      providerPaymentId: 'cs_test_123',
      redirectUrl: 'https://checkout.stripe.com/c/pay/cs_test_123',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.stripe.com/v1/checkout/sessions');
    expect(init.headers['Idempotency-Key']).toBe('create_pay-uuid-1');
    expect(init.body).toContain('line_items%5B0%5D%5Bprice_data%5D%5Bcurrency%5D=pkr');
    expect(init.body).toContain('line_items%5B0%5D%5Bprice_data%5D%5Bunit_amount%5D=250000');
  });

  it('maps network errors to 504 GATEWAY_TIMEOUT so payment stays pending', async () => {
    const gw = createStripeGateway({
      secretKey: 'sk_test_dummy',
      webhookSecret: 'whsec_dummy',
      fetchImpl: async () => {
        throw new Error('network timeout');
      },
    });

    await expect(
      gw.createPayment({ paymentId: 'pay-1', amountPkr: '100.00' }),
    ).rejects.toMatchObject({ code: 'GATEWAY_TIMEOUT', status: 504 });
  });

  it('verifies valid Stripe-Signature webhooks and rejects forged or stale ones', () => {
    const secret = 'whsec_test_secret_123';
    const gw = createStripeGateway({ secretKey: 'sk_test_dummy', webhookSecret: secret });

    const payload = JSON.stringify({
      id: 'evt_test_1',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_123',
          payment_status: 'paid',
          amount_total: 250000,
          currency: 'pkr',
          metadata: { paymentId: 'pay-1', tenantId: 't1', storeId: 's1' },
        },
      },
    });

    const verified = gw.verifyWebhook(payload, {
      'stripe-signature': signStripeWebhook(payload, secret),
    });
    expect(verified).toEqual({
      eventId: 'evt_test_1',
      providerPaymentId: 'cs_test_123',
      type: 'completed',
      amountPkr: '2500.00',
      currency: 'PKR',
      reason: null,
      metadata: { paymentId: 'pay-1', tenantId: 't1', storeId: 's1' },
    });

    expect(() =>
      gw.verifyWebhook(payload, { 'stripe-signature': signStripeWebhook(payload, 'wrong_secret') }),
    ).toThrow(/signature is invalid/i);

    const oldTs = Math.floor(Date.now() / 1000) - 600;
    expect(() =>
      gw.verifyWebhook(payload, { 'stripe-signature': signStripeWebhook(payload, secret, oldTs) }),
    ).toThrow(/too old/i);

    const ignoredBody = JSON.stringify({ id: 'evt_2', type: 'payment_intent.created', data: { object: {} } });
    expect(
      gw.verifyWebhook(ignoredBody, { 'stripe-signature': signStripeWebhook(ignoredBody, secret) }),
    ).toMatchObject({ ignored: true, eventType: 'payment_intent.created' });
  });

  it('checks status and issues idempotent refunds via PaymentIntent', async () => {
    const fetchImpl = vi.fn(async (url) => {
      if (url.endsWith('/checkout/sessions/cs_test_123')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: 'cs_test_123',
            status: 'complete',
            payment_status: 'paid',
            payment_intent: 'pi_test_999',
          }),
        };
      }
      if (url.endsWith('/refunds')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 're_test_555' }),
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const gw = createStripeGateway({
      secretKey: 'sk_test_dummy',
      webhookSecret: 'whsec_dummy',
      fetchImpl,
    });

    expect(await gw.getPaymentStatus('cs_test_123')).toBe('completed');
    const refunded = await gw.refund({
      providerPaymentId: 'cs_test_123',
      amountPkr: '1500.00',
      idempotencyKey: 'refund_abc',
    });
    expect(refunded).toEqual({ providerRefundId: 're_test_555' });
    const [, refundInit] = fetchImpl.mock.calls[2];
    expect(refundInit.headers['Idempotency-Key']).toBe('refund_abc');
    expect(refundInit.body).toContain('payment_intent=pi_test_999');
    expect(refundInit.body).toContain('amount=150000');
  });
});
