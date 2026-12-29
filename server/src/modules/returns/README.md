# Returns and Refunds Module (`server/src/modules/returns`) — T6.5

**Owner:** M6 | **Reviewer:** M5
**Mount:** `app.use('/api/v1/returns', createReturnsRouter({ pool: appPool }))`

Customers request a return for a delivered order; staff approve or reject; the refund goes through the payment module.

## Rules
- **Flow:** `requested -> approved -> completed` (or `failed` if the gateway refuses), or `requested -> rejected`.
- **Limits:** total of open + completed refunds can never exceed the amount paid (order row is locked, so two quick requests cannot both pass).
- **Full refund:** payment `-> refunded`, order `-> returned`, shipment `-> returned`.
- **Gateway vs COD:** gateway payments are refunded through the adapter; COD refunds are paid out by hand and recorded on approval.
- **Event:** `refund.completed`.

## Files
- `returns.service.js`, `returns.routes.js`, `openapi.yaml`

## Tests
`cd server && npx vitest run tests/returns.api.test.js` (needs the database: `npm run db:migrate && npm run seed`)
