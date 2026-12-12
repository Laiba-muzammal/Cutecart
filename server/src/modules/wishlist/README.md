# Wishlist Module (`server/src/modules/wishlist`) — T7.3

**Owner:** M4 (Catalogue, Inventory, Product Data, Storefront)  
**Backup Partner:** M3  
**Endpoints:**
- `GET /api/v1/wishlist` — List authenticated customer's saved wishlist items
- `POST /api/v1/wishlist` — Add a published product (by `productId` or `variantId`) to wishlist
- `DELETE /api/v1/wishlist/:id` — Remove an item owned by the logged-in customer (`404` for another user's item)

## Auth & Privacy
- Uses temporary `devAuth` + `requireRole(['customer'])` until M3 merges real auth.
- Enforced at both SQL (`WHERE user_id = $1`) and PostgreSQL RLS (`pol_wishlist_access`).
- Sets `Cache-Control: no-store`.
