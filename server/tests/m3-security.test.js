import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { withTenantContext } from '../src/db/pool.js';
import {
  createEmailVerificationToken,
  createPasswordResetToken,
  generateTotpCode,
  issueAccessToken,
} from '../src/modules/auth/auth.service.js';
import { decrementStock } from '../src/modules/inventory/inventory.service.js';
import { closeTestPools, createTestPools, ensureMigratedAndSeeded } from './helpers/testDb.js';

const PLATFORM_ADMIN = {
  id: '30000000-0000-4000-8000-000000000001',
  email: 'admin@cutecart.pk',
  full_name: 'Amina Tariq (Platform Admin)',
  email_verified: true,
  role: 'platform_admin',
  tenant_id: '10000000-0000-4000-8000-000000000001',
  store_id: null,
};

const SELLER_A = {
  id: '30000000-0000-4000-8000-000000000002',
  email: 'seller.paperpetal@cutecart.pk',
  full_name: 'Zara Khan',
  email_verified: true,
  role: 'seller',
  tenant_id: '10000000-0000-4000-8000-000000000001',
  store_id: '20000000-0000-4000-8000-000000000001',
};

const CUSTOMER_A_ID = '30000000-0000-4000-8000-000000000007';
const CUSTOMER_B_ID = '30000000-0000-4000-8000-000000000008';

function cookieFor(user) {
  return `access_token=${issueAccessToken(user)}`;
}

async function fetchAndSolveCaptcha(app) {
  const res = await request(app).get('/api/v1/auth/captcha').expect(200);
  const { captchaToken, svg } = res.body.data;
  const match = svg.match(/(\d+)\s*([+-])\s*(\d+)\s*=\s*\?/);
  if (!match) throw new Error('Unable to parse test captcha SVG');
  const a = Number(match[1]);
  const b = Number(match[3]);
  const answer = match[2] === '+' ? a + b : a - b;
  return { captchaToken, captchaAnswer: String(answer) };
}

