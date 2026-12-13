/**
 * T5.7 End-to-End & Failure Tests (Playwright)
 *
 * Run with: npx playwright test tests/e2e/checkout-journey.spec.js
 * Requires local PostgreSQL plus backend/frontend on ports 5000 and 5173.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:5173';
const API_URL = process.env.E2E_API_URL || 'http://localhost:5000/api/v1';
const TEST_EMAIL = process.env.E2E_TEST_EMAIL;
const TEST_PASSWORD = process.env.E2E_TEST_PASSWORD;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function readServerEnv() {
  const serverEnvPath = path.resolve(process.cwd(), 'server', '.env');
  let contents;
  try {
    contents = readFileSync(serverEnvPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }

  const values = {};
  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(/^\s*(DATABASE_URL|APP_DATABASE_URL)\s*=\s*(.*?)\s*$/);
    if (match) {
      values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  return values;
}

function isLoopbackPostgresUrl(value) {
  try {
    const hostname = new URL(value).hostname.replace(/^\[|\]$/g, '').toLowerCase();
    return ['localhost', '127.0.0.1', '::1'].includes(hostname);
  } catch {
    return false;
  }
}

const serverEnv = readServerEnv();
const configuredDatabaseUrls = [
  process.env.DATABASE_URL,
  process.env.APP_DATABASE_URL,
  serverEnv.DATABASE_URL,
  serverEnv.APP_DATABASE_URL,
].filter(Boolean);
const effectiveMigratorUrl = process.env.DATABASE_URL || serverEnv.DATABASE_URL;
const effectiveAppUrl =
  process.env.APP_DATABASE_URL || serverEnv.APP_DATABASE_URL || effectiveMigratorUrl;
const localPostgresConfigured =
  Boolean(effectiveMigratorUrl && effectiveAppUrl) &&
  [effectiveMigratorUrl, effectiveAppUrl, ...configuredDatabaseUrls].every(isLoopbackPostgresUrl);

function isApiResponse(response, pathname, method = 'GET') {
  return (
    response.request().method() === method && new URL(response.url()).pathname.endsWith(pathname)
  );
}

function isApiRequest(request, pathname, method = 'GET') {
  return request.method() === method && new URL(request.url()).pathname.endsWith(pathname);
}

async function findEnabledAddToCartButton(page) {
  const buttons = page.getByRole('button', { name: /^Add .* to cart$/i });
  for (let index = 0; index < (await buttons.count()); index += 1) {
    const button = buttons.nth(index);
    if (await button.isEnabled()) return button;
  }
  throw new Error('No in-stock product card has an enabled Add to Cart button.');
}

async function solveCaptcha(page) {
  const captchaImage = page.getByAltText('Math security challenge');
  await expect(captchaImage).toBeVisible();
  const source = await captchaImage.getAttribute('src');
  const prefix = 'data:image/svg+xml;utf8,';
  if (!source?.startsWith(prefix)) {
    throw new Error('The local math CAPTCHA image was not available.');
  }

  const svg = decodeURIComponent(source.slice(prefix.length));
  const expression = svg.match(/<text\b[^>]*>([^<]+)<\/text>/)?.[1];
  const match = expression?.match(/(\d+)\s*([+-])\s*(\d+)/);
  if (!match) {
    throw new Error('Could not parse the local math CAPTCHA challenge.');
  }

  const [, left, operator, right] = match;
  const answer = operator === '+' ? Number(left) + Number(right) : Number(left) - Number(right);
  await page.locator('#captcha-answer').fill(String(answer));
}

async function loginAsTestCustomer(page) {
  await page.goto(`${BASE_URL}/login`);
  await page.getByLabel('Email').fill(TEST_EMAIL);
  await page.getByLabel('Password').fill(TEST_PASSWORD);
  await solveCaptcha(page);

  const signIn = page.getByRole('button', { name: /sign in/i });
  await expect(signIn).toBeEnabled();
  await Promise.all([page.waitForURL((url) => !url.pathname.endsWith('/login')), signIn.click()]);
  await expect(page.getByRole('button', { name: /logout/i })).toBeVisible();
}

test.beforeEach(() => {
  test.skip(
    !localPostgresConfigured,
    'Checkout E2E is restricted to loopback PostgreSQL; point server/.env at local PostgreSQL first.',
  );
});

test.describe('CuteCart M5 B2C Checkout Journey (T5.7)', () => {
  test('unauthenticated user is redirected from /checkout to /login', async ({ page }) => {
    await page.goto(`${BASE_URL}/checkout`);
    await expect(page).toHaveURL(/\/login/);
  });

  test('browse -> shop -> cart empty state renders cleanly', async ({ page }) => {
    await page.goto(`${BASE_URL}/shop`);
    await expect(page.getByRole('heading', { name: /collection/i })).toBeVisible();

    await page.goto(`${BASE_URL}/cart`);
    await expect(page.getByText(/your cart is empty/i)).toBeVisible();
  });

  test('checkout API rejects missing authentication', async ({ request }) => {
    const unauth = await request.post(`${API_URL}/checkout`, { data: {} });
    expect(unauth.status()).toBe(401);
  });

  test('out-of-stock response is shown and the item is not added', async ({ page }) => {
    await page.goto(`${BASE_URL}/shop`);
    const productButton = await findEnabledAddToCartButton(page);
    const label = await productButton.getAttribute('aria-label');
    const productName = label?.match(/^Add (.+) to cart$/i)?.[1];
    expect(productName).toBeTruthy();

    await page.getByRole('link', { name: productName, exact: true }).first().click();
    await expect(page.getByRole('button', { name: /^Add to Cart$/i })).toBeEnabled();

    let submittedVariantId;
    await page.route('**/api/v1/cart/items', async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue();
        return;
      }

      submittedVariantId = route.request().postDataJSON().variantId;
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'INSUFFICIENT_STOCK',
            message: 'Only 0 unit(s) available in stock',
          },
        }),
      });
    });

    await page.getByRole('button', { name: /^Add to Cart$/i }).click();
    await expect(page.getByText(/Only 0 unit\(s\) available in stock/i)).toBeVisible();
    expect(submittedVariantId).toMatch(UUID_PATTERN);

    await page.goto(`${BASE_URL}/cart`);
    await expect(page.getByText(/your cart is empty/i)).toBeVisible();
  });

  test('guest cart merges at login, checkout validates failures, confirms once, and can be cancelled', async ({
    page,
  }) => {
    test.skip(
      !TEST_EMAIL || !TEST_PASSWORD,
      'Set E2E_TEST_EMAIL and E2E_TEST_PASSWORD to a dedicated local customer account.',
    );

    await page.goto(`${BASE_URL}/shop`);
    const addButton = await findEnabledAddToCartButton(page);
    const label = await addButton.getAttribute('aria-label');
    const productName = label?.match(/^Add (.+) to cart$/i)?.[1];
    expect(productName).toBeTruthy();

    const addRequestPromise = page.waitForRequest((request) =>
      isApiRequest(request, '/api/v1/cart/items', 'POST'),
    );
    const addResponsePromise = page.waitForResponse((response) =>
      isApiResponse(response, '/api/v1/cart/items', 'POST'),
    );
    await addButton.click();
    const [addRequest, addResponse] = await Promise.all([addRequestPromise, addResponsePromise]);
    expect(addResponse.status()).toBe(201);
    expect(JSON.parse(addRequest.postData() || '{}').variantId).toMatch(UUID_PATTERN);

    const guestCartRead = page.waitForResponse((response) =>
      isApiResponse(response, '/api/v1/cart'),
    );
    await page.goto(`${BASE_URL}/cart`);
    const guestCart = await (await guestCartRead).json();
    expect(guestCart.data.summary.totalItems).toBe(1);
    await expect(
      page.getByRole('heading', { name: new RegExp(productName), exact: false }),
    ).toBeVisible();

    const refreshedCartRead = page.waitForResponse((response) =>
      isApiResponse(response, '/api/v1/cart'),
    );
    await page.reload();
    expect((await (await refreshedCartRead).json()).data.summary.totalItems).toBe(1);

    await loginAsTestCustomer(page);
    const mergedCartRead = page.waitForResponse((response) =>
      isApiResponse(response, '/api/v1/cart'),
    );
    await page.goto(`${BASE_URL}/cart`);
    const mergedCart = await (await mergedCartRead).json();
    const mergedItems = mergedCart.data.carts.flatMap((cart) => cart.items);
    expect(mergedCart.data.summary.totalItems).toBe(1);
    expect(mergedItems).toHaveLength(1);
    expect(mergedItems[0].productName).toBe(productName);
    expect(mergedItems[0].quantity).toBe(1);

    await page.getByRole('link', { name: /proceed to checkout/i }).click();
    await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible();

    const addAddressButton = page.getByRole('button', {
      name: /add new address/i,
    });
    if (await addAddressButton.isVisible()) await addAddressButton.click();

    await page.getByLabel('Full Name').fill('E2E Test Recipient');
    await page.getByLabel('Phone').fill('03001234567');
    await page.getByLabel('Address Line 1').fill('1 E2E Test Street');
    await page.getByLabel('City').fill('Taxila');
    await page.getByLabel('Province').fill('Punjab');
    await page.getByLabel('Postal Code').fill('47080');
    await page.getByRole('radio', { name: /cash on delivery/i }).check();

    await page.getByLabel('Coupon Code').fill(`E2E-INVALID-${Date.now()}`);
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(
      page.getByText(/coupon code not found|coupon.*not valid|coupon.*invalid/i),
    ).toBeVisible();

    let simulatedStockFailure = false;
    await page.route('**/api/v1/checkout', async (route) => {
      if (route.request().method() === 'POST' && !simulatedStockFailure) {
        simulatedStockFailure = true;
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({
            error: {
              code: 'INSUFFICIENT_STOCK',
              message: 'Insufficient stock for the test item',
            },
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.getByRole('button', { name: 'Place Order' }).click();
    await expect(page.getByText(/insufficient stock for the test item/i)).toBeVisible();
    await expect(page).toHaveURL(/\/checkout/);
    expect(simulatedStockFailure).toBe(true);

    const checkoutRequests = [];
    page.on('request', (request) => {
      if (isApiRequest(request, '/api/v1/checkout', 'POST')) {
        checkoutRequests.push(request);
      }
    });

    const confirmationNavigation = page.waitForURL(/\/orders\/[^/]+\/confirmation$/);
    await page.getByRole('button', { name: 'Place Order' }).dblclick({ delay: 75 });
    await confirmationNavigation;

    expect(checkoutRequests.length).toBeGreaterThanOrEqual(1);
    expect(checkoutRequests.length).toBeLessThanOrEqual(2);
    const idempotencyKeys = checkoutRequests.map((request) => request.headers()['idempotency-key']);
    expect(idempotencyKeys.every(Boolean)).toBe(true);
    expect(new Set(idempotencyKeys).size).toBe(1);

    await expect(page.getByRole('heading', { name: 'Order Confirmed!' })).toBeVisible();
    const orderNumber = await page.getByText(/CC-\d{8}-[A-F0-9]{6}/).innerText();

    await page.getByRole('link', { name: /track order/i }).click();
    await expect(page).toHaveURL(/\/orders\/[^/]+\/tracking$/);
    await expect(page.getByRole('button', { name: 'Cancel Order' })).toBeVisible();
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Cancel Order' }).click();
    await expect(page.getByText(/order cancelled/i)).toBeVisible();
    await expect(page.getByText('cancelled', { exact: true })).toBeVisible();

    await page.goto(`${BASE_URL}/orders`);
    await expect(page.getByRole('heading', { name: 'My Orders' })).toBeVisible();
    await expect(page.getByText(orderNumber, { exact: true })).toHaveCount(1);
  });
});
