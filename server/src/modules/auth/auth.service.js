import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { withTenantContext } from '../../db/pool.js';
import { audit, recordAudit } from './audit.service.js';

export { audit, recordAudit };

const BCRYPT_COST = 12;
function refreshTokenDays() {
  return Number(process.env.REFRESH_TOKEN_DAYS || 7);
}

function jwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be set to a random value of at least 32 characters');
  }
  return secret;
}

function oneTimeToken(payload, expiresIn = '30m', options = {}) {
  return jwt.sign(payload, jwtSecret(), { expiresIn, ...options });
}

function verifyOneTimeToken(token, purpose) {
  try {
    const decoded = jwt.verify(token, jwtSecret());
    if (decoded.purpose !== purpose || !decoded.sub) {
      throw Object.assign(new Error('Invalid or expired link'), { status: 400 });
    }
    return decoded;
  } catch (err) {
    if (err.status) throw err;
    throw Object.assign(new Error('Invalid or expired link'), { status: 400 });
  }
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(bytes) {
  let bits = 0; let value = 0; let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { output += BASE32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  return output;
}
function base32Bytes(value) {
  let bits = 0; let buffer = 0; const output = [];
  for (const char of value.replace(/\s/g, '').toUpperCase()) {
    const index = BASE32.indexOf(char); if (index < 0) throw new Error('Invalid MFA secret');
    buffer = (buffer << 5) | index; bits += 5;
    if (bits >= 8) { output.push((buffer >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(output);
}
export function generateTotpCode(secret, at = Date.now()) {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const digest = crypto.createHmac('sha1', base32Bytes(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String(((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000)).padStart(6, '0');
}
function encryptSecret(secret) {
  const key = crypto.createHash('sha256').update(process.env.MFA_ENCRYPTION_KEY || jwtSecret()).digest();
  const iv = crypto.randomBytes(12); const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return `${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${encrypted.toString('base64url')}`;
}
function decryptSecret(value) {
  const [ivText, tagText, encryptedText] = value.split('.');
  const key = crypto.createHash('sha256').update(process.env.MFA_ENCRYPTION_KEY || jwtSecret()).digest();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivText, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagText, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, 'base64url')), decipher.final()]).toString('utf8');
}

export function safeUser(user) {
  return {
    id: user.id,
    userId: user.id,
    email: user.email,
    fullName: user.full_name,
    emailVerified: user.email_verified,
    mfaEnabled: Boolean(user.mfa_enabled),
    role: user.role || (user.is_platform_admin ? 'platform_admin' : 'customer'),
    tenantId: user.tenant_id || null,
    storeId: user.store_id || null,
  };
}

function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createRefreshToken() {
  return crypto.randomBytes(48).toString('base64url');
}

export function issueAccessToken(user) {
  const safe = safeUser(user);
  return jwt.sign(safe, jwtSecret(), { expiresIn: process.env.ACCESS_TOKEN_TTL || '15m', subject: safe.id });
}

export function verifyAccessToken(token) {
  return jwt.verify(token, jwtSecret());
}

export function createPasswordResetToken(userId) { return oneTimeToken({ purpose: 'password-reset' }, '30m', { subject: userId }); }
export function createEmailVerificationToken(userId) { return oneTimeToken({ purpose: 'email-verify' }, '24h', { subject: userId }); }

async function createSession(pool, userId, req) {
  const token = createRefreshToken();
  const expiresAt = new Date(Date.now() + refreshTokenDays() * 24 * 60 * 60 * 1000);
  await pool.query(
    `INSERT INTO user_sessions (user_id, refresh_token_hash, user_agent, ip_address, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, hashRefreshToken(token), req?.get?.('user-agent') || null, req?.ip || null, expiresAt]
  );
  return token;
}

/**
 * Load the highest-privilege active membership for a user inside a transaction-local
 * RLS user context so `pol_memberships_select` allows reading the row under `cutecart_app`.
 */
async function loadActiveMembershipForUser(pool, userId) {
  const { rows } = await withTenantContext(pool, { userId, role: 'customer' }, (client) =>
    client.query(
      `SELECT role, tenant_id, store_id
         FROM memberships
        WHERE user_id = $1 AND is_active = TRUE
        ORDER BY (role = 'platform_admin') DESC, (role = 'seller') DESC, (role = 'staff') DESC, created_at ASC
        LIMIT 1`,
      [userId]
    )
  );
  return rows[0] || { role: null, tenant_id: null, store_id: null };
}

export async function loadUserSessionData(pool, userId) {
  const { rows } = await pool.query(
    `SELECT id, email, full_name, email_verified, is_platform_admin, mfa_enabled
       FROM users
      WHERE id = $1 AND deleted_at IS NULL
      LIMIT 1`,
    [userId]
  );
  const user = rows[0];
  if (!user) return null;
  const membership = await loadActiveMembershipForUser(pool, user.id);
  return { ...user, ...membership };
}

export async function issueFreshSessionForUser(pool, userId, req) {
  const user = await loadUserSessionData(pool, userId);
  if (!user) {
    throw Object.assign(new Error('Account not found'), { status: 404 });
  }
  const refreshToken = await createSession(pool, user.id, req);
  return { user: safeUser(user), accessToken: issueAccessToken(user), refreshToken };
}

export async function register(pool, data, req) {
  const passwordHash = await bcrypt.hash(data.password, BCRYPT_COST);
  try {
    const { rows } = await pool.query(
      `INSERT INTO users (email, password_hash, full_name)
       VALUES ($1, $2, $3)
       RETURNING id, email, full_name, email_verified, is_platform_admin, mfa_enabled`,
      [data.email, passwordHash, data.fullName]
    );
    const user = rows[0];
    const refreshToken = await createSession(pool, user.id, req);
    return { user: safeUser(user), accessToken: issueAccessToken(user), refreshToken };
  } catch (error) {
    if (error.code === '23505') {
      const conflict = new Error('An account with this email already exists');
      conflict.status = 409;
      conflict.code = 'CONFLICT';
      throw conflict;
    }
    throw error;
  }
}

export async function login(pool, data, req) {
  const { rows } = await pool.query(
    `SELECT id, email, full_name, password_hash, email_verified, is_platform_admin, mfa_enabled, totp_secret_encrypted
       FROM users
      WHERE LOWER(email) = LOWER($1) AND deleted_at IS NULL
      LIMIT 1`,
    [data.email]
  );
  const baseUser = rows[0];
  const membership = baseUser ? await loadActiveMembershipForUser(pool, baseUser.id) : null;
  const user = baseUser ? { ...baseUser, ...membership } : null;
  if (!user || !(await bcrypt.compare(data.password, user.password_hash))) {
    await audit.record(pool, {
      actorId: user?.id || null,
      tenantId: user?.tenant_id || null,
      storeId: user?.store_id || null,
      action: 'auth.login_failed',
      resourceType: 'user',
      resourceId: user?.id || null,
      metadata: { reason: user ? 'invalid_password' : 'unknown_email' },
      req,
    }).catch(() => {});
    const error = new Error('Invalid email or password');
    error.status = 401;
    error.code = 'INVALID_CREDENTIALS';
    throw error;
  }
  if (user.is_platform_admin && user.mfa_enabled) {
    if (!data.mfaCode || generateTotpCode(decryptSecret(user.totp_secret_encrypted)) !== data.mfaCode) {
      const error = new Error('A valid six-digit authenticator code is required');
      error.status = 401;
      error.code = 'MFA_REQUIRED';
      throw error;
    }
  }

  await pool.query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);
  const refreshToken = await createSession(pool, user.id, req);
  return { user: safeUser(user), accessToken: issueAccessToken(user), refreshToken };
}

export async function refreshSession(pool, refreshToken, req) {
  if (!refreshToken) {
    const error = new Error('Refresh token is required');
    error.status = 401;
    error.code = 'UNAUTHENTICATED';
    throw error;
  }
  const { rows } = await pool.query(
    `SELECT s.id AS session_id, u.id, u.email, u.full_name, u.email_verified, u.is_platform_admin, u.mfa_enabled
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.refresh_token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > NOW() AND u.deleted_at IS NULL
      LIMIT 1`,
    [hashRefreshToken(refreshToken)]
  );
  const baseUser = rows[0];
  if (!baseUser) {
    const error = new Error('Session has expired or is invalid');
    error.status = 401;
    error.code = 'UNAUTHENTICATED';
    throw error;
  }
  const membership = await loadActiveMembershipForUser(pool, baseUser.id);
  const user = { ...baseUser, ...membership };
  await pool.query('UPDATE user_sessions SET revoked_at = NOW() WHERE id = $1', [user.session_id]);
  const newRefreshToken = await createSession(pool, user.id, req);
  return { user: safeUser(user), accessToken: issueAccessToken(user), refreshToken: newRefreshToken };
}

export async function revokeSession(pool, refreshToken) {
  if (refreshToken) {
    await pool.query('UPDATE user_sessions SET revoked_at = NOW() WHERE refresh_token_hash = $1', [hashRefreshToken(refreshToken)]);
  }
}

export async function revokeAllSessions(pool, userId) {
  await pool.query('UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
}

export async function changePassword(pool, token, password) {
  const claims = verifyOneTimeToken(token, 'password-reset');
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  const { rowCount } = await pool.query(
    'UPDATE users SET password_hash = $1, needs_password_rehash = FALSE WHERE id = $2 AND deleted_at IS NULL',
    [passwordHash, claims.sub]
  );
  if (!rowCount) throw Object.assign(new Error('Account no longer exists'), { status: 404 });
  await revokeAllSessions(pool, claims.sub);
  return claims.sub;
}

export async function verifyEmail(pool, token) {
  const claims = verifyOneTimeToken(token, 'email-verify');
  const { rowCount } = await pool.query('UPDATE users SET email_verified = TRUE WHERE id = $1 AND deleted_at IS NULL', [claims.sub]);
  if (!rowCount) throw Object.assign(new Error('Account no longer exists'), { status: 404 });
  return claims.sub;
}

export async function getUserByEmail(pool, email) {
  const { rows } = await pool.query('SELECT id, email, full_name FROM users WHERE LOWER(email) = LOWER($1) AND deleted_at IS NULL', [email]);
  return rows[0] || null;
}

export async function listSessions(pool, userId) {
  const { rows } = await pool.query(
    `SELECT id, user_agent, ip_address, expires_at, created_at
       FROM user_sessions WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > NOW()
      ORDER BY created_at DESC`, [userId]
  );
  return rows;
}

export async function revokeOwnedSession(pool, userId, sessionId) {
  const { rowCount } = await pool.query('UPDATE user_sessions SET revoked_at = NOW() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL', [sessionId, userId]);
  if (!rowCount) throw Object.assign(new Error('Session not found'), { status: 404, code: 'NOT_FOUND' });
}

export async function startMfaSetup(pool, userId) {
  const secret = base32(crypto.randomBytes(20));
  await pool.query('UPDATE users SET totp_secret_encrypted = $1, mfa_enabled = FALSE WHERE id = $2', [encryptSecret(secret), userId]);
  return { secret, otpauthUrl: `otpauth://totp/CuteCart:${encodeURIComponent(userId)}?secret=${secret}&issuer=CuteCart&period=30&digits=6` };
}

export async function confirmMfaSetup(pool, userId, code) {
  const { rows } = await pool.query('SELECT totp_secret_encrypted FROM users WHERE id = $1', [userId]);
  if (!rows[0]?.totp_secret_encrypted || generateTotpCode(decryptSecret(rows[0].totp_secret_encrypted)) !== code) {
    throw Object.assign(new Error('Invalid authenticator code'), { status: 400, code: 'INVALID_MFA_CODE' });
  }
  await pool.query('UPDATE users SET mfa_enabled = TRUE WHERE id = $1', [userId]);
}

export async function disableMfa(pool, userId, code) {
  const { rows } = await pool.query('SELECT totp_secret_encrypted FROM users WHERE id = $1', [userId]);
  if (!rows[0]?.totp_secret_encrypted || generateTotpCode(decryptSecret(rows[0].totp_secret_encrypted)) !== code) {
    throw Object.assign(new Error('Invalid authenticator code'), { status: 400, code: 'INVALID_MFA_CODE' });
  }
  await pool.query('UPDATE users SET mfa_enabled = FALSE, totp_secret_encrypted = NULL WHERE id = $1', [userId]);
}

export async function exportPersonalData(pool, user) {
  const userId = user.id || user;
  const ctx = {
    userId,
    role: user.role || 'customer',
    tenantId: user.tenantId || null,
    storeId: user.storeId || null,
  };

  return withTenantContext(pool, ctx, async (client) => {
    const [profile, memberships, sessions, addresses, orders, wishlist, reviews] = await Promise.all([
      client.query('SELECT id, email, username, full_name, phone, avatar_url, email_verified, mfa_enabled, created_at, updated_at FROM users WHERE id = $1', [userId]),
      client.query('SELECT tenant_id, store_id, role, is_active, created_at FROM memberships WHERE user_id = $1', [userId]),
      client.query('SELECT created_at, expires_at, revoked_at, user_agent FROM user_sessions WHERE user_id = $1', [userId]),
      client.query('SELECT id, label, recipient_name, city, province, country, created_at FROM addresses WHERE user_id = $1', [userId]),
      client.query('SELECT id, order_number, status, total_pkr, currency, placed_at FROM orders WHERE user_id = $1 ORDER BY placed_at DESC', [userId]),
      client.query('SELECT id, product_id, store_id, created_at FROM wishlist WHERE user_id = $1', [userId]),
      client.query('SELECT id, product_id, rating, title, body, created_at FROM reviews WHERE user_id = $1 AND deleted_at IS NULL', [userId]),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      user: profile.rows[0] || null,
      memberships: memberships.rows,
      sessions: sessions.rows,
      addresses: addresses.rows,
      orders: orders.rows,
      wishlist: wishlist.rows,
      reviews: reviews.rows,
    };
  });
}

export async function deleteAccount(pool, userId) {
  await pool.query(
    `UPDATE users
        SET deleted_at = NOW(),
            email = CONCAT('deleted+', id, '@deleted.invalid'),
            username = NULL,
            full_name = 'Deleted User',
            phone = NULL,
            avatar_url = NULL,
            totp_secret_encrypted = NULL,
            mfa_enabled = FALSE
      WHERE id = $1 AND deleted_at IS NULL`,
    [userId]
  );
  await pool.query('UPDATE memberships SET is_active = FALSE WHERE user_id = $1', [userId]);
  await revokeAllSessions(pool, userId);
}
