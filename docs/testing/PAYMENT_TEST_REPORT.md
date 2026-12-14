# CuteCart Payment & Refund Test Report (T6.1–T6.5)

## 1. Automated Test Coverage

| Suite | Scope | Scenarios Covered | Execution Note |
|---|---|---|---|
| `server/tests/payments.unit.test.js` | Unit (no DB) | 36 tests: state transitions, `INVALID_PAYMENT_TRANSITION`, fake gateway create/timeout/outcomes, HMAC signature verification, amount & currency mismatch (`AMOUNT_MISMATCH`, `CURRENCY_MISMATCH`), refund idempotency (`idempotencyKey`), `payment.*` event bus | **Executed & Passed (36/36)** |
| `server/tests/stripe.gateway.test.js` | Unit (no DB) | 5 tests: Stripe Checkout Session adapter (`PKR` paisa conversion, `Idempotency-Key`, `GATEWAY_TIMEOUT`, `Stripe-Signature` HMAC/timestamp verification, ignored events, `getPaymentStatus`, `refund`) | **Executed & Passed (5/5)** |
| `server/tests/payments.api.test.js` | API + DB | Auth & customer role guard, server-side `orders.total_pkr` enforcement (browser amount rejected), double-click idempotency, cross-customer 404 isolation, non-payable order guard, COD confirmation, gateway timeout stays `pending` | Requires PostgreSQL with `cutecart_app` role (not run in this session) |
| `server/tests/payments.webhook.test.js` | Webhook + DB | Forged signature rejection, valid webhook confirmation + `payment_webhook_events` deduplication, out-of-order ignore, failed payment retry, amount mismatch rejection, auto-refund on late/duplicate capture, unknown provider rejection, `payments.reconcile` job | Requires PostgreSQL with `cutecart_app` role (not run in this session) |
| `server/tests/returns.api.test.js` | Returns + Refunds + DB | Delivered-only return rule, cross-customer isolation, full & partial gateway refunds, concurrent double-request lock (`FOR UPDATE`), COD manual refund, gateway refund refusal handling, staff reject/approve RBAC | Requires PostgreSQL with `cutecart_app` role (not run in this session) |

## 2. 4-Case Live Demo Flow

1. **Cash on Delivery (COD) End-to-End:**
   - Customer adds item to cart → `/checkout` → selects **Cash on Delivery (COD)** → **Place Order**.
   - Order is created as `confirmed` with a `pending` COD payment row.
   - Seller opens `/store/fulfillment`, selects the confirmed order, creates a shipment, and advances status to `delivered` → COD payment automatically moves to `completed`, and customer can download the PDF invoice from `/orders/:id`.
2. **Online Payment (Sandbox Success):**
   - Customer selects **Online Payment** on `/checkout` → order is created as `pending_payment` and `POST /api/v1/payments` creates a `pending` payment.
   - `/orders/:id/confirmation` shows **Payment Pending** (never falsely confirmed). Clicking **Pay Now (Sandbox Success)** sends a signed webhook through `handleWebhook` → payment moves to `completed` and order moves to `confirmed`.
3. **Failed Payment & Retry:**
   - Customer clicks **Simulate Failed Payment** on a `pending_payment` order → payment moves to `failed`, order stays `pending_payment`.
   - Customer clicks **Pay Now (Sandbox Success)** again → a fresh payment is started and confirmed without creating a duplicate order.
4. **Duplicate Webhook & Idempotent Return/Refund:**
   - Repeated `eventId` webhooks return `outcome: "duplicate"` without re-applying state.
   - On a `delivered` order, customer clicks **Request Return** on `/orders/:id` → `/returns-centre`; store staff approves on `/store/returns` using `idempotencyKey: refund_<id>` so retries never double-refund.
