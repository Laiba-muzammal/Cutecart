import { z } from 'zod';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

/**
 * Strip HTML tags and <script>/<style> blocks to prevent stored XSS.
 */
export function stripHtmlTags(input) {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[<>]/g, '')
    .trim();
}

export const productIdOrSlugParamSchema = z.object({
  id: z
    .string()
    .trim()
    .refine((val) => UUID_REGEX.test(val) || SLUG_REGEX.test(val), {
      message: 'Product ID must be a valid UUID or lowercase slug',
    }),
});

export const listReviewsQuerySchema = z.object({
  page: z
    .union([z.string(), z.number()])
    .optional()
    .default(1)
    .transform((v) => Number(v))
    .refine((v) => Number.isInteger(v) && v >= 1, {
      message: 'page must be an integer >= 1',
    }),
  pageSize: z
    .union([z.string(), z.number()])
    .optional()
    .default(20)
    .transform((v) => Number(v))
    .refine((v) => Number.isInteger(v) && v >= 1 && v <= 100, {
      message: 'pageSize must be an integer between 1 and 100',
    }),
});

export const createReviewSchema = z.object({
  rating: z
    .number({ message: 'rating must be an integer between 1 and 5' })
    .int('rating must be an integer between 1 and 5')
    .min(1, 'rating must be at least 1')
    .max(5, 'rating must be at most 5'),
  title: z.string().trim().max(120, 'title must be 120 characters or fewer').optional(),
  comment: z
    .string({ message: 'comment is required' })
    .trim()
    .min(1, 'comment cannot be empty')
    .max(2000, 'comment must be 2000 characters or fewer'),
});
