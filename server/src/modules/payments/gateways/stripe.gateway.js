/**
 * Stripe Checkout Test/Live Gateway Adapter (T6.1).
 *
 * Uses Node's built-in `fetch` and `crypto` against Stripe's REST API so no extra
 * dependency is needed and raw cardholder data never touches CuteCart servers.
 *
 * Required env when PAYMENT_GATEWAY=stripe:
 *   STRIPE_SECRET_KEY=sk_test_...
 *   STRIPE_WEBHOOK_SECRET=whsec_... (falls back to PAYMENT_WEBHOOK_SECRET)
 */
import crypto from 'node:crypto';
import { GatewayError } from './fake.gateway.js';

const MONEY_PATTERN = /^\d{1,10}\.\d{2}$/;
const DEFAULT_API_BASE = 'https://api.stripe.com/v1';
const DEFAULT_TOLERANCE_SECONDS = 300;

function toPaisa(amountPkr) {
  if (typeof amountPkr !== 'string' || !MONEY_PATTERN.test(amountPkr) || Number(amountPkr) <= 0) {
    throw new GatewayError(
      'INVALID_AMOUNT',
      'Amount must be a positive PKR decimal string like "2500.00"',
      400,
    );
  }
  return Math.round(Number(amountPkr) * 100);
}

function parseStripeSignature(headerValue) {
  if (!headerValue || typeof headerValue !== 'string') return null;
  const parts = headerValue.split(',').map((p) => p.trim());
  let timestamp = null;
  const signatures = [];
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx);
    const val = part.slice(idx + 1);
    if (key === 't') timestamp = Number(val);
    if (key === 'v1' && val) signatures.push(val);
  }
  if (!Number.isFinite(timestamp) || signatures.length === 0) return null;
  return { timestamp, signatures };
}

