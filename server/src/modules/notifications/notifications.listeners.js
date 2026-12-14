/**
 * Connects events to notifications (T7.1).
 *
 * Listens to:  payment.completed, payment.failed, refund.completed (M6 payments)
 *              shipment.shipped, shipment.delivered               (M6 fulfillment)
 *              stock.low                                           (M4 inventory, passed in as inventoryEvents)
 *              order.placed, order.confirmed, order.cancelled      (M5 orders, passed in as orderEvents)
 *
 * A failing handler is logged and never crashes the request that published the event.
 */
import { withTenantContext } from '../../db/pool.js';
import { storeSystemContext } from '../payments/payments.http.js';
import { PAYMENT_EVENTS, paymentEvents } from '../payments/payments.events.js';
import { SHIPMENT_EVENTS, shipmentEvents } from '../fulfillment/fulfillment.events.js';
import { notify } from './notifications.service.js';

async function loadOrder(pool, { orderId, tenantId, storeId }) {
  return withTenantContext(pool, storeSystemContext(tenantId, storeId), async (client) => {
    const { rows } = await client.query(
      `SELECT id, user_id, order_number FROM orders WHERE id = $1`,
      [orderId],
    );
    return rows[0] || null;
  });
}

/** M4's stock.low event carries only IDs and numbers; look up the SKU and product name for the email. */
async function loadVariant(pool, { tenantId, storeId, variantId }) {
  if (!variantId) return null;
  return withTenantContext(pool, storeSystemContext(tenantId, storeId), async (client) => {
    const { rows } = await client.query(
      `SELECT v.sku, p.name AS product_name FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = $1`,
      [variantId],
    );
    return rows[0] || null;
  });
}

async function storeAdmins(pool, { tenantId, storeId }) {
  const { rows } = await withTenantContext(pool, storeSystemContext(tenantId, storeId), (client) =>
    client.query(
      `SELECT DISTINCT user_id FROM memberships
        WHERE tenant_id = $1 AND (store_id = $2 OR store_id IS NULL) AND role IN ('seller', 'staff') AND is_active`,
      [tenantId, storeId],
    ),
  );
  return rows.map((r) => r.user_id);
}

export function registerNotificationListeners({
  pool,
  mailer,
  inventoryEvents = null,
  orderEvents = null,
  logger = console,
}) {
  const inFlight = new Set();
  const subscriptions = [];

  const on = (emitter, eventName, handler) => {
    const wrapped = (event) => {
      const job = Promise.resolve()
        .then(() => handler(event))
        .catch((err) => logger.error?.(`[notifications] ${eventName} failed: ${err.message}`))
        .finally(() => inFlight.delete(job));
      inFlight.add(job);
    };
    emitter.on(eventName, wrapped);
    subscriptions.push(() => emitter.off(eventName, wrapped));
  };

  const toCustomer =
    (template, extra = () => ({})) =>
    async (event) => {
      const order = await loadOrder(pool, event);
      if (!order) return;
      await notify(pool, mailer, {
        userId: order.user_id,
        tenantId: event.tenantId,
        storeId: event.storeId,
        template,
        payload: { orderId: order.id, orderNumber: order.order_number, ...extra(event) },
      });
    };

  on(
    paymentEvents,
    PAYMENT_EVENTS.COMPLETED,
    toCustomer('payment_completed', (e) => ({ amountPkr: e.amountPkr })),
  );
  on(paymentEvents, PAYMENT_EVENTS.FAILED, toCustomer('payment_failed'));
  on(
    paymentEvents,
    PAYMENT_EVENTS.REFUND_COMPLETED,
    toCustomer('refund_completed', (e) => ({ amountPkr: e.amountPkr })),
  );
  on(
    shipmentEvents,
    SHIPMENT_EVENTS.SHIPPED,
    toCustomer('shipment_shipped', (e) => ({ trackingNumber: e.trackingNumber })),
  );
  on(shipmentEvents, SHIPMENT_EVENTS.DELIVERED, toCustomer('shipment_delivered'));

  if (inventoryEvents) {
    on(inventoryEvents, 'stock.low', async (event) => {
      if (!event?.tenantId || !event?.storeId) {
        logger.warn?.('[notifications] stock.low event has no tenantId/storeId; skipped');
        return;
      }
      const variant = await loadVariant(pool, event);
      for (const userId of await storeAdmins(pool, event)) {
        await notify(pool, mailer, {
          userId,
          tenantId: event.tenantId,
          storeId: event.storeId,
          template: 'stock_low',
          payload: {
            variantId: event.variantId,
            sku: event.sku ?? variant?.sku,
            productName: event.productName ?? variant?.product_name,
            // M4 sends availableStock / lowStockThreshold; other names kept for safety.
            available: event.availableStock ?? event.available ?? event.availableQuantity,
            threshold: event.lowStockThreshold ?? event.threshold,
          },
        });
      }
    });
  }

  if (orderEvents) {
    const notifyOrder = (template) => async (order) => {
      if (!order?.userId || !order?.tenantId || !order?.storeId) return;
      await notify(pool, mailer, {
        userId: order.userId,
        tenantId: order.tenantId,
        storeId: order.storeId,
        template,
        payload: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          totalPkr: order.totalPkr,
        },
      });
    };
    on(orderEvents, 'order.placed', async (order) => {
      if (order?.status === 'pending_payment') {
        await notifyOrder('order_placed')(order);
      }
    });
    on(orderEvents, 'order.confirmed', notifyOrder('order_confirmed'));
    on(orderEvents, 'order.cancelled', notifyOrder('order_cancelled'));
  }

  return {
    /** Waits until every notification started so far has finished (used by tests and graceful shutdown). */
    async drain() {
      while (inFlight.size) await Promise.all([...inFlight]);
    },
    stop() {
      subscriptions.forEach((off) => off());
    },
  };
}

/** Registers the email retry job on M2's pg-boss queue (every minute). */
export async function registerNotificationJobs(queue, { pool, mailer, deliverPendingEmails }) {
  const QUEUE = 'notifications.retry-emails';
  await queue.work(QUEUE, async () => deliverPendingEmails(pool, mailer));
  await queue.schedule(QUEUE, '* * * * *', { source: 'cron' });
  return QUEUE;
}
