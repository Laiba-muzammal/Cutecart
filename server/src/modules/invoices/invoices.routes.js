/**
 * Invoice routes (T6.6). Mount at /api/v1/invoices.
 * GET /api/v1/invoices/:orderId -> application/pdf (owner customer, or staff of the store)
 */
import { Router } from 'express';
import { z } from 'zod';
import { getAppPool } from '../../db/pool.js';
import { requireAuth } from '../auth/auth.middleware.js';
import { asyncRoute, parseOr400, tenantContextFromUser } from '../payments/payments.http.js';
import { loadInvoiceData, renderInvoicePdf } from './invoices.service.js';

const orderParam = z.object({ orderId: z.string().uuid() });

export function createInvoicesRouter({ pool } = {}) {
  const router = Router();
  const db = () => pool || getAppPool();

  router.get(
    '/:orderId',
    requireAuth,
    asyncRoute(async (req, res) => {
      const { orderId } = parseOr400(orderParam, req.params);
      const data = await loadInvoiceData(db(), tenantContextFromUser(req.user), orderId);
      const pdf = renderInvoicePdf(data);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="invoice-${data.order.order_number}.pdf"`,
      );
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(200).send(pdf);
    }),
  );

  return router;
}
