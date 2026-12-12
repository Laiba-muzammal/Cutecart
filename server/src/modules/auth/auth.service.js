import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { withTenantContext } from '../../db/pool.js';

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
  const decoded = jwt.verify(token, jwtSecret());
  if (decoded.purpose !== purpose || !decoded.sub) throw Object.assign(new Error('Invalid or expired link'), { status: 400 });
  return decoded;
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
function totp(secret, at = Date.now()) {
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
    email: user.email,
    fullName: user.full_name,
    emailVerified: user.email_verified,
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
    [userId, hashRefreshToken(token), req.get('user-agent') || null, req.ip || null, expiresAt]
  );
  return token;
}

export async function register(pool, data, req) {
  const passwordHash = await bcrypt.hash(data.password, BCRYPT_COST);
  try {
    const { rows } = await pool.query(
      `INSERT INTO users (email, password_hash, full_name)
       VALUES ($1, $2, $3)
       RETURNING id, email, full_name, email_verified, is_platform_admin`,
      [data.email, passwordHash, data.fullName]
    );
    const user = rows[0];
    const refreshToken = await createSession(pool, user.id, req);
    return { user: safeUser(user), accessToken: issueAccessToken(user), refreshToken };
  } catch (error) {
    if (error.code === '23505') {
      const conflict = new Error('An account with this email already exists');
      conflict.status = 409;
      throw conflict;
    }
    throw error;
  }
}

export async function login(pool, data, req) {
  const { rows } = await pool.query(
    `SELECT u.id, u.email, u.full_name, u.password_hash, u.email_verified, u.is_platform_admin, u.mfa_enabled, u.totp_secret_encrypted,
            m.role, m.tenant_id, m.store_id
       FROM users u
       LEFT JOIN memberships m ON m.user_id = u.id AND m.is_active = TRUE
      WHERE LOWER(u.email) = LOWER($1) AND u.deleted_at IS NULL
      ORDER BY m.role = 'platform_admin' DESC, m.created_at ASC
      LIMIT 1`,
    [data.email]
  );
  const user = rows[0];
  if (!user || !(await bcrypt.compare(data.password, user.password_hash))) {
    const error = new Error('Invalid email or password');
    error.status = 401;
    throw error;
  }
  if (user.is_platform_admin && user.mfa_enabled) {
    if (!data.mfaCode || totp(decryptSecret(user.totp_secret_encrypted)) !== data.mfaCode) {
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
    throw error;
  }
  const { rows } = await pool.query(
    `SELECT s.id AS session_id, u.id, u.email, u.full_name, u.email_verified, u.is_platform_admin,
            m.role, m.tenant_id, m.store_id
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN memberships m ON m.user_id = u.id AND m.is_active = TRUE
      WHERE s.refresh_token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > NOW() AND u.deleted_at IS NULL
      ORDER BY m.role = 'platform_admin' DESC, m.created_at ASC
      LIMIT 1`,
    [hashRefreshToken(refreshToken)]
  );
  const user = rows[0];
  if (!user) {
    const error = new Error('Session has expired or is invalid');
    error.status = 401;
    throw error;
  }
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

export async function recordAudit(pool, { actorId = null, tenantId = null, storeId = null, action, resourceType, resourceId = null, req }) {
  const context = { tenantId, storeId, userId: actorId, role: req?.user?.role || 'customer' };
  await withTenantContext(pool, context, (client) => client.query(
      `INSERT INTO audit_log (tenant_id, store_id, actor_id, action, resource_type, resource_id, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [tenantId, storeId, actorId, action, resourceType, resourceId, req?.ip || null]
  ));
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
  await pool.query('UPDATE users SET email_verified = TRUE WHERE id = $1 AND deleted_at IS NULL', [claims.sub]);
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
  if (!rowCount) throw Object.assign(new Error('Session not found'), { status: 404 });
}

export async function startMfaSetup(pool, userId) {
  const secret = base32(crypto.randomBytes(20));
  await pool.query('UPDATE users SET totp_secret_encrypted = $1, mfa_enabled = FALSE WHERE id = $2', [encryptSecret(secret), userId]);
  return { secret, otpauthUrl: `otpauth://totp/CuteCart:${encodeURIComponent(userId)}?secret=${secret}&issuer=CuteCart&period=30&digits=6` };
}

export async function confirmMfaSetup(pool, userId, code) {
  const { rows } = await pool.query('SELECT totp_secret_encrypted FROM users WHERE id = $1', [userId]);
  if (!rows[0]?.totp_secret_encrypted || totp(decryptSecret(rows[0].totp_secret_encrypted)) !== code) {
    throw Object.assign(new Error('Invalid authenticator code'), { status: 400 });
  }
  await pool.query('UPDATE users SET mfa_enabled = TRUE WHERE id = $1', [userId]);
}

export async function disableMfa(pool, userId, code) {
  const { rows } = await pool.query('SELECT totp_secret_encrypted FROM users WHERE id = $1', [userId]);
  if (!rows[0]?.totp_secret_encrypted || totp(decryptSecret(rows[0].totp_secret_encrypted)) !== code) throw Object.assign(new Error('Invalid authenticator code'), { status: 400 });
  await pool.query('UPDATE users SET mfa_enabled = FALSE, totp_secret_encrypted = NULL WHERE id = $1', [userId]);
}

export async function exportPersonalData(pool, userId) {
  const [user, memberships, sessions] = await Promise.all([
    pool.query('SELECT id, email, username, full_name, phone, avatar_url, email_verified, created_at, updated_at FROM users WHERE id = $1', [userId]),
    pool.query('SELECT tenant_id, store_id, role, is_active, created_at FROM memberships WHERE user_id = $1', [userId]),
    pool.query('SELECT created_at, expires_at, revoked_at, user_agent FROM user_sessions WHERE user_id = $1', [userId]),
  ]);
  return { user: user.rows[0], memberships: memberships.rows, sessions: sessions.rows };
}

export async function deleteAccount(pool, userId) {
  await pool.query('UPDATE users SET deleted_at = NOW(), email = CONCAT(\'deleted+\', id, \'@deleted.invalid\') WHERE id = $1 AND deleted_at IS NULL', [userId]);
  await revokeAllSessions(pool, userId);
}
