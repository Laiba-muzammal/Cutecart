# Module Specification: Inventory & Reservations (`server/src/modules/inventory`)

**Owner:** M4  
**Task:** T4.4 (Inventory)

---

## 1. Purpose & Concurrency Guarantees

Protects CuteCart against overselling and negative stock during concurrent checkouts while providing expiring checkout holds (`inventory_reservations`) and `stock.low` alerts.

- **Atomic conditional updates:** Wraps M2's `decrementStockAtomically`, `reserveStockAtomically`, and `releaseExpiredReservations` from `server/src/db/inventoryHelpers.js`. Every stock mutation checks `(stock_quantity - reserved_quantity) >= $1` in a single SQL `UPDATE`, so PostgreSQL row-level locks ensure two buyers racing for the last unit can never both succeed.
- **RLS execution context:** `inventory` has `FORCE ROW LEVEL SECURITY` (`pol_inventory_tenant_write`), which restricts `UPDATE`s on `cutecart_app` to `seller`, `staff`, or `platform_admin` (`role = 'customer'` is intentionally blocked). M5 checkout/order transactions must run stock mutations under store/system context (`role: 'seller'`/`'platform_admin'` or `migratorPool`).
- **Database constraints:** Backed by `CHECK (stock_quantity >= 0)`, `CHECK (reserved_quantity >= 0)`, and `CHECK (reserved_quantity <= stock_quantity)` in migration `002`.
- **No SQL rewrite needed:** The atomic SQL in `inventoryHelpers.js` was verified and kept intact.

---

## 2. Low-Stock Alerts (`stock.low`)

Whenever `decrementStock` or `reserveStock` succeeds and `(stock_quantity - reserved_quantity) <= low_stock_threshold`, `inventoryEvents.emit('stock.low', payload)` fires with:
```json
{
  "event": "stock.low",
  "tenantId": "...",
  "storeId": "...",
  "variantId": "...",
  "availableStock": 3,
  "lowStockThreshold": 5,
  "occurredAt": "2026-12-11T12:00:00.000Z"
}
```

---

## 3. Public Stock Endpoint

`GET /api/v1/inventory/:variantId` (documented in [openapi.yaml](./openapi.yaml)) returns `{ data: { variantId, sku, availableStock, inStock, isLowStock, updatedAt }, meta: {} }` for published products of active stores, `400 VALIDATION_ERROR` for invalid UUIDs, and `404 NOT_FOUND` otherwise.
