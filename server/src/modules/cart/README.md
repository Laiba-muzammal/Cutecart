# Cart Module (M5)

PostgreSQL-backed per-store shopping carts for guests and authenticated customers, with guest-to-user merge on login.

## Files
- `cart.routes.js` — Express router mounted at `/api/v1/cart`.
- `cart.service.js` — Cart queries, paisa arithmetic (`toPaisa`, `formatPaisa`), guest token merging.
- `cart.schema.js` — Zod validation schemas.
- `SPEC.md`, `openapi.yaml` — Module specification and OpenAPI 3.0 contract.
