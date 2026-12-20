
import { z } from "zod";

const passwordSchema = z
  .string()
  .min(8, "Password must contain at least 8 characters")
  .max(72, "Password must not exceed 72 characters");

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must contain at least 2 characters").max(255),
  email: z.string().trim().email("Invalid email address").max(255),
  password: passwordSchema,
  phoneNumber: z.string().trim().max(50).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address.").max(255),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(1, "This password reset link is invalid."),
  password: passwordSchema,
});
