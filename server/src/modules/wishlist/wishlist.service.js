import { withTenantContext } from '../../db/pool.js';

export async function listWishlist(pool, user) {
  const rows = await withTenantContext(
    pool,
    { userId: user.userId, role: user.role, tenantId: user.tenantId },
    async (client) => {
      const res = await client.query(
        `SELECT
           w.id,
           w.product_id,
           w.created_at,
           p.name,
           p.slug,
           p.image_url,
           p.is_bestseller,
           c.id AS category_id,
           c.name AS category_name,
           c.slug AS category_slug,
           s.id AS store_id,
           s.name AS store_name,
           s.slug AS store_slug,
           COALESCE(MIN(v.price_pkr), 0)::numeric(12,2) AS min_price_pkr,
           COALESCE(SUM(GREATEST(0, COALESCE(i.stock_quantity - i.reserved_quantity, 0))), 0)::int AS available_stock
         FROM wishlist w
         INNER JOIN products p ON p.id = w.product_id AND p.deleted_at IS NULL AND p.status = 'published'
         INNER JOIN stores s ON s.id = p.store_id AND s.tenant_id = p.tenant_id AND s.status = 'active' AND s.deleted_at IS NULL
         INNER JOIN categories c ON c.id = p.category_id AND c.is_active = TRUE
         LEFT JOIN variants v ON v.product_id = p.id AND v.is_active = TRUE AND v.deleted_at IS NULL
         LEFT JOIN inventory i ON i.variant_id = v.id
         WHERE w.user_id = $1::uuid
         GROUP BY w.id, p.id, c.id, s.id
         ORDER BY w.created_at DESC`,
        [user.userId]
      );
      return res.rows;
    }
  );

  const data = rows.map((r) => ({
    id: r.id,
    productId: r.product_id,
    name: r.name,
    slug: r.slug,
    imageUrl: r.image_url,
    price: Number(r.min_price_pkr).toFixed(2),
    currency: 'PKR',
    inStock: r.available_stock > 0,
    availableStock: r.available_stock,
    isBestseller: r.is_bestseller,
    category: { id: r.category_id, name: r.category_name, slug: r.category_slug },
    store: { id: r.store_id, name: r.store_name, slug: r.store_slug },
    createdAt: new Date(r.created_at).toISOString(),
  }));

  return { data, meta: { total: data.length, currency: 'PKR' } };
}

export async function addToWishlist(pool, user, { productId, variantId }) {
  return withTenantContext(
    pool,
    { userId: user.userId, role: user.role, tenantId: user.tenantId },
    async (client) => {
      let targetQuery;
      let targetParam;
      if (variantId) {
        targetQuery = `
          SELECT p.id AS product_id, p.tenant_id, p.store_id
          FROM variants v
          INNER JOIN products p ON p.id = v.product_id AND p.tenant_id = v.tenant_id AND p.store_id = v.store_id
          INNER JOIN stores s ON s.id = p.store_id AND s.tenant_id = p.tenant_id
          WHERE v.id = $1::uuid
            AND v.is_active = TRUE
            AND v.deleted_at IS NULL
            AND p.status = 'published'
            AND p.deleted_at IS NULL
            AND s.status = 'active'
            AND s.deleted_at IS NULL
          LIMIT 1`;
        targetParam = variantId;
      } else {
        targetQuery = `
          SELECT p.id AS product_id, p.tenant_id, p.store_id
          FROM products p
          INNER JOIN stores s ON s.id = p.store_id AND s.tenant_id = p.tenant_id
          WHERE p.id = $1::uuid
            AND p.status = 'published'
            AND p.deleted_at IS NULL
            AND s.status = 'active'
            AND s.deleted_at IS NULL
          LIMIT 1`;
        targetParam = productId;
      }

      const prodRes = await client.query(targetQuery, [targetParam]);
      if (prodRes.rows.length === 0) {
        return null;
      }

      const prod = prodRes.rows[0];
      const { rows } = await client.query(
        `INSERT INTO wishlist (user_id, tenant_id, store_id, product_id)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid)
         ON CONFLICT (user_id, product_id) DO UPDATE
           SET created_at = wishlist.created_at
         RETURNING id, user_id, product_id, store_id, created_at`,
        [user.userId, prod.tenant_id, prod.store_id, prod.product_id]
      );

      const item = rows[0];
      return {
        data: {
          id: item.id,
          productId: item.product_id,
          storeId: item.store_id,
          createdAt: new Date(item.created_at).toISOString(),
        },
        meta: {},
      };
    }
  );
}

export async function removeFromWishlist(pool, user, wishlistId) {
  return withTenantContext(
    pool,
    { userId: user.userId, role: user.role, tenantId: user.tenantId },
    async (client) => {
      const { rows } = await client.query(
        `DELETE FROM wishlist
         WHERE id = $1::uuid
           AND user_id = $2::uuid
         RETURNING id`,
        [wishlistId, user.userId]
      );

      if (rows.length === 0) return null;
      return {
        data: { id: rows[0].id, deleted: true },
        meta: {},
      };
    }
  );
}
