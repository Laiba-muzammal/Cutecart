/**
 * Payment events (SPEC.md section 6).
 *
 * In-process EventEmitter for now, the same approach M4 uses for `stock.low`.
 * Other modules listen with: paymentEvents.on('payment.completed', handler)
 * The transport can move to pg-boss later without changing callers of publish().
 */
import { EventEmitter } from 'node:events';

export const PAYMENT_EVENTS = Object.freeze({
  COMPLETED: 'payment.completed',
  FAILED: 'payment.failed',
  REFUND_COMPLETED: 'refund.completed',
});

const REQUIRED_FIELDS = {
  [PAYMENT_EVENTS.COMPLETED]: [
    'paymentId',
    'orderId',
    'tenantId',
    'storeId',
    'amountPkr',
    'method',
  ],
  [PAYMENT_EVENTS.FAILED]: ['paymentId', 'orderId', 'tenantId', 'storeId', 'reason'],
  [PAYMENT_EVENTS.REFUND_COMPLETED]: [
    'refundId',
    'paymentId',
    'orderId',
    'tenantId',
    'storeId',
    'amountPkr',
  ],
};

export const paymentEvents = new EventEmitter();

/** Publishes a payment event after checking its name and required payload fields. */
export function publish(name, payload) {
  const required = REQUIRED_FIELDS[name];
  if (!required) throw new Error(`Unknown payment event "${name}"`);
  const missing = required.filter(
    (field) => payload?.[field] === undefined || payload?.[field] === null,
  );
  if (missing.length) throw new Error(`Event "${name}" is missing: ${missing.join(', ')}`);
  paymentEvents.emit(name, Object.freeze({ ...payload, occurredAt: new Date().toISOString() }));
}
