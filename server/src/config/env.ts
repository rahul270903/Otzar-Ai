import { z } from 'zod'

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().optional(),
  USE_PGLITE: z.enum(['true', 'false']).default('false'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default('otzar-dev-access-secret-change-in-production-32chars'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default('otzar-dev-refresh-secret-change-in-production-32chars'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(604800),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(200),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  AUTO_SEED_DEMO: z.enum(['true', 'false']).default('true'),

  // Phase 7: External Integrations (all optional; safe fallback when unconfigured)
  INTEGRATION_ENCRYPTION_KEY: z
    .string()
    .min(16)
    .default('otzar-dev-integration-aes256-key-32ch'),
  LLM_PROVIDER: z.enum(['openai', 'compatible', 'fallback']).default('fallback'),
  LLM_API_KEY: z.string().optional(),
  LLM_BASE_URL: z.string().default('https://api.openai.com/v1'),
  LLM_MODEL: z.string().default('gpt-4o-mini'),
  LLM_MAX_TOKENS: z.coerce.number().int().positive().default(1200),

  OCR_PROVIDER: z.enum(['azure_doc_intel', 'fallback']).default('fallback'),
  OCR_ENDPOINT: z.string().optional(),
  OCR_API_KEY: z.string().optional(),

  OPEN_BANKING_PROVIDER: z.enum(['plaid', 'sandbox']).default('sandbox'),
  OPEN_BANKING_CLIENT_ID: z.string().optional(),
  OPEN_BANKING_SECRET: z.string().optional(),
  OPEN_BANKING_ENV: z.enum(['sandbox', 'development', 'production']).default('sandbox'),

  WEBHOOK_VERIFICATION_SECRET: z.string().default('otzar-dev-webhook-hmac-secret'),
  UPLOAD_STORAGE_DIR: z.string().default('./uploads'),
})

export type AppEnv = z.infer<typeof EnvSchema>

export function loadEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  return EnvSchema.parse(source)
}
