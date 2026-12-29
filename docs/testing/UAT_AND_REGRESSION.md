# CuteCart UAT Script, Regression Checklist & Bug Board (T7.9)

**Owner:** M1 (QA) | **Related Docs:** [PAYMENT_TEST_REPORT.md](PAYMENT_TEST_REPORT.md), [M4_TEST_REPORT.md](../M4_TEST_REPORT.md), [A11Y_REPORT.md](../accessibility/A11Y_REPORT.md), [VULNERABILITY_LOG.md](../security/VULNERABILITY_LOG.md)

---

## 1. End-to-End UAT Script

### Journey A — Customer B2C Purchase (Browse → Cart → Checkout → Payment → Order → Return)
1. **Discover & Search:** Open `/`, `/shop`, `/categories`, `/mood-board`. Filter by category/price/in-stock and search (`gel`); verify PKR prices (`Rs.`) and lazy-loaded images.
2. **Product Detail & Wishlist:** Open `/product/:slug`, switch variants (SKU/color/size), toggle wishlist (`/wishlist`), and verify non-buyers cannot submit a verified review (`403`).
3. **Authentication & Guest Cart Merge:** Add an item as a guest, then log in at `/login` (solve math CAPTCHA) as `customer.ayesha@cutecart.pk` (`CuteCart#2026!`) and confirm the cart merges cleanly (`/cart`).
4. **Checkout (COD):** Proceed to `/checkout`, select saved/new address, apply a store coupon (`SAKURA10`), select **Cash on Delivery (COD)**, and submit. Verify confirmation page shows `confirmed` order number (`CC-...`), server-verified totals, and **Invoice (PDF)** link.
5. **Checkout (Online Gateway Sandbox):** Place a second order choosing **Online Payment**, verify `/orders/:id/confirmation` shows **Payment Pending** (never prematurely confirmed), click **Pay Now (Sandbox Success)**, and verify transition to `confirmed` + notification in `/notifications`.
6. **Track & Cancel / Return:** Open `/orders/:id` to inspect status timeline, tracking info, and PDF invoice. Cancel an open order to verify stock restoration, and test **Request Return** on a `delivered` order (`/returns-centre`).

### Journey B — Seller / Store Staff Operations
1. Log in as `seller.paperpetal@cutecart.pk` (`CuteCart#2026!`).
2. **Products (`/seller`):** Create a product with variant SKU/price/stock and upload a validated image (`<= 2 MB`), edit it, and confirm it appears in `/shop`.
3. **Coupons (`/seller/coupons`):** Create/toggle a store coupon and test validation at `/checkout`.
4. **Fulfillment (`/store/fulfillment`):** Select a `confirmed` order from **Confirmed orders ready to ship**, create shipment, and advance `pending → packed → shipped → delivered` (confirming COD payment completes on delivery).
5. **Returns & Reports (`/store/returns`, `/store/reports`):** Approve/reject a customer return request and verify sales, top products, stock, and status totals.

### Journey C — Platform Admin & Privacy
1. Log in as `admin@cutecart.pk` (`CuteCart#2026!`) with MFA if enabled.
2. Review stores/tenants/audit logs in `/admin` and verify `/account` session list ("log out everywhere"), data export (`/api/v1/auth/privacy/export`), and cookie consent banner.

---

## 2. External Usability Testing Log (3–5 Participants)

| Tester | Date | Scenarios Completed | Observations / Friction | Status |
|---|---|---|---|---|
| Tester 1 (External) | — | — | Pending manual usability session | Pending |
| Tester 2 (External) | — | — | Pending manual usability session | Pending |
| Tester 3 (External) | — | — | Pending manual usability session | Pending |

---

## 3. Regression Checklist

- [x] **Security baseline (`T3.8`):** Helmet headers (`CSP`, `HSTS`, `nosniff`, `Referrer-Policy`), CORS allow-list (`403`), wrong password (`401`), customer→admin (`403`), IDOR (`404`), SQLi parameterized, `<script>` review rejected (`400`), CSRF rejected (`403`), negative price rejected (`400`) — verified against integrated app on `2026-12-14`.
- [x] **Client build & lint:** `npm --prefix client run build` and `npm --prefix client run lint` (`0` errors).
- [x] **Server lint & unit tests:** `npm --prefix server run lint` (`0` errors); `payments.unit.test.js` (`36`), `auth.middleware.test.js` (`7`), `m5-cart-checkout-orders.test.js` (`12`) = `55/55` passed on `2026-12-14`.
- [ ] **Full DB integration suite (`cutecart_app`):** Run `npm test` in `server/` against local/CI PostgreSQL (`cutecart_app` role) after merging M5 & M6 to `main`.
- [ ] **Playwright E2E (`T5.7`):** Run `npx playwright test tests/e2e/checkout-journey.spec.js` against local PostgreSQL + running app.
- [ ] **Accessibility re-check (`T7.6`):** Re-run Lighthouse on `/shop` (currently 87) and `/product/:id` after fixing remaining `ProductCard`/`Shop`/`Login` aria labels.
- [ ] **OWASP ZAP staging scan (`T3.8`):** Run `zap-baseline.py` against deployed staging HTTPS URL once `T1.5` deployment is live.

---

## 4. Bug Board

| ID | Summary | Severity | Priority | Status | Notes |
|---|---|---|---|---|---|
| BUG-01 | `CartContext.jsx` & `analytics.js` omitted `x-csrf-token` on mutations | High | P0 | Fixed | Added `getCsrfToken()` header; verified `201` / `202` live. |
| BUG-02 | `auth.service.js` queried `memberships` without RLS `userId` context | Critical | P0 | Fixed | Extracted `loadActiveMembershipForUser` with `withTenantContext`. |
| BUG-03 | `Checkout.jsx` did not call `POST /api/v1/payments` for `gateway` orders & showed "Order Confirmed!" while `pending_payment` | High | P0 | Fixed | Wired `useStartPayment`, `OrderConfirmation` pending state & sandbox simulate flow. |
| BUG-04 | Webhook verified `amountPkr` but not `currency` | Medium | P1 | Fixed | Added `CURRENCY_MISMATCH` check in `payments.webhooks.js`. |
| BUG-05 | `npm audit`: `zod <4.6.6` (server/client) and `react-router-dom`/`react-router` advisories (client) | High | P1 | Open | Requires major/minor dependency upgrade & full regression retest. |
| BUG-06 | `/shop` Lighthouse accessibility score `87` (< 90 target) | Medium | P2 | Fixed (re-measure pending) | Applied `aria-label`/`aria-pressed`, `shop-sort` `<label>`, `h2` headings, and `28x28` toggle button (`A11Y_REPORT.md`); Lighthouse re-run pending. |
