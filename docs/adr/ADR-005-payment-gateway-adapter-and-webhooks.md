# ADR-005: Payment Gateway Adapter, Signed Idempotent Webhooks, and Sandbox

- **Status:** Accepted
- **Date:** 2026-12-12
- **Context:** Online payments must never trust client-submitted totals or browser success redirects, and the team needed to test full payment, webhook, reconciliation, and refund flows before selecting a commercial PKR gateway.
- **Decision:** Isolate gateway communication behind an adapter interface (`server/src/modules/payments/gateways/`), starting with `fake.gateway.js` (`PAYMENT_GATEWAY=fake`) alongside Cash on Delivery (`cod`). Always read `orders.total_pkr` from PostgreSQL, enforce one live payment per order via partial unique index `uq_payments_one_live_per_order`, verify HMAC webhook signatures on raw request bytes before `express.json()`, validate amount/currency/reference, deduplicate events in `payment_webhook_events`, and keep cardholder data out of CuteCart (PCI DSS hosted/tokenized scope).
- **Consequences:**
  - Swapping in a live gateway (e.g., Stripe/PayFast/JazzCash) requires adding one new gateway adapter file without changing `orders`, `returns`, or checkout routes.
  - Failed, duplicate, or late webhooks never produce a paid order and trigger automatic refunds when money was already captured.
