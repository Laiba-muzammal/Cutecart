# CuteCart M3 Threat Model

## Assets and trust boundaries

Critical assets are passwords, refresh sessions, personal data, store administration, prices and orders. Browser requests cross into the API through cookie authentication. The API sets a transaction-local tenant context before accessing PostgreSQL, where row-level security provides a second isolation boundary.

## Main threats and controls

| Threat | Control |
| --- | --- |
| Credential stuffing | Rate limits on login, registration and reset endpoints; bcrypt cost 12 password hashes. |
| Session theft | HttpOnly, SameSite cookies, short-lived access tokens, rotating server-stored refresh tokens, per-session and all-session sign-out. |
| Cross-site request forgery | Origin guard on cookie-authenticated mutations and restricted CORS origins. |
| IDOR/BOLA or cross-tenant access | `requireRole`, `requireTenant`, ownership helpers, tenant context, composite foreign keys and PostgreSQL RLS. |
| XSS / unsafe browser content | Helmet security headers and React's default escaped rendering. User content must never be passed to `dangerouslySetInnerHTML`. |
| Privileged account compromise | TOTP MFA for platform administrators, auditable sensitive actions and role checks. |
| SQL injection | Parameterized queries and Zod request validation. |

## Deployment requirements

Use HTTPS in production, set `NODE_ENV=production`, restrict `CLIENT_ORIGIN`, rotate `JWT_SECRET` and `MFA_ENCRYPTION_KEY`, and connect a real email provider before exposing reset/verification workflows publicly.