function safeEqualHex(a, b) {
  const left = Buffer.from(String(a), 'utf8');
  const right = Buffer.from(String(b), 'utf8');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function createStripeGateway({
  secretKey = process.env.STRIPE_SECRET_KEY,
  webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || process.env.PAYMENT_WEBHOOK_SECRET,
  apiBase = DEFAULT_API_BASE,
  fetchImpl = globalThis.fetch,
  toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
} = {}) {
  function requireSecretKey() {
    if (!secretKey) {
      throw new GatewayError(
        'GATEWAY_MISCONFIGURED',
        'STRIPE_SECRET_KEY is required when PAYMENT_GATEWAY=stripe',
        500,
      );
    }
    return secretKey;
  }

  async function stripeRequest(method, path, { params = null, idempotencyKey = null } = {}) {
    const key = requireSecretKey();
    const headers = {
      Authorization: `Bearer ${key}`,
      ...(params ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    };

    let response;
    try {
      response = await fetchImpl(`${apiBase}${path}`, {
        method,
        headers,
        body: params ? new URLSearchParams(params).toString() : undefined,
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw new GatewayError('GATEWAY_TIMEOUT', 'Stripe did not answer in time', 504);
    }

    const json = await response.json().catch(() => ({}));
    if (response.status >= 500) {
      throw new GatewayError('GATEWAY_TIMEOUT', json?.error?.message || 'Stripe server error', 504);
    }
    if (!response.ok) {
      throw new GatewayError(
        json?.error?.code?.toUpperCase() || 'STRIPE_ERROR',
        json?.error?.message || `Stripe request failed (${response.status})`,
        response.status >= 400 && response.status < 500 ? response.status : 502,
      );
    }
    return json;
  }

  return {
    name: 'stripe',

    async createPayment({ paymentId, amountPkr, returnUrl, metadata = {} } = {}) {
      if (!paymentId) throw new GatewayError('INVALID_REQUEST', 'paymentId is required', 400);
      const unitAmount = toPaisa(amountPkr);
      const baseReturn = returnUrl || 'http://localhost:5173/orders';
      const sep = baseReturn.includes('?') ? '&' : '?';

      const params = {
        mode: 'payment',
        success_url: `${baseReturn}${sep}payment=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${baseReturn}${sep}payment=cancelled`,
        client_reference_id: String(paymentId),
        'line_items[0][price_data][currency]': 'pkr',
        'line_items[0][price_data][unit_amount]': String(unitAmount),
        'line_items[0][price_data][product_data][name]': 'CuteCart Order',
        'line_items[0][quantity]': '1',
        'metadata[paymentId]': String(metadata.paymentId || paymentId),
        'metadata[tenantId]': String(metadata.tenantId || ''),
        'metadata[storeId]': String(metadata.storeId || ''),
        'payment_intent_data[metadata][paymentId]': String(metadata.paymentId || paymentId),
        'payment_intent_data[metadata][tenantId]': String(metadata.tenantId || ''),
        'payment_intent_data[metadata][storeId]': String(metadata.storeId || ''),
      };

      const session = await stripeRequest('POST', '/checkout/sessions', {
        params,
        idempotencyKey: `create_${paymentId}`,
      });

      return {
        providerPaymentId: session.id,
        redirectUrl: session.url,
      };
    },

    verifyWebhook(rawBody, headers = {}) {
      if (!webhookSecret) {
        throw new GatewayError(
          'GATEWAY_MISCONFIGURED',
          'STRIPE_WEBHOOK_SECRET (or PAYMENT_WEBHOOK_SECRET) is required',
          500,
        );
      }
      const body = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody ?? '');
      const sigHeader = headers['stripe-signature'] ?? headers['Stripe-Signature'];
      const parsedSig = parseStripeSignature(sigHeader);
      if (!parsedSig) {
        throw new GatewayError('INVALID_SIGNATURE', 'Missing or malformed Stripe-Signature header', 400);
      }

      const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - parsedSig.timestamp);
      if (ageSeconds > toleranceSeconds) {
        throw new GatewayError('INVALID_SIGNATURE', 'Stripe webhook timestamp is too old', 400);
      }

      const expected = crypto
        .createHmac('sha256', webhookSecret)
        .update(`${parsedSig.timestamp}.${body}`)
        .digest('hex');

      if (!parsedSig.signatures.some((sig) => safeEqualHex(sig, expected))) {
        throw new GatewayError('INVALID_SIGNATURE', 'Stripe webhook signature is invalid', 400);
      }

      let event;
      try {
        event = JSON.parse(body);
      } catch {
        throw new GatewayError('INVALID_PAYLOAD', 'Stripe webhook body is not valid JSON', 400);
      }

      const obj = event?.data?.object || {};
      const eventType = event?.type || '';
      let mappedType;
      if (
        (eventType === 'checkout.session.completed' && obj.payment_status === 'paid') ||
        eventType === 'checkout.session.async_payment_succeeded'
      ) {
        mappedType = 'completed';
      } else if (
        eventType === 'checkout.session.expired' ||
        eventType === 'checkout.session.async_payment_failed'
      ) {
        mappedType = 'failed';
      } else {
        return {
          ignored: true,
          eventId: event?.id || null,
          eventType,
        };
      }

      const amountTotal = Number(obj.amount_total);
      return {
        eventId: event.id,
        providerPaymentId: obj.id,
        type: mappedType,
        amountPkr: Number.isFinite(amountTotal) ? (amountTotal / 100).toFixed(2) : undefined,
        currency: String(obj.currency || 'PKR').toUpperCase(),
        reason: mappedType === 'failed' ? `Stripe ${eventType}` : null,
        metadata: obj.metadata || {},
      };
    },

    async getPaymentStatus(providerPaymentId) {
      if (!providerPaymentId) {
        throw new GatewayError('UNKNOWN_PAYMENT', 'providerPaymentId is required', 404);
      }
      const session = await stripeRequest(
        'GET',
        `/checkout/sessions/${encodeURIComponent(providerPaymentId)}`,
      );
      if (session.payment_status === 'paid') return 'completed';
      if (session.status === 'expired') return 'failed';
      return 'pending';
    },

    async refund({ providerPaymentId, amountPkr, idempotencyKey } = {}) {
      const amount = toPaisa(amountPkr);
      if (!providerPaymentId) {
        throw new GatewayError('UNKNOWN_PAYMENT', 'providerPaymentId is required', 404);
      }
      const session = await stripeRequest(
        'GET',
        `/checkout/sessions/${encodeURIComponent(providerPaymentId)}`,
      );
      const paymentIntentId = session.payment_intent;
      if (!paymentIntentId) {
        throw new GatewayError('NOT_REFUNDABLE', 'Stripe session has no PaymentIntent to refund', 409);
      }

      const refund = await stripeRequest('POST', '/refunds', {
        params: {
          payment_intent: String(paymentIntentId),
          amount: String(amount),
        },
        idempotencyKey: idempotencyKey || `refund_${providerPaymentId}_${amount}`,
      });
      return { providerRefundId: refund.id };
    },
  };
}
