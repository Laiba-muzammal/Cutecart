import express from 'express';
import { getAppPool } from '../../db/pool.js';
import { listProductsQuerySchema, productIdParamSchema } from './catalogue.schema.js';
import {
  getProductById,
  listCategories,
  listProducts,
  listProductVariants,
} from './catalogue.service.js';

/**
 * Create the Catalogue Express router (T4.1 + T4.2).
 * Mount at `/api/v1` (after `/api/v1/products/search`).
 */
export function createCatalogueRouter({ pool } = {}) {
  const router = express.Router();

  const setPublicCache = (res) => {
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  };

  router.get('/products', async (req, res) => {
    const parsed = listProductsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: firstIssue?.message || 'Invalid catalogue query parameters',
        },
      });
    }

    try {
      const dbPool = pool || getAppPool();
      const result = await listProducts(dbPool, parsed.data);
      setPublicCache(res);
      return res.status(200).json(result);
    } catch (err) {
      console.error('[catalogue:listProducts]', err.message);
      return res.status(500).json({
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to load products',
        },
      });
    }
  });

  router.get('/products/:id', async (req, res) => {
    const parsed = productIdParamSchema.safeParse(req.params);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid product ID',
        },
      });
    }

    try {
      const dbPool = pool || getAppPool();
      const result = await getProductById(dbPool, parsed.data.id);
      if (!result) {
        return res.status(404).json({
          error: {
            code: 'NOT_FOUND',
            message: 'Product not found',
          },
        });
      }
      setPublicCache(res);
      return res.status(200).json(result);
    } catch (err) {
      console.error('[catalogue:getProductById]', err.message);
      return res.status(500).json({
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to load product details',
        },
      });
    }
  });

  router.get('/products/:id/variants', async (req, res) => {
    const parsed = productIdParamSchema.safeParse(req.params);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid product ID',
        },
      });
    }

    try {
      const dbPool = pool || getAppPool();
      const result = await listProductVariants(dbPool, parsed.data.id);
      if (!result) {
        return res.status(404).json({
          error: {
            code: 'NOT_FOUND',
            message: 'Product not found',
          },
        });
      }
      setPublicCache(res);
      return res.status(200).json(result);
    } catch (err) {
      console.error('[catalogue:listProductVariants]', err.message);
      return res.status(500).json({
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to load product variants',
        },
      });
    }
  });

  router.get('/categories', async (_req, res) => {
    try {
      const dbPool = pool || getAppPool();
      const result = await listCategories(dbPool);
      setPublicCache(res);
      return res.status(200).json(result);
    } catch (err) {
      console.error('[catalogue:listCategories]', err.message);
      return res.status(500).json({
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to load categories',
        },
      });
    }
  });

  return router;
}
