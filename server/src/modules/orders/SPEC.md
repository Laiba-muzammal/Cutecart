# M5 Technical Specification — Cart, Checkout, Orders & Account

## 1. Scope & Guarantees
- **Server-Side Pricing**: Browser-supplied prices, discounts, and totals are never trusted. All money math runs in integer paisa (`100 paisa = 1.00 PKR`) and is formatted as decimal strings (`"2500.00"`).
- **One Cart & One Order Per Store**: `carts` enforces `(store_id, user_id)` and `(store_id, guest_token)` uniqueness. Checkout targets a single `store_id` per order.
- **All-or-Nothing Transactions**: `checkout()` executes inside a single PostgreSQL transaction (`BEGIN` ... `COMMIT`). If any item fails stock decrement (`decrementStockAtomically`), coupon validation, or persistence, the entire transaction rolls back.
- **Idempotency**: `POST /api/v1/checkout` requires an `Idempotency-Key` header (min 8 chars). Duplicate submissions for `(store_id, user_id, idempotency_key)` return the existing order (`200 OK`, `meta.idempotentReplay: true`) without re-deducting stock.
- **Ownership & Tenant Isolation**: Customers can only read or cancel their own orders (`o.user_id = req.user.id`). Sellers/staff can only view or advance orders belonging to their `req.user.storeId`.

## 2. Order State Machine
Allowed transitions in `orderStateMachine.js`:
- `pending_payment` → `confirmed`, `cancelled`
- `confirmed` → `processing`, `cancelled`
- `processing` → `shipped`, `cancelled`
- `shipped` → `delivered`, `returned`
- `delivered` → `returned`
- `cancelled` → *(terminal)*
- `returned` → *(terminal)*

## 3. Event Handoffs (M5 → M6)
`orderEvents` (`EventEmitter`) emits:
- `order.placed` (order payload)
- `order.confirmed` (order payload, e.g., COD orders or post-payment confirmation)
- `order.cancelled` (order payload, after stock restoration)
- `order.status_changed` (order payload)
- `cart.abandoned` (`{ cartId, tenantId, storeId, userId }`)

## 4. Background Jobs (T5.6)
Registered via `registerM5Jobs(jobQueue, pool)`:
- `inventory.release-expired-reservations` (`*/5 * * * *`): Releases expired `inventory_reservations` and restores `reserved_quantity`.
- `cart.handle-abandoned` (`0 * * * *`): Marks stale non-empty carts (>24h inactive) and emits `cart.abandoned`.