describe('M3 Identity, Security, Tenant, Admin & T3.8 Security Suite', () => {
  let pools;
  let app;
  const createdUserIds = [];
  const createdStoreIds = [];
  const createdTenantIds = [];
  const createdProductIds = [];

  beforeAll(async () => {
    pools = createTestPools();
    await ensureMigratedAndSeeded(pools.migratorPool);
    app = createApp({ appPool: pools.appPool });
  });

  afterAll(async () => {
    for (const productId of createdProductIds) {
      await pools.migratorPool.query('DELETE FROM products WHERE id = $1', [productId]).catch(() => {});
    }
    for (const storeId of createdStoreIds) {
      await pools.migratorPool.query('DELETE FROM audit_log WHERE store_id = $1', [storeId]).catch(() => {});
      await pools.migratorPool.query('DELETE FROM memberships WHERE store_id = $1', [storeId]).catch(() => {});
      await pools.migratorPool.query('DELETE FROM stores WHERE id = $1', [storeId]).catch(() => {});
    }
    for (const tenantId of createdTenantIds) {
      await pools.migratorPool.query('DELETE FROM audit_log WHERE tenant_id = $1', [tenantId]).catch(() => {});
      await pools.migratorPool.query('DELETE FROM tenants WHERE id = $1', [tenantId]).catch(() => {});
    }
    for (const userId of createdUserIds) {
      await pools.migratorPool.query('DELETE FROM audit_log WHERE actor_id = $1', [userId]).catch(() => {});
      await pools.migratorPool.query('DELETE FROM user_sessions WHERE user_id = $1', [userId]).catch(() => {});
      await pools.migratorPool.query('DELETE FROM memberships WHERE user_id = $1', [userId]).catch(() => {});
      await pools.migratorPool.query('DELETE FROM users WHERE id = $1', [userId]).catch(() => {});
    }
    await closeTestPools(pools);
  });

  it('T3.3 — emits Helmet security headers (CSP, HSTS, nosniff, referrer-policy) and enforces CORS allow-list', async () => {
    const res = await request(app).get('/api/version').expect(200);
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['strict-transport-security']).toContain('max-age=31536000');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');

    const corsRes = await request(app)
      .get('/api/version')
      .set('Origin', 'https://evil-site.example');
    expect(corsRes.status).toBe(403);
  });

  it('T3.1 & T3.7 — enforces captcha on register/login, hashes with bcrypt cost 12, rotates sessions, and handles reset & verify', async () => {
    const email = `m3test.${Date.now()}@cutecart.pk`;

    // Missing captcha rejected
    await request(app)
      .post('/api/v1/auth/register')
      .send({ fullName: 'M3 Tester', email, password: 'StrongPassword#123' })
      .expect(400);

    // Wrong captcha rejected
    const badCaptcha = await fetchAndSolveCaptcha(app);
    await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'M3 Tester',
        email,
        password: 'StrongPassword#123',
        captchaToken: badCaptcha.captchaToken,
        captchaAnswer: '99999',
      })
      .expect(400);

    // Valid captcha registers user
    const goodCaptcha = await fetchAndSolveCaptcha(app);
    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'M3 Tester',
        email,
        password: 'StrongPassword#123',
        ...goodCaptcha,
      })
      .expect(201);

    const userId = regRes.body.data.user.id;
    createdUserIds.push(userId);
    const cookies = regRes.headers['set-cookie'];
    expect(cookies.some((c) => c.startsWith('access_token=') && c.includes('HttpOnly'))).toBe(true);
    expect(cookies.some((c) => c.startsWith('refresh_token=') && c.includes('HttpOnly'))).toBe(true);
    expect(cookies.some((c) => c.startsWith('cutecart_csrf='))).toBe(true);

    // Replay same captcha token rejected
    await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'StrongPassword#123', ...goodCaptcha })
      .expect(400);

    // Verify bcrypt cost 12 in PostgreSQL
    const hashRow = await pools.migratorPool.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
    expect(hashRow.rows[0].password_hash).toMatch(/^\$2[aby]\$12\$/);

    // T3.8 Case 1: Wrong password -> 401
    const loginCaptcha = await fetchAndSolveCaptcha(app);
    await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'WrongPassword!', ...loginCaptcha })
      .expect(401);

    // Email verification + password reset flow
    const verifyToken = createEmailVerificationToken(userId);
    await request(app).post('/api/v1/auth/verify-email').send({ token: verifyToken }).expect(204);

    const resetToken = createPasswordResetToken(userId);
    await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken, password: 'NewPassword#456' })
      .expect(204);

    // Login with new password succeeds
    const loginCaptcha2 = await fetchAndSolveCaptcha(app);
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'NewPassword#456', ...loginCaptcha2 })
      .expect(200);
    expect(loginRes.body.data.user.emailVerified).toBe(true);

    const loginCookies = loginRes.headers['set-cookie'];
    const csrfCookie = loginCookies.find((c) => c.startsWith('cutecart_csrf=')).split(';')[0].split('=')[1];

    // Session list + logout everywhere
    const sessionsRes = await request(app)
      .get('/api/v1/auth/sessions')
      .set('Cookie', loginCookies)
      .expect(200);
    expect(sessionsRes.body.data.sessions.length).toBeGreaterThanOrEqual(1);

    await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Cookie', loginCookies)
      .set('x-csrf-token', csrfCookie)
      .expect(204);

    // T3.9 Export & delete account
    const freshToken = cookieFor({
      id: userId,
      email,
      full_name: 'M3 Tester',
      email_verified: true,
      role: 'customer',
    });
    const exportRes = await request(app)
      .get('/api/v1/auth/privacy/export')
      .set('Cookie', [freshToken])
      .expect(200);
    expect(exportRes.body.data.user.id).toBe(userId);

    await request(app)
      .delete('/api/v1/auth/privacy/account')
      .set('Cookie', [freshToken])
      .expect(204);

    const deletedRow = await pools.migratorPool.query(
      'SELECT email, full_name, deleted_at FROM users WHERE id = $1',
      [userId]
    );
    expect(deletedRow.rows[0].deleted_at).not.toBeNull();
    expect(deletedRow.rows[0].email).toContain('@deleted.invalid');
    expect(deletedRow.rows[0].full_name).toBe('Deleted User');
  });

  it('T3.7 — enforces TOTP MFA for platform admin when enabled', async () => {
    const adminEmail = `mfa.admin.${Date.now()}@cutecart.pk`;
    const adminPassword = 'AdminPassword#123';
    const hash = await bcrypt.hash(adminPassword, 12);
    const { rows } = await pools.migratorPool.query(
      `INSERT INTO users (email, password_hash, full_name, email_verified, is_platform_admin)
       VALUES ($1, $2, 'Temp Platform Admin', TRUE, TRUE)
       RETURNING id, email, full_name, email_verified, is_platform_admin`,
      [adminEmail, hash]
    );
    const tempAdmin = {
      ...rows[0],
      role: 'platform_admin',
      tenant_id: PLATFORM_ADMIN.tenant_id,
      store_id: null,
    };
    createdUserIds.push(tempAdmin.id);

    const adminCookie = cookieFor(tempAdmin);
    const setupRes = await request(app)
      .post('/api/v1/auth/mfa/setup')
      .set('Cookie', [adminCookie])
      .expect(200);

    const code = generateTotpCode(setupRes.body.data.secret);
    await request(app)
      .post('/api/v1/auth/mfa/enable')
      .set('Cookie', [adminCookie])
      .send({ code })
      .expect(204);

    const c1 = await fetchAndSolveCaptcha(app);
    const noMfa = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: adminEmail, password: adminPassword, ...c1 });
    expect(noMfa.status).toBe(401);
    expect(noMfa.body.error.code).toBe('MFA_REQUIRED');

    const c2 = await fetchAndSolveCaptcha(app);
    const withMfa = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: adminEmail,
        password: adminPassword,
        mfaCode: generateTotpCode(setupRes.body.data.secret),
        ...c2,
      });
    expect(withMfa.status).toBe(200);

    await request(app)
      .post('/api/v1/auth/mfa/disable')
      .set('Cookie', [adminCookie])
      .send({ code: generateTotpCode(setupRes.body.data.secret) })
      .expect(204);
  });

  it('T3.5 & T3.6 — supports store onboarding, invite staff, role change, settings, suspend/activate, and audited price change', async () => {
    // Create temp owner & temp staff user
    const c1 = await fetchAndSolveCaptcha(app);
    const ownerRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Store Owner',
        email: `owner.${Date.now()}@cutecart.pk`,
        password: 'StrongPassword#123',
        ...c1,
      })
      .expect(201);
    const ownerId = ownerRes.body.data.user.id;
    createdUserIds.push(ownerId);

    const c2 = await fetchAndSolveCaptcha(app);
    const staffRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Staff Member',
        email: `staff.${Date.now()}@cutecart.pk`,
        password: 'StrongPassword#123',
        ...c2,
      })
      .expect(201);
    const staffId = staffRes.body.data.user.id;
    const staffEmail = staffRes.body.data.user.email;
    createdUserIds.push(staffId);

    // Customer onboards a store
    const ownerCookie = cookieFor({
      id: ownerId,
      email: ownerRes.body.data.user.email,
      full_name: 'Store Owner',
      email_verified: true,
      role: 'customer',
    });
    const slug = `m3-store-${Date.now()}`;
    const onboardRes = await request(app)
      .post('/api/v1/admin/store/onboard')
      .set('Cookie', [ownerCookie])
      .send({ name: 'M3 Test Store', slug, contactEmail: 'm3@store.pk', city: 'Lahore' })
      .expect(201);

    const store = onboardRes.body.data.store;
    createdStoreIds.push(store.id);
    createdTenantIds.push(store.tenant_id);

    const sellerCookie = cookieFor({
      id: ownerId,
      email: ownerRes.body.data.user.email,
      full_name: 'Store Owner',
      email_verified: true,
      role: 'seller',
      tenant_id: store.tenant_id,
      store_id: store.id,
    });

    // Invite staff & change role -> seller (records audit)
    await request(app)
      .post('/api/v1/admin/store/invitations')
      .set('Cookie', [sellerCookie])
      .send({ email: staffEmail, role: 'staff' })
      .expect(201);

    await request(app)
      .patch(`/api/v1/admin/store/members/${staffId}/role`)
      .set('Cookie', [sellerCookie])
      .send({ role: 'seller' })
      .expect(200);

    // Update store settings
    await request(app)
      .patch('/api/v1/admin/store/settings')
      .set('Cookie', [sellerCookie])
      .send({ city: 'Karachi' })
      .expect(200);

    // Create product & update price (records product.price_changed audit)
    const prodRes = await request(app)
      .post('/api/v1/seller/products')
      .set('Cookie', [sellerCookie])
      .send({
        categoryId: '40000000-0000-4000-8000-000000000001',
        name: 'Audited Price Notebook',
        status: 'draft',
        variants: [{ sku: `AUD-${Date.now()}`, pricePkr: '1000.00', stock: 5 }],
      })
      .expect(201);
    createdProductIds.push(prodRes.body.data.id);

    await request(app)
      .patch(`/api/v1/seller/products/${prodRes.body.data.id}`)
      .set('Cookie', [sellerCookie])
      .send({ pricePkr: '1250.00' })
      .expect(200);

    // Platform admin suspends & reactivates store
    const adminCookie = cookieFor(PLATFORM_ADMIN);
    const suspRes = await request(app)
      .patch(`/api/v1/admin/stores/${store.id}/suspend`)
      .set('Cookie', [adminCookie])
      .expect(200);
    expect(suspRes.body.data.store.status).toBe('suspended');

    const actRes = await request(app)
      .patch(`/api/v1/admin/stores/${store.id}/activate`)
      .set('Cookie', [adminCookie])
      .expect(200);
    expect(actRes.body.data.store.status).toBe('active');

    // Audit read API returns role change & price change
    const auditRes = await request(app)
      .get('/api/v1/admin/audit')
      .set('Cookie', [sellerCookie])
      .expect(200);
    const actions = auditRes.body.data.logs.map((l) => l.action);
    expect(actions).toContain('store.member_role_changed');
    expect(actions).toContain('product.price_changed');
  }, 60000);

  it('T3.8 — passes all 8 required security test cases (403 admin, IDOR order, SQLi, XSS review, CSRF, tampered price, stock)', async () => {
    const customerACookie = cookieFor({
      id: CUSTOMER_A_ID,
      email: 'customer.ayesha@cutecart.pk',
      full_name: 'Ayesha Noor',
      email_verified: true,
      role: 'customer',
      tenant_id: '10000000-0000-4000-8000-000000000001',
    });
    const customerBCookie = cookieFor({
      id: CUSTOMER_B_ID,
      email: 'customer.hamza@cutecart.pk',
      full_name: 'Hamza Raza',
      email_verified: true,
      role: 'customer',
      tenant_id: '10000000-0000-4000-8000-000000000002',
    });

    // 2. Customer calling an admin endpoint (must give 403)
    await request(app).get('/api/v1/admin/stores').set('Cookie', [customerACookie]).expect(403);
    await request(app).get('/api/v1/admin/audit').set('Cookie', [customerACookie]).expect(403);
    await request(app).get('/api/v1/seller/products').set('Cookie', [customerACookie]).expect(403);

    // 3. Reading another customer's order (IDOR / BOLA -> 403 or 404)
    const orderA = '80000000-0000-4000-8000-000000000001';
    await request(app).get(`/api/v1/orders/${orderA}`).set('Cookie', [customerACookie]).expect(200);
    const crossOrder = await request(app).get(`/api/v1/orders/${orderA}`).set('Cookie', [customerBCookie]);
    expect([403, 404]).toContain(crossOrder.status);

    // 4. SQL injection input safely parameterized / validated
    const sqliRes = await request(app)
      .get('/api/v1/products/search')
      .query({ q: "' OR '1'='1; DROP TABLE users; --" });
    expect(sqliRes.status).toBe(200);

    const sqliId = await request(app)
      .get("/api/v1/orders/' OR '1'='1")
      .set('Cookie', [customerACookie]);
    expect(sqliId.status).toBe(400);

    // 5. Script in a review rejected/sanitized
    const xssReview = await request(app)
      .post('/api/v1/products/50000000-0000-4000-8000-000000000001/reviews')
      .set('Cookie', [customerACookie])
      .send({ rating: 5, comment: '<script>alert("xss")</script>' });
    expect(xssReview.status).toBe(400);

    // 6. Cross-site request (CSRF) -> 403
    await request(app)
      .post('/api/v1/wishlist')
      .set('Cookie', [customerACookie])
      .set('Origin', 'https://attacker.example')
      .send({ productId: '50000000-0000-4000-8000-000000000001' })
      .expect(403);

    // 7. Price changed in the browser (negative or float tampered price rejected)
    const sellerCookie = cookieFor(SELLER_A);
    const tamperedPrice = await request(app)
      .post('/api/v1/seller/products')
      .set('Cookie', [sellerCookie])
      .send({
        categoryId: '40000000-0000-4000-8000-000000000001',
        name: 'Tampered Price Item',
        variants: [{ sku: `TMP-${Date.now()}`, pricePkr: '-10.00', stock: 5 }],
      });
    expect(tamperedPrice.status).toBe(400);

    // 8. Not enough stock -> fails safely without going negative
    const stockResult = await withTenantContext(
      pools.appPool,
      { tenantId: SELLER_A.tenant_id, storeId: SELLER_A.store_id, role: 'seller' },
      (client) =>
        decrementStock(client, {
          tenantId: SELLER_A.tenant_id,
          storeId: SELLER_A.store_id,
          variantId: '60000000-0000-4000-8000-000000000001',
          quantity: 100,
        })
    );
    expect(stockResult.success).toBe(false);
  });

  it('T3.1 & T3.2 — preserves seller and staff roles through real login, /auth/me, and /auth/refresh under cutecart_app RLS', async () => {
    const captcha = await fetchAndSolveCaptcha(app);
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: SELLER_A.email,
        password: process.env.SEED_DEFAULT_PASSWORD || 'CuteCart#2026!',
        ...captcha,
      })
      .expect(200);

    expect(loginRes.body.data.user.role).toBe('seller');
    expect(loginRes.body.data.user.tenantId).toBe(SELLER_A.tenant_id);
    expect(loginRes.body.data.user.storeId).toBe(SELLER_A.store_id);

    const cookies = loginRes.headers['set-cookie'];
    const meRes = await request(app).get('/api/v1/auth/me').set('Cookie', cookies).expect(200);
    expect(meRes.body.data.user.role).toBe('seller');
    expect(meRes.body.data.user.storeId).toBe(SELLER_A.store_id);

    const csrfCookie = cookies.find((c) => c.startsWith('cutecart_csrf=')).split(';')[0].split('=')[1];
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookies)
      .set('x-csrf-token', csrfCookie)
      .expect(200);
    expect(refreshRes.body.data.user.role).toBe('seller');
    expect(refreshRes.body.data.user.tenantId).toBe(SELLER_A.tenant_id);
    expect(refreshRes.body.data.user.storeId).toBe(SELLER_A.store_id);
  });
});
