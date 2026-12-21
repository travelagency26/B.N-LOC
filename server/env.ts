import { hasRealDatabaseUrl, normalizeDbClient } from './pg';

export interface EnvValidationReport {
  ok: boolean;
  dbClient: 'sqlite' | 'postgres';
  errors: string[];
  warnings: string[];
  flags: {
    supabase_url_configured: boolean;
    supabase_publishable_key_configured: boolean;
    supabase_secret_key_configured: boolean;
    postgres_configured: boolean;
    session_secret_configured: boolean;
    app_url_configured: boolean;
    brevo_configured: boolean;
    whatsapp_configured: boolean;
  };
}

function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateServerEnv(): EnvValidationReport {
  const isProd = process.env.NODE_ENV === 'production';
  const { raw: rawDbClient, normalized: normalizedDbClient } = normalizeDbClient(
    process.env.DB_CLIENT
  );
  const dbClient: 'sqlite' | 'postgres' = normalizedDbClient ?? 'sqlite';

  const supabaseUrl = process.env.SUPABASE_URL?.trim() || '';
  const supabasePublishable = process.env.SUPABASE_PUBLISHABLE_KEY?.trim() || '';
  const supabaseSecret = process.env.SUPABASE_SECRET_KEY?.trim() || '';
  const databaseUrl = process.env.DATABASE_URL?.trim() || '';
  const sessionSecret = process.env.SESSION_SECRET?.trim() || '';
  const appUrl = process.env.APP_URL?.trim() || '';

  const errors: string[] = [];
  const warnings: string[] = [];

  if (!normalizedDbClient) {
    errors.push(
      `Invalid DB_CLIENT value "${rawDbClient}". Expected "sqlite", "postgres", "pg", or "postgresql".`
    );
  }

  // Guard against accidentally exposing server secrets via VITE_* variables
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('VITE_')) {
      const val = (process.env[key] || '').trim();
      if (
        /SECRET|PASSWORD|DATABASE_URL|SERVICE_ROLE/i.test(key) ||
        val.startsWith('sb_secret_') ||
        /^postgres(ql)?:\/\//i.test(val)
      ) {
        errors.push(
          `Security violation: "${key}" must NOT use the VITE_ prefix. Move this secret to a server-only environment variable.`
        );
      }
    }
  }

  if (supabaseUrl && !isValidHttpUrl(supabaseUrl)) {
    errors.push('SUPABASE_URL must be a valid http:// or https:// URL.');
  }

  if (supabasePublishable && supabasePublishable.startsWith('sb_secret_')) {
    errors.push(
      'SUPABASE_PUBLISHABLE_KEY appears to contain a secret key (sb_secret_*). Use the publishable key instead.'
    );
  }

  if (supabaseSecret && supabaseSecret.startsWith('sb_publishable_')) {
    warnings.push(
      'SUPABASE_SECRET_KEY appears to contain a publishable key (sb_publishable_*). Set the server secret key in SUPABASE_SECRET_KEY.'
    );
  }

  const hasPostgres = hasRealDatabaseUrl(databaseUrl);
  if (databaseUrl && !hasPostgres) {
    const msg =
      'DATABASE_URL is invalid or still contains the [YOUR-DATABASE-PASSWORD] placeholder.';
    if (dbClient === 'postgres') errors.push(msg);
    else warnings.push(msg);
  }

  if (dbClient === 'postgres' && !hasPostgres) {
    errors.push(
      'DB_CLIENT is set to "postgres", but DATABASE_URL is missing or incomplete. Set DATABASE_URL in your server environment variables.'
    );
  }

  if (dbClient === 'postgres') {
    warnings.push(
      'DB_CLIENT=postgres is configured, while runtime routes remain on SQLite until the PostgreSQL migration and async cutover are approved and verified.'
    );
  }

  if (!supabaseUrl || !supabasePublishable) {
    if (isProd && dbClient === 'postgres') {
      warnings.push(
        'SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY is missing. Set both if using Supabase APIs or Storage.'
      );
    }
  }

  if (!sessionSecret || sessionSecret === 'replace-with-a-long-random-secret-string') {
    const msg =
      'SESSION_SECRET is missing or still uses a placeholder. Set a strong random secret (32+ chars) in production so admin sessions stay valid across restarts.';
    if (isProd) warnings.push(msg);
  } else if (sessionSecret.length < 24) {
    warnings.push('SESSION_SECRET is short (< 24 chars). Consider using a longer random secret.');
  }

  if (appUrl && appUrl !== 'MY_APP_URL' && !isValidHttpUrl(appUrl)) {
    warnings.push('APP_URL is set but is not a valid http:// or https:// URL.');
  }

  return {
    ok: errors.length === 0,
    dbClient,
    errors,
    warnings,
    flags: {
      supabase_url_configured: Boolean(supabaseUrl && isValidHttpUrl(supabaseUrl)),
      supabase_publishable_key_configured: Boolean(
        supabasePublishable && !supabasePublishable.startsWith('sb_secret_')
      ),
      supabase_secret_key_configured: Boolean(
        supabaseSecret && !supabaseSecret.startsWith('sb_publishable_')
      ),
      postgres_configured: hasPostgres,
      session_secret_configured: Boolean(
        sessionSecret && sessionSecret !== 'replace-with-a-long-random-secret-string'
      ),
      app_url_configured: Boolean(appUrl && appUrl !== 'MY_APP_URL' && isValidHttpUrl(appUrl)),
      brevo_configured: Boolean(process.env.BREVO_API_KEY?.trim()),
      whatsapp_configured: Boolean(
        process.env.WHATSAPP_API_URL?.trim() && process.env.WHATSAPP_ACCESS_TOKEN?.trim()
      ),
    },
  };
}

export function logEnvValidationReport(report: EnvValidationReport): void {
  for (const err of report.errors) {
    console.error(`[ENV ERROR] ${err}`);
  }
  for (const warn of report.warnings) {
    console.warn(`[ENV WARN] ${warn}`);
  }
}
