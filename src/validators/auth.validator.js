const { z } = require("zod");

/**
 * Validation rules for user signup requests.
 */
const signupSchema = z.object({
  username: z
    .string()
    .min(3, { message: "Username must be at least 3 characters long" })
    .max(30, { message: "Username cannot exceed 30 characters" })
    .regex(/^[a-zA-Z0-9_]+$/, { message: "Username can only contain letters, numbers, and underscores" })
    .trim(),
  email: z
    .string()
    .email({ message: "Invalid email address format" })
    .transform((val) => val.toLowerCase().trim()),
  password: z
    .string()
    .min(8, { message: "Password must be at least 8 characters long" })
    .regex(/[A-Z]/, { message: "Password must contain at least one uppercase letter" })
    .regex(/[a-z]/, { message: "Password must contain at least one lowercase letter" })
    .regex(/[0-9]/, { message: "Password must contain at least one number" })
    .regex(/[^A-Za-z0-9]/, { message: "Password must contain at least one special character" }),
});

/**
 * Validation rules for user login requests.
 */
const loginSchema = z.object({
  email: z
    .string()
    .email({ message: "Invalid email address format" })
    .transform((val) => val.toLowerCase().trim()),
  password: z
    .string()
    .min(1, { message: "Password is required" }),
});

module.exports = {
  signupSchema,
  loginSchema,
};
