/**
 * M6 wiring in one place, so app.js and server.js need only a few lines.
 *
 * app.js:
 *   mountM6Webhooks(app, { pool: appPool });   // BEFORE app.use(express.json(...))
 *   mountM6Routes(app, { pool: appPool });     // with the other /api/v1 routes
 * server.js:
 *   const m6 = await startM6Background({ pool: getAppPool() });  // listeners + retry/reconcile jobs
 *   m6.stop() on shutdown
 */
import { createGateway } from '../payments/gateways/index.js';
import { createPaymentsRouter } from '../payments/payments.routes.js';
import { createPaymentWebhookRouter } from '../payments/payments.webhook.routes.js';
import { reconcilePendingPayments, registerPaymentJobs } from '../payments/payments.webhooks.js';
import { createFulfillmentRouter } from '../fulfillment/fulfillment.routes.js';
import { createReturnsRouter } from '../returns/returns.routes.js';
import { createInvoicesRouter } from '../invoices/invoices.routes.js';
import { createReportsRouter } from '../reports/reports.routes.js';
import { createNotificationsRouter } from '../notifications/notifications.routes.js';
import {
  registerNotificationJobs,
  registerNotificationListeners,
} from '../notifications/notifications.listeners.js';
import { deliverPendingEmails } from '../notifications/notifications.service.js';
import { createMailer } from '../notifications/mailer.js';

let sharedGateway = null;
/** One gateway instance for the whole process (the fake gateway keeps its state in memory). */
export function getGateway() {
  sharedGateway ||= createGateway();
  return sharedGateway;
}

export function mountM6Webhooks(app, { pool, gateway = getGateway() } = {}) {
  app.use('/api/v1/payments/webhooks', createPaymentWebhookRouter({ pool, gateway }));
}

export function mountM6Routes(app, { pool, gateway = getGateway() } = {}) {
  app.use('/api/v1/payments', createPaymentsRouter({ pool, gateway }));
  app.use('/api/v1/shipments', createFulfillmentRouter({ pool }));
  app.use('/api/v1/returns', createReturnsRouter({ pool, gateway }));
  app.use('/api/v1/invoices', createInvoicesRouter({ pool }));
  app.use('/api/v1/reports', createReportsRouter({ pool }));
  app.use('/api/v1/notifications', createNotificationsRouter({ pool }));
}

/**
 * Starts notification listeners and the two background jobs:
 *  - notifications.retry-emails (every minute)
 *  - payments.reconcile (every 5 minutes)
 * With M2's pg-boss queue (pass `queue`) the jobs run there; without it a simple timer runs them.
 */
export async function startM6Background({
  pool,
  queue = null,
  gateway = getGateway(),
  mailer = createMailer(),
  logger = console,
} = {}) {
  // M4's stock.low and M5's order emitters, if those modules are merged; skipped quietly if not.
  const inventory = await import('../inventory/inventory.service.js').catch(() => null);
  const orders = await import('../orders/orders.events.js').catch(() => null);
  const listeners = registerNotificationListeners({
    pool,
    mailer,
    inventoryEvents: inventory?.inventoryEvents || null,
    orderEvents: orders?.orderEvents || null,
    logger,
  });

  const timers = [];
  if (queue) {
    await registerNotificationJobs(queue, { pool, mailer, deliverPendingEmails });
    await registerPaymentJobs(queue, { pool, gateway });
  } else {
    const every = (ms, fn) => {
      const t = setInterval(
        () => fn().catch((err) => logger.warn?.(`[m6:jobs] ${err.message}`)),
        ms,
      );
      t.unref();
      timers.push(t);
    };
    every(60 * 1000, () => deliverPendingEmails(pool, mailer));
    every(5 * 60 * 1000, () => reconcilePendingPayments(pool, gateway, { logger }));
  }

  return {
    async stop() {
      timers.forEach(clearInterval);
      listeners.stop();
      await listeners.drain();
    },
  };
}
