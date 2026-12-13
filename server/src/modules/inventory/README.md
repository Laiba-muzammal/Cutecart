# Inventory Module (`server/src/modules/inventory`) — T4.4

**Owner:** M4 (Catalogue, Inventory, Product Data, Storefront)  
**Backup Partner:** M3  
**Consumers:** M5 (Checkout & Order Creation `T5.2`/`T5.3`), M2/M5 (`T5.6` reservation-expiry job)

## What this module provides
- `decrementStock(client, { tenantId, storeId, variantId, quantity })` — Atomic conditional update via `inventoryHelpers.decrementStockAtomically`; emits `stock.low` if `availableStock <= low_stock_threshold`.
- `reserveStock(client, { tenantId, storeId, variantId, cartId, orderId, quantity, ttlMinutes })` — Atomic stock hold with TTL via `inventoryHelpers.reserveStockAtomically`; emits `stock.low` if threshold reached.
- `releaseReservation(client, { reservationId, tenantId, storeId })` — Atomically releases a specific active reservation.
- `releaseExpiredReservations(client)` — Wraps `inventoryHelpers.releaseExpiredReservations`.
- `GET /api/v1/inventory/:variantId` — Public stock availability check for a variant of a published product in an active store.

## Files
- `inventory.events.js` — `inventoryEvents` (`EventEmitter` emitting `stock.low`)
- `inventory.schema.js` — Zod input validation schemas
- `inventory.service.js` — Service functions + `stock.low` event emission
- `inventory.routes.js` — Express router (`GET /api/v1/inventory/:variantId`)
- `openapi.yaml` — OpenAPI 3.1 contract
- [SPEC.md](./SPEC.md) — Module specification

## Known limitation / handoff
PostgreSQL RLS (`pol_inventory_tenant_write` in migration `003`) blocks `'customer'` writes on `inventory`, so checkout (M5, `T5.3`) must call `reserveStock`, `releaseReservation`, and `decrementStock` from a privileged server context (`seller`/`platform_admin` or `migratorPool`), and M2 (schema owner) must provide an approved RLS path if customer-scoped writes are ever needed.
