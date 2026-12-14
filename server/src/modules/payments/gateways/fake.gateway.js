/**
 * Fake payment gateway (T6.1). See SPEC.md section 4.
 *
 * Behaves like a real sandbox gateway so the payments module and its tests can be
 * built before the team chooses one. Nothing leaves the server and no card data exists.
 *
 * Tests control the outcome of each payment:
 *   gateway.setOutcome(providerPaymentId, 'completed' | 'authorized' | 'failed' | 'timeout')
 * and build signed webhooks with gateway.buildWebhook(...).
 */
import crypto from 'node:crypto';

const MONEY_PATTERN = /^\d{1,10}\.\d{2}$/;
const OUTCOMES = new Set(['pending', 'authorized', 'completed', 'failed', 'timeout']);
export const FAKE_SIGNATURE_HEADER = 'x-fake-signature';

export class GatewayError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.name = 'GatewayError';
    this.code = code;
    this.status = status;
  }
}

function assertMoney(amountPkr) {
  if (typeof amountPkr !== 'string' || !MONEY_PATTERN.test(amountPkr) || Number(amountPkr) <= 0) {
    throw new GatewayError(
      'INVALID_AMOUNT',
      'Amount must be a positive PKR decimal string like "2500.00"',
      400,
    );
  }
}

