/**
 * Payments routes (T6.1). Mount at /api/v1/payments.
 */
import { Router } from 'express';
import { z } from 'zod';
import { getAppPool } from '../../db/pool.js';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import { createGateway } from './gateways/index.js';
import { asyncRoute, ok, parseOr400, tenantContextFromUser } from './payments.http.js';
import { createPayment, getPayment, toPaymentDto } from './payments.service.js';
import { handleWebhook } from './payments.webhooks.js';

const createPaymentSchema = z
  .object({
    orderId: z.string().uuid(),
    method: z.enum(['gateway', 'cod']),
  })
  .strict(); // rejects an "amount" or any other field sent by the browser

const simulateSchema = z
  .object({
    outcome: z.enum(['completed', 'failed']),
  })
  .strict();

const idParam = z.object({ id: z.string().uuid() });

export function createPaymentsRouter({ pool, gateway } = {}) {
  const router = Router();
  const db = () => pool || getAppPool();
  const activeGateway = gateway || createGateway();

  router.post(
    '/',
    requireAuth,
    requireRole('customer'),
    asyncRoute(async (req, res) => {
      const body = parseOr400(createPaymentSchema, req.body);
      const returnUrl = `${(process.env.FRONTEND_BASE_URL || process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',')[0].trim()}/orders/${body.orderId}/confirmation`;
      const result = await createPayment(db(), activeGateway, tenantContextFromUser(req.user), {
        ...body,
        returnUrl,
      });
      return ok(
        res,
        { payment: toPaymentDto(result.payment), redirectUrl: result.redirectUrl },
        { created: result.created },
        result.created ? 201 : 200,
      );
    }),
  );

  router.get(
    '/:id',
    requireAuth,
    asyncRoute(async (req, res) => {
      const { id } = parseOr400(idParam, req.params);
      const row = await getPayment(db(), tenantContextFromUser(req.user), id);
      return ok(res, toPaymentDto(row));
    }),
  );

  // Demo-only helper: allows authenticated customers to simulate fake gateway payments.
  // Never enable this on a site that accepts real customer payments.
  if (activeGateway.name === 'fake' && process.env.PAYMENT_SIMULATION_ENABLED === 'true') {
    router.post(
      '/:id/simulate',
      requireAuth,
      requireRole('customer'),
      asyncRoute(async (req, res) => {
        const { id } = parseOr400(idParam, req.params);
        const { outcome } = parseOr400(simulateSchema, req.body);
        const payment = await getPayment(db(), tenantContextFromUser(req.user), id);
        if (payment.method !== 'gateway' || !payment.provider_payment_id) {
          return res.status(409).json({
            error: {
              code: 'PAYMENT_NOT_SIMULATABLE',
              message: 'Only pending gateway payments can be simulated',
            },
          });
        }
        const webhook = activeGateway.buildWebhook({
          providerPaymentId: payment.provider_payment_id,
          type: outcome,
          amountPkr: String(payment.amount_pkr),
          metadata: {
            paymentId: payment.id,
            tenantId: payment.tenant_id,
            storeId: payment.store_id,
          },
          reason: outcome === 'failed' ? 'Simulated decline in sandbox' : undefined,
        });
        const result = await handleWebhook(db(), activeGateway, {
          rawBody: webhook.rawBody,
          headers: webhook.headers,
        });
        return ok(res, {
          outcome: result.outcome,
          payment: toPaymentDto(result.payment),
        });
      }),
    );
  }

  return router;
}
