import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5000),
  FRONTEND_URL: z.string().url().default("http://localhost:3000"),

  MONGODB_URI: z
    .string()
    .default("mongodb://127.0.0.1:27017/caterpro")
    .transform((v) => v.trim().replace(/^["']|["']$/g, "").replace(/^MONGODB_URI=/i, "").trim()),
  MONGODB_DB_NAME: z.string().min(1).default("caterpro"),

  BETTER_AUTH_URL: z.string().url().default("http://localhost:3000"),
  BETTER_AUTH_JWKS_URL: z.string().url().optional(),
  BETTER_AUTH_ISSUER: z.string().optional(),
  BETTER_AUTH_AUDIENCE: z.string().optional(),

  SSLCOMMERZ_STORE_ID: z.string().optional().default(""),
  SSLCOMMERZ_STORE_PASSWORD: z.string().optional().default(""),
  SSLCOMMERZ_IS_LIVE: z
    .string()
    .optional()
    .default("false")
    .transform((v) => v === "true"),
  SSLCOMMERZ_SUCCESS_URL: z.string().optional().default("http://localhost:5000/api/payments/success"),
  SSLCOMMERZ_FAIL_URL: z.string().optional().default("http://localhost:5000/api/payments/fail"),
  SSLCOMMERZ_CANCEL_URL: z.string().optional().default("http://localhost:5000/api/payments/cancel"),
  SSLCOMMERZ_IPN_URL: z.string().optional().default("http://localhost:5000/api/payments/ipn"),

  GEMINI_API_KEY: z.string().optional().default(""),
  GEMINI_MODEL: z.string().optional().default("gemini-3.5-flash-lite"),

  CLOUDINARY_CLOUD_NAME: z.string().optional().default(""),
  CLOUDINARY_API_KEY: z.string().optional().default(""),
  CLOUDINARY_API_SECRET: z.string().optional().default(""),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = JSON.stringify(parsed.error.flatten().fieldErrors);
  console.error("Invalid environment variables:", details);
  throw new Error(`Invalid environment variables: ${details}`);
}

const stripTrailingSlash = (url: string) => url.trim().replace(/\/+$/, "");

const raw = parsed.data;
const normalizedFrontendUrl = stripTrailingSlash(raw.FRONTEND_URL);
const normalizedAuthUrl = stripTrailingSlash(raw.BETTER_AUTH_URL);

export const env = {
  ...raw,
  FRONTEND_URL: normalizedFrontendUrl,
  BETTER_AUTH_URL: normalizedAuthUrl,
  BETTER_AUTH_JWKS_URL: raw.BETTER_AUTH_JWKS_URL
    ? stripTrailingSlash(raw.BETTER_AUTH_JWKS_URL)
    : `${normalizedAuthUrl}/api/auth/jwks`,
  BETTER_AUTH_ISSUER: raw.BETTER_AUTH_ISSUER
    ? stripTrailingSlash(raw.BETTER_AUTH_ISSUER)
    : normalizedAuthUrl,
  BETTER_AUTH_AUDIENCE: raw.BETTER_AUTH_AUDIENCE
    ? stripTrailingSlash(raw.BETTER_AUTH_AUDIENCE)
    : normalizedAuthUrl,
  isSslConfigured: Boolean(raw.SSLCOMMERZ_STORE_ID && raw.SSLCOMMERZ_STORE_PASSWORD),
  isGeminiConfigured: Boolean(raw.GEMINI_API_KEY),
};
