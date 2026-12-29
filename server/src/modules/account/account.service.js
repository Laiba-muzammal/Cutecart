import { withTransaction } from '../../db/pool.js';

function mapAddress(row) {
  return {
    id: row.id,
    label: row.label,
    recipientName: row.recipient_name,
    phone: row.phone,
    line1: row.line1,
    line2: row.line2,
    city: row.city,
    province: row.province,
    postalCode: row.postal_code,
    country: row.country,
    isDefault: row.is_default,
    createdAt: row.created_at,
  };
}

export async function getProfile(pool, userId) {
  const { rows } = await pool.query(
    `SELECT id, email, full_name, phone, (deleted_at IS NULL) AS is_active, created_at FROM users WHERE id = $1`,
    [userId],
  );
  if (rows.length === 0) return null;
  const u = rows[0];
  return {
    id: u.id,
    email: u.email,
    fullName: u.full_name,
    phone: u.phone,
    isActive: u.is_active,
    createdAt: u.created_at,
  };
}

export async function updateProfile(pool, userId, { fullName, phone }) {
  const fields = [];
  const params = [];

  if (fullName !== undefined) {
    params.push(fullName);
    fields.push(`full_name = $${params.length}`);
  }
  if (phone !== undefined) {
    params.push(phone);
    fields.push(`phone = $${params.length}`);
  }

  if (fields.length === 0) {
    return getProfile(pool, userId);
  }

  params.push(userId);
  const { rows } = await pool.query(
    `UPDATE users SET ${fields.join(', ')}, updated_at = NOW() WHERE id = $${params.length}
     RETURNING id, email, full_name, phone, (deleted_at IS NULL) AS is_active, created_at`,
    params,
  );
  if (rows.length === 0) return null;
  const u = rows[0];
  return {
    id: u.id,
    email: u.email,
    fullName: u.full_name,
    phone: u.phone,
    isActive: u.is_active,
    createdAt: u.created_at,
  };
}

export async function listAddresses(pool, userId) {
  const { rows } = await pool.query(
    `SELECT * FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC`,
    [userId],
  );
  return rows.map(mapAddress);
}

export async function createAddress(pool, userId, payload) {
  return withTransaction(pool, async (client) => {
    if (payload.isDefault) {
      await client.query(`UPDATE addresses SET is_default = FALSE WHERE user_id = $1`, [userId]);
    }

    const { rows } = await client.query(
      `INSERT INTO addresses (
         user_id, label, recipient_name, phone, line1, line2,
         city, province, postal_code, country, is_default
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, UPPER($10), $11)
       RETURNING *`,
      [
        userId,
        payload.label || 'Home',
        payload.recipientName,
        payload.phone,
        payload.line1,
        payload.line2 || null,
        payload.city,
        payload.province,
        payload.postalCode || null,
        payload.country || 'PK',
        Boolean(payload.isDefault),
      ],
    );

    return mapAddress(rows[0]);
  });
}

export async function updateAddress(pool, userId, addressId, patch) {
  return withTransaction(pool, async (client) => {
    const { rows: existing } = await client.query(
      `SELECT id FROM addresses WHERE id = $1 AND user_id = $2`,
      [addressId, userId],
    );
    if (existing.length === 0) return null;

    if (patch.isDefault) {
      await client.query(`UPDATE addresses SET is_default = FALSE WHERE user_id = $1`, [userId]);
    }

    const colMap = {
      label: 'label',
      recipientName: 'recipient_name',
      phone: 'phone',
      line1: 'line1',
      line2: 'line2',
      city: 'city',
      province: 'province',
      postalCode: 'postal_code',
      country: 'country',
      isDefault: 'is_default',
    };

    const fields = [];
    const params = [];
    for (const [key, col] of Object.entries(colMap)) {
      if (patch[key] !== undefined) {
        params.push(key === 'country' ? String(patch[key]).toUpperCase() : patch[key]);
        fields.push(`${col} = $${params.length}`);
      }
    }

    if (fields.length === 0) {
      const { rows } = await client.query(
        `SELECT * FROM addresses WHERE id = $1 AND user_id = $2`,
        [addressId, userId],
      );
      return mapAddress(rows[0]);
    }

    params.push(addressId, userId);
    const { rows } = await client.query(
      `UPDATE addresses SET ${fields.join(', ')}, updated_at = NOW()
       WHERE id = $${params.length - 1} AND user_id = $${params.length}
       RETURNING *`,
      params,
    );

    return rows[0] ? mapAddress(rows[0]) : null;
  });
}

export async function deleteAddress(pool, userId, addressId) {
  const { rows } = await pool.query(
    `DELETE FROM addresses WHERE id = $1 AND user_id = $2 RETURNING id`,
    [addressId, userId],
  );
  return rows.length > 0;
}
