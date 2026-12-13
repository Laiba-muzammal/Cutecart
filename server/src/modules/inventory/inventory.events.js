import { EventEmitter } from 'node:events';

/**
 * Shared inventory event bus (T4.4).
 * Emits `stock.low` when available stock (stock_quantity - reserved_quantity) <= low_stock_threshold.
 */
export const inventoryEvents = new EventEmitter();
