import { z } from 'zod';
import { ORDER_STATUSES } from './orderStateMachine.js';

const shippingAddressSchema = z.object({
  recipientName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(30),
  line1: z.string().trim().min(3).max(200),
  line2: z.string().trim().max(200).nullable().optional(),
  city: z.string().trim().min(2).max(80),
  province: z.string().trim().min(2).max(80),
  postalCode: z.string().trim().max(20).nullable().optional(),
  country: z.string().trim().length(2).default('PK'),
});

export const checkoutSchema = z.object({
  storeId: z.string().uuid().optional(),
  addressId: z.string().uuid().optional(),
  shippingAddress: shippingAddressSchema.optional(),
  shippingMethod: z.enum(['standard', 'express', 'pickup']).default('standard'),
  paymentMethod: z.enum(['cod', 'gateway']).default('cod'),
  couponCode: z.string().trim().min(2).max(40).optional(),
  notes: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
}).refine(
  (data) => Boolean(data.addressId || data.shippingAddress),
  { message: 'Either addressId or shippingAddress is required', path: ['shippingAddress'] },
);

export const listOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(ORDER_STATUSES).optional(),
});

export const orderIdParamSchema = z.object({
  id: z.string().uuid('Invalid order ID'),
});

export const cancelOrderSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  reason: z.string().trim().max(300).optional(),
});
