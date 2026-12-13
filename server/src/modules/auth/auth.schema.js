import { z } from 'zod';
import { slugSchema, uuidSchema } from '../../middleware/validate.js';

export const registerSchema = z.object({
  fullName: z.string().trim().min(1, 'Full name is required').max(120),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  captchaToken: z.string().optional(),
  captchaAnswer: z.union([z.string(), z.number()]).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1, 'Password is required').max(128),
  mfaCode: z.string().trim().regex(/^\d{6}$/, 'Enter a 6-digit authenticator code').optional(),
  captchaToken: z.string().optional(),
  captchaAnswer: z.union([z.string(), z.number()]).optional(),
});

export const emailSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(20, 'Valid reset token is required'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const verifyEmailSchema = z.object({
  token: z.string().min(20, 'Verification token is required'),
});

export const mfaCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the six-digit authenticator code'),
});

export const inviteSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  role: z.enum(['staff', 'seller']),
});

export const memberRoleSchema = z.object({
  role: z.enum(['staff', 'seller']),
  isActive: z.boolean().optional(),
});

export const storeSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: slugSchema,
  contactEmail: z.string().trim().email().transform((value) => value.toLowerCase()),
  city: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional(),
});

export const storeSettingsSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  city: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(500).optional(),
  settings: z
    .object({
      freeShippingThresholdPkr: z.number().min(0).max(100000).optional(),
      supportEmail: z.string().trim().email().optional().or(z.literal('')),
      returnWindowDays: z.number().int().min(0).max(90).optional(),
    })
    .optional(),
});

export const idParamSchema = z.object({ id: uuidSchema });
export const userIdParamSchema = z.object({ userId: uuidSchema });
