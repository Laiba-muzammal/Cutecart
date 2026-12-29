/**
 * Fulfillment service (T6.4): shipments, tracking numbers and the staff status flow.
 *
 * Shipment flow:  pending -> packed -> shipped -> in_transit -> delivered
 *                 shipped / in_transit -> failed      (courier could not deliver)
 * Order follows:  confirmed -> processing (shipment created) -> shipped -> delivered
 * On delivery, a COD payment becomes completed (the rider collected the cash).
 */
import { withTenantContext } from '../../db/pool.js';
import { httpError } from '../payments/payments.http.js';
import { applyPaymentStatus, publishPaymentChange } from '../payments/payments.service.js';
import { SHIPMENT_EVENTS, publishShipment } from './fulfillment.events.js';

export const SHIPMENT_TRANSITIONS = Object.freeze({
  pending: ['packed'],
  packed: ['shipped'],
  shipped: ['in_transit', 'delivered', 'failed'],
  in_transit: ['delivered', 'failed'],
  delivered: [],
  failed: [],
  returned: [],
});

/** Order status that matches each shipment status (null = no change). */
const ORDER_STATUS_FOR = { shipped: 'shipped', delivered: 'delivered' };

const SHIPMENT_COLUMNS = `id, tenant_id, store_id, order_id, carrier, tracking_number, status,
  shipped_at, delivered_at, estimated_delivery_at, created_at, updated_at`;

