# Cart Specification (T5.1)

## 1. Rules & Guarantees
- **Persistence:** Carts and line items are stored in PostgreSQL (`carts`, `cart_items`), never in memory.
- **Per-Store Isolation:** Each customer or `guest_token` has at most one cart per store (`uq_carts_store_user`, `uq_carts_store_guest`).
- **Server-Side Pricing:** Totals (`unitPricePkr`, `lineTotalPkr`, `grandSubtotalPkr`) are always computed in integer paisa from `variants.price_pkr` on read; client prices are never accepted.
- **Guest Merge:** `POST /api/v1/cart/merge` moves items from the browser's `cutecart_guest` cookie into the logged-in user's per-store carts and clears the guest cookie.
- **Validation & Security:** Validated by Zod (`cart.schema.js`), scoped via `withTenantContext()`, and protected against CSRF via `csrfOriginGuard` when authenticated.
