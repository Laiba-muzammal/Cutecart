import { withTenantContext } from '../../db/pool.js';
import { isUuid, stripHtmlTags } from './reviews.schema.js';

async function resolveVisibleProduct(client, idOrSlug) {
  const byUuid = isUuid(idOrSlug);
  const res = await client.query(
    `SELECT p.id, p.tenant_id, p.store_id
     FROM products p
     INNER JOIN stores s ON s.id = p.store_id AND s.tenant_id = p.tenant_id
     INNER JOIN categories c ON c.id = p.category_id
     WHERE ${byUuid ? 'p.id = $1::uuid' : 'p.slug = $1'}
       AND p.status = 'published'
       AND p.deleted_at IS NULL
       AND s.status = 'active'
       AND s.deleted_at IS NULL
       AND c.is_active = TRUE
     ORDER BY p.created_at ASC
     LIMIT 1`,
    [idOrSlug]
  );
  return res.rows[0] || null;
}

export async function listProductReviews(pool, idOrSlug, { page = 1, pageSize = 20 }) {
  const offset = (page - 1) * pageSize;

  return withTenantContext(pool, { role: 'anonymous' }, async (client) => {
    const product = await resolveVisibleProduct(client, idOrSlug);
    if (!product) return null;

    const { rows } = await client.query(
      `SELECT
         r.id,
         r.rating,
         r.title,
         r.body,
         r.is_verified_purchase,
         r.created_at,
         u.full_name AS author_name,
         COUNT(*) OVER()::int AS total_count,
         ROUND(AVG(r.rating) OVER(), 2)::text AS average_rating
       FROM reviews r
       INNER JOIN users u ON u.id = r.user_id
       WHERE r.product_id = $1::uuid
         AND r.deleted_at IS NULL
       ORDER BY r.created_at DESC
       LIMIT $2 OFFSET $3`,
      [product.id, pageSize, offset]
    );

    const total = rows.length > 0 ? rows[0].total_count : 0;
    const averageRating = rows.length > 0 ? rows[0].average_rating : '0.00';

    return {
      data: rows.map((r) => ({
        id: r.id,
        rating: r.rating,
        title: r.title,
        comment: r.body,
        isVerifiedPurchase: r.is_verified_purchase,
        authorName: r.author_name,
        createdAt: new Date(r.created_at).toISOString(),
      })),
      meta: {
        productId: product.id,
        page,
        pageSize,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
        averageRating,
      },
    };
  });
}

export async function createProductReview(pool, user, idOrSlug, input) {
  const cleanComment = stripHtmlTags(input.comment);
  const cleanTitle = input.title ? stripHtmlTags(input.title) : null;

  if (!cleanComment) {
    const err = new Error('Review comment must contain non-empty plain text');
    err.status = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  return withTenantContext(
    pool,
    { userId: user.userId, role: user.role, tenantId: user.tenantId },
    async (client) => {
      const product = await resolveVisibleProduct(client, idOrSlug);
      if (!product) {
        return { notFound: true };
      }

      // Check one review per user per product
      const existing = await client.query(
        `SELECT id FROM reviews
         WHERE user_id = $1::uuid
           AND product_id = $2::uuid
           AND deleted_at IS NULL
         LIMIT 1`,
        [user.userId, product.id]
      );
      if (existing.rows.length > 0) {
        const err = new Error('You have already reviewed this product');
        err.status = 409;
        err.code = 'CONFLICT';
        throw err;
      }

      // Verified buyer check: user must have a delivered order containing this product
      const orderRes = await client.query(
        `SELECT o.id AS order_id, o.tenant_id, o.store_id
         FROM orders o
         INNER JOIN order_items oi
           ON oi.order_id = o.id
          AND oi.tenant_id = o.tenant_id
          AND oi.store_id = o.store_id
         WHERE o.user_id = $1::uuid
           AND oi.product_id = $2::uuid
           AND o.status = 'delivered'
         ORDER BY o.created_at DESC
         LIMIT 1`,
        [user.userId, product.id]
      );

      if (orderRes.rows.length === 0) {
        const err = new Error(
          'Only verified buyers with a delivered order for this product can post a review'
        );
        err.status = 403;
        err.code = 'FORBIDDEN';
        throw err;
      }

      const order = orderRes.rows[0];
      const { rows } = await client.query(
        `INSERT INTO reviews (
           tenant_id, store_id, product_id, user_id, order_id,
           rating, title, body, is_verified_purchase
         )
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6, $7, $8, TRUE)
         RETURNING id, rating, title, body, is_verified_purchase, created_at`,
        [
          order.tenant_id,
          order.store_id,
          product.id,
          user.userId,
          order.order_id,
          input.rating,
          cleanTitle,
          cleanComment,
        ]
      );

      const r = rows[0];
      return {
        data: {
          id: r.id,
          productId: product.id,
          rating: r.rating,
          title: r.title,
          comment: r.body,
          isVerifiedPurchase: r.is_verified_purchase,
          createdAt: new Date(r.created_at).toISOString(),
        },
        meta: {},
      };
    }
  );
}
