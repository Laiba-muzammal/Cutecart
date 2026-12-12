/**
 * Payment webhook route (T6.2). Mount BEFORE express.json() in app.js:
 *   app.use('/api/v1/payments/webhooks', createPaymentWebhookRouter({ pool: appPool }));
 * because the signature must be checked on the exact raw bytes the gateway sent.
 * No login: the gateway is not a user. Trust comes only from the verified signature.
 */
import express, { Router } from 'express';
import { getAppPool } from '../../db/pool.js';
import { createGateway } from './gateways/index.js';
import { asyncRoute, httpError } from './payments.http.js';
import { handleWebhook } from './payments.webhooks.js';

export function createPaymentWebhookRouter({ pool, gateway, logger = console } = {}) {
  const router = Router();
  const db = () => pool || getAppPool();
  const activeGateway = gateway || createGateway();

  router.post(
    '/:provider',
    express.raw({ type: '*/*', limit: '64kb' }),
    asyncRoute(async (req, res) => {
      if (req.params.provider !== activeGateway.name) {
        throw httpError(404, 'UNKNOWN_PROVIDER', 'Unknown payment provider');
      }
      if (!Buffer.isBuffer(req.body)) {
        throw httpError(
          500,
          'WEBHOOK_BODY_PARSED',
          'Webhook route must be mounted before express.json()',
        );
      }
      const result = await handleWebhook(
        db(),
        activeGateway,
        { rawBody: req.body, headers: req.headers },
        logger,
      );
      // 200 for every accepted event (also duplicates) so the gateway stops retrying.
      return res.status(200).json({ data: { received: true, outcome: result.outcome }, meta: {} });
    }),
  );

  return router;
}
