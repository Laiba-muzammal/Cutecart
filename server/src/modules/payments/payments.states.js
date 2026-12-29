/**
 * Payment state rules (T6.1). See SPEC.md section 3.
 *
 * The values match the `payment_status` enum in migration 001.
 * Only the changes listed in TRANSITIONS are allowed; everything else is rejected.
 */

export const PAYMENT_STATUSES = Object.freeze([
  'pending',
  'authorized',
  'completed',
  'failed',
  'refunded',
]);

/** Statuses that count as the order's one "live" payment (SPEC.md R1). */
export const LIVE_PAYMENT_STATUSES = Object.freeze(['pending', 'authorized', 'completed']);

export const TRANSITIONS = Object.freeze({
  pending: Object.freeze(['authorized', 'completed', 'failed']),
  authorized: Object.freeze(['completed', 'failed']),
  completed: Object.freeze(['refunded']),
  failed: Object.freeze([]),
  refunded: Object.freeze([]),
});

export class PaymentStateError extends Error {
  constructor(from, to) {
    super(`Payment cannot move from "${from}" to "${to}"`);
    this.name = 'PaymentStateError';
    this.code = 'INVALID_PAYMENT_TRANSITION';
    this.status = 409;
  }
}

export function isPaymentStatus(value) {
  return PAYMENT_STATUSES.includes(value);
}

export function canTransition(from, to) {
  if (!isPaymentStatus(from) || !isPaymentStatus(to)) return false;
  return TRANSITIONS[from].includes(to);
}

/** Throws PaymentStateError unless `from -> to` is an allowed change. */
export function assertTransition(from, to) {
  if (!canTransition(from, to)) throw new PaymentStateError(from, to);
}

export function isLive(status) {
  return LIVE_PAYMENT_STATUSES.includes(status);
}
