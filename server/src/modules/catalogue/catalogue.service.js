import { withTenantContext } from '../../db/pool.js';
import { isUuid } from './catalogue.schema.js';

function formatMoney(val) {
  if (val === null || val === undefined) return null;
  return Number(val).toFixed(2);
}

/**
 * List published products from active stores with pagination, filters, and sorting (T4.1).
 */
export async function listProducts(pool, params) {
  const {
    category,
    store,
    minPrice,
    maxPrice,
    inStock,
    featured,
    bestseller,
    sort = 'newest',
    page = 1,
    pageSize = 20,
  } = params;

  const offset = (page - 1) * pageSize;
  const values = [];
  const addParam = (val) => {
    values.push(val);
    return `$${values.length}`;
  };

  const whereClauses = [
    `p.status = 'published'`,
    `p.deleted_at IS NULL`,
    `s.status = 'active'`,
    `s.deleted_at IS NULL`,
    `c.is_active = TRUE`,
  ];

  if (category) {
    const catParam = addParam(category);
    if (isUuid(category)) {
      whereClauses.push(`c.id = ${catParam}::uuid`);
    } else {
      whereClauses.push(`LOWER(c.slug) = LOWER(${catParam})`);
    }
  }

  if (store) {
    const storeParam = addParam(store);
    if (isUuid(store)) {
      whereClauses.push(`s.id = ${storeParam}::uuid`);
    } else {
      whereClauses.push(`LOWER(s.slug) = LOWER(${storeParam})`);
    }
  }

  if (featured !== undefined) {
    const featuredParam = addParam(featured);
    whereClauses.push(`p.is_featured = ${featuredParam}::boolean`);
  }

  if (bestseller !== undefined) {
    const bestParam = addParam(bestseller);
    whereClauses.push(`p.is_bestseller = ${bestParam}::boolean`);
  }

  const variantFilterClauses = [`v.is_active = TRUE`, `v.deleted_at IS NULL`];
  if (minPrice !== undefined) {
    const minParam = addParam(minPrice.toFixed(2));
    variantFilterClauses.push(`v.price_pkr >= ${minParam}::numeric`);
  }
  if (maxPrice !== undefined) {
    const maxParam = addParam(maxPrice.toFixed(2));
    variantFilterClauses.push(`v.price_pkr <= ${maxParam}::numeric`);
  }
  if (inStock === true) {
    variantFilterClauses.push(`(i.stock_quantity - i.reserved_quantity) > 0`);
  }

  const orderByMap = {
    newest: `created_at DESC, id ASC`,
    price_asc: `min_price_pkr ASC, name ASC`,
    price_desc: `min_price_pkr DESC, name ASC`,
    name_asc: `LOWER(name) ASC, id ASC`,
    name_desc: `LOWER(name) DESC, id ASC`,
    bestseller: `is_bestseller DESC, created_at DESC, id ASC`,
    featured: `(image_url IS NULL OR image_url ~* '\\.svg$') ASC, is_bestseller DESC, created_at DESC, id ASC`,
  };
  const orderBySql = orderByMap[sort] || orderByMap.newest;

  const limitParam = addParam(pageSize);
  const offsetParam = addParam(offset);

  const sql = `
    WITH matched_variants AS (
      SELECT
        v.product_id,
        MIN(v.price_pkr) AS min_price_pkr,
        MAX(v.price_pkr) AS max_price_pkr,
        SUM(GREATEST(0, COALESCE(i.stock_quantity - i.reserved_quantity, 0)))::int AS available_stock,
        COUNT(v.id)::int AS variant_count
      FROM variants v
      LEFT JOIN inventory i ON i.variant_id = v.id
      WHERE ${variantFilterClauses.join(' AND ')}
      GROUP BY v.product_id
    ),
    filtered AS (
      SELECT
        p.id,
        p.name,
        p.slug,
        p.description,
        p.image_url,
        p.is_featured,
        p.is_bestseller,
        p.created_at,
        c.id AS category_id,
        c.name AS category_name,
        c.slug AS category_slug,
        s.id AS store_id,
        s.name AS store_name,
        s.slug AS store_slug,
        s.city AS store_city,
        mv.min_price_pkr,
        mv.max_price_pkr,
        mv.available_stock,
        mv.variant_count,
        COUNT(*) OVER()::int AS total_count
      FROM products p
      INNER JOIN categories c ON c.id = p.category_id
      INNER JOIN stores s ON s.id = p.store_id AND s.tenant_id = p.tenant_id
      INNER JOIN matched_variants mv ON mv.product_id = p.id
      WHERE ${whereClauses.join(' AND ')}
    )
    SELECT *
    FROM filtered
    ORDER BY ${orderBySql}
    LIMIT ${limitParam}
    OFFSET ${offsetParam}
  `;

  const rows = await withTenantContext(pool, { role: 'anonymous' }, async (client) => {
    const res = await client.query(sql, values);
    return res.rows;
  });

  const total = rows.length > 0 ? rows[0].total_count : 0;
  const totalPages = total === 0 ? 0 : Math.ceil(total / pageSize);

  const data = rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    imageUrl: row.image_url,
    price: formatMoney(row.min_price_pkr),
    maxPrice: formatMoney(row.max_price_pkr),
    currency: 'PKR',
    inStock: row.available_stock > 0,
    availableStock: row.available_stock,
    variantCount: row.variant_count,
    isFeatured: row.is_featured,
    isBestseller: row.is_bestseller,
    category: {
      id: row.category_id,
      name: row.category_name,
      slug: row.category_slug,
    },
    store: {
      id: row.store_id,
      name: row.store_name,
      slug: row.store_slug,
      city: row.store_city,
    },
    createdAt: new Date(row.created_at).toISOString(),
  }));

  return {
    data,
    meta: {
      page,
      pageSize,
      total,
      totalPages,
      sort,
      currency: 'PKR',
      filters: {
        category: category || null,
        store: store || null,
        minPrice: minPrice !== undefined ? minPrice.toFixed(2) : null,
        maxPrice: maxPrice !== undefined ? maxPrice.toFixed(2) : null,
        inStock: inStock ?? null,
        featured: featured ?? null,
        bestseller: bestseller ?? null,
      },
    },
  };
}

