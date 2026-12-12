import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { optionalAuth, requireAuth, requireRole, requireTenant } from '../src/modules/auth/auth.middleware.js';
import { csrfOriginGuard } from '../src/modules/auth/csrf.middleware.js';
import { issueAccessToken } from '../src/modules/auth/auth.service.js';

process.env.JWT_SECRET = 'test-only-secret-that-is-long-enough-to-pass-the-security-check';

function createTestApp() {
  const app = express();
  app.use(cookieParser());
  app.use(optionalAuth);
  app.use(csrfOriginGuard);
  app.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));
  app.get('/admin', requireAuth, requireRole('platform_admin'), (_req, res) => res.status(204).send());
  app.get('/tenant', requireAuth, requireTenant, (_req, res) => res.status(204).send());
  return app;
}

describe('M3 authentication and authorization guards', () => {
  let app;
  beforeEach(() => { app = createTestApp(); });

  it('rejects an unauthenticated request', async () => {
    await request(app).get('/me').expect(401);
  });

  it('accepts a valid signed user session', async () => {
    const token = issueAccessToken({ id: '30000000-0000-4000-8000-000000000001', email: 'customer@example.com', full_name: 'Customer', email_verified: false });
    const response = await request(app).get('/me').set('Cookie', [`access_token=${token}`]).expect(200);
    expect(response.body.user.role).toBe('customer');
  });

  it('blocks a customer from an admin-only endpoint', async () => {
    const token = issueAccessToken({ id: '30000000-0000-4000-8000-000000000001', email: 'customer@example.com', full_name: 'Customer', email_verified: false });
    await request(app).get('/admin').set('Cookie', [`access_token=${token}`]).expect(403);
  });

  it('requires a tenant for store-scoped endpoints', async () => {
    const token = issueAccessToken({ id: '30000000-0000-4000-8000-000000000001', email: 'customer@example.com', full_name: 'Customer', email_verified: false });
    await request(app).get('/tenant').set('Cookie', [`access_token=${token}`]).expect(403);
  });

  it('rejects cookie-authenticated mutations from an untrusted origin', async () => {
    const token = issueAccessToken({ id: '30000000-0000-4000-8000-000000000001', email: 'customer@example.com', full_name: 'Customer', email_verified: false });
    await request(app).post('/me').set('Origin', 'https://attacker.example').set('Cookie', [`access_token=${token}`]).expect(403);
  });
});
