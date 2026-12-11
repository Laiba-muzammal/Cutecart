/**
 * ============================================================================
 * TEMPORARY DEV-AUTH MIDDLEWARE (M4 stand-in until M3 T3.1 / T3.2 is merged)
 * ============================================================================
 * Populates `req.user` from request headers:
 *   - x-user-id   (UUID)
 *   - x-role      (customer | staff | seller | platform_admin)
 *   - x-tenant-id (UUID)
 *   - x-store-id  (UUID, required for seller/staff store-scoped routes)
 *
 * Swap this file out for M3's real JWT/cookie auth + requireRole/requireTenant
 * guards once M3 is merged to main.
 */
import { z } from 'zod';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const devHeadersSchema = z.object({
  userId: z.string().regex(UUID_REGEX, 'x-user-id header must be a valid UUID'),
  role: z.enum(['customer', 'staff', 'seller', 'platform_admin']),
  tenantId: z.string().regex(UUID_REGEX, 'x-tenant-id header must be a valid UUID'),
  storeId: z
    .string()
    .regex(UUID_REGEX, 'x-store-id header must be a valid UUID')
    .optional()
    .nullable(),
});

export function devAuth(req, res, next) {
  if (process.env.NODE_ENV === 'production') {
    return res.status(500).json({
      error: {
        code: 'DEV_AUTH_DISABLED',
        message: 'Temporary devAuth middleware cannot be used when NODE_ENV=production',
      },
    });
  }

  const raw = {
    userId: req.header('x-user-id'),
    role: req.header('x-role'),
    tenantId: req.header('x-tenant-id'),
    storeId: req.header('x-store-id') || null,
  };

  if (!raw.userId || !raw.role || !raw.tenantId) {
    return res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message: 'Authentication required (missing x-user-id, x-role, or x-tenant-id header)',
      },
    });
  }

  const parsed = devHeadersSchema.safeParse(raw);
  if (!parsed.success) {
    return res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message: parsed.error.issues[0]?.message || 'Invalid auth headers',
      },
    });
  }

  req.user = parsed.data;
  return next();
}

export function requireRole(allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
      });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: `Role "${req.user.role}" is not permitted to perform this action`,
        },
      });
    }
    return next();
  };
}

export function requireStoreContext(req, res, next) {
  if (!req.user?.tenantId || !req.user?.storeId) {
    return res.status(403).json({
      error: {
        code: 'FORBIDDEN',
        message: 'Store context (x-store-id) is required for seller/staff actions',
      },
    });
  }
  return next();
}
