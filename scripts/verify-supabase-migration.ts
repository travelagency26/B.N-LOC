import 'dotenv/config';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';
import { buildPgPoolConfig, hasRealDatabaseUrl } from '../server/pg';

const TABLES = [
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

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

async function main() {
  if (!hasRealDatabaseUrl()) {
    console.error(
      'Aborted: DATABASE_URL is missing or still contains [YOUR-DATABASE-PASSWORD].\n' +
        'Set DATABASE_URL in .env and re-run: npm run db:verify:supabase'
    );
    process.exitCode = 1;
    return;
  }

  const sqlitePath = path.resolve(process.cwd(), 'data', 'bnloc.db');
  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`SQLite database not found at ${sqlitePath}`);
  }

  const sqlite = new Database(sqlitePath, { readonly: true });
  const pg = new Client(buildPgPoolConfig());
  await pg.connect();

  let failures = 0;
  const fail = (msg: string) => {
    failures++;
    console.error(`  [FAIL] ${msg}`);
  };
  const ok = (msg: string) => {
    console.log(`  [OK]   ${msg}`);
  };

  try {
    console.log('=== BN.LOC SQLite vs Supabase PostgreSQL Verification ===\n');

    // 1. Row counts & exact primary key parity
    console.log('1. Row counts & ID parity:');
    for (const table of TABLES) {
      const pkCol = table === 'website_settings' ? 'key' : 'id';
      const sqliteIds = (
        sqlite
          .prepare(`SELECT ${quoteIdent(pkCol)} AS pk FROM ${quoteIdent(table)} ORDER BY ${quoteIdent(pkCol)} ASC`)
          .all() as Array<{ pk: string | number }>
      ).map((r) => String(r.pk));

      const pgIdsRes = await pg.query<{ pk: string }>(
        `SELECT ${quoteIdent(pkCol)}::text AS pk FROM ${quoteIdent(table)} ORDER BY ${quoteIdent(pkCol)} ASC`
      );
      const pgIds = pgIdsRes.rows.map((r) => r.pk);

      const sameCount = sqliteIds.length === pgIds.length;
      const sameIds = sameCount && sqliteIds.every((id, idx) => id === pgIds[idx]);
      if (sameIds) {
        ok(`${table}: ${pgIds.length} rows, exact PK parity`);
      } else {
        fail(`${table}: SQLite=${sqliteIds.length} vs PG=${pgIds.length} (ID mismatch)`);
      }
    }

    // 2. Vehicle pricing, transmission, quantity, and image parity
    console.log('\n2. Vehicles & transmissions parity:');
    const sqVehicles = sqlite
      .prepare('SELECT id, slug, daily_price, transmission, total_quantity, active, images_json FROM vehicles ORDER BY id ASC')
      .all() as Array<Record<string, unknown>>;
    const pgVehiclesRes = await pg.query(
      'SELECT id, slug, daily_price, transmission, total_quantity, active, images_json FROM vehicles ORDER BY id ASC'
    );
    const pgVehById = new Map(pgVehiclesRes.rows.map((r) => [Number(r.id), r]));
    for (const sv of sqVehicles) {
      const pv = pgVehById.get(Number(sv.id));
      if (!pv) {
        fail(`vehicle id=${sv.id} missing in PostgreSQL`);
        continue;
      }
      const match =
        String(sv.slug) === String(pv.slug) &&
        Number(sv.daily_price) === Number(pv.daily_price) &&
        String(sv.transmission) === String(pv.transmission) &&
        Number(sv.total_quantity) === Number(pv.total_quantity) &&
        Number(sv.active) === Number(pv.active) &&
        String(sv.images_json) === String(pv.images_json);
      if (match) ok(`vehicle #${sv.id} (${sv.slug}): price=${sv.daily_price}, qty=${sv.total_quantity}`);
      else fail(`vehicle #${sv.id} (${sv.slug}): field mismatch`);
    }

    // 3. Reservations totals & FK links
    console.log('\n3. Reservations parity:');
    const sqRes = sqlite
      .prepare('SELECT id, reference, vehicle_id, customer_id, insurance_option_id, transmission, total_price, status FROM reservations ORDER BY id ASC')
      .all() as Array<Record<string, unknown>>;
    const pgResRes = await pg.query(
      'SELECT id, reference, vehicle_id, customer_id, insurance_option_id, transmission, total_price, status FROM reservations ORDER BY id ASC'
    );
    const pgResById = new Map(pgResRes.rows.map((r) => [Number(r.id), r]));
    for (const sr of sqRes) {
      const pr = pgResById.get(Number(sr.id));
      if (!pr) {
        fail(`reservation id=${sr.id} missing in PostgreSQL`);
        continue;
      }
      const match =
        String(sr.reference) === String(pr.reference) &&
        Number(sr.total_price) === Number(pr.total_price) &&
        String(sr.status) === String(pr.status) &&
        String(sr.transmission) === String(pr.transmission) &&
        String(sr.vehicle_id ?? '') === String(pr.vehicle_id ?? '') &&
        String(sr.customer_id ?? '') === String(pr.customer_id ?? '');
      if (match) ok(`reservation #${sr.id} (${sr.reference}): total=${sr.total_price}, status=${sr.status}`);
      else fail(`reservation #${sr.id} (${sr.reference}): field mismatch`);
    }

    // 4. Verify RLS is enabled on all 14 tables
    console.log('\n4. Row Level Security (RLS):');
    const rlsRes = await pg.query<{ tablename: string; rowsecurity: boolean }>(
      `SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename = ANY($1::text[])`,
      [TABLES as unknown as string[]]
    );
    const rlsByTable = new Map(rlsRes.rows.map((r) => [r.tablename, r.rowsecurity]));
    for (const t of TABLES) {
      if (rlsByTable.get(t) === true) ok(`RLS enabled on ${t}`);
      else fail(`RLS NOT enabled on ${t}`);
    }

    // 5. Verify sequences are ahead of MAX(id)
    console.log('\n5. Identity sequence alignment:');
    for (const t of TABLES) {
      if (t === 'website_settings') continue;
      const maxRes = await pg.query<{ m: number }>(`SELECT COALESCE(MAX(id), 0)::int AS m FROM ${quoteIdent(t)}`);
      const seqNameRes = await pg.query<{ seq: string | null }>(
        `SELECT pg_get_serial_sequence($1, 'id') AS seq`,
        [t]
      );
      const seqName = seqNameRes.rows[0]?.seq;
      if (!seqName) {
        fail(`Missing sequence for ${t}.id`);
        continue;
      }
      const seqValRes = await pg.query<{ last_value: string }>(
        `SELECT last_value::text FROM ${seqName}`
      );
      const lastVal = Number(seqValRes.rows[0]?.last_value ?? 0);
      const maxId = maxRes.rows[0]?.m ?? 0;
      if (lastVal >= maxId) ok(`${t}.id sequence=${lastVal} >= max_id=${maxId}`);
      else fail(`${t}.id sequence=${lastVal} < max_id=${maxId}`);
    }

    console.log(`\n=== Summary: ${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} FAILURE(S)`} ===`);
    if (failures > 0) process.exitCode = 1;
  } finally {
    await pg.end();
    sqlite.close();
  }
}

main().catch((err) => {
  console.error('Verification failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
