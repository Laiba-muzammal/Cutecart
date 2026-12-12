import { z } from 'zod';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const wishlistIdParamSchema = z.object({
  id: z.string().regex(UUID_REGEX, 'Wishlist item ID must be a valid UUID'),
});

export const addWishlistSchema = z
  .object({
    productId: z.string().regex(UUID_REGEX, 'productId must be a valid UUID').optional(),
    variantId: z.string().regex(UUID_REGEX, 'variantId must be a valid UUID').optional(),
  })
  .refine((data) => Boolean(data.productId || data.variantId), {
    message: 'Either productId or variantId must be provided',
  });
