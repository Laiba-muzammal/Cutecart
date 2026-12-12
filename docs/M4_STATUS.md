# M4 Status & Handoffs (`Catalogue, Inventory, Product Data, Storefront`)

**Owner:** M4  
**Backup Partner:** M3  
**Integration Branch:** `integration/m4-test`

---

## Task Status Matrix

| Task | Description | Status | Branch | Test File(s) | How to Verify |
|---|---|---|---|---|---|
| **T4.1** | Catalogue API v1 & OpenAPI (`GET /products`, `GET /products/:id`, incl. `sort=featured` real photos first) | Done | `feat/T4.1-catalogue-api` (merged into `integration/m4-test`), `feat/T4.7-featured-sort` | `server/tests/catalogue.test.js` | `npx vitest run tests/catalogue.test.js` |
| **T4.2** | Categories & Variants API (`GET /categories`, `GET /products/:id/variants`) | Done | `feat/T4.1-catalogue-api` (merged into `integration/m4-test`) | `server/tests/catalogue.test.js` | `npx vitest run tests/catalogue.test.js` |
| **T4.3** | Seller Product CRUD, Ownership Check, `sharp` Image Upload & Seller Dashboard | Done | `feat/T4.3-seller-products` (merged into `integration/m4-test`) | `server/tests/seller-products.test.js` | `npx vitest run tests/seller-products.test.js` & visit `/seller` |
| **T4.4** | Atomic Inventory, Reservations, Expiry, `stock.low` Events & Concurrency | Done | `feat/T4.4-inventory` | `server/tests/inventory.test.js`, `server/tests/concurrency.test.js` | `npx vitest run tests/inventory.test.js` |
| **T4.5** | Full-Text Product Search (`/api/v1/products/search`) | Done (M2, cache headers added in T4.9) | `main` / `feat/T4.8-T4.9-seo-speed` | `server/tests/search.test.js`, `server/tests/seo-speed.test.js` | `npx vitest run tests/search.test.js` |
| **T4.6** | 90 PKR Products, 10 Categories, SVG Generator, Image Resolution & `images:check` | Done | `feat/T4.6-product-data` (merged into `integration/m4-test`) | `server/tests/image-resolution.test.js`, `server/tests/seed-and-migration.test.js` | `npm run seed && npm run images:check && npx vitest run tests/image-resolution.test.js` |
| **T4.7** | Storefront UI (`Shop`, `/product/:id`, `Categories`, `Index` on React Query + PKR) | Done | `feat/T4.7-storefront-frontend` (merged into `integration/m4-test`) | `client` Vite production build | `cd client && npm run build` |
| **T4.8** | SEO (Slug URLs `/product/:slug`, Meta/OG tags, JSON-LD, `/sitemap.xml`, `robots.txt`) | Done | `feat/T4.8-T4.9-seo-speed` | `server/tests/seo-speed.test.js` | `npx vitest run tests/seo-speed.test.js` & visit `/sitemap.xml`, `/robots.txt` |
| **T4.9** | Speed (`Cache-Control` + `ETag` on public endpoints, `no-store` on private, lazy images) | Done | `feat/T4.8-T4.9-seo-speed` | `server/tests/seo-speed.test.js` | `npx vitest run tests/seo-speed.test.js` |
| **T7.3** | Wishlist Persistence & Verified-Buyer XSS-Safe Reviews | Done | `feat/T7.3-wishlist-reviews` | `server/tests/wishlist-reviews.test.js` | `npx vitest run tests/wishlist-reviews.test.js` |
| **T7.8** | MoodBoard Connected to Catalogue API; Customize Page & Mock `data/products.ts` Removed | Done | `feat/T7.8-moodboard` | `client` Vite production build | `cd client && npm run build` & visit `/mood-board` |

---

## Handoffs and Open Questions

1. **Inventory RLS Blocks `customer` Role Writes (M2 / M5):**
   - Migration `003_integrity_composite_fks_and_rls.up.sql` enforces `pol_inventory_tenant_write` (`app_matches_tenant_store`), which permits `platform_admin`, `seller`, and `staff`, and intentionally blocks `role = 'customer'` from directly updating `inventory`.
   - **Handoff:** M5 (`T5.3` order creation & `T5.6` reservation expiry) must invoke `reserveStock`, `releaseReservation`, and `decrementStock` from a privileged server context (`seller` / `platform_admin` or `migratorPool`), or coordinate with M2 for an approved schema/RLS path if customer-scoped writes are desired.
   - *(Note: `wishlist` (`pol_wishlist_access`) and `reviews` (`pol_reviews_write`) RLS policies DO allow `role = 'customer'` writes scoped to `user_id = app_current_user_id()`, verified in `tests/wishlist-reviews.test.js`.)*
2. **Replace Temporary `devAuth` Middleware with M3 Auth (M3):**
   - `server/src/middleware/devAuth.js` (and `DEV_CUSTOMER_HEADERS` / `DEV_STORES` in `client/src/lib/api.js` and `SellerDashboard.jsx`) is a temporary stand-in reading `x-user-id`, `x-role`, `x-tenant-id`, `x-store-id` headers (disabled when `NODE_ENV=production`).
   - **Handoff:** Once M3 (`T3.1`/`T3.2`) is merged, swap `devAuth`, `requireRole`, and `requireStoreContext` in `sellerProducts`, `wishlist`, and `reviews` for M3's real JWT/cookie auth guards.
3. **Real Product Photos Pending (Product Owner / M4):**
   - 84 products currently render generated pastel `.svg` placeholders in `client/public/assets/products/` and 6 use starter `.jpg` fallbacks in `client/public/assets/`.
   - **Action when photos are ready:** Drop `<key>.jpg/.jpeg/.png/.webp` into `client/public/assets/products/` (under 300 KB), then run inside `server/`:
     ```bash
     npm run images:check
     npm run seed
     ```
