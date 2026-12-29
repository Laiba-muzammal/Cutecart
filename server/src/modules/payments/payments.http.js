/**
 * Small HTTP helpers shared by M6 modules (payments, fulfillment, refunds, invoices, reports, notifications).
 */

export function httpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

/** Builds the RLS context from the logged-in user. The store is never taken from the request. */
export function tenantContextFromUser(user) {
  return {
    tenantId: user?.tenantId || '',
    storeId: user?.storeId || '',
    userId: user?.id || '',
    role: user?.role || 'anonymous',
  };
}

/**
 * Context for server-side work done on behalf of a store (for example saving the gateway's ID).
 * tenantId and storeId must come from a database row (such as the order), never from the request.
 */
export function storeSystemContext(tenantId, storeId) {
  return { tenantId, storeId, userId: '', role: 'staff' };
}

/** Wraps an async route so thrown errors reach the app's error handler (which reads err.status and err.code). */
export function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

/** Turns a Zod failure into a 400 VALIDATION_ERROR. */
export function parseOr400(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const first = result.error.issues[0];
    throw httpError(
      400,
      'VALIDATION_ERROR',
      `${first.path.join('.') || 'input'}: ${first.message}`,
    );
  }
  return result.data;
}

export function ok(res, data, meta = {}, status = 200) {
  return res.status(status).json({ data, meta });
}

export const UUID_SCHEMA_MESSAGE = 'must be a valid UUID';
