# Coupons Specification (T7.4)

## 1. Business Rules
- **Store Scoped:** Coupons belong to one `store_id` and `tenant_id`.
- **Discount Types:** `percent` (1–100%) or `fixed` (PKR amount, capped at cart subtotal).
- **Eligibility Checks (`evaluateCouponRow`):** Active flag, `starts_at`/`expires_at` window, `min_spend_pkr`, and `max_uses` vs `used_count`.
- **Checkout Integration:** `POST /api/v1/checkout` re-evaluates the coupon inside a `FOR UPDATE` row lock and increments `used_count` atomically with order creation.
- **RBAC:** Validation (`POST /coupons/validate`) is open; listing requires `seller`/`staff`/`platform_admin`; creating and updating require `seller`/`platform_admin`.
