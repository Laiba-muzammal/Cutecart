/**
 * Shipment events (T6.4), same in-process EventEmitter style as payment events.
 * Notifications (T7.1) listen to these.
 */
import { EventEmitter } from 'node:events';

export const SHIPMENT_EVENTS = Object.freeze({
  SHIPPED: 'shipment.shipped',
  DELIVERED: 'shipment.delivered',
  FAILED: 'shipment.failed',
});

export const shipmentEvents = new EventEmitter();

export function publishShipment(name, payload) {
  if (!Object.values(SHIPMENT_EVENTS).includes(name))
    throw new Error(`Unknown shipment event "${name}"`);
  for (const field of ['shipmentId', 'orderId', 'tenantId', 'storeId']) {
    if (!payload?.[field]) throw new Error(`Event "${name}" is missing ${field}`);
  }
  shipmentEvents.emit(name, Object.freeze({ ...payload, occurredAt: new Date().toISOString() }));
}
