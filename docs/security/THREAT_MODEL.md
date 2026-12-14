# CuteCart M3 Threat Model

## 1. Assets and Trust Boundaries

Critical assets in CuteCart include:
- **Credentials & Tokens**: User passwords (`bcrypt` cost 12), TOTP MFA secrets (AES-256-GCM encrypted at rest), JWT access tokens (15m TTL), rotating refresh tokens (SHA-256 hashed in `user_sessions`), and one-time reset/verification JWTs.
- **Personal Data (PII)**: User profiles, emails, delivery addresses, order history, wishlist, and sessions.
- **Multi-Tenant Store & Commerce State**: Store membership roles (`customer`, `staff`, `seller`, `platform_admin`), store active/suspended status, product prices in PKR, inventory stock counts, and immutable `audit_log` records.

Trust boundaries:
1. **Browser → Express API**: All authenticated browser mutations require HttpOnly + SameSite cookies, CORS origin allow-list checks, Origin/Referer validation, and double-submit `cutecart_csrf` + `x-csrf-token` validation.
2. **Express API → PostgreSQL**: Every tenant- or user-scoped operation enters `withTenantContext()`, executing `SET LOCAL` session variables inside a transaction before querying PostgreSQL where Row-Level Security (`FORCE ROW LEVEL SECURITY`) and composite foreign keys enforce isolation.

## 2. STRIDE Threat Analysis & Controls

| Threat | Target / Scenario | Implemented Control |
| --- | --- | --- |
| **Spoofing** | Credential stuffing, brute-force login, bot sign-ups | `express-rate-limit` on `/login`, `/register`, `/forgot-password`, `/reset-password`; HMAC-signed single-use SVG CAPTCHA on login & sign-up; `bcrypt` cost 12 hashes; optional TOTP MFA for `platform_admin`. |
| **Tampering** | Browser price manipulation, XSS in reviews, SQL injection | Server-side Zod validation (`validate.js`, PKR string regex), parameterized PostgreSQL queries everywhere, HTML tag stripping in reviews (`stripHtmlTags`), React auto-escaping (no `dangerouslySetInnerHTML`), atomic inventory SQL checks (`stock_quantity - reserved_quantity >= $1`). |
| **Repudiation** | Disputed logins, role promotions, price edits, store suspensions | Append-only `audit_log` (`audit.record()`) capturing actor, role, action, resource, tenant, metadata, IP, and `requestId` (`REVOKE UPDATE, DELETE` for runtime role). |
| **Information Disclosure** | IDOR / BOLA reading another user's order, wishlist, or sessions; cross-tenant leaks | `requireAuth`, `requireRole`, `requireTenant`, `requireStoreContext`, `requireOwnership`, and PostgreSQL `FORCE ROW LEVEL SECURITY`. |
| **Denial of Service** | Auth flooding, runaway DB queries, oversized image uploads | Rate limiting on auth endpoints, `100kb` JSON body limit (`2mb` on validated image upload), `DB_STATEMENT_TIMEOUT_MS=10000`, `sharp` image re-encoding. |
| **Elevation of Privilege** | Customer calling `/admin/*` or `/seller/*`; CSRF against admin sessions | Strict `requireRole` middleware (403 `FORBIDDEN`), `csrfOriginGuard` (Origin/Referer + double-submit token), and removal of `devAuth` from production routes. |

## 3. Frontend Secret Exposure & PCI DSS Scope

- **`VITE_` Secret Rule:** Vite inlines every `VITE_*` environment variable into the public browser bundle. Only public client configuration (`VITE_API_BASE_URL`, `VITE_API_PROXY_TARGET`) may use `VITE_`. Server secrets (`JWT_SECRET`, `DATABASE_URL`, `PAYMENT_WEBHOOK_SECRET`, gateway private keys, `MFA_ENCRYPTION_KEY`) must live strictly in server environment variables.
- **PCI DSS Scope:** CuteCart never collects, processes, transmits, or stores raw cardholder data (PAN, expiry, CVV). Online card payments must stay delegated to the payment gateway's hosted checkout or tokenization adapter; CuteCart persists only `provider_payment_id` and verified webhook outcomes.

## 4. Deployment & OWASP ZAP Verification Checklist

- Set `NODE_ENV=production` (enables `Secure` flag on cookies and disables dev token previews).
- Configure strict `CLIENT_ORIGIN` and rotate `JWT_SECRET`, `MFA_ENCRYPTION_KEY`, and `CAPTCHA_SECRET`.
- Connect a production transactional email provider for password reset and email verification links.
- Run OWASP ZAP baseline/full scan against the staging deployment:
  ```bash
  docker run --rm -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t https://<staging-url>
  ```
- Log any findings in `docs/security/VULNERABILITY_LOG.md` and retest until zero Critical/High findings remain open.
