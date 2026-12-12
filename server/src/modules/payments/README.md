# Payments Module (`server/src/modules/payments`) — T6.1

**Owner:** M6 (Payments, Fulfillment, Notifications, Reports, UX Shell)
**Reviewer:** M5
**Endpoints:** `POST /api/v1/payments`, `GET /api/v1/payments/{id}`, `POST /api/v1/payments/webhooks/{provider}` (T6.2)

Takes payment for an order through one sandbox gateway (behind an adapter) or cash on delivery. An order is marked paid only after the server verifies the gateway's webhook, never from the browser.

## Status
- [x] Spec and OpenAPI contract (this PR)
- [ ] Fake gateway adapter + COD
- [ ] `POST /payments`, `GET /payments/{id}` with tests
- [ ] Webhook + reconciliation (T6.2)

## Files
- [SPEC.md](./SPEC.md) — Module specification
- `openapi.yaml` — OpenAPI 3.1 contract
