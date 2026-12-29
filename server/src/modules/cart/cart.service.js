import { withTenantContext } from '../../db/pool.js';

function cartContext({ userId = null, guestToken = null }) {
  return {
    userId,
    guestToken,
    role: userId ? 'customer' : 'anonymous',
  };
}

export function toPaisa(amount) {
  const str = String(amount ?? '0').trim();
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?/.exec(str);
  if (!match) return 0;
  const sign = match[1] ? -1 : 1;
  const whole = Number(match[2]);
  const frac = Number((match[3] || '').padEnd(2, '0'));
  return sign * (whole * 100 + frac);
}

export function formatPaisa(paisa) {
  const sign = paisa < 0 ? '-' : '';
  const abs = Math.abs(Math.round(paisa));
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${frac}`;
}

function ownerPredicate({ userId, guestToken }, startIndex = 1) {
  if (userId) {
    return { clause: `c.user_id = $${startIndex}`, params: [userId] };
  }
  if (guestToken) {
    return { clause: `c.guest_token = $${startIndex} AND c.user_id IS NULL`, params: [guestToken] };
  }
  return null;
}

/**
 * Load all carts (one per store) for the authenticated user or guest token,
 * always re-checking live prices and stock from PostgreSQL (T5.1).
 */
export async function getCarts(pool, { userId = null, guestToken = null, storeId = null } = {}) {
  const owner = ownerPredicate({ userId, guestToken }, 1);
  if (!owner) {
    return {
      carts: [],
      summary: { storeCount: 0, totalItems: 0, grandSubtotalPkr: '0.00', currency: 'PKR' },
    };
  }

  const params = [...owner.params];
  let storeFilter = '';
  if (storeId) {
    params.push(storeId);
    storeFilter = `AND c.store_id = $${params.length}`;
  }

  const { rows } = await withTenantContext(pool, cartContext({ userId, guestToken }), (client) =>
    client.query(
      `SELECT
       c.id AS cart_id,
       c.tenant_id,
       c.store_id,
       s.name AS store_name,
       s.slug AS store_slug,
       c.updated_at AS cart_updated_at,
       ci.id AS item_id,
       ci.variant_id,
       ci.quantity,
       ci.custom_options,
       v.sku,
       v.title AS variant_title,
       v.price_pkr,
       v.image_url AS variant_image_url,
       v.is_active AS variant_active,
       p.id AS product_id,
       p.name AS product_name,
       p.slug AS product_slug,
       p.status AS product_status,
       p.image_url AS product_image_url,
       GREATEST(0, COALESCE(inv.stock_quantity, 0) - COALESCE(inv.reserved_quantity, 0))::int AS available_stock
     FROM carts c
     JOIN stores s ON s.id = c.store_id
     LEFT JOIN cart_items ci ON ci.cart_id = c.id
     LEFT JOIN variants v ON v.id = ci.variant_id
     LEFT JOIN products p ON p.id = v.product_id
     LEFT JOIN inventory inv ON inv.variant_id = v.id AND inv.store_id = c.store_id
     WHERE ${owner.clause}
       AND c.expires_at > NOW()
       ${storeFilter}
     ORDER BY c.created_at ASC, ci.created_at ASC`,
      params,
    ),
  );

  const cartsMap = new Map();
  for (const row of rows) {
    if (!cartsMap.has(row.cart_id)) {
      cartsMap.set(row.cart_id, {
        id: row.cart_id,
        tenantId: row.tenant_id,
        storeId: row.store_id,
        storeName: row.store_name,
        storeSlug: row.store_slug,
        currency: 'PKR',
        subtotalPaisa: 0,
        itemCount: 0,
        items: [],
      });
    }

    if (row.item_id) {
      const cart = cartsMap.get(row.cart_id);
      const unitPaisa = toPaisa(row.price_pkr);
      const linePaisa = unitPaisa * row.quantity;
      cart.subtotalPaisa += linePaisa;
      cart.itemCount += row.quantity;
      cart.items.push({
        id: row.item_id,
        productId: row.product_id,
        variantId: row.variant_id,
        productName: row.product_name,
        productSlug: row.product_slug,
        variantTitle: row.variant_title,
        sku: row.sku,
        imageUrl: row.variant_image_url || row.product_image_url || null,
        unitPricePkr: formatPaisa(unitPaisa),
        quantity: row.quantity,
        lineTotalPkr: formatPaisa(linePaisa),
        currency: 'PKR',
        availableStock: row.available_stock,
        isAvailable: row.variant_active === true && row.product_status === 'published' && row.available_stock >= row.quantity,
        customOptions: row.custom_options || {},
      });
    }
  }

  let totalItems = 0;
  let grandSubtotalPaisa = 0;
  const carts = [];
  for (const cart of cartsMap.values()) {
    if (cart.items.length === 0) continue;
    totalItems += cart.itemCount;
    grandSubtotalPaisa += cart.subtotalPaisa;
    carts.push({
      id: cart.id,
      tenantId: cart.tenantId,
      storeId: cart.storeId,
      storeName: cart.storeName,
      storeSlug: cart.storeSlug,
      currency: 'PKR',
      itemCount: cart.itemCount,
      subtotalPkr: formatPaisa(cart.subtotalPaisa),
      items: cart.items,
    });
  }

  return {
    carts,
    summary: {
      storeCount: carts.length,
      totalItems,
      grandSubtotalPkr: formatPaisa(grandSubtotalPaisa),
      currency: 'PKR',
    },
  };
}

export async function addCartItem(pool, { userId = null, guestToken = null, variantId, quantity, customOptions = {} }) {
  if (!userId && !guestToken) {
    const err = new Error('Cart owner identity is required');
    err.status = 400;
    err.code = 'OWNER_REQUIRED';
    throw err;
  }

  await withTenantContext(pool, cartContext({ userId, guestToken }), async (client) => {
    const { rows: variantRows } = await client.query(
      `SELECT
         v.id AS variant_id,
         v.tenant_id,
         v.store_id,
         v.is_active AS variant_active,
         p.status AS product_status,
         s.status AS store_status,
         GREATEST(0, COALESCE(inv.stock_quantity, 0) - COALESCE(inv.reserved_quantity, 0))::int AS available_stock
       FROM variants v
       JOIN products p ON p.id = v.product_id
       JOIN stores s ON s.id = v.store_id
       LEFT JOIN inventory inv ON inv.variant_id = v.id AND inv.store_id = v.store_id
       WHERE v.id = $1`,
      [variantId],
    );

    if (variantRows.length === 0) {
      const err = new Error('Product variant not found');
      err.status = 404;
      err.code = 'VARIANT_NOT_FOUND';
      throw err;
    }

    const v = variantRows[0];
    if (!v.variant_active || v.product_status !== 'published' || v.store_status !== 'active') {
      const err = new Error('This product is currently unavailable');
      err.status = 409;
      err.code = 'PRODUCT_UNAVAILABLE';
      throw err;
    }

    let cartId;
    if (userId) {
      const { rows: existingCart } = await client.query(
        `SELECT id FROM carts WHERE store_id = $1 AND user_id = $2`,
        [v.store_id, userId],
      );
      if (existingCart.length > 0) {
        cartId = existingCart[0].id;
      } else {
        const { rows: created } = await client.query(
          `INSERT INTO carts (tenant_id, store_id, user_id) VALUES ($1, $2, $3) RETURNING id`,
          [v.tenant_id, v.store_id, userId],
        );
        cartId = created[0].id;
      }
    } else {
      const { rows: existingCart } = await client.query(
        `SELECT id FROM carts WHERE store_id = $1 AND guest_token = $2 AND user_id IS NULL`,
        [v.store_id, guestToken],
      );
      if (existingCart.length > 0) {
        cartId = existingCart[0].id;
      } else {
        const { rows: created } = await client.query(
          `INSERT INTO carts (tenant_id, store_id, guest_token) VALUES ($1, $2, $3) RETURNING id`,
          [v.tenant_id, v.store_id, guestToken],
        );
        cartId = created[0].id;
      }
    }

    const { rows: existingItem } = await client.query(
      `SELECT id, quantity FROM cart_items WHERE cart_id = $1 AND variant_id = $2`,
      [cartId, variantId],
    );

    const desiredQty = (existingItem[0]?.quantity || 0) + quantity;
    if (desiredQty > 100) {
      const err = new Error('Maximum quantity per item in cart is 100');
      err.status = 400;
      err.code = 'MAX_QUANTITY_EXCEEDED';
      throw err;
    }
    if (desiredQty > v.available_stock) {
      const err = new Error(`Only ${v.available_stock} unit(s) available in stock`);
      err.status = 409;
      err.code = 'INSUFFICIENT_STOCK';
      throw err;
    }

    if (existingItem.length > 0) {
      await client.query(
        `UPDATE cart_items SET quantity = $1, custom_options = $2, updated_at = NOW() WHERE id = $3`,
        [desiredQty, JSON.stringify(customOptions), existingItem[0].id],
      );
    } else {
      await client.query(
        `INSERT INTO cart_items (tenant_id, store_id, cart_id, variant_id, quantity, custom_options)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [v.tenant_id, v.store_id, cartId, variantId, desiredQty, JSON.stringify(customOptions)],
      );
    }

    await client.query(`UPDATE carts SET updated_at = NOW(), abandoned_notified_at = NULL WHERE id = $1`, [cartId]);
  });

  return getCarts(pool, { userId, guestToken });
}

