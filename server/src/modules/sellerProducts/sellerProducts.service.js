import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { withTenantContext } from '../../db/pool.js';
import { audit } from '../auth/audit.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_UPLOAD_DIR = path.resolve(
  __dirname,
  '../../../../client/public/assets/uploads'
);
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

function slugify(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/**
 * Validate image buffer using magic bytes (never trusts filename or header alone).
 */
export function detectImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: '.jpg' };
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: '.png' };
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: '.webp' };
  }

  return null;
}

/**
 * Validate, optionally resize (if `sharp` is installed), and store an uploaded image.
 */
export async function storeProductImage(
  buffer,
  declaredMimeType,
  { uploadDir = DEFAULT_UPLOAD_DIR } = {}
) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    const err = new Error('Uploaded file is empty');
    err.status = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  if (buffer.length > MAX_IMAGE_BYTES) {
    const err = new Error(`Image exceeds maximum size of ${MAX_IMAGE_BYTES / (1024 * 1024)} MB`);
    err.status = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  const detected = detectImageType(buffer);
  if (!detected || (declaredMimeType && declaredMimeType !== detected.mimeType)) {
    const err = new Error('Invalid image file. Only valid JPEG, PNG, or WebP images are allowed.');
    err.status = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  const outputBuffer = await sharp(buffer)
    .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
    .toBuffer();

  await fs.mkdir(uploadDir, { recursive: true });
  const filename = `${crypto.randomUUID()}${detected.ext}`;
  await fs.writeFile(path.join(uploadDir, filename), outputBuffer);

  return {
    imageUrl: `/assets/uploads/${filename}`,
    mimeType: detected.mimeType,
    sizeBytes: outputBuffer.length,
    resized: true,
  };
}

export async function listSellerProducts(pool, user, { page = 1, pageSize = 20 }) {
  const offset = (page - 1) * pageSize;

  const rows = await withTenantContext(pool, user, async (client) => {
    const res = await client.query(
      `SELECT
         p.id,
         p.name,
         p.slug,
         p.description,
         p.status,
         p.image_url,
         p.is_bestseller,
         p.created_at,
         p.updated_at,
         c.id AS category_id,
         c.name AS category_name,
         c.slug AS category_slug,
         COALESCE(MIN(v.price_pkr), 0)::numeric(12,2) AS min_price_pkr,
         COALESCE(SUM(GREATEST(0, COALESCE(i.stock_quantity - i.reserved_quantity, 0))), 0)::int AS available_stock,
         COUNT(v.id)::int AS variant_count,
         COUNT(*) OVER()::int AS total_count
       FROM products p
       INNER JOIN categories c ON c.id = p.category_id
       LEFT JOIN variants v ON v.product_id = p.id AND v.deleted_at IS NULL
       LEFT JOIN inventory i ON i.variant_id = v.id
       WHERE p.tenant_id = $1::uuid
         AND p.store_id = $2::uuid
         AND p.deleted_at IS NULL
       GROUP BY p.id, c.id
       ORDER BY p.created_at DESC
       LIMIT $3 OFFSET $4`,
      [user.tenantId, user.storeId, pageSize, offset]
    );
    return res.rows;
  });

  const total = rows.length > 0 ? rows[0].total_count : 0;
  return {
    data: rows.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      description: r.description,
      status: r.status,
      imageUrl: r.image_url,
      price: Number(r.min_price_pkr).toFixed(2),
      currency: 'PKR',
      availableStock: r.available_stock,
      variantCount: r.variant_count,
      isBestseller: r.is_bestseller,
      category: { id: r.category_id, name: r.category_name, slug: r.category_slug },
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    })),
    meta: {
      page,
      pageSize,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
      storeId: user.storeId,
    },
  };
}

export async function createSellerProduct(pool, user, input) {
  const slug = input.slug || `${slugify(input.name)}-${crypto.randomBytes(2).toString('hex')}`;

  return withTenantContext(pool, user, async (client) => {
    const { rows: prodRows } = await client.query(
      `INSERT INTO products (
         tenant_id, store_id, category_id, name, slug, description,
         status, image_url, is_bestseller, published_at
       )
       VALUES (
         $1::uuid, $2::uuid, $3::uuid, $4, $5, $6,
         $7::product_status, $8, $9,
         CASE WHEN $7 = 'published' THEN NOW() ELSE NULL END
       )
       RETURNING id, name, slug, description, status, image_url, is_bestseller, created_at`,
      [
        user.tenantId,
        user.storeId,
        input.categoryId,
        input.name,
        slug,
        input.description || '',
        input.status,
        input.imageUrl || null,
        Boolean(input.isBestseller),
      ]
    );

    const product = prodRows[0];
    const variants = [];

    for (const v of input.variants) {
      const { rows: varRows } = await client.query(
        `INSERT INTO variants (
           tenant_id, store_id, product_id, sku, title, price_pkr, color, size, currency
         )
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6::numeric, $7, $8, 'PKR')
         RETURNING id, sku, title, price_pkr, color, size, currency`,
        [
          user.tenantId,
          user.storeId,
          product.id,
          v.sku,
          v.title,
          v.pricePkr,
          v.color || null,
          v.size || null,
        ]
      );

      const variant = varRows[0];
      await client.query(
        `INSERT INTO inventory (tenant_id, store_id, variant_id, stock_quantity, reserved_quantity, low_stock_threshold)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, 0, $5)`,
        [user.tenantId, user.storeId, variant.id, v.stock, v.lowStockThreshold]
      );

      variants.push({
        id: variant.id,
        sku: variant.sku,
        title: variant.title,
        price: Number(variant.price_pkr).toFixed(2),
        currency: 'PKR',
        color: variant.color,
        size: variant.size,
        availableStock: v.stock,
      });
    }

    return {
      data: {
        id: product.id,
        name: product.name,
        slug: product.slug,
        description: product.description,
        status: product.status,
        imageUrl: product.image_url,
        isBestseller: product.is_bestseller,
        variants,
        createdAt: new Date(product.created_at).toISOString(),
      },
      meta: { storeId: user.storeId },
    };
  });
}

