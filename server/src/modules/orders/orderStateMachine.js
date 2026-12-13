export const ORDER_STATUSES = [
  'pending_payment',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'returned',
];

export const ALLOWED_ORDER_TRANSITIONS = Object.freeze({
  pending_payment: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered', 'returned'],
  delivered: ['returned'],
  cancelled: [],
  returned: [],
});

export function canTransitionOrderStatus(fromStatus, toStatus) {
  const allowed = ALLOWED_ORDER_TRANSITIONS[fromStatus];
  if (!allowed) return false;
  return allowed.includes(toStatus);
}

export function assertOrderTransition(fromStatus, toStatus) {
  if (!canTransitionOrderStatus(fromStatus, toStatus)) {
    const err = new Error(`Order cannot transition from "${fromStatus}" to "${toStatus}"`);
    err.status = 409;
    err.code = 'INVALID_STATUS_TRANSITION';
    throw err;
  }
}
