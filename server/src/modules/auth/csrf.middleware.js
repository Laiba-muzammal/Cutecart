const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Cookie-authenticated mutation requests must originate from an allowed browser origin.
 * Requests without an Origin header (server-to-server clients and tests) are permitted.
 */
export function csrfOriginGuard(req, res, next) {
  if (SAFE_METHODS.has(req.method) || !req.cookies?.access_token) return next();
  const origin = req.get('origin');
  if (!origin) return next();
  const allowed = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map((value) => value.trim());
  if (!allowed.includes(origin)) {
    return res.status(403).json({ error: { code: 'CSRF_REJECTED', message: 'Request origin is not allowed' } });
  }
  return next();
}
