# Notifications Module (`server/src/modules/notifications`) — T7.1

**Owner:** M6 | **Reviewer:** M5
**Mount:** `app.use('/api/v1/notifications', createNotificationsRouter({ pool: appPool }))`

Email and in-app messages from templates, with retry when the email provider fails.

## Rules
- **Listens to:** `payment.completed`, `payment.failed`, `refund.completed`, `shipment.shipped`, `shipment.delivered`, and M4's `stock.low` (sent to the store's sellers and staff). M5's order events can be added the same way once merged.
- **Email:** Mailpit locally (set `MAILPIT_URL=http://localhost:8025`); without it, a log mailer prints a one-line summary.
- **Retry:** failed emails stay `pending` with `attempts` and `last_error`; `deliverPendingEmails` (registered on M2's pg-boss queue as `notifications.retry-emails`, every minute) retries them; after 3 attempts they become `failed`.
- **Safety:** every value is HTML-escaped in templates; a failing listener never breaks the request that published the event.

## Files
- `templates.js`, `mailer.js`, `notifications.service.js`, `notifications.listeners.js`, `notifications.routes.js`, `openapi.yaml`

## Tests
`cd server && npx vitest run tests/notifications.api.test.js` (needs the database: `npm run db:migrate && npm run seed`)
