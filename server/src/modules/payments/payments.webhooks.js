/**
 * Payment webhook, reconciliation and edge cases (T6.2 + T6.3).
 *
 * T6.2  The gateway calls POST /api/v1/payments/webhooks/{provider}.
 *       1. The signature is verified on the raw body (forged or changed bodies are rejected).
 *       2. The signed metadata says which payment and store it is for, so RLS works without a logged-in user.
 *       3. Each gateway event is processed once: a repeated eventId, or a result the payment already has, is ignored.
 *       4. A completed payment confirms the order (pending_payment -> confirmed).
 *       A reconciliation job asks the gateway about payments that stayed pending (missed webhooks, timeouts).
 *
 * T6.3  - Failed:   payment -> failed, order stays pending_payment, customer can try again (new payment).
 *       - Late:     money captured after the order was cancelled, or after we had already marked the payment failed
 *                   -> refunded automatically, never a paid order.
 *       - Duplicate: a second payment completes for an order that is already paid -> refunded automatically.
 *       - Delayed:  pending too long with no gateway ID (the gateway never created it) -> failed, no money involved.
 *       - Amount mismatch: rejected and logged, never completed.
 */
import { withTenantContext } from '../../db/pool.js';
import { httpError, storeSystemContext } from './payments.http.js';
import { applyPaymentStatus, publishPaymentChange } from './payments.service.js';
import { canTransition } from './payments.states.js';
import { PAYMENT_EVENTS, publish } from './payments.events.js';

const WORKER_CONTEXT = { role: 'platform_admin' }; // background jobs only, never a request
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Applies one verified gateway result. Shared by the webhook and the reconciliation job.
 * Returns { outcome, payment } where outcome is one of:
 *   'applied' | 'duplicate' | 'ignored_out_of_order' | 'auto_refunded'
 */
export async function applyGatewayResult(pool, gateway, result, logger = console) {
  const {
    paymentId,
    tenantId,
    storeId,
    providerPaymentId,
    type,
    eventId = null,
    amountPkr,
    currency = null,
    reason,
  } = result;
  const ctx = storeSystemContext(tenantId, storeId);

  const decision = await withTenantContext(pool, ctx, async (client) => {
    const payRes = await client.query(`SELECT * FROM payments WHERE id = $1 FOR UPDATE`, [
      paymentId,
    ]);
    const payment = payRes.rows[0];
    if (!payment) throw httpError(404, 'PAYMENT_NOT_FOUND', 'Payment not found');
    if (
      payment.provider_payment_id &&
      providerPaymentId &&
      payment.provider_payment_id !== providerPaymentId
    ) {
      throw httpError(400, 'PAYMENT_MISMATCH', 'Gateway payment ID does not match');
    }
    if (eventId && payment.webhook_event_id === eventId) return { outcome: 'duplicate', payment };
    if (amountPkr && Number(amountPkr).toFixed(2) !== Number(payment.amount_pkr).toFixed(2)) {
      logger.error?.(
        `[payments] amount mismatch on ${paymentId}: gateway ${amountPkr}, expected ${payment.amount_pkr}`,
      );
      throw httpError(400, 'AMOUNT_MISMATCH', 'Gateway amount does not match the order');
    }
    if (currency && String(currency).toUpperCase() !== String(payment.currency).toUpperCase()) {
      logger.error?.(
        `[payments] currency mismatch on ${paymentId}: gateway ${currency}, expected ${payment.currency}`,
      );
      throw httpError(400, 'CURRENCY_MISMATCH', 'Gateway currency does not match the order');
    }
    // A webhook can arrive before we saved the gateway ID; save it now.
    if (!payment.provider_payment_id && providerPaymentId) {
      await client.query(`UPDATE payments SET provider_payment_id = $2 WHERE id = $1`, [
        paymentId,
        providerPaymentId,
      ]);
      payment.provider_payment_id = providerPaymentId;
    }
    if (payment.status === type) return { outcome: 'duplicate', payment };

    const orderRes = await client.query(
      `SELECT id, tenant_id, store_id, user_id, status FROM orders WHERE id = $1 FOR UPDATE`,
      [payment.order_id],
    );
    const order = orderRes.rows[0];

    if (type === 'completed') {
      const otherPaid = await client.query(
        `SELECT 1 FROM payments WHERE order_id = $1 AND id <> $2 AND status = 'completed' LIMIT 1`,
        [payment.order_id, paymentId],
      );
      const lateAfterFailed = payment.status === 'failed';
      const orderClosed = ['cancelled', 'returned'].includes(order.status);
      if (lateAfterFailed || orderClosed || otherPaid.rows[0]) {
        // Money was taken but must not create a paid order: refund it (after commit).
        const why = lateAfterFailed
          ? 'Payment captured after it had failed'
          : orderClosed
            ? `Payment arrived after the order was ${order.status}`
            : 'Duplicate payment for an order that is already paid';
        if (payment.status !== 'failed') {
          await applyPaymentStatus(client, { paymentId, to: 'completed', webhookEventId: eventId });
        } else if (eventId) {
          await client.query(`UPDATE payments SET webhook_event_id = $2 WHERE id = $1`, [
            paymentId,
            eventId,
          ]);
        }
        return { outcome: 'auto_refund', payment, order, why };
      }
    }

    if (!canTransition(payment.status, type)) {
      // For example "authorized" arriving after "completed": an old event, safe to ignore.
      return { outcome: 'ignored_out_of_order', payment };
    }

    const updated = await applyPaymentStatus(client, {
      paymentId,
      to: type,
      reason,
      webhookEventId: eventId,
    });
    if (type === 'completed' && order.status === 'pending_payment') {
      await client.query(`UPDATE orders SET status = 'confirmed' WHERE id = $1`, [order.id]);
      await client.query(
        `INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, reason)
         VALUES ($1, $2, $3, 'pending_payment', 'confirmed', 'Payment verified by gateway')`,
        [order.tenant_id, order.store_id, order.id],
      );
    }
    return { outcome: 'applied', payment: updated };
  });

  if (decision.outcome === 'applied') publishPaymentChange(decision.payment, reason);
  if (decision.outcome !== 'auto_refund')
    return { outcome: decision.outcome, payment: decision.payment };
  return autoRefund(pool, gateway, ctx, decision, logger);
}

