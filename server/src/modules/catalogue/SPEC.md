# Module Specification: Catalogue, Categories & Variants (`server/src/modules/catalogue`)

**Owner:** M4  
**Tasks:** T4.1 (Catalogue API v1 & OpenAPI), T4.2 (Categories & Variants)

---

## 1. Purpose & Scope

The Catalogue module exposes read-only public storefront endpoints for browsing CuteCart's multi-tenant stationery catalogue, inspecting individual product details and SKU variants, and listing active categories.

- **Public visibility rule:** Only products with `status = 'published'` and `deleted_at IS NULL`, belonging to stores with `status = 'active'` and `deleted_at IS NULL`, and categories with `is_active = TRUE` are visible. Draft, archived, or soft-deleted products and suspended/closed stores are never returned.
- **Database isolation:** Every query executes inside `withTenantContext(pool, { role: 'anonymous' }, ...)` so PostgreSQL Row-Level Security (`cutecart_app`) enforces tenant/visibility rules at the database layer.
- **Route ordering:** Mounted at `/api/v1` in `server/src/app.js` **after** `/api/v1/products/search` (M2) so `/products/search` is never shadowed by `/products/:id`.

---

## 2. Endpoints & Contracts

Full OpenAPI 3.1 specification is in [openapi.yaml](./openapi.yaml).

1. `GET /api/v1/products`
   - Query params: `category` (slug or UUID), `store` (slug or UUID), `minPrice`, `maxPrice`, `inStock` (`true`/`false`), `featured` (`true`/`false`), `bestseller` (`true`/`false`), `sort` (`newest`, `price_asc`, `price_desc`, `name_asc`, `name_desc`, `bestseller`), `page` (>= 1, default 1), `pageSize` (1..100, default 20).
   - Returns `{ data: ProductSummary[], meta: { page, pageSize, total, totalPages, sort, currency: "PKR", filters } }`.
2. `GET /api/v1/products/:id`
   - `:id` must be a valid UUID (`400 VALIDATION_ERROR` otherwise).
   - Returns `404 NOT_FOUND` if the product does not exist, is not published, or belongs to a non-active store.
   - Returns `{ data: ProductDetail, meta: { currency: "PKR" } }` including `variants[]` and aggregated `availableStock` / `inStock`.
3. `GET /api/v1/products/:id/variants`
   - `:id` must be a valid UUID (`400 VALIDATION_ERROR` otherwise).
   - Returns `404 NOT_FOUND` if parent product is not publicly visible.
   - Returns `{ data: Variant[], meta: { productId, total, currency: "PKR" } }`.
4. `GET /api/v1/categories`
   - Returns active categories ordered by `sort_order ASC, name ASC` with `productCount` of published products from active stores.

---

## 3. Data & Security Guarantees

- **Money:** `NUMERIC(12,2)` formatted as `"0.00"` strings with `currency: "PKR"` (no floats).
- **Dates & IDs:** ISO 8601 UTC timestamps and UUID v4 identifiers.
- **SQL Injection safety:** All parameters are bound via `$1, $2, ...`; `ORDER BY` uses a strict allow-list map.
- **Input validation:** Every query and path parameter is validated with Zod before reaching SQL.
