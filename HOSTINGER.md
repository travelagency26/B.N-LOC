# BN.LOC — Hostinger Node.js Web App Deployment Guide

> **Security Notice**: Rotate any `SUPABASE_SECRET_KEY` that was shared in chat or tickets via **Supabase Dashboard → Project Settings → API Keys**. Never commit `.env` files, secret keys, or database passwords to GitHub.

## 1. Hostinger Build & Start Settings (GitHub Deployment)

In **Hostinger hPanel → Websites → Your Node.js Web App → Deployments / Settings**:

- **Framework preset**: Express / Node.js (Other)
- **Node.js version**: `20` or `22` LTS
- **Build command**: `npm run build`
  - Builds Vite frontend into `dist/` (including all 48 vehicle photos and hero wallpaper from `public/assets/`)
  - Bundles Express backend into `api/index.mjs` (native packages kept external)
- **Start command**: `npm start`
  - Runs `NODE_ENV=production node api/index.mjs` on Hostinger's assigned `PORT`
- **Entry file** (if asked): `api/index.mjs`

## 2. Environment Variables in Hostinger

Add these in **Hostinger hPanel → Node.js Web App → Environment Variables**:

### Server-Only Secrets (NEVER prefix with `VITE_`)
| Variable | Required | Purpose |
| --- | --- | --- |
| `NODE_ENV` | Yes | Set to `production` |
| `SESSION_SECRET` | Yes | Strong random string (32+ chars) for signing admin session cookies/tokens |
| `APP_URL` | Recommended | Your production domain (e.g. `https://www.bnloc.com`) for canonical URLs & sitemap |
| `SUPABASE_URL` | For Supabase | `https://<project-ref>.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | For Supabase | Your Supabase publishable key (`sb_publishable_...`) |
| `SUPABASE_SECRET_KEY` | For Supabase (server-only) | Your **rotated** Supabase secret key (`sb_secret_...`) |
| `DATABASE_URL` | For Postgres migration & Phase 2 | `postgresql://postgres:<PASSWORD>@db.<ref>.supabase.co:5432/postgres` (or Pooler URI) |
| `DB_CLIENT` | Yes | Keep `sqlite` until migration + parity verification pass and Postgres cutover is complete |
| `DATA_DIR` | Optional (SQLite persistence) | Persistent folder path outside redeploy directory if staying on SQLite |
| `UPLOADS_DIR` | Optional | Persistent folder path for uploaded vehicle photos & customer documents |
| `BREVO_API_KEY` | Optional | Brevo transactional email key |
| `BREVO_SENDER_EMAIL` | Optional | Sender email for reservation notifications |
| `BREVO_SENDER_NAME` | Optional | Sender name for reservation notifications |
| `ADMIN_NOTIFICATION_EMAIL` | Optional | Admin email receiving new booking alerts |
| `WHATSAPP_API_URL` | Optional | WhatsApp Cloud API endpoint |
| `WHATSAPP_ACCESS_TOKEN` | Optional | WhatsApp Cloud API access token |
| `GOOGLE_SITE_VERIFICATION` | Optional | Google Search Console verification token (SSR) |
| `GA4_MEASUREMENT_ID` | Optional | Google Analytics 4 measurement ID (SSR) |

### Public Browser Variables (Safe to expose — baked in at build time)
| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Optional | Only if enabling browser-side RLS queries via `src/lib/supabase.ts` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Optional | Only the public publishable key (`sb_publishable_...`), never a secret key |
| `VITE_GOOGLE_SITE_VERIFICATION` | Optional | Client-side GSC meta tag |
| `VITE_GA4_MEASUREMENT_ID` | Optional | Client-side GA4 tag |

> Because `VITE_*` variables are embedded during `npm run build`, trigger a **redeploy/rebuild** on Hostinger whenever you change any `VITE_*` variable.

## 3. Post-Deployment Verification

After Hostinger finishes building and starting the app, verify:
1. `GET /api/health` → returns `200` with `ok: true`, `active_vehicles: 8`, and boolean config flags (no secrets).
2. `GET /api/public/vehicles` → returns all 8 active vehicles with prices, transmissions, and image paths.
3. Visit `/` → hero wallpaper and public fleet load cleanly.
4. Visit `/admin` → sign in with your existing admin account and confirm dashboard, vehicles, and reservations load.
5. Check Hostinger Node.js logs for any `[ENV ERROR]` or `[ENV WARN]` messages.

## 4. Supabase Migration Steps (When Approved)

Before switching away from SQLite:
1. Set `DATABASE_URL` with your real database password (locally or in server env).
2. Dry run (offline, read-only): `npx tsx scripts/migrate-sqlite-to-supabase.ts --dry-run`
3. Migrate SQLite → Supabase PostgreSQL: `npm run db:migrate:supabase`
4. Verify full parity & RLS: `npm run db:verify:supabase`
5. Only after verification passes, approve the Phase 2 async PostgreSQL runtime switchover.
