# Seller Products Module (`server/src/modules/sellerProducts`) — T4.3

**Owner:** M4 (Catalogue, Inventory, Product Data, Storefront)  
**Backup Partner:** M3  
**Endpoints:**
- `GET /api/v1/seller/products` — List products owned by the authenticated seller's store
- `POST /api/v1/seller/products` — Create a product with variants and initial inventory
- `POST /api/v1/seller/products/upload` — Validate (magic bytes + max 2 MB), optionally resize, and store a product image
- `PATCH /api/v1/seller/products/:id` — Update own store's product
- `DELETE /api/v1/seller/products/:id` — Soft-delete own store's product

## Auth & Tenant Safety
- Uses temporary `server/src/middleware/devAuth.js` until M3 merges real JWT/cookie auth.
- `tenantId` and `storeId` are read **exclusively** from `req.user` (never from `req.body` or `req.query`).
- All SQL runs inside `withTenantContext(pool, req.user, ...)` so PostgreSQL RLS enforces store isolation.