async function autoRefund(pool, gateway, ctx, { payment, order, why }, logger) {
  let providerRefundId = null;
  let error = null;
  try {
    ({ providerRefundId } = await gateway.refund({
      providerPaymentId: payment.provider_payment_id,
      amountPkr: payment.amount_pkr,
      idempotencyKey: `auto_refund_${payment.id}`,
    }));
  } catch (err) {
    error = err.message;
    logger.error?.(`[payments] automatic refund failed for ${payment.id}: ${err.message}`);
  }
  const refund = await withTenantContext(pool, ctx, async (client) => {
    const { rows } = await client.query(
      `INSERT INTO refunds (tenant_id, store_id, order_id, payment_id, amount_pkr, status, reason, requested_by, provider_refund_id)
       VALUES ($1, $2, $3, $4, $5, $6::refund_status, $7, $8, $9) RETURNING *`,
      [
        payment.tenant_id,
        payment.store_id,
        payment.order_id,
        payment.id,
        payment.amount_pkr,
        error ? 'failed' : 'completed',
        `Automatic refund: ${why}`,
        order.user_id,
        providerRefundId,
      ],
    );
    const current = (
      await client.query(`SELECT status FROM payments WHERE id = $1 FOR UPDATE`, [payment.id])
    ).rows[0];
    if (!error && current.status === 'completed') {
      await applyPaymentStatus(client, { paymentId: payment.id, to: 'refunded' });
    }
    await client.query(`UPDATE payments SET metadata = metadata || $2::jsonb WHERE id = $1`, [
      payment.id,
      JSON.stringify({ autoRefund: { refundId: rows[0].id, reason: why, ok: !error } }),
    ]);
    return rows[0];
  });
  if (!error) {
    publish(PAYMENT_EVENTS.REFUND_COMPLETED, {
      refundId: refund.id,
      paymentId: payment.id,
      orderId: payment.order_id,
      tenantId: payment.tenant_id,
      storeId: payment.store_id,
      amountPkr: refund.amount_pkr,
    });
  }
  return { outcome: 'auto_refunded', payment, refund };
}

