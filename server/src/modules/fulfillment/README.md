# Fulfillment Module (`server/src/modules/fulfillment`) — T6.4

**Owner:** M6 | **Reviewer:** M5
**Mount:** `app.use('/api/v1/shipments', createFulfillmentRouter({ pool: appPool }))`

Shipments with tracking numbers, a mock courier adapter, and the staff status flow.

## Rules
- **Flow:** `pending -> packed -> shipped -> in_transit -> delivered`; `shipped / in_transit -> failed`.
- **Order follows:** `confirmed -> processing` (shipment created) `-> shipped -> delivered`, each change written to `order_status_history`.
- **COD:** when the shipment is delivered, the pending COD payment becomes `completed` and `payment.completed` is published.
- **Events:** `shipment.shipped`, `shipment.delivered`, `shipment.failed` (`fulfillment.events.js`).
- **Access:** seller/staff of the store (RLS); customers can only track their own order.

## Files
- `mockCarrier.js` — courier adapter (swap for a real courier later)
- `fulfillment.service.js`, `fulfillment.routes.js`, `fulfillment.events.js`, `openapi.yaml`

## Tests
`cd server && npx vitest run tests/fulfillment.api.test.js` (needs the database: `npm run db:migrate && npm run seed`)