export function toShipmentDto(row, carrier) {
  return {
    id: row.id,
    orderId: row.order_id,
    carrier: row.carrier,
    trackingNumber: row.tracking_number,
    trackingUrl: row.tracking_number && carrier ? carrier.trackingUrl(row.tracking_number) : null,
    status: row.status,
    shippedAt: row.shipped_at ? new Date(row.shipped_at).toISOString() : null,
    deliveredAt: row.delivered_at ? new Date(row.delivered_at).toISOString() : null,
    estimatedDeliveryAt: row.estimated_delivery_at
      ? new Date(row.estimated_delivery_at).toISOString()
      : null,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

async function moveOrder(client, order, to, changedBy, reason) {
  if (!to || order.status === to) return;
  await client.query(`UPDATE orders SET status = $2::order_status WHERE id = $1`, [order.id, to]);
  await client.query(
    `INSERT INTO order_status_history (tenant_id, store_id, order_id, from_status, to_status, changed_by, reason)
     VALUES ($1, $2, $3, $4::order_status, $5::order_status, $6, $7)`,
    [order.tenant_id, order.store_id, order.id, order.status, to, changedBy || null, reason],
  );
  order.status = to;
}

/** Staff create a shipment for a paid / confirmed order. One active shipment per order. */
export async function createShipment(pool, carrier, ctx, { orderId }) {
  return withTenantContext(pool, ctx, async (client) => {
    const { rows } = await client.query(
      `SELECT id, tenant_id, store_id, status FROM orders WHERE id = $1 FOR UPDATE`,
      [orderId],
    );
    const order = rows[0];
    if (!order) throw httpError(404, 'ORDER_NOT_FOUND', 'Order not found');
    if (!['confirmed', 'processing'].includes(order.status)) {
      throw httpError(
        409,
        'ORDER_NOT_SHIPPABLE',
        `Order is ${order.status}; only confirmed orders can be shipped`,
      );
    }
    const existing = await client.query(
      `SELECT ${SHIPMENT_COLUMNS} FROM shipments WHERE order_id = $1 AND status <> 'failed' LIMIT 1`,
      [orderId],
    );
    if (existing.rows[0])
      throw httpError(409, 'SHIPMENT_EXISTS', 'This order already has a shipment');

    const inserted = await client.query(
      `INSERT INTO shipments (tenant_id, store_id, order_id, carrier, status)
       VALUES ($1, $2, $3, $4, 'pending') RETURNING ${SHIPMENT_COLUMNS}`,
      [order.tenant_id, order.store_id, order.id, carrier.name],
    );
    const shipment = inserted.rows[0];
    const booking = await carrier.bookShipment({ shipmentId: shipment.id });
    const booked = await client.query(
      `UPDATE shipments SET tracking_number = $2, estimated_delivery_at = $3 WHERE id = $1 RETURNING ${SHIPMENT_COLUMNS}`,
      [shipment.id, booking.trackingNumber, booking.estimatedDeliveryAt],
    );
    await moveOrder(client, order, 'processing', ctx.userId, 'Shipment created');
    return booked.rows[0];
  });
}

/** Staff move a shipment to its next status. Keeps the order and COD payment in step. */
export async function updateShipmentStatus(pool, ctx, { shipmentId, to }) {
  const result = await withTenantContext(pool, ctx, async (client) => {
    const { rows } = await client.query(
      `SELECT ${SHIPMENT_COLUMNS} FROM shipments WHERE id = $1 FOR UPDATE`,
      [shipmentId],
    );
    const shipment = rows[0];
    if (!shipment) throw httpError(404, 'SHIPMENT_NOT_FOUND', 'Shipment not found');
    if (!(SHIPMENT_TRANSITIONS[shipment.status] || []).includes(to)) {
      throw httpError(
        409,
        'INVALID_SHIPMENT_TRANSITION',
        `Shipment cannot move from "${shipment.status}" to "${to}"`,
      );
    }

    const updated = await client.query(
      `UPDATE shipments
          SET status = $2::shipment_status,
              shipped_at = CASE WHEN $2::shipment_status = 'shipped' THEN NOW() ELSE shipped_at END,
              delivered_at = CASE WHEN $2::shipment_status = 'delivered' THEN NOW() ELSE delivered_at END
        WHERE id = $1 RETURNING ${SHIPMENT_COLUMNS}`,
      [shipmentId, to],
    );

    const orderRes = await client.query(
      `SELECT id, tenant_id, store_id, status FROM orders WHERE id = $1 FOR UPDATE`,
      [shipment.order_id],
    );
    const order = orderRes.rows[0];
    await moveOrder(client, order, ORDER_STATUS_FOR[to], ctx.userId, `Shipment ${to}`);

    let codPayment = null;
    if (to === 'delivered') {
      const cod = await client.query(
        `SELECT id FROM payments WHERE order_id = $1 AND method = 'cod' AND status = 'pending' LIMIT 1`,
        [order.id],
      );
      if (cod.rows[0])
        codPayment = await applyPaymentStatus(client, {
          paymentId: cod.rows[0].id,
          to: 'completed',
        });
    }
    return { shipment: updated.rows[0], codPayment };
  });

  // Events go out only after the transaction has committed.
  const s = result.shipment;
  const payload = {
    shipmentId: s.id,
    orderId: s.order_id,
    tenantId: s.tenant_id,
    storeId: s.store_id,
    trackingNumber: s.tracking_number,
  };
  if (to === 'shipped') publishShipment(SHIPMENT_EVENTS.SHIPPED, payload);
  if (to === 'delivered') publishShipment(SHIPMENT_EVENTS.DELIVERED, payload);
  if (to === 'failed') publishShipment(SHIPMENT_EVENTS.FAILED, payload);
  publishPaymentChange(result.codPayment);
  return result.shipment;
}

/** Staff screen: shipments for the logged-in store, newest first. */
export async function listShipments(pool, ctx, { status, page, pageSize }) {
  return withTenantContext(pool, ctx, async (client) => {
    const params = [];
    let where = '';
    if (status) {
      params.push(status);
      where = `WHERE s.status = $${params.length}::shipment_status`;
    }
    const countRes = await client.query(
      `SELECT COUNT(*)::int AS total FROM shipments s ${where}`,
      params,
    );
    params.push(pageSize, (page - 1) * pageSize);
    const { rows } = await client.query(
      `SELECT s.*, o.order_number
         FROM shipments s JOIN orders o ON o.id = s.order_id
         ${where}
        ORDER BY s.created_at DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return { rows, total: countRes.rows[0].total };
  });
}

/** Tracking for one order: the customer who owns it, or staff of the store. */
export async function getShipmentForOrder(pool, ctx, orderId) {
  return withTenantContext(pool, ctx, async (client) => {
    const { rows } = await client.query(
      `SELECT ${SHIPMENT_COLUMNS} FROM shipments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [orderId],
    );
    if (!rows[0]) throw httpError(404, 'SHIPMENT_NOT_FOUND', 'No shipment for this order yet');
    return rows[0];
  });
}
