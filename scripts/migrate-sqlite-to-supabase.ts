import 'dotenv/config';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';
import { buildPgPoolConfig, hasRealDatabaseUrl } from '../server/pg';

const isDryRun = process.argv.includes('--dry-run');

// Ordered strictly for foreign-key safety
const TABLES_IN_ORDER = [
  'website_settings',
  'admin_users',
  'vehicles',
  'vehicle_transmissions',
  'customers',
  'insurance_options',
  'additional_services',
  'hotels_riads',
  'reservations',
  'payments',
  'maintenance_schedules',
  'vehicle_availability',
  'notification_logs',
  'contact_messages',
] as const;

const IDENTITY_TABLES = [
  'admin_users',
  'vehicles',
  'vehicle_transmissions',
  'customers',
  'insurance_options',
  'additional_services',
  'hotels_riads',
  'reservations',
  'payments',
  'maintenance_schedules',
  'vehicle_availability',
  'notification_logs',
  'contact_messages',
] as const;

const CONFLICT_KEY_BY_TABLE: Record<string, string> = {
  website_settings: 'key',
};

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

async function main() {
  const sqlitePath = path.resolve(process.cwd(), 'data', 'bnloc.db');
  const schemaPath = path.resolve(process.cwd(), 'supabase', 'schema.sql');

  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`SQLite database not found at ${sqlitePath}`);
  }
  if (!fs.existsSync(schemaPath)) {
    throw new Error(`PostgreSQL schema not found at ${schemaPath}`);
  }

  // Strictly read-only: never modifies or removes data/bnloc.db
  const sqlite = new Database(sqlitePath, { readonly: true });
  const schemaSql = fs.readFileSync(schemaPath, 'utf-8');

  try {
    console.log('=== BN.LOC SQLite -> Supabase PostgreSQL Migration ===');
    console.log(`Mode: ${isDryRun ? 'DRY RUN (no remote changes)' : 'LIVE MIGRATION'}`);

    const summary: Array<{ table: string; rows: number; columns: string[]; maxId: number | string }> = [];

    for (const table of TABLES_IN_ORDER) {
      const colRows = sqlite.prepare(`PRAGMA table_info(${quoteIdent(table)})`).all() as Array<{
        name: string;
      }>;
      const columns = colRows.map((c) => c.name);
      const countRow = sqlite.prepare(`SELECT COUNT(*) AS n FROM ${quoteIdent(table)}`).get() as {
        n: number;
      };
      const hasId = columns.includes('id');
      const maxId = hasId
        ? (
            sqlite
              .prepare(`SELECT COALESCE(MAX(id), 0) AS m FROM ${quoteIdent(table)}`)
              .get() as { m: number }
          ).m
        : 'N/A';

      summary.push({ table, rows: countRow.n, columns, maxId });
      console.log(`  [SQLite] ${table}: ${countRow.n} rows (max_id=${maxId}, cols=${columns.length})`);
    }

    const totalRows = summary.reduce((s, r) => s + r.rows, 0);
    console.log(`Total rows ready for migration: ${totalRows} across ${TABLES_IN_ORDER.length} tables.`);

    if (isDryRun) {
      // Validate FK integrity in SQLite source before any real migration
      const fkViolations = sqlite.pragma('foreign_key_check') as unknown[];
      const integrity = sqlite.pragma('integrity_check') as Array<{ integrity_check: string }>;
      console.log(`SQLite integrity_check: ${integrity[0]?.integrity_check}`);
      console.log(`SQLite foreign_key_check violations: ${fkViolations.length}`);
      if (fkViolations.length > 0 || integrity[0]?.integrity_check !== 'ok') {
        process.exitCode = 1;
        return;
      }
      console.log('Dry run passed. Provide DATABASE_URL in .env to run the live migration.');
      return;
    }

    if (!hasRealDatabaseUrl()) {
      console.error(
        '\nAborted: DATABASE_URL is missing or still contains [YOUR-DATABASE-PASSWORD].\n' +
          'Set DATABASE_URL in your server environment (.env) and re-run:\n' +
          '  npm run db:migrate:supabase\n'
      );
      process.exitCode = 1;
      return;
    }

    const client = new Client(buildPgPoolConfig());
    await client.connect();
    try {
      // Apply schema (contains its own BEGIN/COMMIT)
      console.log('\nApplying supabase/schema.sql...');
      await client.query(schemaSql);
      console.log('Schema & RLS policies applied.');

      await client.query('BEGIN');

      for (const meta of summary) {
        const rows = sqlite.prepare(`SELECT * FROM ${quoteIdent(meta.table)}`).all() as Record<
          string,
          unknown
        >[];
        if (rows.length === 0) {
          console.log(`  [PG] ${meta.table}: 0 rows (skipped)`);
          continue;
        }

        const colList = meta.columns.map(quoteIdent).join(', ');
        const placeholders = meta.columns.map((_, i) => `$${i + 1}`).join(', ');
        const conflictCol = CONFLICT_KEY_BY_TABLE[meta.table] || 'id';
        const insertSql =
          `INSERT INTO ${quoteIdent(meta.table)} (${colList}) ` +
          `VALUES (${placeholders}) ` +
          `ON CONFLICT (${quoteIdent(conflictCol)}) DO NOTHING`;

        let inserted = 0;
        for (const row of rows) {
          const values = meta.columns.map((c) => (row[c] === undefined ? null : row[c]));
          const res = await client.query(insertSql, values);
          inserted += res.rowCount ?? 0;
        }
        console.log(`  [PG] ${meta.table}: ${inserted}/${rows.length} newly inserted (preserved existing conflicts)`);
      }

      // Reset every IDENTITY sequence so future inserts never collide with preserved IDs
      console.log('\nSynchronizing PostgreSQL identity sequences...');
      for (const table of IDENTITY_TABLES) {
        const seqRes = await client.query<{ seq: string | null }>(
          `SELECT pg_get_serial_sequence($1, 'id') AS seq`,
          [table]
        );
        const seqName = seqRes.rows[0]?.seq;
        if (!seqName) continue;
        const maxRes = await client.query<{ max_id: number; has_rows: boolean }>(
          `SELECT COALESCE(MAX(id), 1)::int AS max_id, (COUNT(*) > 0) AS has_rows FROM ${quoteIdent(table)}`
        );
        const maxId = maxRes.rows[0]?.max_id ?? 1;
        const isCalled = Boolean(maxRes.rows[0]?.has_rows);
        await client.query(`SELECT setval($1::regclass, $2::bigint, $3::boolean)`, [
          seqName,
          maxId,
          isCalled,
        ]);
        console.log(`  [SEQ] ${table}.id -> ${maxId} (is_called=${isCalled})`);
      }

      await client.query('COMMIT');
      console.log('\nMigration completed cleanly. Run `npm run db:verify:supabase` to verify parity.');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      await client.end();
    }
  } finally {
    sqlite.close();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
