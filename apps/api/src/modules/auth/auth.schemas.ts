import { z } from '../../lib/zod.js';

export const EmailSchema = z
  .email({ message: 'Invalid email address' })
  .max(254)
  .transform((v) => v.trim().toLowerCase())
  .openapi({ example: 'owner@demo.dev' });

/** bcrypt only uses the first 72 bytes, hence the upper bound. */
export const PasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a digit')
  .openapi({ example: 'Demo1234!' });

export const NameSchema = z
  .string()
  .trim()
  .min(1, 'Name is required')
  .max(100)
  .openapi({ example: 'Olivia Owner' });

export const RegisterBody = z
  .object({ email: EmailSchema, name: NameSchema, password: PasswordSchema })
  .openapi('RegisterRequest');

export const LoginBody = z
  .object({ email: EmailSchema, password: z.string().min(1).max(200) })
  .openapi('LoginRequest');

export const UpdateProfileBody = z.object({ name: NameSchema }).openapi('UpdateProfileRequest');

export const ChangePasswordBody = z
  .object({ currentPassword: z.string().min(1).max(200), newPassword: PasswordSchema })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'New password must differ from the current one',
    path: ['newPassword'],
  })
  .openapi('ChangePasswordRequest');

export const UserSchema = z
  .object({
    id: z.uuid(),
    email: z.string(),
    name: z.string(),
    createdAt: z.string().openapi({ format: 'date-time' }),
  })
  .openapi('User');

export type RegisterInput = z.infer<typeof RegisterBody>;
export type LoginInput = z.infer<typeof LoginBody>;
export type ChangePasswordInput = z.infer<typeof ChangePasswordBody>;
