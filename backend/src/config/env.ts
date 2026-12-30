import 'dotenv/config';
import { resolve } from 'node:path';
import { z } from 'zod';

const flag = z
  .enum(['true', 'false'])
  .default('false')
  .transform(v => v === 'true');
const int = (fallback: number, min: number, max: number) => z.coerce.number().int().min(min).max(max).default(fallback);

/**
 * Every runtime setting the API reads. Values come from backend/.env (local) or the
 * host environment (CI / hosting). Defaults are the SRS baseline (DEC-01..18) and are
 * safe for local development; secrets have no defaults.
 */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().url(),
  APP_ORIGIN: z.string().url().default('http://localhost:3000'),
  HOST: z.string().default('127.0.0.1'),
  PORT: int(4000, 1, 65535),
  TRUST_PROXY: flag,
  JWT_SECRET: z.string().min(32, 'Set JWT_SECRET to a random secret of at least 32 characters.'),
  BOOTSTRAP_KEY: z.string().optional(),
  // Encrypts MFA secrets at rest. Falls back to a key derived from JWT_SECRET; set it separately so JWT rotation does not orphan enrolled authenticators.
  DATA_ENCRYPTION_KEY: z.string().min(32).optional(),

  ACCESS_TTL_MINUTES: int(15, 1, 60),
  REFRESH_TTL_DAYS: int(7, 1, 7),
  INVITATION_TTL_DAYS: int(7, 1, 30),
  RECOVERY_TTL_MINUTES: int(30, 5, 1440),
  MFA_ISSUER: z.string().min(1).max(40).default('QualityGate'),

  // Per signed-in session (or per client address when signed out), across all routes (NFR-04).
  API_RATE_LIMIT_PER_MINUTE: int(120, 10, 10000),
  LOGIN_RATE_LIMIT_PER_MINUTE: int(10, 1, 1000),
  // Sign-in attempts per client address and account within 15 minutes (NFR-04).
  LOGIN_ACCOUNT_LIMIT: int(10, 1, 1000),
  LOG_REQUESTS: z.enum(['true', 'false']).default('true').transform(v => v === 'true'),

  DEMO_TTL_MINUTES: int(120, 10, 1440),
  DEMO_MAX_ACTIVE: int(20, 1, 500),
  DEMO_DAILY_PER_CLIENT: int(5, 1, 1000),
  DEMO_MAX_RECORDS: int(400, 50, 10000),

  REPORT_MAX_BYTES: int(2097152, 1024, 5242880),
  REPORT_MAX_RESULTS: int(5000, 1, 5000),
  EXPORT_MAX_ROWS: int(10000, 100, 10000),
  // NFR-08: records of one kind that a report may read. Larger scopes are refused with a request to narrow them.
  REPORT_MAX_RECORDS: int(20000, 100, 100000),
  IMPORT_MAX_ROWS: int(500, 1, 5000),
  REGRESSION_MAX_DEPTH: int(5, 1, 10),

  ATTACHMENTS_ENABLED: flag,
  ATTACHMENTS_DIR: z.string().default('../.local/attachments'),
  ATTACHMENT_MAX_BYTES: int(2097152, 1024, 10485760),

  EMAIL_ENABLED: flag,
  SMTP_HOST: z.string().default('127.0.0.1'),
  SMTP_PORT: int(1025, 1, 65535),
  EMAIL_FROM: z.string().email().default('qualitygate@localhost.test'),

  PUBLIC_CACHE_SECONDS: int(300, 0, 86400),
});

export type Config = z.infer<typeof schema>;

let cached: Config | undefined;

export function config(): Config {
  if (cached) return cached;
  const result = schema.safeParse(process.env);
  if (!result.success) {
    // Name the variables only; never echo their values, which may be secrets.
    const problems = result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error('Invalid configuration — ' + problems);
  }
  if (result.data.NODE_ENV === 'production' && !result.data.APP_ORIGIN.startsWith('https://'))
    throw new Error('Invalid configuration — APP_ORIGIN must use https in production.');
  cached = { ...result.data, ATTACHMENTS_DIR: resolve(__dirname, '..', '..', result.data.ATTACHMENTS_DIR) };
  return cached;
}

/** Test hook: re-read process.env after a test changes it. */
export function resetConfig() {
  cached = undefined;
}
