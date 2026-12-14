# ADR-002: PostgreSQL with Composite Foreign Keys and Row-Level Security

- **Status:** Accepted
- **Date:** 2026-12-11
- **Context:** The starter codebase used MongoDB for users and in-memory objects for products, carts, and orders, which lacked relational integrity, atomic stock transactions, and tenant isolation.
- **Decision:** Migrate all persistent state to PostgreSQL (`001`–`005` migrations) using `NUMERIC(12, 2)` for PKR money, composite `(tenant_id, store_id, id)` foreign keys, least-privilege roles (`cutecart_app` with `NOBYPASSRLS`, `cutecart_readonly`), and `FORCE ROW LEVEL SECURITY` scoped via transaction-local `SET LOCAL` settings (`withTenantContext`).
- **Consequences:**
  - Cross-store references and cross-tenant data leaks are blocked at the database engine level, even if an application query misses a `WHERE` filter.
  - Every request/worker accessing tenant-scoped tables must enter `withTenantContext()` with explicit `tenantId`/`storeId`/`userId`/`role`.
