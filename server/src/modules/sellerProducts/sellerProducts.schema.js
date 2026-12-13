import { z } from 'zod';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MONEY_REGEX = /^\d+\.\d{2}$/;

export const productIdParamSchema = z.object({
  id: z.string().regex(UUID_REGEX, 'Product ID must be a valid UUID'),
});

export const listSellerProductsQuerySchema = z.object({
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

export const variantInputSchema = z.object({
  sku: z.string().trim().min(2).max(64),
  title: z.string().trim().min(1).max(120).optional().default('Default'),
  pricePkr: z
    .string({ message: 'pricePkr must be a decimal string like "2500.00"' })
    .regex(MONEY_REGEX, 'pricePkr must be a decimal string like "2500.00"')
    .refine((v) => Number(v) > 0, {
      message: 'pricePkr must be greater than 0.00',
    }),
  color: z.string().trim().max(60).nullable().optional(),
  size: z.string().trim().max(60).nullable().optional(),
  stock: z.number().int().min(0).max(100000).optional().default(0),
  lowStockThreshold: z.number().int().min(0).max(1000).optional().default(5),
});

export const createSellerProductSchema = z.object({
  categoryId: z.string().regex(UUID_REGEX, 'categoryId must be a valid UUID'),
  name: z.string().trim().min(2, 'Product name must be at least 2 characters').max(200),
  slug: z.string().trim().regex(SLUG_REGEX, 'Invalid slug format').optional(),
  description: z.string().trim().max(4000).optional().default(''),
  status: z.enum(['draft', 'published']).optional().default('draft'),
  imageUrl: z.string().trim().max(500).nullable().optional(),
  isBestseller: z.boolean().optional().default(false),
  variants: z.array(variantInputSchema).min(1, 'At least one variant is required').max(20),
});

export const updateSellerProductSchema = z
  .object({
    categoryId: z.string().regex(UUID_REGEX, 'categoryId must be a valid UUID').optional(),
    name: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(4000).optional(),
    status: z.enum(['draft', 'published', 'archived']).optional(),
    imageUrl: z.string().trim().max(500).nullable().optional(),
    isBestseller: z.boolean().optional(),
    variantId: z.string().regex(UUID_REGEX, 'variantId must be a valid UUID').optional(),
    pricePkr: z
      .string({ message: 'pricePkr must be a decimal string like "2500.00"' })
      .regex(MONEY_REGEX, 'pricePkr must be a decimal string like "2500.00"')
      .refine((v) => Number(v) > 0, {
        message: 'pricePkr must be greater than 0.00',
      })
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update',
  });

export const base64UploadSchema = z.object({
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  dataBase64: z.string().min(8, 'Image payload is required'),
});