/** Webhook entry point: verify, read signed metadata, apply. */
export async function handleWebhook(pool, gateway, { rawBody, headers }, logger = console) {
  let event;
  try {
    event = gateway.verifyWebhook(rawBody, headers);
  } catch (err) {
    throw httpError(400, err.code || 'INVALID_WEBHOOK', err.message);
  }
  if (event?.ignored) {
    return { outcome: 'ignored_event', payment: null };
  }
  const { paymentId, tenantId, storeId } = event.metadata || {};
  if (![paymentId, tenantId, storeId].every((v) => UUID.test(String(v || '')))) {
    throw httpError(400, 'INVALID_WEBHOOK', 'Webhook metadata is missing payment or store');
  }
  return applyGatewayResult(
    pool,
    gateway,
    {
      paymentId,
      tenantId,
      storeId,
      providerPaymentId: event.providerPaymentId,
      type: event.type,
      eventId: event.eventId,
      amountPkr: event.amountPkr,
      currency: event.currency,
      reason: event.reason,
    },
    logger,
  );
}

/**
 * Reconciliation job (T6.2/T6.3): fixes payments that stayed pending.
 * - Has a gateway ID: ask the gateway and apply the real result (missed webhook).
 * - No gateway ID after `abandonAfterMinutes`: the gateway never created it, so no money moved -> failed.
 */
export async function reconcilePendingPayments(
  pool,
  gateway,
  { olderThanMinutes = 15, abandonAfterMinutes = 60, limit = 100, logger = console } = {},
) {
  const pending = await withTenantContext(pool, WORKER_CONTEXT, async (client) => {
    const { rows } = await client.query(
      `SELECT id, tenant_id, store_id, provider_payment_id, created_at FROM payments
        WHERE method = 'gateway' AND status IN ('pending', 'authorized')
          AND created_at < NOW() - make_interval(mins => $1)
        ORDER BY created_at LIMIT $2`,
      [olderThanMinutes, limit],
    );
    return rows;
  });

  const summary = { checked: pending.length, updated: 0, abandoned: 0, unchanged: 0, errors: 0 };
  for (const p of pending) {
    try {
      if (!p.provider_payment_id) {
        const ageMinutes = (Date.now() - new Date(p.created_at).getTime()) / 60000;
        if (ageMinutes < abandonAfterMinutes) {
          summary.unchanged += 1;
          continue;
        }
        const res = await applyGatewayResult(
          pool,
          gateway,
          {
            paymentId: p.id,
            tenantId: p.tenant_id,
            storeId: p.store_id,
            type: 'failed',
            reason: 'Gateway never confirmed this payment',
          },
          logger,
        );
        summary[res.outcome === 'applied' ? 'abandoned' : 'unchanged'] += 1;
        continue;
      }
      const status = await gateway.getPaymentStatus(p.provider_payment_id);
      if (status === 'pending') {
        summary.unchanged += 1;
        continue;
      }
      const res = await applyGatewayResult(
        pool,
        gateway,
        {
          paymentId: p.id,
          tenantId: p.tenant_id,
          storeId: p.store_id,
          providerPaymentId: p.provider_payment_id,
          type: status,
          reason: 'Found by reconciliation',
        },
        logger,
      );
      summary[['applied', 'auto_refunded'].includes(res.outcome) ? 'updated' : 'unchanged'] += 1;
    } catch (err) {
      summary.errors += 1; // gateway timeout etc.: try again next run
      logger.warn?.(`[payments] reconcile ${p.id}: ${err.message}`);
    }
  }
  return summary;
}

/** Registers reconciliation on M2's pg-boss queue (every 5 minutes). */
export async function registerPaymentJobs(queue, { pool, gateway }) {
  const QUEUE = 'payments.reconcile';
  await queue.work(QUEUE, async () => reconcilePendingPayments(pool, gateway));
  await queue.schedule(QUEUE, '*/5 * * * *', { source: 'cron' });
  return QUEUE;
}
