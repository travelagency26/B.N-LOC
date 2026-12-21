import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

let cachedPool: Pool | null = null;

export function hasRealDatabaseUrl(rawUrl = process.env.DATABASE_URL): boolean {
  const url = (rawUrl || '').trim();
  if (!url) return false;
  if (!/^postgres(ql)?:\/\//i.test(url)) return false;
  if (url.includes('[YOUR-DATABASE-PASSWORD]') || url.includes('YOUR-DATABASE-PASSWORD')) {
    return false;
  }
  return true;
}

export function normalizeDbClient(raw = process.env.DB_CLIENT): {
  raw: string;
  normalized: 'sqlite' | 'postgres' | null;
} {
  const value = (raw || 'sqlite').trim().toLowerCase();
  if (!value || value === 'sqlite') {
    return { raw: value, normalized: 'sqlite' };
  }
  if (value === 'postgres' || value === 'pg' || value === 'postgresql') {
    return { raw: value, normalized: 'postgres' };
  }
  return { raw: value, normalized: null };
}

export function getSupabaseConfigStatus() {
  const { raw, normalized } = normalizeDbClient();
  return {
    supabase_url_configured: Boolean(process.env.SUPABASE_URL?.trim()),
    supabase_publishable_key_configured: Boolean(process.env.SUPABASE_PUBLISHABLE_KEY?.trim()),
    supabase_secret_key_configured: Boolean(process.env.SUPABASE_SECRET_KEY?.trim()),
    postgres_url_configured: hasRealDatabaseUrl(),
    db_client: normalized ?? raw,
  };
}

export function buildPgPoolConfig(connectionString?: string) {
  const url = (connectionString || process.env.DATABASE_URL || '').trim();
  const isLocalHost = /@(localhost|127\.0\.0\.1)(:|\/)/i.test(url);
  const caCert = process.env.DATABASE_CA_CERT?.trim();
  const ssl =
    process.env.DATABASE_SSL === 'disable' || isLocalHost
      ? false
      : caCert
        ? { rejectUnauthorized: true, ca: caCert }
        : { rejectUnauthorized: false };

  return {
    connectionString: url,
    ssl,
    max: process.env.VERCEL ? 1 : 10,
    idleTimeoutMillis: process.env.VERCEL ? 5000 : 30000,
    connectionTimeoutMillis: 10000,
  };
}

export function getPgPool(): Pool {
  if (!hasRealDatabaseUrl()) {
    throw new Error(
      'DATABASE_URL is missing or still contains the [YOUR-DATABASE-PASSWORD] placeholder.'
    );
  }
  if (!cachedPool) {
    cachedPool = new Pool(buildPgPoolConfig());
  }
  return cachedPool;
}

export async function closePgPool(): Promise<void> {
  if (cachedPool) {
    await cachedPool.end();
    cachedPool = null;
  }
}

/**
 * Converts SQLite-style `?` placeholders into PostgreSQL `$1, $2, ...` placeholders
 * while leaving single-quoted string literals untouched.
 */
export function sqlToPgParams(sql: string): string {
  let out = '';
  let idx = 1;
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "'";
        i++;
      } else {
        inSingleQuote = !inSingleQuote;
      }
    } else if (ch === '?' && !inSingleQuote) {
      out += `$${idx++}`;
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * Adapts common SQLite expressions for PostgreSQL compatibility.
 */
export function adaptSqliteQueryToPg(sql: string): string {
  return sqlToPgParams(
    sql
      .replace(/datetime\s*\(\s*'now'\s*\)/gi, "to_char((NOW() AT TIME ZONE 'UTC'), 'YYYY-MM-DD HH24:MI:SS')")
      .replace(/strftime\s*\(\s*'%Y-%m'\s*,\s*([a-zA-Z0-9_.]+)\s*\)/gi, 'SUBSTRING($1 FROM 1 FOR 7)')
      .replace(/json_array\s*\(\s*([^)]+)\s*\)/gi, 'json_build_array($1)::text')
  );
}

export async function pgQuery<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = []
): Promise<QueryResult<T>> {
  const pool = getPgPool();
  return pool.query<T>(adaptSqliteQueryToPg(sql), params);
}

export async function withPgTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const pool = getPgPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function checkPgHealth(): Promise<{ ok: boolean; active_vehicles?: number; error?: string }> {
  if (!hasRealDatabaseUrl()) {
    return { ok: false, error: 'DATABASE_URL not configured.' };
  }
  try {
    const res = await pgQuery<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM vehicles WHERE active = 1'
    );
    return { ok: true, active_vehicles: Number(res.rows[0]?.count ?? 0) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Connection failed.' };
  }
}