function sign(secret, rawBody) {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

function safeEqualHex(a, b) {
  const left = Buffer.from(String(a), 'utf8');
  const right = Buffer.from(String(b), 'utf8');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function createFakeGateway({ webhookSecret = 'fake-webhook-secret' } = {}) {
  /** providerPaymentId -> { paymentId, amountPkr, status, refundedPkr } */
  const payments = new Map();
  /** providerPaymentId -> forced outcome */
  const outcomes = new Map();
  /** idempotencyKey -> { providerRefundId, amountPkr, providerPaymentId } */
  const refundKeys = new Map();
  let nextOutcomeForCreate = null;

  function lookup(providerPaymentId) {
    const record = payments.get(providerPaymentId);
    if (!record)
      throw new GatewayError('UNKNOWN_PAYMENT', 'Gateway has no payment with this ID', 404);
    return record;
  }

  return {
    name: 'fake',

    /** Starts a payment. Returns the gateway's ID and the hosted page to send the customer to. */
    async createPayment({ paymentId, amountPkr, returnUrl, metadata = {} } = {}) {
      if (!paymentId) throw new GatewayError('INVALID_REQUEST', 'paymentId is required', 400);
      assertMoney(amountPkr);

      if (nextOutcomeForCreate === 'timeout') {
        nextOutcomeForCreate = null;
        throw new GatewayError('GATEWAY_TIMEOUT', 'Gateway did not answer in time', 504);
      }
      nextOutcomeForCreate = null;

      const providerPaymentId = `fake_pay_${crypto.randomUUID()}`;
      // Like real gateways, metadata is stored and echoed back (signed) in every webhook.
      payments.set(providerPaymentId, {
        paymentId,
        amountPkr,
        status: 'pending',
        refundedPkr: '0.00',
        metadata,
      });
      const redirect = new URL('https://fake-gateway.local/checkout');
      redirect.searchParams.set('ref', providerPaymentId);
      if (returnUrl) redirect.searchParams.set('return', returnUrl);
      return { providerPaymentId, redirectUrl: redirect.toString() };
    },

    /**
     * Checks the webhook signature on the raw body, then returns the event.
     * Throws INVALID_SIGNATURE if the body was changed or not signed by the gateway.
     */
    verifyWebhook(rawBody, headers = {}) {
      const body = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody ?? '');
      const signature =
        headers[FAKE_SIGNATURE_HEADER] ?? headers[FAKE_SIGNATURE_HEADER.toUpperCase()];
      if (!signature || !safeEqualHex(signature, sign(webhookSecret, body))) {
        throw new GatewayError('INVALID_SIGNATURE', 'Webhook signature is invalid', 400);
      }
      let event;
      try {
        event = JSON.parse(body);
      } catch {
        throw new GatewayError('INVALID_PAYLOAD', 'Webhook body is not valid JSON', 400);
      }
      const { eventId, providerPaymentId, type, amountPkr } = event;
      if (!eventId || !providerPaymentId || !['authorized', 'completed', 'failed'].includes(type)) {
        throw new GatewayError('INVALID_PAYLOAD', 'Webhook is missing required fields', 400);
      }
      return {
        eventId,
        providerPaymentId,
        type,
        amountPkr,
        currency: event.currency || 'PKR',
        reason: event.reason ?? null,
        metadata: event.metadata || {},
      };
    },

    /** Used by reconciliation (T6.2): asks the gateway for the real result. */
    async getPaymentStatus(providerPaymentId) {
      const record = lookup(providerPaymentId);
      if (outcomes.get(providerPaymentId) === 'timeout') {
        throw new GatewayError('GATEWAY_TIMEOUT', 'Gateway did not answer in time', 504);
      }
      return record.status;
    },

    /** Refunds all or part of a completed payment (used by T6.5). Idempotent when idempotencyKey is passed. */
    async refund({ providerPaymentId, amountPkr, idempotencyKey } = {}) {
      assertMoney(amountPkr);
      if (idempotencyKey && refundKeys.has(idempotencyKey)) {
        const cached = refundKeys.get(idempotencyKey);
        if (cached.providerPaymentId === providerPaymentId && cached.amountPkr === amountPkr) {
          return { providerRefundId: cached.providerRefundId };
        }
      }
      const record = lookup(providerPaymentId);
      if (record.status !== 'completed') {
        throw new GatewayError('NOT_REFUNDABLE', 'Only a completed payment can be refunded', 409);
      }
      const refundedCents =
        Math.round(Number(record.refundedPkr) * 100) + Math.round(Number(amountPkr) * 100);
      if (refundedCents > Math.round(Number(record.amountPkr) * 100)) {
        throw new GatewayError('REFUND_TOO_LARGE', 'Refund is larger than the amount paid', 409);
      }
      record.refundedPkr = (refundedCents / 100).toFixed(2);
      const providerRefundId = `fake_ref_${crypto.randomUUID()}`;
      if (idempotencyKey) {
        refundKeys.set(idempotencyKey, { providerRefundId, providerPaymentId, amountPkr });
      }
      return { providerRefundId };
    },

    // ---- Test controls (only exist on the fake gateway) ----

    /** Forces what the gateway will report for this payment. */
    setOutcome(providerPaymentId, outcome) {
      if (!OUTCOMES.has(outcome)) throw new Error(`Unknown fake outcome: ${outcome}`);
      lookup(providerPaymentId);
      outcomes.set(providerPaymentId, outcome);
      if (outcome !== 'timeout') payments.get(providerPaymentId).status = outcome;
    },

    /** Makes the next createPayment call time out. */
    failNextCreateWithTimeout() {
      nextOutcomeForCreate = 'timeout';
    },

    /** Builds a signed webhook exactly as the gateway would send it. Pass a wrong secret to fake a forged one. */
    buildWebhook({
      providerPaymentId,
      type,
      eventId = `fake_evt_${crypto.randomUUID()}`,
      reason,
      secret = webhookSecret,
      amountPkr,
      currency = 'PKR',
      metadata,
    }) {
      const record = payments.get(providerPaymentId);
      // The gateway sends a webhook because its own state moved.
      if (record && ['authorized', 'completed', 'failed'].includes(type)) record.status = type;
      const rawBody = JSON.stringify({
        eventId,
        providerPaymentId,
        type,
        amountPkr: amountPkr ?? record?.amountPkr,
        currency,
        reason,
        metadata: metadata ?? record?.metadata ?? {},
      });
      return { rawBody, headers: { [FAKE_SIGNATURE_HEADER]: sign(secret, rawBody) } };
    },
  };
}
