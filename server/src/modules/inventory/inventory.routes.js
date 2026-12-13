import express from 'express';
import { getAppPool } from '../../db/pool.js';
import { variantIdParamSchema } from './inventory.schema.js';
import { getVariantStock } from './inventory.service.js';

/**
 * Create the Inventory Express router (T4.4).
 * Mount at `/api/v1/inventory`.
 */
export function createInventoryRouter({ pool } = {}) {
  const router = express.Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/:variantId', async (req, res) => {
    const parsed = variantIdParamSchema.safeParse(req.params);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid variantId',
        },
      });
    }

    try {
      const dbPool = pool || getAppPool();
      const result = await getVariantStock(dbPool, parsed.data.variantId);
      if (!result) {
        return res.status(404).json({
          error: {
            code: 'NOT_FOUND',
            message: 'Variant inventory not found',
          },
        });
      }
      return res.status(200).json(result);
    } catch (err) {
      console.error('[inventory:getVariantStock]', err.message);
      return res.status(500).json({
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to load variant inventory',
        },
      });
    }
  });

  return router;
}
