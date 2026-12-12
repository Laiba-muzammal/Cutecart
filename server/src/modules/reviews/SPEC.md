# Module Specification: Verified-Buyer Reviews (`server/src/modules/reviews`)

**Owner:** M4  
**Task:** T7.3 (Reviews & Ratings)

---

## 1. Verified-Buyer & Uniqueness Enforcement

- **Verified purchase:** `POST /api/v1/products/:id/reviews` checks `orders` (`status = 'delivered'`) joined with `order_items` for `(req.user.userId, product.id)`. Customers without a delivered order for that product receive `403 FORBIDDEN`.
- **One review per user per product:** Checked before insert; duplicate attempts return `409 CONFLICT`.
- **RLS:** Runs under `withTenantContext(pool, { userId, role: 'customer', tenantId })` using `pol_reviews_write` (`role = 'customer' AND user_id = app_current_user_id()`).

---

## 2. XSS & Input Validation

- `rating` must be an integer `1..5` (Zod rejects `0` or `6` with `400 VALIDATION_ERROR`).
- `comment` (1..2000 chars) and optional `title` (<=120 chars) are stripped of `<script>`, `<style>`, and HTML tags on the server (`stripHtmlTags`), and rendered as plain text in React.
