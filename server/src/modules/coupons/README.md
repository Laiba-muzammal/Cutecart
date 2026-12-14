# Coupons Module (M5 / T7.4)

Store-scoped promotional coupon validation and seller management.

## Files
- `coupons.routes.js` — Express router mounted at `/api/v1/coupons`.
- `coupons.service.js` — Coupon rule evaluation (`evaluateCouponRow`), CRUD, and store-scoped listing.
- `coupons.schema.js` — Zod validation schemas.
- `SPEC.md`, `openapi.yaml` — Module specification and OpenAPI 3.0 contract.
