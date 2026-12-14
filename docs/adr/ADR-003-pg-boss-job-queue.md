# ADR-003: PostgreSQL-Backed Background Job Queue (`pg-boss`)

- **Status:** Accepted
- **Date:** 2026-12-11
- **Context:** Scheduled and retryable background jobs are required for expired inventory reservations (`T5.6`), abandoned-cart notifications (`T5.6`), email delivery retries (`T7.1`), and pending payment reconciliation (`T6.2`).
- **Decision:** Use `pg-boss` backed by the existing PostgreSQL database (`PGBOSS_SCHEMA=pgboss`) with retry backoff and dead-letter queues (`<queue>.dlq`) instead of introducing Redis + BullMQ.
- **Consequences:**
  - Eliminates an extra Redis service from local Docker Compose and cloud hosting while preserving durable retries, cron scheduling, and DLQ inspection.
  - Background workers use `migratorPool` or `storeSystemContext` inside `withTenantContext` where cross-store sweeps are required.
