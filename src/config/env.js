const dotenv = require("dotenv");
const { z } = require("zod");

dotenv.config();

const envSchema = z.object({
  PORT: z.string().transform((val) => parseInt(val, 10)).default("5000"),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DATABASE_URL: z.string().url({ message: "DATABASE_URL must be a valid connection string" }),
  JWT_SECRET: z.string().min(8, { message: "JWT_SECRET must be at least 8 characters long" }),
  JWT_EXPIRES_IN: z.string().default("7d"),
});


const envResult = envSchema.safeParse(process.env);

if (!envResult.success) {
  console.error("Invalid environment configuration:");
  envResult.error.format();

  envResult.error.errors.forEach((err) => {
    console.error(`   - ${err.path.join(".")}: ${err.message}`);
  });
  process.exit(1);
}


module.exports = envResult.data;
