# Store Reports Specification (T6.7)

- **Scope:** Store-scoped analytics endpoints (`/api/v1/reports/*`) for sales summary, top-selling products, inventory stock health, and orders by status.
- **Access Control:** Restricted to `seller`, `staff`, and `platform_admin` with `requireTenant`, executing inside `withTenantContext()` so each store sees only its own data under RLS.
