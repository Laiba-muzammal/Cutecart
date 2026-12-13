import { z } from 'zod';

export const addCartItemSchema = z.object({
  variantId: z.string().uuid('variantId must be a valid UUID'),
  quantity: z.coerce.number().int().min(1).max(100).default(1),
  customOptions: z.record(z.unknown()).optional().default({}),
});

export const updateCartItemSchema = z.object({
  quantity: z.coerce.number().int().min(0).max(100),
});

export const cartItemParamSchema = z.object({
  itemId: z.string().uuid('itemId must be a valid UUID'),
});

export const cartQuerySchema = z.object({
  storeId: z.string().uuid().optional(),
});

export const mergeCartSchema = z.object({
  guestToken: z.string().min(8).max(128).optional(),
});
