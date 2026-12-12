# Module Specification: Payments (`server/src/modules/payments`)

**Owner:** M6 | **Backup / reviewer:** M5
**Task:** T6.1 (Payments module). Contract also fixed for T6.2, T6.3 and T6.5.
**Status:** Draft for team review

---

## 1. Purpose

Take money for an order safely. The module supports one sandbox gateway (behind an adapter, so it can be swapped later) and cash on delivery (COD). Other modules never talk to the gateway directly. They call this module or listen to its events.

**Key rule:** a failed payment never produces a paid order. An order becomes paid only after the server verifies the gateway's confirmation (webhook, T6.2), never from the browser's "success" page.

**Delivered:** state rules, adapter, fake gateway, COD, `POST /payments`, `GET /payments/{id}` (T6.1); webhook + reconciliation (T6.2); failed, late, duplicate, delayed and amount-mismatch handling (T6.3, see `payments.webhooks.js`); refunds through the adapter (T6.5, `../returns`).

---

## 2. Data (schema v1, owned by M2)

Uses the existing `payments` table (`002_schema_v1_core_tables.up.sql`) and its RLS policies (`003_...`). No columns are invented by this module.

| Column | Use in this module |
|---|---|
| `tenant_id`, `store_id`, `order_id` | Copied from the order in the database, never from the request |
| `method` | `gateway` or `cod` |
| `provider` | `fake` for now, then the chosen gateway, `cod` for COD |
| `status` | `payment_status` enum: `pending`, `authorized`, `completed`, `failed`, `refunded` |
| `amount_pkr`, `currency` | Copied from `orders.total_pkr`; currency is always `PKR` |
| `provider_payment_id` | The gateway's own ID for this payment (unique per provider) |
| `webhook_event_id`, `verified_at` | Set when a verified webhook updates the payment (T6.2) |
| `failure_reason` | Short reason from the gateway when `failed` |
| `metadata` | Non-sensitive gateway details only. Never card data |

All queries run inside `withTenantContext(...)` from `db/pool.js` so RLS applies.

---

## 3. Payment states

| From | To | Triggered by |
|---|---|---|
| (new) | `pending` | `POST /payments` |
| `pending` | `authorized` | Verified webhook: card approved, money held |
| `pending` / `authorized` | `completed` | Verified webhook: money captured. For COD: shipment marked `delivered` (T6.4) |
| `pending` / `authorized` | `failed` | Verified webhook: declined or expired |
| `completed` | `refunded` | Refund confirmed by gateway (T6.5) |

Any other change is rejected in code (`payments.states.js`).

**Timeout is not failure.** If the gateway does not answer, the payment stays `pending`. The reconciliation job (T6.2) later asks the gateway for the real result.

**Retry after failure:** one order can have several payment rows (for example `failed`, then a new `pending`). Only one row per order may be live (`pending`, `authorized` or `completed`) at a time. See request R1.

**COD (to confirm with team):** COD creates a `pending` payment with `method = cod` and the order moves straight to `confirmed`. The payment becomes `completed` when the shipment is `delivered`.

---

## 4. Gateway adapter

```js
// gateways/<name>.gateway.js — every gateway exports the same four functions
createPayment({ paymentId, amountPkr, returnUrl })   // -> { providerPaymentId, redirectUrl }
verifyWebhook(rawBody, headers)                      // -> { eventId, providerPaymentId, type, amountPkr }; throws if signature is wrong
getPaymentStatus(providerPaymentId)                  // -> 'pending' | 'authorized' | 'completed' | 'failed'
refund({ providerPaymentId, amountPkr })             // -> { providerRefundId }
```

- `fake.gateway.js` is built first. Tests can force success, failure, timeout or a duplicate webhook.
- The real sandbox adapter is added after the team picks a gateway.
- Choose the adapter with `PAYMENT_GATEWAY=fake` in `.env` (added to `.env.example`).

---

## 5. API contract

Full definition in [openapi.yaml](./openapi.yaml).

| Method and path | Who | What |
|---|---|---|
| `POST /api/v1/payments` | Logged-in customer who owns the order | Start a payment. Body: `{ orderId, method }` only |
| `GET /api/v1/payments/{id}` | Owner customer, or staff/seller of that store | Read one payment |
| `POST /api/v1/payments/webhooks/{provider}` | Gateway only, signature checked | T6.2. Listed now so the contract is fixed |

- The amount always comes from `orders.total_pkr`. A request that sends an amount is rejected by Zod (`.strict()`).
- `POST /payments` on an order that already has a live payment returns that payment (`200`) instead of creating a second one. This is what stops double-click double charges.
- `409 ORDER_NOT_PAYABLE` if the order is not `pending_payment` (for gateway payments).
- Responses use `{ data, meta }` / `{ error: { code, message } }`. Money is a decimal string like `"2500.00"`.

---

## 6. Events

| Published event | When | Payload |
|---|---|---|
| `payment.completed` | Payment reaches `completed` | `paymentId, orderId, tenantId, storeId, amountPkr, method` |
| `payment.failed` | Payment reaches `failed` | `paymentId, orderId, tenantId, storeId, reason` |
| `refund.completed` | Refund confirmed | `refundId, paymentId, orderId, tenantId, storeId, amountPkr` |

Listens to: `order.placed` (M5). Consumers: M5's order module (mark paid / keep unpaid), M6 notifications (T7.1).

No event bus exists in the repo yet. Until the team agrees on one (Sprint 0 says "fake event bus first"), events are published through a small `events.publish(name, payload)` helper so the transport can be swapped for pg-boss later.

---

## 7. Requests to M2 (schema owner)

- **R1. One live payment per order (optional hardening).** Already enforced in code by locking the order row (`SELECT ... FOR UPDATE`) and tested with two parallel requests. A partial unique index would add a database guarantee:
  `CREATE UNIQUE INDEX uq_payments_one_live_per_order ON payments (order_id) WHERE status IN ('pending','authorized','completed');`
- **R2. No longer needed.** The webhook finds the payment's store from the gateway's **signed metadata** (`paymentId`, `tenantId`, `storeId` sent when the payment is created and echoed back in every webhook). The signature is verified first, so this cannot be forged.
- **R3. No longer needed.** Repeated events are caught by `payments.webhook_event_id` plus the state rules: an event the payment already reflects is a duplicate, and an older event (for example `authorized` after `completed`) is ignored.

---

## 8. Security

- Amount and currency come from the database, never from the browser.
- No card numbers are stored or logged. Card details are entered on the gateway's hosted page.
- Webhook signatures are verified on the raw body before any database change.
- Tenant and ownership are checked by `requireAuth` plus RLS (`pol_payments_select`, `pol_payments_write`).
- Gateway keys live in `.env` and host settings; only `.env.example` is committed.

---

## 9. Tests (Vitest + supertest)

1. Payment amount equals `orders.total_pkr`, and a request body with an extra `amount` field is rejected (400).
2. Calling `POST /payments` twice for the same order returns the same payment, and only one row exists.
3. Customer A cannot read customer B's payment (404).
4. An invalid state change (for example `failed` → `completed`) is rejected.
5. Fake gateway failure leaves the order unpaid and publishes `payment.failed`.
6. Fake gateway timeout leaves the payment `pending`.
7. COD creates a `pending` payment and the order becomes `confirmed`.

---

## 10. Open decisions

1. Which sandbox gateway (the work plan's example is Stripe test mode). Adding it = one new file in `gateways/` with the same four functions, passing `metadata` through.
2. COD flow in section 3.
3. Event payload fields in section 6 (with M5).
4. Event transport: in-process helper now, pg-boss later?
