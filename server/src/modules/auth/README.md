# Auth & Tenant Admin Module (M3)

Handles user authentication, rotating refresh sessions, CAPTCHA, TOTP MFA, RBAC & tenant guards, audit logging, privacy export/deletion, store onboarding, and platform/store administration.

## Files
- `auth.routes.js`, `auth.service.js`, `auth.schema.js` — Register, login, refresh, logout, password reset, email verification, MFA, sessions, privacy export/delete (`/api/v1/auth`).
- `admin.routes.js` — Store onboarding, store dashboard/settings/members, platform store management, audit logs (`/api/v1/admin`).
- `auth.middleware.js`, `csrf.middleware.js` — `optionalAuth`, `requireAuth`, `requireRole`, `requireTenant`, `requireStoreContext`, `requireOwnership`, `csrfOriginGuard`.
- `audit.service.js`, `captcha.service.js` — Append-only audit trail and HMAC-signed SVG math CAPTCHA.
- `SPEC.md`, `openapi.yaml` — Module specification and OpenAPI 3.0 contract.
