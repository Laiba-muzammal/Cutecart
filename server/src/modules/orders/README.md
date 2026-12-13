# CuteCart M5 Module — Cart, Checkout, Orders, Coupons & Customer Account

Implements all M5 backend capabilities on PostgreSQL:

- **T5.1 Cart API** (`modules/cart`): PostgreSQL-backed per-store carts, guest token cookie (`cc_guest_token`), guest-to-user cart merge on login (`POST /api/v1/cart/merge`), and live server-side PKR price re-checks.
- **T5.2 & T5.3 Checkout & Atomic Orders** (`modules/orders`): `POST /api/v1/checkout` with `Idempotency-Key` deduplication, server-only paisa math, coupon redemption, atomic `decrementStockAtomically`, order + line items + status history creation in one transaction, and `orderEvents` (`order.placed`, `order.confirmed`, `order.cancelled`).
- **T5.4 Order APIs** (`modules/orders`): Ownership-checked `GET /api/v1/orders`, `GET /api/v1/orders/:id`, `GET /api/v1/orders/:id/history`, `POST /api/v1/orders/:id/cancel`, and `PATCH /api/v1/orders/:id/status` enforced by `orderStateMachine.js`.
- **T5.6 Background Jobs** (`modules/orders/orders.jobs.js`): `pg-boss` scheduled jobs for `inventory.release-expired-reservations` and `cart.handle-abandoned`.
- **T7.2 Customer Account** (`modules/account`): Profile and Address Book CRUD (`/api/v1/account/profile`, `/api/v1/account/addresses`).
- **T7.4 Coupons & Promotions** (`modules/coupons`): Per-store `percent` / `fixed` coupons with min-spend, expiry, usage limits, and validation (`/api/v1/coupons`).
- **T7.10 Analytics Events** (`modules/analytics`): `POST /api/v1/analytics/events` for `browse`, `add_to_cart`, `begin_checkout`, and `purchase`.