export async function updateCartItem(pool, { userId = null, guestToken = null, itemId, quantity }) {
  const owner = ownerPredicate({ userId, guestToken }, 2);
  if (!owner) {
    return null;
  }

  const found = await withTenantContext(pool, cartContext({ userId, guestToken }), async (client) => {
    const { rows } = await client.query(
      `SELECT ci.id, ci.cart_id, ci.variant_id, ci.store_id,
              GREATEST(0, COALESCE(inv.stock_quantity, 0) - COALESCE(inv.reserved_quantity, 0))::int AS available_stock
       FROM cart_items ci
       JOIN carts c ON c.id = ci.cart_id
       LEFT JOIN inventory inv ON inv.variant_id = ci.variant_id AND inv.store_id = ci.store_id
       WHERE ci.id = $1 AND ${owner.clause}`,
      [itemId, ...owner.params],
    );

    if (rows.length === 0) return false;
    const item = rows[0];

    if (quantity === 0) {
      await client.query(`DELETE FROM cart_items WHERE id = $1`, [item.id]);
    } else {
      if (quantity > item.available_stock) {
        const err = new Error(`Only ${item.available_stock} unit(s) available in stock`);
        err.status = 409;
        err.code = 'INSUFFICIENT_STOCK';
        throw err;
      }
      await client.query(`UPDATE cart_items SET quantity = $1, updated_at = NOW() WHERE id = $2`, [quantity, item.id]);
    }

    await client.query(`UPDATE carts SET updated_at = NOW() WHERE id = $1`, [item.cart_id]);
    return true;
  });

  if (!found) return null;
  return getCarts(pool, { userId, guestToken });
}

