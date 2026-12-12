import { z } from 'zod';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const SORT_ALIASES = {
  'price-asc': 'price_asc',
  'price-desc': 'price_desc',
  name: 'name_asc',
};

export const productIdParamSchema = z.object({
  id: z
    .string()
    .trim()
    .refine((val) => UUID_REGEX.test(val) || SLUG_REGEX.test(val), {
      message: 'Product ID must be a valid UUID or lowercase slug',
    }),
});

export const listProductsQuerySchema = z
  .object({
    category: z
      .string()
      .trim()
      .max(100)
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
    store: z
      .string()
      .trim()
      .max(100)
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
    minPrice: z
      .union([z.string(), z.number()])
      .optional()
      .transform((val) => (val === undefined || val === '' ? undefined : Number(val)))
      .refine((val) => val === undefined || (Number.isFinite(val) && val >= 0), {
        message: 'minPrice must be a non-negative number',
      }),
    maxPrice: z
      .union([z.string(), z.number()])
      .optional()
      .transform((val) => (val === undefined || val === '' ? undefined : Number(val)))
      .refine((val) => val === undefined || (Number.isFinite(val) && val >= 0), {
        message: 'maxPrice must be a non-negative number',
      }),
    inStock: z
      .enum(['true', 'false'])
      .optional()
      .transform((val) => (val === undefined ? undefined : val === 'true')),
    featured: z
      .enum(['true', 'false'])
      .optional()
      .transform((val) => (val === undefined ? undefined : val === 'true')),
    bestseller: z
      .enum(['true', 'false'])
      .optional()
      .transform((val) => (val === undefined ? undefined : val === 'true')),
    sort: z
      .string()
      .optional()
      .transform((val) => {
        if (!val) return undefined;
        return SORT_ALIASES[val] || val;
      })
      .refine(
        (val) =>
          val === undefined ||
          ['newest', 'price_asc', 'price_desc', 'name_asc', 'name_desc', 'bestseller', 'featured'].includes(val),
        {
          message:
            'sort must be one of: featured, newest, price_asc, price_desc, name_asc, name_desc, bestseller',
        }
      ),
    page: z
      .union([z.string(), z.number()])
      .optional()
      .default(1)
      .transform((val) => Number(val))
      .refine((val) => Number.isInteger(val) && val >= 1, {
        message: 'page must be an integer >= 1',
      }),
    pageSize: z
      .union([z.string(), z.number()])
      .optional()
      .default(20)
      .transform((val) => Number(val))
      .refine((val) => Number.isInteger(val) && val >= 1 && val <= 100, {
        message: 'pageSize must be an integer between 1 and 100',
      }),
  })
  .refine(
    (data) =>
      data.minPrice === undefined ||
      data.maxPrice === undefined ||
      data.minPrice <= data.maxPrice,
    {
      message: 'minPrice cannot be greater than maxPrice',
      path: ['minPrice'],
    }
  );

export function isUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value);
}
