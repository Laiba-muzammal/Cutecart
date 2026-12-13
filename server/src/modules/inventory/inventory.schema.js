import { z } from 'zod';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const variantIdParamSchema = z.object({
  variantId: z.string().regex(UUID_REGEX, 'variantId must be a valid UUID'),
});

export const stockMutationSchema = z.object({
  tenantId: z.string().regex(UUID_REGEX, 'tenantId must be a valid UUID'),
  storeId: z.string().regex(UUID_REGEX, 'storeId must be a valid UUID'),
  variantId: z.string().regex(UUID_REGEX, 'variantId must be a valid UUID'),
  quantity: z.number().int('quantity must be an integer').positive('quantity must be > 0').max(100),
});

export const reserveStockSchema = stockMutationSchema.extend({
  cartId: z.string().regex(UUID_REGEX).nullable().optional(),
  orderId: z.string().regex(UUID_REGEX).nullable().optional(),
  ttlMinutes: z.number().int().min(1).max(1440).optional().default(15),
});

export const releaseReservationSchema = z.object({
  reservationId: z.string().regex(UUID_REGEX, 'reservationId must be a valid UUID'),
  tenantId: z.string().regex(UUID_REGEX, 'tenantId must be a valid UUID'),
  storeId: z.string().regex(UUID_REGEX, 'storeId must be a valid UUID'),
});
