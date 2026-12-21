import { formatPaisa, toPaisa } from '../cart/cart.service.js';

/**
 * Normalize a coupon code by removing all whitespace and uppercasing.
 * Allows user input like "save 10" to match "SAVE10".
 */
export function normalizeCouponCode(code) {
  return String(code || '').replace(/\s+/g, '').toUpperCase();
}

/**
 * Evaluate a coupon row against a subtotal (in paisa).
 * Shared between POST /api/v1/coupons/validate and POST /api/v1/checkout.
 */
export function evaluateCouponRow(coupon, subtotalPaisa, now = new Date()) {
  if (!coupon || !coupon.is_active) {
    return { valid: false, reason: 'Coupon is inactive or does not exist' };
  }
  if (coupon.starts_at && new Date(coupon.starts_at) > now) {
    return { valid: false, reason: 'Coupon is not active yet' };
  }
  if (coupon.expires_at && new Date(coupon.expires_at) <= now) {
    return { valid: false, reason: 'Coupon has expired' };
  }
  if (coupon.max_uses !== null && coupon.max_uses !== undefined && coupon.used_count >= coupon.max_uses) {
    return { valid: false, reason: 'Coupon usage limit has been reached' };
  }

  const minSpendPaisa = toPaisa(coupon.min_spend_pkr);
  if (subtotalPaisa < minSpendPaisa) {
    return {
      valid: false,
      reason: `Minimum spend of PKR ${formatPaisa(minSpendPaisa)} is required for this coupon`,
    };
  }

  let discountPaisa;
  if (coupon.discount_type === 'percent') {
    const bps = toPaisa(coupon.discount_value); // 10.00% -> 1000
    discountPaisa = Math.round((subtotalPaisa * bps) / 10000);
  } else {
    discountPaisa = toPaisa(coupon.discount_value);
  }

  discountPaisa = Math.max(0, Math.min(subtotalPaisa, discountPaisa));

  return {
    valid: true,
    discountPaisa,
    discountPkr: formatPaisa(discountPaisa),
    finalSubtotalPkr: formatPaisa(subtotalPaisa - discountPaisa),
  };
}

function mapCoupon(row) {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    storeId: row.store_id,
    code: row.code,
    discountType: row.discount_type,
    discountValue: String(row.discount_value),
    minSpendPkr: String(row.min_spend_pkr),
    maxUses: row.max_uses,
    usedCount: row.used_count,
    startsAt: row.starts_at,
    expiresAt: row.expires_at,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

export async function createCoupon(pool, user, payload) {
  const storeId = user.role === 'platform_admin' && payload.storeId ? payload.storeId : user.storeId;
  if (!storeId) {
    const err = new Error('Store context is required to create a coupon');
    err.status = 403;
    err.code = 'STORE_REQUIRED';
    throw err;
  }

  const { rows: storeRows } = await pool.query(`SELECT id, tenant_id FROM stores WHERE id = $1`, [storeId]);
  if (storeRows.length === 0) {
    const err = new Error('Store not found');
    err.status = 404;
    err.code = 'STORE_NOT_FOUND';
    throw err;
  }
  const tenantId = storeRows[0].tenant_id;

  const normalizedCode = normalizeCouponCode(payload.code);

  const { rows } = await pool.query(
    `INSERT INTO coupons (
       tenant_id, store_id, code, discount_type, discount_value,
       min_spend_pkr, max_uses, starts_at, expires_at, is_active
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8::timestamptz, NOW()), $9::timestamptz, $10)
     RETURNING *`,
    [
      tenantId,
      storeId,
      normalizedCode,
      payload.discountType,
      formatPaisa(toPaisa(payload.discountValue)),
      formatPaisa(toPaisa(payload.minSpendPkr ?? 0)),
      payload.maxUses ?? null,
      payload.startsAt ?? null,
      payload.expiresAt ?? null,
      payload.isActive ?? true,
    ],
  );

  return mapCoupon(rows[0]);
}

export async function listCoupons(pool, user, { page = 1, pageSize = 20 } = {}) {
  const offset = (page - 1) * pageSize;
  const isPlatformAdmin = user.role === 'platform_admin' && !user.storeId;

  const whereClause = isPlatformAdmin ? '' : 'WHERE store_id = $1';
  const countParams = isPlatformAdmin ? [] : [user.storeId];
  const listParams = isPlatformAdmin ? [pageSize, offset] : [user.storeId, pageSize, offset];

  const { rows: countRows } = await pool.query(
    `SELECT COUNT(*)::int AS total FROM coupons ${whereClause}`,
    countParams,
  );
  const total = countRows[0]?.total || 0;

  const { rows } = await pool.query(
    `SELECT * FROM coupons ${whereClause}
     ORDER BY created_at DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );

  return {
    items: rows.map(mapCoupon),
    meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
}

export async function updateCoupon(pool, user, couponId, patch) {
  const fields = [];
  const params = [];

  if (patch.isActive !== undefined) {
    params.push(patch.isActive);
    fields.push(`is_active = $${params.length}`);
  }
  if (patch.maxUses !== undefined) {
    params.push(patch.maxUses);
    fields.push(`max_uses = $${params.length}`);
  }
  if (patch.expiresAt !== undefined) {
    params.push(patch.expiresAt);
    fields.push(`expires_at = $${params.length}::timestamptz`);
  }

  if (fields.length === 0) {
    const err = new Error('No fields provided to update');
    err.status = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  params.push(couponId);
  let where = `id = $${params.length}`;
  if (user.role !== 'platform_admin') {
    params.push(user.storeId);
    where += ` AND store_id = $${params.length}`;
  }

  const { rows } = await pool.query(
    `UPDATE coupons SET ${fields.join(', ')}, updated_at = NOW() WHERE ${where} RETURNING *`,
    params,
  );

  return rows[0] ? mapCoupon(rows[0]) : null;
}

export async function validateCoupon(pool, { storeId, code, subtotalPkr }) {
  const normalizedCode = normalizeCouponCode(code);
  const { rows } = await pool.query(
    `SELECT * FROM coupons WHERE store_id = $1 AND UPPER(REGEXP_REPLACE(code, '\\s+', '', 'g')) = $2`,
    [storeId, normalizedCode],
  );

  if (rows.length === 0) {
    return { valid: false, reason: 'Coupon not found for this store' };
  }

  const coupon = rows[0];
  const subtotalPaisa = toPaisa(subtotalPkr);
  const evalResult = evaluateCouponRow(coupon, subtotalPaisa);
  if (!evalResult.valid) {
    return evalResult;
  }

  return {
    valid: true,
    coupon: mapCoupon(coupon),
    discountPkr: evalResult.discountPkr,
    finalSubtotalPkr: evalResult.finalSubtotalPkr,
    currency: 'PKR',
  };
}
