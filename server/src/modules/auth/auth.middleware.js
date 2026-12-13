import { verifyAccessToken } from './auth.service.js';

export function optionalAuth(req, _res, next) {
  const token = req.cookies?.access_token;
  if (!token) return next();
  try {
    const decoded = verifyAccessToken(token);
    const id = decoded.id || decoded.userId || decoded.sub;
    req.user = { ...decoded, id, userId: id };
  } catch {
    // An expired cookie simply behaves as a logged-out request. Refresh handles renewal.
  }
  return next();
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: { code: 'UNAUTHENTICATED', message: 'Please sign in first' },
    });
  }
  return next();
}

/**
 * Enforce that the authenticated user holds one of the allowed roles.
 * Accepts either variadic args `requireRole('seller', 'staff')` or an array `requireRole(['seller', 'staff'])`.
 */
export function requireRole(...roles) {
  const allowed = roles.flat();
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: { code: 'UNAUTHENTICATED', message: 'Please sign in first' },
      });
    }
    if (!allowed.includes(req.user.role)) {
      return res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'You do not have permission for this action' },
      });
    }
    return next();
  };
}

export function requireTenant(req, res, next) {
  if (!req.user?.tenantId && req.user?.role !== 'platform_admin') {
    return res.status(403).json({
      error: { code: 'TENANT_REQUIRED', message: 'A tenant context is required' },
    });
  }
  return next();
}

export function requireStoreContext(req, res, next) {
  if (!req.user?.tenantId || !req.user?.storeId) {
    return res.status(403).json({
      error: {
        code: 'STORE_CONTEXT_REQUIRED',
        message: 'A store context is required for seller/staff actions',
      },
    });
  }
  return next();
}

export function requireOwnership(getOwnerId) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: { code: 'UNAUTHENTICATED', message: 'Please sign in first' },
      });
    }
    if (req.user.role === 'platform_admin' || getOwnerId(req) === req.user.id) {
      return next();
    }
    return res.status(403).json({
      error: { code: 'FORBIDDEN', message: 'You can only access your own resource' },
    });
  };
}
