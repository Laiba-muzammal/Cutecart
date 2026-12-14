# Notifications Specification (T7.1)

- **Channels:** Persists `in_app` and `email` rows in `notifications`, delivers emails via Mailpit (`MAILPIT_URL`) or console fallback, and retries failed emails via `notifications.retry-emails` (`MAX_EMAIL_ATTEMPTS = 3`).
- **Subscribed Events:**
  - M4 `inventoryEvents`: `stock.low` (notifies store seller/staff with SKU, product name, available stock, threshold).
  - M5 `orderEvents`: `order.placed` (`pending_payment`), `order.confirmed`, `order.cancelled`.
  - M6 `paymentEvents` & `shipmentEvents`: `payment.completed`, `payment.failed`, `refund.completed`, `shipment.shipped`, `shipment.delivered`.
- **Security:** All template values pass through `escapeHtml()` before rendering HTML emails; endpoints are scoped to `req.user.id` via RLS.
