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
