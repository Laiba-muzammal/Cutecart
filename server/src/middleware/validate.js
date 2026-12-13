import { z } from 'zod';

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const uuidSchema = z.string().regex(UUID_REGEX, 'Must be a valid UUID');

export const slugSchema = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Must be a lowercase hyphenated slug');

export const pkrPriceSchema = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,2})?$/, 'Price must be a positive decimal PKR string (e.g. "1250.00")')
  .refine((val) => Number(val) > 0, 'Price must be greater than 0');

/**
 * Format a ZodError into CuteCart's standard validation error payload.
 */
export function formatValidationError(error) {
  const first = error?.issues?.[0];
  return {
    error: {
      code: 'VALIDATION_ERROR',
      message: first?.message || 'Invalid request payload',
      field: first?.path?.length ? first.path.join('.') : undefined,
    },
  };
}

/**
 * Validate `req.body` against a Zod schema and store parsed result on `req.body` and `req.validatedBody`.
 */
export function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json(formatValidationError(parsed.error));
    }
    req.validatedBody = parsed.data;
    req.body = parsed.data;
    return next();
  };
}

/**
 * Validate `req.query` against a Zod schema and store parsed result on `req.validatedQuery`.
 */
export function validateQuery(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json(formatValidationError(parsed.error));
    }
    req.validatedQuery = parsed.data;
    return next();
  };
}

/**
 * Validate `req.params` against a Zod schema and store parsed result on `req.validatedParams`.
 */
export function validateParams(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.params);
    if (!parsed.success) {
      return res.status(400).json(formatValidationError(parsed.error));
    }
    req.validatedParams = parsed.data;
    return next();
  };
}
