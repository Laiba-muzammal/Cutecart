/**
 * Mock courier adapter (T6.4). Same idea as the payment gateway adapter:
 * a real courier (TCS, Leopards, etc.) can replace this file later without changing the service.
 */
import crypto from 'node:crypto';

export function createMockCarrier() {
  return {
    name: 'mock_carrier',
    /** Books a shipment and returns a tracking number. */
    async bookShipment({ shipmentId }) {
      if (!shipmentId) throw new Error('shipmentId is required');
      const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
      const estimatedDeliveryAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
      return { trackingNumber: `MOCK-${suffix}`, estimatedDeliveryAt };
    },
    trackingUrl(trackingNumber) {
      return `https://mock-carrier.local/track/${encodeURIComponent(trackingNumber)}`;
    },
  };
}
