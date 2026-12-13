# Catalogue Module (`server/src/modules/catalogue`) — T4.1 + T4.2

**Owner:** M4 (Catalogue, Inventory, Product Data, Storefront)  
**Backup Partner:** M3  
**Endpoints:**
- `GET /api/v1/products` — Paginated, filterable, sortable public product listing
- `GET /api/v1/products/:id` — Single product detail with variants and stock availability
- `GET /api/v1/products/:id/variants` — Active SKU variants for a published product
- `GET /api/v1/categories` — Active categories with published product counts

## Visibility & API Rules
- Returns **only** `published` products (`deleted_at IS NULL`) belonging to `active` stores (`deleted_at IS NULL`) and `active` categories.
- Runs inside `withTenantContext(pool, { role: 'anonymous' }, ...)` so PostgreSQL RLS is enforced on every query.
- Money is returned strictly as decimal strings in `"PKR"` (e.g. `"1450.00"`).
- `pageSize` is capped at `100`.

## Files
- `catalogue.schema.js` — Zod validators for query parameters and `:id` UUID params
- `catalogue.service.js` — Parameterised SQL queries with RLS context
- `catalogue.routes.js` — Express router returning `{ data, meta }` / `{ error: { code, message } }`
- `openapi.yaml` — OpenAPI 3.1 contract
- [SPEC.md](./SPEC.md) — 1–2 page module specification