/**
 * Get a single published product by UUID or slug, including active variants and stock (T4.1 + T4.2 + T4.8).
 */
export async function getProductById(pool, idOrSlug) {
  const byUuid = isUuid(idOrSlug);
  return withTenantContext(pool, { role: 'anonymous' }, async (client) => {
    const prodRes = await client.query(
      `SELECT
         p.id,
         p.name,
         p.slug,
         p.description,
         p.image_url,
         p.gallery_urls,
         p.is_featured,
         p.is_bestseller,
         p.seo_title,
         p.seo_description,
         p.published_at,
         p.created_at,
         p.updated_at,
         c.id AS category_id,
         c.name AS category_name,
         c.slug AS category_slug,
         s.id AS store_id,
         s.name AS store_name,
         s.slug AS store_slug,
         s.city AS store_city
       FROM products p
       INNER JOIN categories c ON c.id = p.category_id
       INNER JOIN stores s ON s.id = p.store_id AND s.tenant_id = p.tenant_id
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

    if (prodRes.rows.length === 0) {
      return null;
    }

    const row = prodRes.rows[0];
    const variants = await fetchVariantsForProduct(client, row.id);
    const availableStock = variants.reduce((sum, v) => sum + v.availableStock, 0);
    const prices = variants.map((v) => Number(v.price));
    const minPrice = prices.length > 0 ? Math.min(...prices).toFixed(2) : '0.00';
    const maxPrice = prices.length > 0 ? Math.max(...prices).toFixed(2) : '0.00';

    return {
      data: {
        id: row.id,
        name: row.name,
        slug: row.slug,
        description: row.description,
        imageUrl: row.image_url,
        galleryUrls: row.gallery_urls || [],
        price: minPrice,
        maxPrice,
        currency: 'PKR',
        inStock: availableStock > 0,
        availableStock,
        isFeatured: row.is_featured,
        isBestseller: row.is_bestseller,
        seoTitle: row.seo_title,
        seoDescription: row.seo_description,
        category: {
          id: row.category_id,
          name: row.category_name,
          slug: row.category_slug,
        },
        store: {
          id: row.store_id,
          name: row.store_name,
          slug: row.store_slug,
          city: row.store_city,
        },
        variants,
        publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
        createdAt: new Date(row.created_at).toISOString(),
        updatedAt: new Date(row.updated_at).toISOString(),
      },
      meta: {
        currency: 'PKR',
      },
    };
  });
}

/**
 * List active variants for a published product (by UUID or slug) of an active store (T4.2).
 */
export async function listProductVariants(pool, idOrSlug) {
  const byUuid = isUuid(idOrSlug);
  return withTenantContext(pool, { role: 'anonymous' }, async (client) => {
    const existsRes = await client.query(
      `SELECT p.id
       FROM products p
       INNER JOIN categories c ON c.id = p.category_id
       INNER JOIN stores s ON s.id = p.store_id AND s.tenant_id = p.tenant_id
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

    if (existsRes.rows.length === 0) {
      return null;
    }

    const productId = existsRes.rows[0].id;
    const variants = await fetchVariantsForProduct(client, productId);
    return {
      data: variants,
      meta: {
        productId,
        total: variants.length,
        currency: 'PKR',
      },
    };
  });
}

async function fetchVariantsForProduct(client, productId) {
  const { rows } = await client.query(
    `SELECT
       v.id,
       v.sku,
       v.title,
       v.price_pkr,
       v.compare_at_price_pkr,
       v.currency,
       v.color,
       v.size,
       v.attributes,
       v.image_url,
       GREATEST(0, COALESCE(i.stock_quantity - i.reserved_quantity, 0))::int AS available_stock,
       COALESCE(i.low_stock_threshold, 5)::int AS low_stock_threshold
     FROM variants v
     LEFT JOIN inventory i ON i.variant_id = v.id
     WHERE v.product_id = $1::uuid
       AND v.is_active = TRUE
       AND v.deleted_at IS NULL
     ORDER BY v.price_pkr ASC, v.created_at ASC`,
    [productId]
  );

  return rows.map((v) => ({
    id: v.id,
    sku: v.sku,
    title: v.title,
    price: formatMoney(v.price_pkr),
    compareAtPrice: formatMoney(v.compare_at_price_pkr),
    currency: v.currency || 'PKR',
    color: v.color,
    size: v.size,
    attributes: v.attributes || {},
    imageUrl: v.image_url,
    availableStock: v.available_stock,
    inStock: v.available_stock > 0,
    isLowStock: v.available_stock > 0 && v.available_stock <= v.low_stock_threshold,
  }));
}

/**
 * List active categories with published product counts from active stores (T4.2).
 */
export async function listCategories(pool) {
  const rows = await withTenantContext(pool, { role: 'anonymous' }, async (client) => {
    const res = await client.query(
      `SELECT
         c.id,
         c.parent_id,
         c.name,
         c.slug,
         c.icon,
         c.description,
         c.sort_order,
         COUNT(p.id)::int AS product_count
       FROM categories c
       LEFT JOIN products p
         ON p.category_id = c.id
        AND p.status = 'published'
        AND p.deleted_at IS NULL
       LEFT JOIN stores s
         ON s.id = p.store_id
        AND s.tenant_id = p.tenant_id
        AND s.status = 'active'
        AND s.deleted_at IS NULL
       WHERE c.is_active = TRUE
       GROUP BY c.id
       ORDER BY c.sort_order ASC, LOWER(c.name) ASC`
    );
    return res.rows;
  });

  const data = rows.map((c) => ({
    id: c.id,
    parentId: c.parent_id,
    name: c.name,
    slug: c.slug,
    icon: c.icon,
    description: c.description,
    sortOrder: c.sort_order,
    productCount: c.product_count,
  }));

  return {
    data,
    meta: {
      total: data.length,
    },
  };
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generate XML sitemap for published products of active stores + active categories (T4.8).
 */
export async function generateSitemapXml(pool, baseUrl = 'http://localhost:5173') {
  const cleanBase = String(baseUrl).replace(/\/$/, '');

  const { products, categories } = await withTenantContext(
    pool,
    { role: 'anonymous' },
    async (client) => {
      const prodRes = await client.query(
        `SELECT p.slug, p.updated_at
         FROM products p
         INNER JOIN categories c ON c.id = p.category_id
         INNER JOIN stores s ON s.id = p.store_id AND s.tenant_id = p.tenant_id
         WHERE p.status = 'published'
           AND p.deleted_at IS NULL
           AND s.status = 'active'
           AND s.deleted_at IS NULL
           AND c.is_active = TRUE
         ORDER BY p.updated_at DESC`
      );
      const catRes = await client.query(
        `SELECT slug, updated_at FROM categories WHERE is_active = TRUE ORDER BY sort_order ASC`
      );
      return { products: prodRes.rows, categories: catRes.rows };
    }
  );

  const urls = [
    `<url><loc>${escapeXml(`${cleanBase}/`)}</loc><changefreq>daily</changefreq></url>`,
    `<url><loc>${escapeXml(`${cleanBase}/shop`)}</loc><changefreq>daily</changefreq></url>`,
    `<url><loc>${escapeXml(`${cleanBase}/categories`)}</loc><changefreq>weekly</changefreq></url>`,
    ...categories.map(
      (c) =>
        `<url><loc>${escapeXml(`${cleanBase}/shop?category=${c.slug}`)}</loc><lastmod>${new Date(c.updated_at).toISOString()}</lastmod></url>`
    ),
    ...products.map(
      (p) =>
        `<url><loc>${escapeXml(`${cleanBase}/product/${p.slug}`)}</loc><lastmod>${new Date(p.updated_at).toISOString()}</lastmod></url>`
    ),
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  ${urls.join('\n  ')}\n</urlset>\n`;
}
