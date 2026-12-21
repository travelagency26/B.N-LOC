import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getPgPool, hasRealDatabaseUrl } from './pg';

let cachedAdminClient: SupabaseClient | null = null;
let cachedPublicClient: SupabaseClient | null = null;

function requireEnv(name: 'SUPABASE_URL' | 'SUPABASE_PUBLISHABLE_KEY' | 'SUPABASE_SECRET_KEY'): string {
  const value = process.env[name]?.trim() || '';
  if (!value) {
    throw new Error(
      `Missing required server environment variable: ${name}. Add it to your local .env, Google AI Studio Secrets, or Hostinger/Vercel environment variables.`
    );
  }
  return value;
}

/**
 * Returns ONLY the public Supabase URL and publishable key for browser clients.
 * Explicitly blocks any secret key from ever being returned.
 */
export function getPublicSupabaseConfig(): {
  configured: boolean;
  url: string | null;
  publishableKey: string | null;
} {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const publishableKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();

  if (!url || !publishableKey) {
    return { configured: false, url: null, publishableKey: null };
  }

  let validUrl = false;
  try {
    const parsed = new URL(url);
    validUrl = parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    validUrl = false;
  }

  if (!validUrl || publishableKey.startsWith('sb_secret_')) {
    return { configured: false, url: null, publishableKey: null };
  }

  return {
    configured: true,
    url,
    publishableKey,
  };
}

/**
 * Server-only Supabase client authenticated with SUPABASE_SECRET_KEY.
 * Bypasses RLS — NEVER import this module from frontend (src/) code.
 */
export function getSupabaseAdminClient(): SupabaseClient {
  if (!cachedAdminClient) {
    const url = requireEnv('SUPABASE_URL');
    const secretKey = requireEnv('SUPABASE_SECRET_KEY');
    if (secretKey.startsWith('sb_publishable_')) {
      throw new Error(
        'SUPABASE_SECRET_KEY must contain the server secret key, not the publishable key.'
      );
    }
    cachedAdminClient = createClient(url, secretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedAdminClient;
}

/**
 * Server-side RLS-respecting Supabase client using SUPABASE_PUBLISHABLE_KEY.
 */
export function getSupabaseServerPublicClient(): SupabaseClient {
  if (!cachedPublicClient) {
    const url = requireEnv('SUPABASE_URL');
    const publishableKey = requireEnv('SUPABASE_PUBLISHABLE_KEY');
    if (publishableKey.startsWith('sb_secret_')) {
      throw new Error(
        'SUPABASE_PUBLISHABLE_KEY must contain the public publishable key, not the secret key.'
      );
    }
    cachedPublicClient = createClient(url, publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedPublicClient;
}

export interface SupabaseLiveStatus {
  postgres: {
    configured: boolean;
    connected: boolean;
    tables: Array<{ name: string; rls_enabled: boolean; row_count: number | null }>;
    error?: string;
  };
  storage: {
    configured: boolean;
    connected: boolean;
    buckets: Array<{ name: string; public: boolean; file_count: number | null }>;
    error?: string;
  };
  auth: {
    configured: boolean;
    connected: boolean;
    users_count: number | null;
    error?: string;
  };
}

/**
 * Strictly read-only diagnostic check for the protected admin status endpoint.
 * Never returns any keys, passwords, connection strings, or user emails.
 */
export async function inspectSupabaseLiveStatus(): Promise<SupabaseLiveStatus> {
  const result: SupabaseLiveStatus = {
    postgres: {
      configured: hasRealDatabaseUrl(),
      connected: false,
      tables: [],
    },
    storage: {
      configured: Boolean(
        process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SECRET_KEY?.trim()
      ),
      connected: false,
      buckets: [],
    },
    auth: {
      configured: Boolean(
        process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SECRET_KEY?.trim()
      ),
      connected: false,
      users_count: null,
    },
  };

  if (result.postgres.configured) {
    try {
      const pool = getPgPool();
      const tblRes = await pool.query<{ tablename: string; rowsecurity: boolean }>(
        `SELECT tablename, rowsecurity
         FROM pg_tables
         WHERE schemaname = 'public'
         ORDER BY tablename ASC`
      );
      result.postgres.connected = true;
      for (const row of tblRes.rows) {
        let count: number | null = null;
        try {
          const safeName = row.tablename.replace(/"/g, '""');
          const cRes = await pool.query<{ c: string }>(
            `SELECT COUNT(*)::text AS c FROM "public"."${safeName}"`
          );
          count = Number(cRes.rows[0]?.c ?? 0);
        } catch {
          count = null;
        }
        result.postgres.tables.push({
          name: row.tablename,
          rls_enabled: Boolean(row.rowsecurity),
          row_count: count,
        });
      }
    } catch (err) {
      result.postgres.error = err instanceof Error ? err.message : 'PostgreSQL connection failed.';
    }
  }

  if (result.storage.configured) {
    try {
      const admin = getSupabaseAdminClient();
      const { data: buckets, error } = await admin.storage.listBuckets();
      if (error) {
        result.storage.error = error.message;
      } else {
        result.storage.connected = true;
        for (const b of buckets || []) {
          let fileCount: number | null = null;
          try {
            const { data: items, error: listErr } = await admin.storage.from(b.name).list('', {
              limit: 100,
            });
            if (!listErr && Array.isArray(items)) {
              fileCount = items.length;
            }
          } catch {
            fileCount = null;
          }
          result.storage.buckets.push({
            name: b.name,
            public: Boolean(b.public),
            file_count: fileCount,
          });
        }
      }
    } catch (err) {
      result.storage.error = err instanceof Error ? err.message : 'Storage check failed.';
    }
  }

  if (result.auth.configured) {
    try {
      const admin = getSupabaseAdminClient();
      const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
      if (error) {
        result.auth.error = error.message;
      } else {
        result.auth.connected = true;
        result.auth.users_count =
          typeof (data as { total?: number }).total === 'number'
            ? (data as { total: number }).total
            : Array.isArray(data?.users)
              ? data.users.length
              : 0;
      }
    } catch (err) {
      result.auth.error = err instanceof Error ? err.message : 'Auth check failed.';
    }
  }

  return result;
}
