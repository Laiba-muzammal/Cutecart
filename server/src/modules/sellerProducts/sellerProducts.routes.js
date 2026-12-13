import express from 'express';
import { getAppPool } from '../../db/pool.js';
import { requireAuth, requireRole, requireStoreContext } from '../auth/auth.middleware.js';
import {
  base64UploadSchema,
  createSellerProductSchema,
  listSellerProductsQuerySchema,
  productIdParamSchema,
  updateSellerProductSchema,
} from './sellerProducts.schema.js';
import {
  createSellerProduct,
  deleteSellerProduct,
  listSellerProducts,
  storeProductImage,
  updateSellerProduct,
} from './sellerProducts.service.js';

/**
 * Seller Product CRUD & Image Upload Router (T4.3).
 * Mount at `/api/v1/seller/products`.
 */
export function createSellerProductsRouter({ pool, uploadDir } = {}) {
  const router = express.Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.use(requireAuth, requireRole(['seller', 'staff']), requireStoreContext);

  router.get('/', async (req, res) => {
    const parsed = listSellerProductsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid pagination parameters',
        },
      });
    }

    try {
      const result = await listSellerProducts(pool || getAppPool(), req.user, parsed.data);
      return res.status(200).json(result);
    } catch (err) {
      console.error('[sellerProducts:list]', err.message);
      return res.status(500).json({
        error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to list seller products' },
      });
    }
  });

  router.post('/', async (req, res) => {
    const parsed = createSellerProductSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid product payload',
        },
      });
    }

    try {
      const result = await createSellerProduct(pool || getAppPool(), req.user, parsed.data);
      return res.status(201).json(result);
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({
          error: { code: 'CONFLICT', message: 'A product slug or SKU already exists in your store' },
        });
      }
      if (err.code === '23503') {
        return res.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: 'Invalid categoryId' },
        });
      }
      console.error('[sellerProducts:create]', err.message);
      return res.status(500).json({
        error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to create product' },
      });
    }
  });

  router.post(
    '/upload',
    express.raw({ type: ['image/*', 'application/octet-stream'], limit: '2mb' }),
    async (req, res) => {
      try {
        let buffer;
        let declaredMimeType = null;

        if (Buffer.isBuffer(req.body)) {
          buffer = req.body;
          declaredMimeType = req.header('content-type')?.split(';')[0]?.trim() || null;
          if (declaredMimeType === 'application/octet-stream') declaredMimeType = null;
        } else {
          const parsed = base64UploadSchema.safeParse(req.body);
          if (!parsed.success) {
            return res.status(400).json({
              error: {
                code: 'VALIDATION_ERROR',
                message: parsed.error.issues[0]?.message || 'Invalid image upload payload',
              },
            });
          }
          buffer = Buffer.from(parsed.data.dataBase64, 'base64');
          declaredMimeType = parsed.data.mimeType;
        }

        const stored = await storeProductImage(buffer, declaredMimeType, { uploadDir });
        return res.status(201).json({ data: stored, meta: { storeId: req.user.storeId } });
      } catch (err) {
        if (err.status === 400) {
          return res.status(400).json({
            error: { code: err.code || 'VALIDATION_ERROR', message: err.message },
          });
        }
        console.error('[sellerProducts:upload]', err.message);
        return res.status(500).json({
          error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to upload product image' },
        });
      }
    }
  );

  router.patch('/:id', async (req, res) => {
    const paramCheck = productIdParamSchema.safeParse(req.params);
    if (!paramCheck.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: paramCheck.error.issues[0]?.message },
      });
    }

    const bodyCheck = updateSellerProductSchema.safeParse(req.body);
    if (!bodyCheck.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: bodyCheck.error.issues[0]?.message },
      });
    }

    try {
      const updated = await updateSellerProduct(
        pool || getAppPool(),
        req.user,
        paramCheck.data.id,
        bodyCheck.data,
        req
      );
      if (!updated) {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Product not found in your store' },
        });
      }
      return res.status(200).json(updated);
    } catch (err) {
      console.error('[sellerProducts:update]', err.message);
      return res.status(500).json({
        error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to update product' },
      });
    }
  });

  router.delete('/:id', async (req, res) => {
    const paramCheck = productIdParamSchema.safeParse(req.params);
    if (!paramCheck.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: paramCheck.error.issues[0]?.message },
      });
    }

    try {
      const deleted = await deleteSellerProduct(
        pool || getAppPool(),
        req.user,
        paramCheck.data.id
      );
      if (!deleted) {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Product not found in your store' },
        });
      }
      return res.status(200).json(deleted);
    } catch (err) {
      console.error('[sellerProducts:delete]', err.message);
      return res.status(500).json({
        error: { code: 'INTERNAL_SERVER_ERROR', message: 'Failed to delete product' },
      });
    }
  });

  return router;
}
