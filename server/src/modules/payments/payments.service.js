/**
 * Payments service (T6.1). See SPEC.md sections 3 and 5.
 *
 * Rules enforced here:
 * - The amount is always orders.total_pkr from the database, never from the request.
 * - One live payment per order: the order row is locked (FOR UPDATE) and an existing live
 *   payment is returned instead of creating a second one. M2's R1 index will add a database guarantee.
 * - A payment only becomes completed/failed through a verified gateway result, never from the browser.
 * - COD: payment stays pending, order moves to confirmed. Payment completes when the shipment is delivered.
 */
import { withTenantContext } from '../../db/pool.js';
import { httpError, storeSystemContext } from './payments.http.js';
import { assertTransition, LIVE_PAYMENT_STATUSES } from './payments.states.js';
import { PAYMENT_EVENTS, publish } from './payments.events.js';

const PAYMENT_COLUMNS = `id, tenant_id, store_id, order_id, provider, method, status, amount_pkr, currency,
  provider_payment_id, failure_reason, metadata, verified_at, created_at, updated_at`;

export function toPaymentDto(row) {
  return {
    id: row.id,
    orderId: row.order_id,
    method: row.method,
    provider: row.provider,
    status: row.status,
    amountPkr: row.amount_pkr,
    currency: row.currency,
    failureReason: row.failure_reason ?? null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

/**
 * Starts a payment for an order owned by the logged-in customer.
 * Returns { payment, redirectUrl, created }.
 */
export async function createPayment(pool, gateway, ctx, { orderId, method, returnUrl }) {
  // Step 1 (one transaction): lock the order, reuse a live payment or insert a new pending one.
  const prepared = await withTenantContext(pool, ctx, async (client) => {
    const orderRes = await client.query(
      `SELECT id, tenant_id, store_id, user_id, status, total_pkr FROM orders WHERE id = $1 FOR UPDATE`,
      [orderId],
    );
    const order = orderRes.rows[0];
    // RLS hides other customers' orders, so "not yours" and "does not exist" look the same (no ID probing).
    if (!order || (ctx.role === 'customer' && order.user_id !== ctx.userId)) {
      throw httpError(404, 'ORDER_NOT_FOUND', 'Order not found');
    }

    const live = await client.query(
      `SELECT ${PAYMENT_COLUMNS} FROM payments
        WHERE order_id = $1 AND status = ANY($2::payment_status[])
        ORDER BY created_at DESC LIMIT 1`,
      [orderId, LIVE_PAYMENT_STATUSES],
    );
    if (live.rows[0]) return { existing: live.rows[0], order };

    if (order.status !== 'pending_payment') {
      throw httpError(
        409,
        'ORDER_NOT_PAYABLE',
        `Order is ${order.status}, not waiting for payment`,
      );
    }

    const inserted = await client.query(
      `INSERT INTO payments (tenant_id, store_id, order_id, provider, method, status, amount_pkr, currency)
       VALUES ($1, $2, $3, $4, $5, 'pending', $6, 'PKR')
       RETURNING ${PAYMENT_COLUMNS}`,
      [
        order.tenant_id,
        order.store_id,
        order.id,
        method === 'cod' ? 'cod' : gateway.name,
        method,
        order.total_pkr,
      ],
    );
    const payment = inserted.rows[0];

    if (method === 'cod') {
      // COD goes straight to a confirmed order (work plan T6.1). Swap for M5's order state machine when merged.
      await client.query(`UPDATE orders SET status = 'confirmed' WHERE id = $1`, [order.id]);
      await client.query(
        `INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, changed_by, reason)
         VALUES ($1, $2, $3, 'pending_payment', 'confirmed', $4, 'Cash on delivery selected')`,
        [order.tenant_id, order.store_id, order.id, ctx.userId || null],
      );
    }
    return { payment, order };
  });

  if (prepared.existing) {
    return {
      payment: prepared.existing,
      redirectUrl: prepared.existing.metadata?.redirectUrl || null,
      created: false,
    };
  }
  const { payment } = prepared;
  if (method === 'cod') return { payment, redirectUrl: null, created: true };

  // Step 2 (outside the transaction): talk to the gateway. A timeout leaves the payment pending
  // so reconciliation (T6.2) can find the real result later. It is never marked failed here.
  try {
    const { providerPaymentId, redirectUrl } = await gateway.createPayment({
      paymentId: payment.id,
      amountPkr: payment.amount_pkr,
      returnUrl,
      // Echoed back inside the signed webhook, so the webhook can find the payment's store under RLS.
      metadata: { paymentId: payment.id, tenantId: payment.tenant_id, storeId: payment.store_id },
    });
    // Customers may not update payment rows (RLS), so the server saves the gateway ID for the order's own store.
    const updated = await withTenantContext(
      pool,
      storeSystemContext(payment.tenant_id, payment.store_id),
      async (client) => {
        const res = await client.query(
          `UPDATE payments
              SET provider_payment_id = $2,
                  metadata = metadata || COALESCE($3::jsonb, '{}'::jsonb)
            WHERE id = $1
            RETURNING ${PAYMENT_COLUMNS}`,
          [payment.id, providerPaymentId, redirectUrl ? JSON.stringify({ redirectUrl }) : null],
        );
        return res.rows[0];
      },
    );
    return { payment: updated || payment, redirectUrl, created: true };
  } catch (err) {
    if (err.code === 'GATEWAY_TIMEOUT') {
      throw httpError(
        504,
        'GATEWAY_TIMEOUT',
        'Payment gateway did not answer. Your payment is still pending.',
      );
    }
    throw err;
  }
}

export async function getPayment(pool, ctx, paymentId) {
  return withTenantContext(pool, ctx, async (client) => {
    const res = await client.query(`SELECT ${PAYMENT_COLUMNS} FROM payments WHERE id = $1`, [
      paymentId,
    ]);
    if (!res.rows[0]) throw httpError(404, 'PAYMENT_NOT_FOUND', 'Payment not found');
    return res.rows[0];
  });
}

/**
 * Applies a verified gateway result or a staff action to a payment.
 * Used by COD delivery (T6.4) now and by the webhook (T6.2) later. Runs inside the caller's transaction.
 * Returns the updated row, or null if the payment was already in that status (duplicate, ignored).
 */
export async function applyPaymentStatus(
  client,
  { paymentId, to, reason = null, webhookEventId = null },
) {
  const res = await client.query(
    `SELECT ${PAYMENT_COLUMNS} FROM payments WHERE id = $1 FOR UPDATE`,
    [paymentId],
  );
  const current = res.rows[0];
  if (!current) throw httpError(404, 'PAYMENT_NOT_FOUND', 'Payment not found');
  if (current.status === to) return null;
  assertTransition(current.status, to);

  const updated = await client.query(
    `UPDATE payments
        SET status = $2::payment_status,
            failure_reason = CASE WHEN $2::payment_status = 'failed' THEN $3 ELSE failure_reason END,
            verified_at = CASE WHEN $2::payment_status IN ('completed','failed') THEN NOW() ELSE verified_at END,
            webhook_event_id = COALESCE($4, webhook_event_id)
      WHERE id = $1
      RETURNING ${PAYMENT_COLUMNS}`,
    [paymentId, to, reason, webhookEventId],
  );
  return updated.rows[0];
}

/** Publishes the event for a payment that just changed. Call after the transaction commits. */
export function publishPaymentChange(row, reason) {
  if (!row) return;
  const base = {
    paymentId: row.id,
    orderId: row.order_id,
    tenantId: row.tenant_id,
    storeId: row.store_id,
  };
  if (row.status === 'completed') {
    publish(PAYMENT_EVENTS.COMPLETED, { ...base, amountPkr: row.amount_pkr, method: row.method });
  } else if (row.status === 'failed') {
    publish(PAYMENT_EVENTS.FAILED, {
      ...base,
      reason: reason || row.failure_reason || 'Payment failed',
    });
  }
}
