# Customer Account Specification (T7.2)

## 1. Responsibilities
- **Profile Management:** Authenticated users view and update `fullName` and `phone` (`GET`/`PATCH /api/v1/account/profile`).
- **Address Book:** Authenticated users manage saved shipping addresses (`GET`, `POST`, `PATCH`, `DELETE /api/v1/account/addresses`).
- **Ownership & Isolation:** All `addresses` queries execute inside `withTenantContext()` scoped to `req.user.id`, enforcing `pol_addresses_access` (`user_id = app_current_user_id()`).
- **Default Address Handling:** Setting `isDefault: true` clears previous default flags for that user transactionally.