export async function updateSellerProduct(pool, user, productId, patch, req = null) {
  let priceChangeMeta = null;

  const result = await withTenantContext(pool, user, async (client) => {
    const sets = [];
    const values = [productId, user.tenantId, user.storeId];
    const add = (val) => {
      values.push(val);
      return `$${values.length}`;
    };

    if (patch.categoryId !== undefined) sets.push(`category_id = ${add(patch.categoryId)}::uuid`);
    if (patch.name !== undefined) sets.push(`name = ${add(patch.name)}`);
    if (patch.description !== undefined) sets.push(`description = ${add(patch.description)}`);
    if (patch.status !== undefined) {
      const sParam = add(patch.status);
      sets.push(`status = ${sParam}::product_status`);
      sets.push(`published_at = CASE WHEN ${sParam} = 'published' THEN COALESCE(published_at, NOW()) ELSE published_at END`);
    }
    if (patch.imageUrl !== undefined) sets.push(`image_url = ${add(patch.imageUrl)}`);
    if (patch.isBestseller !== undefined) sets.push(`is_bestseller = ${add(patch.isBestseller)}`);
    sets.push(`updated_at = NOW()`);

    const { rows } = await client.query(
      `UPDATE products
       SET ${sets.join(', ')}
       WHERE id = $1::uuid
         AND tenant_id = $2::uuid
         AND store_id = $3::uuid
         AND deleted_at IS NULL
       RETURNING id, name, slug, description, status, image_url, is_bestseller, updated_at`,
      values
    );

    if (rows.length === 0) return null;

    if (patch.pricePkr !== undefined) {
      const targetVariantRes = await client.query(
        patch.variantId
          ? `SELECT id, price_pkr FROM variants WHERE id = $1::uuid AND product_id = $2::uuid AND tenant_id = $3::uuid AND store_id = $4::uuid AND deleted_at IS NULL LIMIT 1`
          : `SELECT id, price_pkr FROM variants WHERE product_id = $1::uuid AND tenant_id = $2::uuid AND store_id = $3::uuid AND deleted_at IS NULL ORDER BY created_at ASC LIMIT 1`,
        patch.variantId
          ? [patch.variantId, productId, user.tenantId, user.storeId]
          : [productId, user.tenantId, user.storeId]
      );
      if (targetVariantRes.rows[0]) {
        const targetVar = targetVariantRes.rows[0];
        await client.query(
          `UPDATE variants SET price_pkr = $1::numeric, updated_at = NOW()
            WHERE id = $2::uuid AND tenant_id = $3::uuid AND store_id = $4::uuid`,
          [patch.pricePkr, targetVar.id, user.tenantId, user.storeId]
        );
        if (String(targetVar.price_pkr) !== String(patch.pricePkr)) {
          priceChangeMeta = {
            variantId: targetVar.id,
            oldPricePkr: String(targetVar.price_pkr),
            newPricePkr: String(patch.pricePkr),
          };
        }
      }
    }

    const r = rows[0];
    return {
      data: {
        id: r.id,
        name: r.name,
        slug: r.slug,
        description: r.description,
        status: r.status,
        imageUrl: r.image_url,
        isBestseller: r.is_bestseller,
        ...(priceChangeMeta ? { price: priceChangeMeta.newPricePkr } : {}),
        updatedAt: new Date(r.updated_at).toISOString(),
      },
      meta: { storeId: user.storeId },
    };
  });

  if (result && priceChangeMeta) {
    await audit.record(pool, {
      actorId: user.id || user.userId,
      role: user.role,
      action: 'product.price_changed',
      resourceType: 'product',
      resourceId: productId,
      tenantId: user.tenantId,
      storeId: user.storeId,
      metadata: priceChangeMeta,
      req,
    });
  }

  return result;
}

export async function deleteSellerProduct(pool, user, productId) {
  return withTenantContext(pool, user, async (client) => {
    const { rows } = await client.query(
      `UPDATE products
       SET deleted_at = NOW(),
           status = 'archived',
           updated_at = NOW()
       WHERE id = $1::uuid
         AND tenant_id = $2::uuid
         AND store_id = $3::uuid
         AND deleted_at IS NULL
       RETURNING id, deleted_at`,
      [productId, user.tenantId, user.storeId]
    );

    if (rows.length === 0) return null;
    return {
      data: {
        id: rows[0].id,
        deleted: true,
        deletedAt: new Date(rows[0].deleted_at).toISOString(),
      },
      meta: { storeId: user.storeId },
    };
  });
}
