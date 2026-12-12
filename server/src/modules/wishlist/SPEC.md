# Module Specification: Wishlist (`server/src/modules/wishlist`)

**Owner:** M4  
**Task:** T7.3 (Wishlist)

---

## 1. Scope & Ownership

Persists customer wishlists in PostgreSQL (`wishlist` table) instead of browser-only React state.
- **User isolation:** Every query runs under `withTenantContext(pool, { userId, role: 'customer', tenantId })` where `pol_wishlist_access` enforces `user_id = app_current_user_id()`.
- **Cross-user protection:** `DELETE /api/v1/wishlist/:id` checks `id` and `user_id` together, returning `404 NOT_FOUND` if the item belongs to another user.
- **Idempotent add:** Adding the same product twice updates nothing (`ON CONFLICT (user_id, product_id) DO UPDATE`) and returns the existing record.
