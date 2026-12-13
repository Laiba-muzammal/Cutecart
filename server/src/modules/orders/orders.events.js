import { EventEmitter } from 'node:events';

/**
 * Shared order event bus (M5 -> M6 handoff).
 * Emits: `order.placed`, `order.confirmed`, `order.cancelled`, `order.status_changed`.
 */
export const orderEvents = new EventEmitter();
