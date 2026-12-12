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

const createPaymentSchema = z
  .object({
    orderId: z.string().uuid(),
    method: z.enum(['gateway', 'cod']),
  })
  .strict(); // rejects an "amount" or any other field sent by the browser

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
      const returnUrl = `${(process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',')[0]}/orders/${body.orderId}`;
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

  return router;
}
