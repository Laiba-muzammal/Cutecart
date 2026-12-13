import { z } from 'zod';

export const createCouponSchema = z.object({
  code: z.string().trim().min(2).max(40),
  discountType: z.enum(['percent', 'fixed']),
  discountValue: z.coerce.number().positive(),
  minSpendPkr: z.coerce.number().min(0).default(0),
  maxUses: z.coerce.number().int().positive().nullable().optional(),
  startsAt: z.string().datetime().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  isActive: z.boolean().optional().default(true),
  storeId: z.string().uuid().optional(),
}).refine(
  (data) => data.discountType !== 'percent' || data.discountValue <= 100,
  { message: 'Percent discount cannot exceed 100', path: ['discountValue'] },
);

export const updateCouponSchema = z.object({
  isActive: z.boolean().optional(),
  maxUses: z.coerce.number().int().positive().nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
});

export const couponIdParamSchema = z.object({
  id: z.string().uuid('Invalid coupon ID'),
});

export const validateCouponSchema = z.object({
  storeId: z.string().uuid('storeId must be a valid UUID'),
  code: z.string().trim().min(2).max(40),
  subtotalPkr: z.union([z.string(), z.number()]),
});

export const listCouponsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
