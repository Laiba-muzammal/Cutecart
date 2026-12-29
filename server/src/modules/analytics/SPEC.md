# Analytics Events Specification (T7.10)

## 1. Responsibilities
- **Allowed Events:** `browse`, `add_to_cart`, `begin_checkout`, `purchase` (validated via Zod).
- **Structured Logging:** Logs `{ type: 'analytics_event', event, props, userId, requestId, timestamp }` to structured JSON logs without blocking user flows.
- **Client Integration:** `client/src/lib/analytics.js` exports `track(event, props)` and attaches `x-csrf-token` when a CSRF cookie is present.
