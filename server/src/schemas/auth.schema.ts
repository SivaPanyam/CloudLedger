import { z } from 'zod';

const MAX_BCRYPT_BYTES = 72;

function isWithinBcryptByteLimit(password: string): boolean {
  return Buffer.byteLength(password, 'utf8') <= MAX_BCRYPT_BYTES;
}

function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const passwordPolicySchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .refine(isWithinBcryptByteLimit, {
    message: `Password must not exceed ${MAX_BCRYPT_BYTES} UTF-8 bytes`,
  });

export const registerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100, 'Name max 100 characters'),
  email: z.email('Valid email is required').trim().toLowerCase().max(255),
  password: passwordPolicySchema,
});

export const loginSchema = z.object({
  email: z.email('Valid email is required').trim().toLowerCase().max(255),
  password: z
    .string()
    .min(1, 'Password is required')
    .refine(isWithinBcryptByteLimit, {
      message: `Password must not exceed ${MAX_BCRYPT_BYTES} UTF-8 bytes`,
    }),
});

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .refine(isValidIanaTimezone, { message: 'Invalid IANA timezone' })
      .optional(),
  })
  .refine((data) => data.name !== undefined || data.timezone !== undefined, {
    message: 'At least one profile field must be provided',
  });

export const changePasswordSchema = z.object({
  currentPassword: z
    .string()
    .min(1, 'Current password is required')
    .refine(isWithinBcryptByteLimit, {
      message: `Password must not exceed ${MAX_BCRYPT_BYTES} UTF-8 bytes`,
    }),
  newPassword: passwordPolicySchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
