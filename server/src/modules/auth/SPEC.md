# Auth, RBAC, Tenancy & Admin Specification (T3.1–T3.9)

## 1. Responsibilities & Security Rules
- **Password Storage:** `bcrypt` cost 12; passwords, tokens, and TOTP secrets are never logged or returned in API responses.
- **Sessions:** `15m` JWT access tokens + rotating SHA-256 hashed refresh tokens in `user_sessions`, delivered in `HttpOnly`, `SameSite=Lax` (`Secure` in production) cookies.
- **CSRF Protection:** Cookie-authenticated mutations require an allowed `Origin`/`Referer` and matching `cutecart_csrf` cookie + `x-csrf-token` header (`csrfOriginGuard`).
- **RBAC & Multi-Tenancy:**
  - Roles: `customer`, `staff`, `seller`, `platform_admin`.
  - `login()`, `loadUserSessionData()`, and `refreshSession()` load the highest-privilege active membership inside `withTenantContext(..., { userId, role: 'customer' })` so `cutecart_app` (`NOBYPASSRLS`) reads `memberships` reliably.
  - Store-scoped endpoints resolve `tenantId`/`storeId` from the verified token/session (`req.user`), never from client-supplied IDs.
- **Extra Hardening & Privacy:** HMAC-signed single-use math CAPTCHA on register/login, `express-rate-limit` on auth endpoints, AES-256-GCM encrypted TOTP MFA for admins, `audit.record()` on sensitive actions, and GDPR-style export/soft-delete (`/privacy/export`, `/privacy/account`).
