/**
 * Returns and refunds (T6.5).
 *
 * Flow:  customer requests a return (refund status `requested`) for a delivered order
 *        -> staff approve (`approved`) -> money goes back through the payment module
 *        -> `completed` (or `failed` if the gateway refuses)
 *        or staff reject (`rejected`).
 * When the whole amount is refunded: payment -> refunded, order -> returned, shipment -> returned.
 * Gateway payments are refunded through the gateway adapter. COD refunds are paid out by hand
 * (cash or bank transfer) and recorded as completed when staff approve.
 */
import { withTenantContext } from '../../db/pool.js';
import { httpError } from '../payments/payments.http.js';
import { applyPaymentStatus } from '../payments/payments.service.js';
import { PAYMENT_EVENTS, publish } from '../payments/payments.events.js';

const REFUND_COLUMNS = `id, tenant_id, store_id, order_id, payment_id, amount_pkr, currency, status, reason,
  requested_by, approved_by, provider_refund_id, created_at, updated_at`;
const OPEN_OR_DONE = ['requested', 'approved', 'completed'];
const toCents = (pkr) => Math.round(Number(pkr) * 100);
const fromCents = (cents) => (cents / 100).toFixed(2);

export function toRefundDto(row) {
  return {
    id: row.id,
    orderId: row.order_id,
    paymentId: row.payment_id,
    amountPkr: row.amount_pkr,
    currency: row.currency,
    status: row.status,
    reason: row.reason,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

/** How much of this payment is still refundable (paid minus open or completed refunds), in cents. */
async function refundableCents(client, payment) {
  const { rows } = await client.query(
    `SELECT COALESCE(SUM(amount_pkr), 0) AS taken FROM refunds
      WHERE payment_id = $1 AND status = ANY($2::refund_status[])`,
    [payment.id, OPEN_OR_DONE],
  );
  return toCents(payment.amount_pkr) - toCents(rows[0].taken);
}

/** Customer asks to return a delivered order. amountPkr is optional (default: everything still refundable). */
export async function requestReturn(pool, ctx, { orderId, reason, amountPkr }) {
  return withTenantContext(pool, ctx, async (client) => {
    // Lock the order so two quick requests cannot both pass the "still refundable" check.
    const orderRes = await client.query(
      `SELECT id, tenant_id, store_id, user_id, status FROM orders WHERE id = $1 FOR UPDATE`,
      [orderId],
    );
    const order = orderRes.rows[0];
    if (!order || order.user_id !== ctx.userId)
      throw httpError(404, 'ORDER_NOT_FOUND', 'Order not found');
    if (order.status !== 'delivered') {
      throw httpError(409, 'ORDER_NOT_RETURNABLE', 'Only delivered orders can be returned');
    }
    const payRes = await client.query(
      `SELECT id, amount_pkr, status FROM payments WHERE order_id = $1 AND status = 'completed' LIMIT 1`,
      [orderId],
    );
    const payment = payRes.rows[0];
    if (!payment) throw httpError(409, 'NOTHING_TO_REFUND', 'This order has no completed payment');

    const remaining = await refundableCents(client, payment);
    const wanted = amountPkr ? toCents(amountPkr) : remaining;
    if (wanted <= 0 || wanted > remaining) {
      throw httpError(
        409,
        'REFUND_TOO_LARGE',
        `You can request up to PKR ${fromCents(Math.max(remaining, 0))}`,
      );
    }

    const existingOpen = await client.query(
      `SELECT ${REFUND_COLUMNS} FROM refunds
        WHERE order_id = $1 AND status = 'requested' AND amount_pkr = $2 AND reason = $3
        LIMIT 1`,
      [order.id, fromCents(wanted), reason],
    );
    if (existingOpen.rows[0]) {
      return existingOpen.rows[0];
    }

    const { rows } = await client.query(
      `INSERT INTO refunds (tenant_id, store_id, order_id, payment_id, amount_pkr, status, reason, requested_by)
       VALUES ($1, $2, $3, $4, $5, 'requested', $6, $7) RETURNING ${REFUND_COLUMNS}`,
      [
        order.tenant_id,
        order.store_id,
        order.id,
        payment.id,
        fromCents(wanted),
        reason,
        ctx.userId,
      ],
    );
    return rows[0];
  });
}

export async function listReturns(pool, ctx, { status, page, pageSize }) {
  return withTenantContext(pool, ctx, async (client) => {
    const params = [];
    let where = '';
    if (status) {
      params.push(status);
      where = `WHERE status = $1::refund_status`;
    }
    const count = await client.query(`SELECT COUNT(*)::int AS total FROM refunds ${where}`, params);
    params.push(pageSize, (page - 1) * pageSize);
    const { rows } = await client.query(
      `SELECT ${REFUND_COLUMNS} FROM refunds ${where} ORDER BY created_at DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return { rows, total: count.rows[0].total };
  });
}

/** Staff reject a requested return. */
export async function rejectReturn(pool, ctx, refundId) {
  return withTenantContext(pool, ctx, async (client) => {
    const { rows } = await client.query(
      `UPDATE refunds SET status = 'rejected', approved_by = $2
        WHERE id = $1 AND status = 'requested' RETURNING ${REFUND_COLUMNS}`,
      [refundId, ctx.userId || null],
    );
    if (!rows[0]) throw httpError(409, 'REFUND_NOT_PENDING', 'Refund not found or already decided');
    return rows[0];
  });
}

/** Staff approve a return; the money goes back through the payment module. */
export async function approveReturn(pool, gateway, ctx, refundId) {
  // 1. Mark approved (so it cannot be approved twice) and read what the gateway needs.
  const step1 = await withTenantContext(pool, ctx, async (client) => {
    const { rows } = await client.query(
      `UPDATE refunds SET status = 'approved', approved_by = $2
        WHERE id = $1 AND status = 'requested' RETURNING ${REFUND_COLUMNS}`,
      [refundId, ctx.userId || null],
    );
    const refund = rows[0];
    if (!refund) throw httpError(409, 'REFUND_NOT_PENDING', 'Refund not found or already decided');
    const pay = await client.query(
      `SELECT id, method, provider_payment_id FROM payments WHERE id = $1`,
      [refund.payment_id],
    );
    return { refund, payment: pay.rows[0] };
  });

  // 2. Send the money back. COD is paid out by hand, so there is no gateway call.
  let providerRefundId = null;
  let failure = null;
  if (step1.payment.method === 'gateway') {
    try {
      ({ providerRefundId } = await gateway.refund({
        providerPaymentId: step1.payment.provider_payment_id,
        amountPkr: step1.refund.amount_pkr,
        idempotencyKey: `refund_${refundId}`,
      }));
    } catch (err) {
      failure = err;
    }
  }

  // 3. Record the result, and close the order if everything has now been refunded.
  const final = await withTenantContext(pool, ctx, async (client) => {
    if (failure) {
      const { rows } = await client.query(
        `UPDATE refunds SET status = 'failed' WHERE id = $1 RETURNING ${REFUND_COLUMNS}`,
        [refundId],
      );
      return { refund: rows[0] };
    }
    const { rows } = await client.query(
      `UPDATE refunds SET status = 'completed', provider_refund_id = $2 WHERE id = $1 RETURNING ${REFUND_COLUMNS}`,
      [refundId, providerRefundId],
    );
    const refund = rows[0];
    const payRes = await client.query(
      `SELECT id, amount_pkr FROM payments WHERE id = $1 FOR UPDATE`,
      [refund.payment_id],
    );
    const done = await client.query(
      `SELECT COALESCE(SUM(amount_pkr), 0) AS refunded FROM refunds WHERE payment_id = $1 AND status = 'completed'`,
      [refund.payment_id],
    );
    if (toCents(done.rows[0].refunded) >= toCents(payRes.rows[0].amount_pkr)) {
      await applyPaymentStatus(client, { paymentId: refund.payment_id, to: 'refunded' });
      const order = (
        await client.query(`SELECT id, status FROM orders WHERE id = $1 FOR UPDATE`, [
          refund.order_id,
        ])
      ).rows[0];
      if (order.status !== 'returned') {
        await client.query(`UPDATE orders SET status = 'returned' WHERE id = $1`, [order.id]);
        await client.query(
          `INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, changed_by, reason)
           VALUES ($1, $2, $3, $4::order_status, 'returned', $5, 'Return refunded in full')`,
          [refund.tenant_id, refund.store_id, order.id, order.status, ctx.userId || null],
        );
      }
      await client.query(
        `UPDATE shipments SET status = 'returned' WHERE order_id = $1 AND status = 'delivered'`,
        [refund.order_id],
      );
    }
    return { refund };
  });

  if (failure) {
    throw Object.assign(
      httpError(502, 'REFUND_FAILED', `Gateway refused the refund: ${failure.message}`),
      {
        refund: final.refund,
      },
    );
  }
  const r = final.refund;
  publish(PAYMENT_EVENTS.REFUND_COMPLETED, {
    refundId: r.id,
    paymentId: r.payment_id,
    orderId: r.order_id,
    tenantId: r.tenant_id,
    storeId: r.store_id,
    amountPkr: r.amount_pkr,
  });
  return r;
}
