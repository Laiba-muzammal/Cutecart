# Store Reports Module (`server/src/modules/reports`) — T6.7

**Owner:** M6 | **Reviewer:** M5
**Mount:** `app.use('/api/v1/reports', createReportsRouter({ pool: appPool }))`

Sales, top products, stock and orders by status for store admins.

## Rules
- Endpoints: `/sales`, `/top-products`, `/stock?lowOnly=true`, `/orders-by-status`. Date range `from`/`to` (YYYY-MM-DD, default last 30 days, max one year).
- "Sales" = orders in `confirmed`, `processing`, `shipped`, `delivered`.
- Money is summed in SQL NUMERIC and returned as decimal strings.
- Runs under the seller's RLS context, so a store only sees its own data.

## Files
- `reports.service.js`, `reports.routes.js`, `openapi.yaml`

## Tests
`cd server && npx vitest run tests/invoices-reports.api.test.js` (needs the database: `npm run db:migrate && npm run seed`)