export async function removeCartItem(pool, { userId = null, guestToken = null, itemId }) {
  return updateCartItem(pool, { userId, guestToken, itemId, quantity: 0 });
}

export async function clearCart(pool, { userId = null, guestToken = null, storeId = null }) {
  const owner = ownerPredicate({ userId, guestToken }, 1);
  if (!owner) {
    return getCarts(pool, { userId, guestToken });
  }

  const params = [...owner.params];
  let storeFilter = '';
  if (storeId) {
    params.push(storeId);
    storeFilter = `AND c.store_id = $${params.length}`;
  }

  await withTenantContext(pool, cartContext({ userId, guestToken }), (client) =>
    client.query(
      `DELETE FROM carts c WHERE ${owner.clause} ${storeFilter}`,
      params,
    ),
  );

  return getCarts(pool, { userId, guestToken });
}

/**
 * Merge all guest carts into the authenticated user's carts (T5.1).
 * Sums quantities per variant (capped at 100 and available stock).
 */
export async function mergeGuestCarts(pool, { userId, guestToken }) {
  if (!userId || !guestToken) {
    return { mergedCarts: 0, mergedItems: 0 };
  }

  return withTenantContext(pool, { ...cartContext({ userId, guestToken }), role: 'customer' }, async (client) => {
    const { rows: guestCarts } = await client.query(
      `SELECT id, tenant_id, store_id FROM carts WHERE guest_token = $1 AND user_id IS NULL`,
      [guestToken],
    );

    if (guestCarts.length === 0) {
      return { mergedCarts: 0, mergedItems: 0 };
    }

    let mergedCarts = 0;
    let mergedItems = 0;

    for (const gCart of guestCarts) {
      const { rows: userCartRows } = await client.query(
        `SELECT id FROM carts WHERE store_id = $1 AND user_id = $2`,
        [gCart.store_id, userId],
      );

      if (userCartRows.length === 0) {
        await client.query(
          `UPDATE carts SET user_id = $1, guest_token = NULL, updated_at = NOW() WHERE id = $2`,
          [userId, gCart.id],
        );
        const { rows: countRows } = await client.query(
          `SELECT COUNT(*)::int AS cnt FROM cart_items WHERE cart_id = $1`,
          [gCart.id],
        );
        mergedCarts += 1;
        mergedItems += countRows[0]?.cnt || 0;
      } else {
        const targetCartId = userCartRows[0].id;
        const { rows: gItems } = await client.query(
          `SELECT ci.variant_id, ci.quantity, ci.custom_options,
                  GREATEST(0, COALESCE(inv.stock_quantity, 0) - COALESCE(inv.reserved_quantity, 0))::int AS available_stock
           FROM cart_items ci
           LEFT JOIN inventory inv ON inv.variant_id = ci.variant_id AND inv.store_id = ci.store_id
           WHERE ci.cart_id = $1`,
          [gCart.id],
        );

        for (const item of gItems) {
          const { rows: existing } = await client.query(
            `SELECT id, quantity FROM cart_items WHERE cart_id = $1 AND variant_id = $2`,
            [targetCartId, item.variant_id],
          );

          const maxAllowed = Math.max(1, Math.min(100, item.available_stock || 100));
          if (existing.length > 0) {
            const nextQty = Math.min(maxAllowed, existing[0].quantity + item.quantity);
            await client.query(`UPDATE cart_items SET quantity = $1, updated_at = NOW() WHERE id = $2`, [
              nextQty,
              existing[0].id,
            ]);
          } else {
            const nextQty = Math.min(maxAllowed, item.quantity);
            await client.query(
              `INSERT INTO cart_items (tenant_id, store_id, cart_id, variant_id, quantity, custom_options)
               VALUES ($1, $2, $3, $4, $5, $6)`,
              [gCart.tenant_id, gCart.store_id, targetCartId, item.variant_id, nextQty, JSON.stringify(item.custom_options || {})],
            );
          }
          mergedItems += 1;
        }

        await client.query(`DELETE FROM carts WHERE id = $1`, [gCart.id]);
        mergedCarts += 1;
      }
    }

    return { mergedCarts, mergedItems };
  });
}
