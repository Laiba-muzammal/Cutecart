import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  optionalAuth,
  requireAuth,
  requireOwnership,
  requireRole,
  requireStoreContext,
  requireTenant,
} from '../src/modules/auth/auth.middleware.js';
import bcrypt from 'bcryptjs';
import { csrfOriginGuard } from '../src/modules/auth/csrf.middleware.js';
import {
  issueAccessToken,
  loadUserSessionData,
  login,
  refreshSession,
} from '../src/modules/auth/auth.service.js';

process.env.JWT_SECRET = 'test-only-secret-that-is-long-enough-to-pass-the-security-check';

function createTestApp() {
  const app = express();
  app.use(cookieParser());
  app.use(optionalAuth);
  app.use(csrfOriginGuard);
  app.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));
  app.get('/admin', requireAuth, requireRole('platform_admin'), (_req, res) => res.status(204).send());
  app.get('/seller', requireAuth, requireRole(['seller', 'staff']), requireStoreContext, (_req, res) => res.status(204).send());
  app.get('/tenant', requireAuth, requireTenant, (_req, res) => res.status(204).send());
  app.get('/owned/:userId', requireAuth, requireOwnership((req) => req.params.userId), (_req, res) => res.status(204).send());
  app.post('/mutate', requireAuth, (_req, res) => res.status(204).send());
  return app;
}

describe('M3 authentication and authorization guards', () => {
  let app;
  beforeEach(() => {
    app = createTestApp();
  });

  it('rejects an unauthenticated request', async () => {
    await request(app).get('/me').expect(401);
  });

  it('accepts a valid signed user session', async () => {
    const token = issueAccessToken({
      id: '30000000-0000-4000-8000-000000000001',
      email: 'customer@example.com',
      full_name: 'Customer',
      email_verified: false,
    });
    const response = await request(app).get('/me').set('Cookie', [`access_token=${token}`]).expect(200);
    expect(response.body.user.role).toBe('customer');
  });

  it('blocks a customer from an admin-only endpoint with 403', async () => {
    const token = issueAccessToken({
      id: '30000000-0000-4000-8000-000000000001',
      email: 'customer@example.com',
      full_name: 'Customer',
      email_verified: false,
    });
    await request(app).get('/admin').set('Cookie', [`access_token=${token}`]).expect(403);
  });

  it('requires a tenant and store context for store-scoped endpoints', async () => {
    const token = issueAccessToken({
      id: '30000000-0000-4000-8000-000000000001',
      email: 'customer@example.com',
      full_name: 'Customer',
      email_verified: false,
    });
    await request(app).get('/tenant').set('Cookie', [`access_token=${token}`]).expect(403);

    const sellerNoStore = issueAccessToken({
      id: '30000000-0000-4000-8000-000000000002',
      email: 'seller@example.com',
      full_name: 'Seller',
      email_verified: true,
      role: 'seller',
      tenant_id: '10000000-0000-4000-8000-000000000001',
    });
    await request(app).get('/seller').set('Cookie', [`access_token=${sellerNoStore}`]).expect(403);
  });

  it('enforces resource ownership against IDOR', async () => {
    const token = issueAccessToken({
      id: '30000000-0000-4000-8000-000000000007',
      email: 'customer@example.com',
      full_name: 'Customer',
      email_verified: true,
    });
    await request(app).get('/owned/30000000-0000-4000-8000-000000000007').set('Cookie', [`access_token=${token}`]).expect(204);
    await request(app).get('/owned/30000000-0000-4000-8000-000000000008').set('Cookie', [`access_token=${token}`]).expect(403);
  });

  it('rejects cookie-authenticated mutations from untrusted Origin, Referer, or mismatched CSRF token', async () => {
    const token = issueAccessToken({
      id: '30000000-0000-4000-8000-000000000001',
      email: 'customer@example.com',
      full_name: 'Customer',
      email_verified: false,
    });
    await request(app)
      .post('/mutate')
      .set('Origin', 'https://attacker.example')
      .set('Cookie', [`access_token=${token}`])
      .expect(403);

    await request(app)
      .post('/mutate')
      .set('Referer', 'https://attacker.example/phish.html')
      .set('Cookie', [`access_token=${token}`])
      .expect(403);

    await request(app)
      .post('/mutate')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', [`access_token=${token}`, 'cutecart_csrf=valid-token'])
      .set('x-csrf-token', 'wrong-token')
      .expect(403);

    await request(app)
      .post('/mutate')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', [`access_token=${token}`, 'cutecart_csrf=valid-token'])
      .set('x-csrf-token', 'valid-token')
      .expect(204);
  });

  it('loads seller membership inside transaction-local RLS context during login, session load, and refresh', async () => {
    const sellerId = '30000000-0000-4000-8000-000000000002';
    const tenantId = '10000000-0000-4000-8000-000000000001';
    const storeId = '20000000-0000-4000-8000-000000000001';
    const passwordHash = await bcrypt.hash('CuteCart#2026!', 4);

    const runQuery = async (sql, params = [], rlsUserId = '') => {
      if (sql.includes("set_config('app.current_tenant_id'")) {
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('FROM memberships')) {
        // Simulate FORCE RLS policy: user_id = app_current_user_id()
        if (rlsUserId === sellerId && params[0] === sellerId) {
          return { rows: [{ role: 'seller', tenant_id: tenantId, store_id: storeId }], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes('FROM user_sessions s')) {
        return {
          rows: [
            {
              session_id: '90000000-0000-4000-8000-000000000001',
              id: sellerId,
              email: 'seller.paperpetal@cutecart.pk',
              full_name: 'Zara Khan',
              email_verified: true,
              is_platform_admin: false,
              mfa_enabled: false,
            },
          ],
          rowCount: 1,
        };
      }
      if (sql.includes('FROM users')) {
        return {
          rows: [
            {
              id: sellerId,
              email: 'seller.paperpetal@cutecart.pk',
              full_name: 'Zara Khan',
              password_hash: passwordHash,
              email_verified: true,
              is_platform_admin: false,
              mfa_enabled: false,
              totp_secret_encrypted: null,
            },
          ],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 1 };
    };

    const rlsPool = {
      query: (sql, params) => runQuery(sql, params, ''),
      connect: async () => {
        let txUserId = '';
        return {
          query: async (sql, params = []) => {
            if (sql.includes("set_config('app.current_tenant_id'")) {
              txUserId = params[2] || '';
              return { rows: [], rowCount: 1 };
            }
            if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
              if (sql === 'COMMIT' || sql === 'ROLLBACK') txUserId = '';
              return { rows: [], rowCount: 0 };
            }
            return runQuery(sql, params, txUserId);
          },
          release: () => {},
        };
      },
    };

    const loggedIn = await login(rlsPool, { email: 'seller.paperpetal@cutecart.pk', password: 'CuteCart#2026!' });
    expect(loggedIn.user.role).toBe('seller');
    expect(loggedIn.user.tenantId).toBe(tenantId);
    expect(loggedIn.user.storeId).toBe(storeId);

    const loaded = await loadUserSessionData(rlsPool, sellerId);
    expect(loaded.role).toBe('seller');
    expect(loaded.tenant_id).toBe(tenantId);
    expect(loaded.store_id).toBe(storeId);

    const refreshed = await refreshSession(rlsPool, loggedIn.refreshToken);
    expect(refreshed.user.role).toBe('seller');
    expect(refreshed.user.tenantId).toBe(tenantId);
    expect(refreshed.user.storeId).toBe(storeId);
  });
});
