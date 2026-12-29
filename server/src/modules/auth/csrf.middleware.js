import crypto from 'node:crypto';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function allowedOrigins() {
  return (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}

function extractRefererOrigin(referer) {
  if (!referer) return null;
  try {
    return new URL(referer).origin;
  } catch {
    return 'invalid';
  }
}

export function issueCsrfCookie(res) {
  const existing = res.req?.cookies?.cutecart_csrf;
  const token = existing || crypto.randomBytes(24).toString('base64url');
  res.cookie('cutecart_csrf', token, {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: '/',
    maxAge: Number(process.env.REFRESH_TOKEN_DAYS || 7) * 24 * 60 * 60 * 1000,
  });
  return token;
}

export function clearCsrfCookie(res) {
  res.clearCookie('cutecart_csrf', {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: '/',
  });
}

/**
 * Cookie-authenticated mutation requests must:
 * 1) Originate from an allowed Origin / Referer when browser origin headers are present, and
 * 2) Match the double-submit `cutecart_csrf` cookie via `x-csrf-token` header when the CSRF cookie is set.
 */
export function csrfOriginGuard(req, res, next) {
  if (SAFE_METHODS.has(req.method) || !req.cookies?.access_token) return next();

  const allowed = allowedOrigins();
  const origin = req.get('origin');
  if (origin && !allowed.includes(origin)) {
    return res.status(403).json({
      error: { code: 'CSRF_REJECTED', message: 'Request origin is not allowed' },
    });
  }

  if (!origin) {
    const refererOrigin = extractRefererOrigin(req.get('referer'));
    if (refererOrigin && !allowed.includes(refererOrigin)) {
      return res.status(403).json({
        error: { code: 'CSRF_REJECTED', message: 'Request referer is not allowed' },
      });
    }
  }

  const csrfCookie = req.cookies?.cutecart_csrf;
  if (csrfCookie) {
    const csrfHeader = req.get('x-csrf-token') || '';
    const cookieBuf = Buffer.from(String(csrfCookie));
    const headerBuf = Buffer.from(String(csrfHeader));
    if (cookieBuf.length !== headerBuf.length || !crypto.timingSafeEqual(cookieBuf, headerBuf)) {
      return res.status(403).json({
        error: { code: 'CSRF_REJECTED', message: 'Invalid or missing CSRF token' },
      });
    }
  }

  return next();
}
