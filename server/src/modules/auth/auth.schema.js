import { z } from 'zod';

export const registerSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128),
  mfaCode: z.string().trim().regex(/^\d{6}$/).optional(),
});

export const emailSchema = z.object({ email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()) });
export const resetPasswordSchema = z.object({ token: z.string().min(20), password: z.string().min(8).max(128) });
export const mfaCodeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the six-digit authenticator code') });
export const inviteSchema = z.object({ email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()), role: z.enum(['staff', 'seller']) });
export const storeSchema = z.object({ name: z.string().trim().min(2).max(120), slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), contactEmail: z.string().trim().email(), city: z.string().trim().min(2).max(100) });
