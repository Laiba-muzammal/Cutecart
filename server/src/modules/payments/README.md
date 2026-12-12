# Payments Module (`server/src/modules/payments`) — T6.1

**Owner:** M6 (Payments, Fulfillment, Notifications, Reports, UX Shell)
**Reviewer:** M5
**Endpoints:** `POST /api/v1/payments`, `GET /api/v1/payments/{id}`, `POST /api/v1/payments/webhooks/{provider}` (T6.2)

Takes payment for an order through one sandbox gateway (behind an adapter) or cash on delivery. An order is marked paid only after the server verifies the gateway's webhook, never from the browser.

## Status
- [x] Spec and OpenAPI contract
- [x] Payment state rules, fake gateway adapter, payment events (unit tested)
- [x] COD + `POST /payments`, `GET /payments/{id}` with database tests
- [x] Webhook + reconciliation job (T6.2)
- [x] Failed, late, duplicate, delayed payments and amount mismatch (T6.3)

## Files
- [SPEC.md](./SPEC.md) — Module specification
- `openapi.yaml` — OpenAPI 3.1 contract
- `payments.states.js` — Allowed status changes (`assertTransition`)
- `payments.events.js` — `payment.completed`, `payment.failed`, `refund.completed` (in-process EventEmitter)
- `gateways/fake.gateway.js` — Fake sandbox gateway with signed webhooks and test controls
- `gateways/index.js` — Picks the adapter from `PAYMENT_GATEWAY` (default `fake`)
- `payments.service.js`, `payments.routes.js` — `POST /payments`, `GET /payments/{id}`, COD
- `payments.http.js` — Shared helpers for M6 modules (errors, RLS context, Zod parsing)
- `payments.webhooks.js`, `payments.webhook.routes.js` — Webhook (raw body, signature, signed metadata), auto-refunds, reconciliation

**Mount:** through `../m6/index.js` (`mountM6Webhooks` before `express.json`, then `mountM6Routes`).

## Tests
- `npx vitest run tests/payments.unit.test.js` (no database needed)
- `npx vitest run tests/payments.api.test.js tests/payments.webhook.test.js` (needs the database)
