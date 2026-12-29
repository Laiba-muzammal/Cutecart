/**
 * Picks the active payment gateway adapter (SPEC.md section 4).
 * Set PAYMENT_GATEWAY in .env. Only `fake` exists until the team chooses a sandbox gateway.
 */
import { createFakeGateway } from './fake.gateway.js';
import { createStripeGateway } from './stripe.gateway.js';

const FACTORIES = {
  fake: () => createFakeGateway({ webhookSecret: process.env.PAYMENT_WEBHOOK_SECRET || undefined }),
  stripe: () => createStripeGateway(),
};

export const REQUIRED_GATEWAY_FUNCTIONS = Object.freeze([
  'createPayment',
  'verifyWebhook',
  'getPaymentStatus',
  'refund',
]);

export function createGateway(name = process.env.PAYMENT_GATEWAY || 'fake') {
  const factory = FACTORIES[name];
  if (!factory)
    throw new Error(
      `Unknown PAYMENT_GATEWAY "${name}". Available: ${Object.keys(FACTORIES).join(', ')}`,
    );
  const gateway = factory();
  for (const fn of REQUIRED_GATEWAY_FUNCTIONS) {
    if (typeof gateway[fn] !== 'function') throw new Error(`Gateway "${name}" is missing ${fn}()`);
  }
  return gateway;
}
