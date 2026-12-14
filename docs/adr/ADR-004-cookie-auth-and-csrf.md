# ADR-004: HttpOnly Cookie Sessions, Double-Submit CSRF, and Server-Side RBAC

- **Status:** Accepted
- **Date:** 2026-12-12
- **Context:** Storing JWTs in `localStorage` exposes session tokens to XSS, while browser cookies require explicit CSRF protection.
- **Decision:** Store access tokens (`15m` TTL) and rotating SHA-256 hashed refresh tokens (`user_sessions`) in `HttpOnly`, `SameSite=Lax` (`Secure` in production) cookies. Protect state-changing requests via `csrfOriginGuard` (Origin/Referer allow-list + double-submit `cutecart_csrf` cookie matched against `x-csrf-token` header), `bcrypt` cost 12 password hashing, single-use math CAPTCHA on login/register, and optional TOTP MFA for platform admins.
- **Consequences:**
  - Session tokens are inaccessible to client-side JavaScript.
  - All frontend mutation clients (`AuthContext`, `lib/api.js`, `CartContext`, `analytics.js`, `SellerDashboard`) must send `credentials: 'include'` and the `x-csrf-token` header.
