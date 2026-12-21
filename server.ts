import 'dotenv/config';
import express from 'express';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  db,
  initDatabase,
  getWebsiteSettings,
  getVehicleTransmissionsMap,
  upsertVehicleTransmissions,
  recomputeVehicleSummaryFromTransmissions,
  hydrateVehicle,
  toPublicVehicle,
  getDbVehicleInventory,
  checkDbVehicleAvailability,
  syncVehicleAvailabilityAndStatus,
  normalizeVehicleDisplayOrders,
  reorderVehiclesByIds,
  moveVehicleToPosition,
  getHotelsRiads,
  addHotelRiad,
  updateHotelRiad,
  deleteHotelRiad,
} from './server/db';
import {
  hashPassword,
  verifyPassword,
  signSessionToken,
  setAdminSessionCookie,
  clearAdminSessionCookie,
  extractAdminFromRequest,
  requireAdmin,
  type AuthenticatedAdminRequest,
} from './server/auth';
import {
  dispatchNewReservationNotifications,
  dispatchReservationStatusNotification,
  getIntegrationHealth,
} from './server/notifications';
import {
  calculateRentalDays,
  calculatePriceBreakdown,
  calculateLocationFees,
  generateReservationReference,
  isValidEmail,
  isValidPhone,
  isValidTime24,
} from './src/lib/rentalLogic';
import type {
  Reservation,
  ReservationStatus,
  PaymentStatus,
  TransmissionType,
  VehicleStatus,
} from './src/types/rental';
import {
  buildRobotsTxt,
  buildSitemapXml,
  renderSeoHtml,
  resolveRequestOrigin,
  shouldHandleSeoHtmlRequest,
} from './server/seo';
import { getCanonicalRedirectTarget } from './src/seo/seoConfig';
import { validateServerEnv, logEnvValidationReport } from './server/env';
import { getPublicSupabaseConfig, inspectSupabaseLiveStatus } from './server/supabase';

const envReport = validateServerEnv();
logEnvValidationReport(envReport);
initDatabase();

const isVercelRuntime = Boolean(process.env.VERCEL);
const UPLOADS_ROOT = process.env.UPLOADS_DIR?.trim()
  ? path.resolve(process.env.UPLOADS_DIR.trim())
  : isVercelRuntime
    ? path.join(os.tmpdir(), 'bnloc-uploads')
    : path.resolve(process.cwd(), 'uploads');
const VEHICLE_UPLOADS_DIR = path.join(UPLOADS_ROOT, 'vehicles');
const DOCUMENT_UPLOADS_DIR = path.join(UPLOADS_ROOT, 'documents');
fs.mkdirSync(VEHICLE_UPLOADS_DIR, { recursive: true });
fs.mkdirSync(DOCUMENT_UPLOADS_DIR, { recursive: true });

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_DOC_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

function safeExtFromMime(mime: string): string {
  switch (mime) {
    case 'image/jpeg':
      return '.jpg';
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    case 'application/pdf':
      return '.pdf';
    default:
      return '.bin';
  }
}

const vehiclePhotoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, VEHICLE_UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const rand = crypto.randomBytes(12).toString('hex');
      cb(null, `veh_${Date.now()}_${rand}${safeExtFromMime(file.mimetype)}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 8 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIME.has(file.mimetype)) cb(null, true);
    else cb(new Error('Format image non pris en charge (JPG, PNG, WEBP uniquement).'));
  },
});

const customerDocUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, DOCUMENT_UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const rand = crypto.randomBytes(12).toString('hex');
      cb(null, `doc_${Date.now()}_${rand}${safeExtFromMime(file.mimetype)}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_DOC_MIME.has(file.mimetype)) cb(null, true);
    else cb(new Error('Format document non pris en charge (JPG, PNG, WEBP, PDF).'));
  },
});

const STATUS_LABELS_FR: Record<ReservationStatus, string> = {
  pending: 'En attente',
  confirmed: 'Confirmée',
  ongoing: 'Location en cours',
  completed: 'Terminée',
  cancelled: 'Annulée',
};

function parseTransmissionParam(raw: unknown): TransmissionType | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (trimmed === 'Manuelle' || trimmed === 'Automatique') return trimmed;
  return undefined;
}

function hydrateReservation(row: Record<string, unknown>): Reservation {
  let extras = [];
  try {
    extras = JSON.parse(String(row.extras_json || '[]'));
  } catch {
    extras = [];
  }
  let vehicleImage = '';
  try {
    const imgs = JSON.parse(String(row.vehicle_images_json || '[]'));
    if (Array.isArray(imgs) && imgs.length > 0) vehicleImage = String(imgs[0]);
  } catch {
    vehicleImage = '';
  }

  const rawTrans = row.transmission ? String(row.transmission).trim() : '';
  const fallbackTrans = row.vehicle_default_transmission
    ? String(row.vehicle_default_transmission).trim()
    : '';
  const effectiveTrans = (parseTransmissionParam(rawTrans) ||
    parseTransmissionParam(fallbackTrans) ||
    '') as TransmissionType | '';

  return {
    id: Number(row.id),
    reference: String(row.reference),
    vehicle_id:
      row.vehicle_id !== null && row.vehicle_id !== undefined ? Number(row.vehicle_id) : null,
    transmission: effectiveTrans,
    customer_id: Number(row.customer_id),
    pickup_date: String(row.pickup_date),
    return_date: String(row.return_date),
    pickup_time: row.pickup_time ? String(row.pickup_time) : '10:00',
    return_time: row.return_time ? String(row.return_time) : '10:00',
    pickup_location: String(row.pickup_location),
    return_location: String(row.return_location),
    flight_number: row.flight_number ? String(row.flight_number) : '',
    pickup_fee: Number(row.pickup_fee || 0),
    return_fee: Number(row.return_fee || 0),
    delivery_fee: Number(row.delivery_fee || 0),
    days_count: Number(row.days_count),
    daily_rate: Number(row.daily_rate),
    base_price: Number(row.base_price),
    discount_percent: Number(row.discount_percent || 0),
    discount_amount: Number(row.discount_amount || 0),
    insurance_option_id:
      row.insurance_option_id !== null && row.insurance_option_id !== undefined
        ? Number(row.insurance_option_id)
        : null,
    insurance_name: String(row.insurance_name || ''),
    insurance_price: Number(row.insurance_price || 0),
    insurance_original_price: Number(row.insurance_original_price || row.insurance_price || 0),
    insurance_discount_percent: Number(row.insurance_discount_percent || 0),
    insurance_discount_amount: Number(row.insurance_discount_amount || 0),
    extras,
    extras_price: Number(row.extras_price || 0),
    total_price: Number(row.total_price),
    status: String(row.status) as ReservationStatus,
    payment_status: String(row.payment_status) as PaymentStatus,
    amount_paid: row.amount_paid !== undefined ? Number(row.amount_paid) : undefined,
    notes: String(row.notes || ''),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    vehicle_name: row.vehicle_name ? String(row.vehicle_name) : undefined,
    vehicle_brand: row.vehicle_brand ? String(row.vehicle_brand) : undefined,
    vehicle_image: vehicleImage || undefined,
    vehicle_plate: row.vehicle_plate ? String(row.vehicle_plate) : undefined,
    customer_name: row.customer_name ? String(row.customer_name) : undefined,
    customer_email: row.customer_email ? String(row.customer_email) : undefined,
    customer_phone: row.customer_phone ? String(row.customer_phone) : undefined,
    customer_country: row.customer_country ? String(row.customer_country) : undefined,
  };
}

function getReservationFullById(id: number): Reservation | null {
  const row = db
    .prepare(
      `SELECT r.*,
              COALESCE(v.name, NULLIF(r.archived_vehicle_name, ''), 'Véhicule archivé') AS vehicle_name,
              COALESCE(v.brand, NULLIF(r.archived_vehicle_brand, ''), '') AS vehicle_brand,
              COALESCE(v.images_json, CASE WHEN r.archived_vehicle_image != '' THEN json_array(r.archived_vehicle_image) ELSE '[]' END) AS vehicle_images_json,
              COALESCE(v.license_plate, '') AS vehicle_plate,
              COALESCE(v.transmission, NULLIF(r.transmission, ''), '') AS vehicle_default_transmission,
              c.full_name AS customer_name, c.email AS customer_email, c.phone AS customer_phone, c.country AS customer_country,
              COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.reservation_id = r.id AND p.status = 'completed'), 0) AS amount_paid
       FROM reservations r
       LEFT JOIN vehicles v ON v.id = r.vehicle_id
       JOIN customers c ON c.id = r.customer_id
       WHERE r.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  const reservation = hydrateReservation(row);
  reservation.payments = db
    .prepare('SELECT * FROM payments WHERE reservation_id = ? ORDER BY paid_at DESC')
    .all(id) as Reservation['payments'];
  reservation.notifications = db
    .prepare('SELECT * FROM notification_logs WHERE reservation_id = ? ORDER BY created_at DESC')
    .all(id) as Reservation['notifications'];
  return reservation;
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') +
    '-' +
    crypto.randomBytes(2).toString('hex')
  );
}

const app = express();
app.set('trust proxy', 1);
app.use(compression());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// Serve static assets and uploads with caching headers
app.use('/assets', express.static(path.resolve(process.cwd(), 'public/assets'), { maxAge: '7d' }));
app.use('/assets', express.static(path.resolve(process.cwd(), 'dist/assets'), { maxAge: '7d' }));
app.use('/trust-badges', express.static(path.resolve(process.cwd(), 'public/trust-badges')));
app.use('/uploads/vehicles', express.static(VEHICLE_UPLOADS_DIR, { maxAge: '7d' }));

app.get('/api/health', (_req, res) => {
  try {
    const row = db.prepare('SELECT COUNT(*) AS count FROM vehicles WHERE active = 1').get() as
      | { count: number }
      | undefined;
    const report = validateServerEnv();
    res.json({
      ok: true,
      database: 'sqlite',
      active_vehicles: row?.count ?? 0,
      runtime: isVercelRuntime ? 'vercel-serverless' : 'node',
      env_ok: report.ok,
      env_warnings_count: report.warnings.length,
      supabase_configured:
        report.flags.supabase_url_configured &&
        report.flags.supabase_publishable_key_configured,
      supabase_secret_configured: report.flags.supabase_secret_key_configured,
      postgres_configured: report.flags.postgres_configured,
      session_secret_configured: report.flags.session_secret_configured,
    });
  } catch (err) {
    console.error('Health check failed:', err);
    res.status(500).json({ ok: false, error: 'Database unavailable.' });
  }
});

// Public-only Supabase config (never exposes SUPABASE_SECRET_KEY or DATABASE_URL)
app.get('/api/public/supabase-config', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(getPublicSupabaseConfig());
});

// Admin-only read-only Supabase live diagnostic (Postgres tables, RLS, Storage, Auth)
app.get('/api/admin/supabase/status', requireAdmin, async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const status = await inspectSupabaseLiveStatus();
    const env = validateServerEnv();
    res.json({
      active_runtime_database: 'sqlite',
      env: {
        ok: env.ok,
        errors: env.errors,
        warnings: env.warnings,
        flags: env.flags,
      },
      ...status,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to inspect Supabase status.',
    });
  }
});

// ==================== PUBLIC API ====================

function enrichVehicleWithInventory(
  row: Record<string, unknown>,
  transMap: Map<number, ReturnType<typeof getVehicleTransmissionsMap> extends Map<number, infer V> ? V : never>,
  pickupDate?: string,
  returnDate?: string,
  isPublic = false
) {
  const v = hydrateVehicle(row, transMap.get(Number(row.id)));
  const inv = getDbVehicleInventory(
    v.id,
    pickupDate || undefined,
    returnDate || undefined
  );
  v.transmissions = inv.transmissions;
  v.total_quantity = inv.total_quantity;
  v.reserved_quantity = inv.reserved_quantity;
  v.available_quantity = inv.available_quantity;
  v.is_available_for_dates = inv.available;
  v.conflict_reason = inv.reason;

  if (isPublic) {
    const enabled = inv.transmissions.filter((t) => t.enabled);
    const availableOpts = enabled.filter((t) => t.is_available_for_dates !== false);
    const displayPool = availableOpts.length > 0 ? availableOpts : enabled;
    if (displayPool.length > 0) {
      v.daily_price = Math.min(...displayPool.map((t) => t.daily_price));
      v.transmission = displayPool[0].transmission;
    }
    return toPublicVehicle(v);
  }
  return v;
}

app.get('/api/public/bootstrap', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const pickupDate = typeof req.query.pickup_date === 'string' ? req.query.pickup_date : '';
  const returnDate = typeof req.query.return_date === 'string' ? req.query.return_date : '';

  const settings = getWebsiteSettings();
  const vehicleRows = db
    .prepare('SELECT * FROM vehicles WHERE active = 1 ORDER BY display_order ASC, id ASC')
    .all() as Record<string, unknown>[];

  const transMap = getVehicleTransmissionsMap(vehicleRows.map((r) => Number(r.id)));
  const vehicles = vehicleRows.map((row) =>
    enrichVehicleWithInventory(row, transMap, pickupDate || undefined, returnDate || undefined, true)
  );

  const insurance_options = db
    .prepare('SELECT * FROM insurance_options WHERE active = 1 ORDER BY sort_order ASC, id ASC')
    .all()
    .map((r: any) => ({ ...r, active: Boolean(r.active) }));

  const additional_services = db
    .prepare('SELECT * FROM additional_services WHERE active = 1 ORDER BY sort_order ASC, id ASC')
    .all()
    .map((r: any) => ({ ...r, active: Boolean(r.active) }));

  res.json({
    settings,
    vehicles,
    insurance_options,
    additional_services,
    hotels_riads: getHotelsRiads(),
  });
});

app.get('/api/public/vehicles', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const pickupDate = typeof req.query.pickup_date === 'string' ? req.query.pickup_date : '';
  const returnDate = typeof req.query.return_date === 'string' ? req.query.return_date : '';
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const transmission = typeof req.query.transmission === 'string' ? req.query.transmission : '';
  const fuel = typeof req.query.fuel === 'string' ? req.query.fuel : '';
  const minSeats = req.query.seats ? Number(req.query.seats) : 0;
  const maxPrice = req.query.max_price ? Number(req.query.max_price) : 0;
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';

  const rows = db
    .prepare('SELECT * FROM vehicles WHERE active = 1 ORDER BY display_order ASC, id ASC')
    .all() as Record<string, unknown>[];

  const transMap = getVehicleTransmissionsMap(rows.map((r) => Number(r.id)));
  let vehicles = rows.map((row) =>
    enrichVehicleWithInventory(row, transMap, pickupDate || undefined, returnDate || undefined, true)
  );

  if (category && category !== 'all') {
    vehicles = vehicles.filter((v) => v.category.toLowerCase() === category.toLowerCase());
  }
  if (transmission && transmission !== 'all') {
    vehicles = vehicles.filter((v) => {
      const enabledTrans = (v.transmissions || []).filter(
        (t) => t.enabled && t.is_available_for_dates !== false
      );
      if (enabledTrans.length > 0) {
        return enabledTrans.some(
          (t) => t.transmission.toLowerCase() === transmission.toLowerCase()
        );
      }
      return v.transmission.toLowerCase() === transmission.toLowerCase();
    });
  }
  if (fuel && fuel !== 'all') {
    vehicles = vehicles.filter((v) => v.fuel_type.toLowerCase() === fuel.toLowerCase());
  }
  if (minSeats > 0) {
    vehicles = vehicles.filter((v) => v.seats >= minSeats);
  }
  if (maxPrice > 0) {
    vehicles = vehicles.filter((v) => v.daily_price <= maxPrice);
  }
  if (statusFilter === 'available_only') {
    vehicles = vehicles.filter((v) => v.is_available_for_dates);
  } else if (statusFilter && statusFilter !== 'all') {
    vehicles = vehicles.filter((v) => v.status === statusFilter);
  }

  res.json({ vehicles });
});

app.get('/api/public/vehicles/:id/availability', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const vehicleId = Number(req.params.id);
  const pickupDate = String(req.query.pickup_date || '').trim();
  const returnDate = String(req.query.return_date || '').trim();
  const rawTransmission = typeof req.query.transmission === 'string' ? req.query.transmission.trim() : '';
  const requestedTrans = parseTransmissionParam(rawTransmission);

  if (rawTransmission && !requestedTrans) {
    res.status(400).json({ error: 'Type de transmission invalide.' });
    return;
  }

  const row = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId) as
    | Record<string, unknown>
    | undefined;
  if (!row || Number(row.active) === 0) {
    res.status(404).json({ error: 'Véhicule introuvable.' });
    return;
  }

  const transList = getVehicleTransmissionsMap([vehicleId]).get(vehicleId);
  const hydrated = hydrateVehicle(row, transList);
  const settings = getWebsiteSettings();
  const inv = getDbVehicleInventory(
    vehicleId,
    pickupDate || undefined,
    returnDate || undefined,
    undefined,
    requestedTrans
  );

  hydrated.transmissions = inv.transmissions;
  const publicVehicle = toPublicVehicle(hydrated);
  const publicTrans = publicVehicle.transmissions || [];

  const selectedOpt = requestedTrans
    ? publicTrans.find((t) => t.transmission === requestedTrans)
    : publicTrans.find((t) => t.is_available_for_dates !== false) || publicTrans[0];

  res.json({
    vehicle_id: vehicleId,
    transmission: selectedOpt?.transmission || hydrated.transmission,
    daily_price: selectedOpt?.daily_price ?? hydrated.daily_price,
    min_rental_days: settings.min_rental_days,
    available: inv.available,
    reason: inv.reason,
    booked_ranges: inv.booked_ranges,
    transmissions: publicTrans,
  });
});

app.post('/api/public/reservations', customerDocUpload.single('document'), async (req, res) => {
  try {
    const body = req.body || {};
    const vehicleId = Number(body.vehicle_id);
    const pickupDate = String(body.pickup_date || '').trim();
    const returnDate = String(body.return_date || '').trim();
    const pickupTime = String(body.pickup_time || '10:00').trim() || '10:00';
    const returnTime = String(body.return_time || '10:00').trim() || '10:00';
    const pickupLocation = String(body.pickup_location || '').trim();
    const returnLocation = String(body.return_location || pickupLocation).trim();
    const deliveryType = String(body.delivery_type || '').trim().toLowerCase();
    const flightNumber = String(body.flight_number || '').trim();
    const fullName = String(body.full_name || '').trim();
    const rawEmail = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const country = String(body.country || 'Maroc').trim();
    const driverLicense = String(body.driver_license_number || '').trim();
    const notes = String(body.notes || '').trim();
    const insuranceOptionId = body.insurance_option_id ? Number(body.insurance_option_id) : null;

    let extraIds: number[] = [];
    if (Array.isArray(body.extra_ids)) {
      extraIds = body.extra_ids.map(Number).filter((n: number) => Number.isFinite(n));
    } else if (typeof body.extra_ids === 'string' && body.extra_ids.trim()) {
      try {
        const parsed = JSON.parse(body.extra_ids);
        if (Array.isArray(parsed)) extraIds = parsed.map(Number).filter(Number.isFinite);
      } catch {
        extraIds = body.extra_ids
          .split(',')
          .map(Number)
          .filter(Number.isFinite);
      }
    }

    if (!vehicleId || !pickupDate || !returnDate || !pickupLocation) {
      res.status(400).json({ error: 'Veuillez renseigner le véhicule, les dates et le lieu de prise en charge.' });
      return;
    }
    if (!fullName || fullName.length < 2) {
      res.status(400).json({ error: 'Veuillez saisir votre nom complet.' });
      return;
    }
    if (rawEmail && !isValidEmail(rawEmail)) {
      res.status(400).json({ error: 'Adresse email invalide.' });
      return;
    }
    if (!isValidPhone(phone)) {
      res.status(400).json({ error: 'Numéro de téléphone invalide.' });
      return;
    }
    const email = rawEmail || `client-${phone.replace(/\D/g, '')}@bnloc.local`;

    if (!isValidTime24(pickupTime) || !isValidTime24(returnTime)) {
      res.status(400).json({ error: 'Format d’heure invalide (format 24h HH:MM requis).' });
      return;
    }

    const days = calculateRentalDays(pickupDate, returnDate, pickupTime, returnTime);
    if (days === null) {
      res.status(400).json({
        error: 'La date et l’heure de retour doivent être postérieures à la prise en charge.',
      });
      return;
    }

    const settings = getWebsiteSettings();
    if (days < settings.min_rental_days) {
      res.status(400).json({
        error: `La durée minimale de location est de ${settings.min_rental_days} jour(s).`,
      });
      return;
    }

    const rawTransmission = String(body.transmission || '').trim();
    const requestedTransmission = parseTransmissionParam(rawTransmission);
    if (rawTransmission && !requestedTransmission) {
      res.status(400).json({ error: 'Type de transmission invalide.' });
      return;
    }

    const uploadedDocFilename = req.file ? req.file.filename : null;

    // Atomic transaction for double-booking prevention and creation
    const txResult = db.transaction(() => {
      const vehicleRow = db
        .prepare('SELECT * FROM vehicles WHERE id = ?')
        .get(vehicleId) as Record<string, unknown> | undefined;
      if (!vehicleRow || Number(vehicleRow.active) === 0) {
        return { error: 'Véhicule introuvable.', status: 404 as const };
      }
      const transList = getVehicleTransmissionsMap([vehicleId]).get(vehicleId);
      const vehicle = hydrateVehicle(vehicleRow, transList);
      const inv = getDbVehicleInventory(vehicleId, pickupDate, returnDate);

      let targetTrans: TransmissionType;
      if (requestedTransmission) {
        targetTrans = requestedTransmission;
      } else {
        const firstAvail = inv.transmissions.find((t) => t.enabled && t.is_available_for_dates);
        const firstEnabled = inv.transmissions.find((t) => t.enabled);
        targetTrans = firstAvail?.transmission || firstEnabled?.transmission || vehicle.transmission;
      }

      const transOpt = inv.transmissions.find((t) => t.transmission === targetTrans);
      if (transOpt && !transOpt.enabled) {
        return {
          error: 'Cette transmission n’est pas disponible pour ce modèle.',
          code: 'TRANSMISSION_DISABLED',
          status: 400 as const,
        };
      }

      const conflict = checkDbVehicleAvailability(
        vehicleId,
        pickupDate,
        returnDate,
        undefined,
        targetTrans
      );
      if (!conflict.available) {
        return {
          error:
            conflict.reason === 'maintenance_overlap'
              ? 'Ce véhicule est en maintenance sur la période sélectionnée. Veuillez choisir d’autres dates ou un autre véhicule.'
              : 'Ce véhicule est déjà réservé sur tout ou partie de ces dates. Veuillez choisir d’autres dates ou un autre modèle.',
          code: 'DOUBLE_BOOKING_CONFLICT',
          status: 409 as const,
        };
      }

      const selectedDailyPrice = transOpt ? transOpt.daily_price : vehicle.daily_price;

      let insuranceRow:
        | { id: number; code: string; name_fr: string; daily_price: number }
        | undefined;
      if (insuranceOptionId) {
        insuranceRow = db
          .prepare('SELECT id, code, name_fr, daily_price FROM insurance_options WHERE id = ? AND active = 1')
          .get(insuranceOptionId) as any;
      }
      if (!insuranceRow) {
        insuranceRow = db
          .prepare('SELECT id, code, name_fr, daily_price FROM insurance_options WHERE active = 1 ORDER BY sort_order ASC LIMIT 1')
          .get() as any;
      }

      const selectedExtras: Array<{
        id: number;
        code: string;
        name: string;
        price: number;
        pricing_type: 'per_day' | 'flat';
      }> = [];
      if (extraIds.length > 0) {
        const placeholders = extraIds.map(() => '?').join(',');
        const svcRows = db
          .prepare(
            `SELECT id, code, name_fr, price, pricing_type FROM additional_services WHERE active = 1 AND id IN (${placeholders})`
          )
          .all(...extraIds) as Array<{
          id: number;
          code: string;
          name_fr: string;
          price: number;
          pricing_type: 'per_day' | 'flat';
        }>;
        for (const s of svcRows) {
          selectedExtras.push({
            id: s.id,
            code: s.code,
            name: s.name_fr,
            price: s.price,
            pricing_type: s.pricing_type,
          });
        }
      }

      // Compute pickup & return location fees server-side using shared BN.LOC pricing rules:
      // Delivery fees are calculated separately for pickup and return (total = pickupFee + returnFee).
      const locationPricing = calculateLocationFees(
        pickupLocation,
        returnLocation,
        settings.delivery_locations,
        {
          airportEnabled: settings.airport_delivery_enabled,
          airportFallbackFee: settings.airport_delivery_fee,
          hotelEnabled: settings.hotel_delivery_enabled,
          hotelFallbackFee: settings.hotel_delivery_fee,
        }
      );

      const breakdown = calculatePriceBreakdown({
        dailyPrice: selectedDailyPrice,
        days,
        insuranceDailyPrice: insuranceRow ? insuranceRow.daily_price : 0,
        insuranceCode: insuranceRow ? insuranceRow.code : undefined,
        insuranceName: insuranceRow ? insuranceRow.name_fr : undefined,
        extras: selectedExtras,
        deliveryFee: locationPricing.totalLocationFee,
      });

      // Upsert customer by email (or phone if email omitted)
      let existingCustomer = db
        .prepare('SELECT id, document_filename FROM customers WHERE email = ?')
        .get(email) as { id: number; document_filename: string | null } | undefined;

      let customerId: number;
      if (existingCustomer) {
        customerId = existingCustomer.id;
        db.prepare(
          `UPDATE customers
           SET full_name = ?, phone = ?, country = ?,
               driver_license_number = CASE WHEN ? != '' THEN ? ELSE driver_license_number END,
               document_filename = COALESCE(?, document_filename),
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          fullName,
          phone,
          country,
          driverLicense,
          driverLicense,
          uploadedDocFilename,
          customerId
        );
      } else {
        const cInfo = db
          .prepare(
            `INSERT INTO customers (full_name, email, phone, country, driver_license_number, document_filename)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(fullName, email, phone, country, driverLicense, uploadedDocFilename);
        customerId = Number(cInfo.lastInsertRowid);
      }

      // Generate unique reservation reference
      let reference = generateReservationReference();
      while (db.prepare('SELECT id FROM reservations WHERE reference = ?').get(reference)) {
        reference = generateReservationReference();
      }

      const rInfo = db
        .prepare(
          `INSERT INTO reservations
            (reference, vehicle_id, transmission, customer_id, pickup_date, return_date, pickup_time, return_time, pickup_location, return_location, flight_number, pickup_fee, return_fee, delivery_fee, days_count, daily_rate, base_price, discount_percent, discount_amount, insurance_option_id, insurance_name, insurance_price, insurance_original_price, insurance_discount_percent, insurance_discount_amount, extras_json, extras_price, total_price, status, payment_status, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'unpaid', ?)`
        )
        .run(
          reference,
          vehicleId,
          targetTrans,
          customerId,
          pickupDate,
          returnDate,
          pickupTime,
          returnTime,
          pickupLocation,
          returnLocation,
          flightNumber,
          locationPricing.pickupFee,
          locationPricing.effectiveReturnFee,
          breakdown.deliveryFee,
          breakdown.days,
          breakdown.dailyRate,
          breakdown.basePrice,
          breakdown.discountPercent,
          breakdown.discountAmount,
          insuranceRow ? insuranceRow.id : null,
          insuranceRow ? insuranceRow.name_fr : 'Assurance Basique (Incluse)',
          breakdown.insurancePrice,
          breakdown.insuranceOriginalPrice,
          breakdown.insuranceDiscountPercent,
          breakdown.insuranceDiscountAmount,
          JSON.stringify(breakdown.extrasItems),
          breakdown.extrasPrice,
          breakdown.totalPrice,
          notes
        );

      const reservationId = Number(rInfo.lastInsertRowid);
      syncVehicleAvailabilityAndStatus(vehicleId);

      return {
        status: 201 as const,
        reservationId,
        reference,
        vehicleName: vehicle.name,
        transmission: targetTrans,
        totalPrice: breakdown.totalPrice,
      };
    })();

    if ('error' in txResult) {
      res.status(txResult.status).json({ error: txResult.error, code: (txResult as any).code });
      return;
    }

    // Trigger real Brevo / WhatsApp notification workflow (honestly reports not_configured if no keys)
    const notifications = await dispatchNewReservationNotifications({
      reservationId: txResult.reservationId,
      reference: txResult.reference,
      customerName: fullName,
      customerEmail: email,
      customerPhone: phone,
      vehicleName: txResult.vehicleName,
      transmission: txResult.transmission,
      pickupDate,
      returnDate,
      pickupLocation,
      returnLocation,
      totalPrice: txResult.totalPrice,
      statusLabel: STATUS_LABELS_FR.pending,
    });

    const reservation = getReservationFullById(txResult.reservationId);
    res.status(201).json({
      reservation,
      notifications,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erreur lors de la création de la réservation.',
    });
  }
});

app.get('/api/public/reservations/lookup', (req, res) => {
  const reference = String(req.query.reference || '').trim().toUpperCase();
  const email = String(req.query.email || '').trim().toLowerCase();
  if (!reference || !email) {
    res.status(400).json({ error: 'Référence et email requis.' });
    return;
  }
  const row = db
    .prepare(
      `SELECT r.*,
              COALESCE(v.name, NULLIF(r.archived_vehicle_name, ''), 'Véhicule archivé') AS vehicle_name,
              COALESCE(v.brand, NULLIF(r.archived_vehicle_brand, ''), '') AS vehicle_brand,
              COALESCE(v.images_json, CASE WHEN r.archived_vehicle_image != '' THEN json_array(r.archived_vehicle_image) ELSE '[]' END) AS vehicle_images_json,
              COALESCE(v.transmission, NULLIF(r.transmission, ''), '') AS vehicle_default_transmission,
              c.full_name AS customer_name, c.email AS customer_email, c.phone AS customer_phone
       FROM reservations r
       LEFT JOIN vehicles v ON v.id = r.vehicle_id
       JOIN customers c ON c.id = r.customer_id
       WHERE UPPER(r.reference) = ? AND LOWER(c.email) = ?`
    )
    .get(reference, email) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Aucune réservation trouvée avec cette référence et cet email.' });
    return;
  }
  res.json({ reservation: hydrateReservation(row) });
});

app.post('/api/public/contact', (req, res) => {
  const fullName = String(req.body?.full_name || '').trim();
  const email = String(req.body?.email || '').trim();
  const whatsapp = String(req.body?.whatsapp || '').trim();
  const message = String(req.body?.message || '').trim();

  if (!fullName || !whatsapp || !message) {
    res.status(400).json({ error: 'Veuillez renseigner votre nom, numéro WhatsApp et message.' });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO contact_messages (full_name, email, whatsapp, message) VALUES (?, ?, ?, ?)`
    )
    .run(fullName, email, whatsapp, message);

  res.status(201).json({ ok: true, id: Number(info.lastInsertRowid) });
});

// ==================== ADMIN AUTH API ====================

app.post('/api/admin/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!email || !password) {
    res.status(400).json({ error: 'Email et mot de passe requis.' });
    return;
  }

  const user = db
    .prepare('SELECT id, name, email, password_hash, role FROM admin_users WHERE LOWER(email) = ?')
    .get(email) as
    | { id: number; name: string; email: string; password_hash: string; role: string }
    | undefined;

  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: 'Identifiants administrateur invalides.' });
    return;
  }

  const token = signSessionToken({ uid: user.id, email: user.email, role: user.role });
  setAdminSessionCookie(res, token, req);

  res.json({
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
    token,
  });
});

app.post('/api/admin/logout', (req, res) => {
  clearAdminSessionCookie(res, req);
  res.json({ ok: true });
});

app.get('/api/admin/me', (req, res) => {
  const user = extractAdminFromRequest(req);
  if (!user) {
    res.status(200).json({ authenticated: false, user: null });
    return;
  }
  res.json({ authenticated: true, user });
});

app.put('/api/admin/password', requireAdmin, (req: AuthenticatedAdminRequest, res) => {
  const currentPassword = String(req.body?.current_password || '');
  const newPassword = String(req.body?.new_password || '');
  if (newPassword.length < 8) {
    res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' });
    return;
  }

  const row = db
    .prepare('SELECT id, password_hash FROM admin_users WHERE id = ?')
    .get(req.adminUser!.id) as { id: number; password_hash: string } | undefined;

  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    res.status(400).json({ error: 'Mot de passe actuel incorrect.' });
    return;
  }

  db.prepare('UPDATE admin_users SET password_hash = ? WHERE id = ?').run(
    hashPassword(newPassword),
    row.id
  );
  res.json({ ok: true });
});

// ==================== PROTECTED ADMIN DASHBOARD API ====================

app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
  const vehicleRows = db
    .prepare('SELECT * FROM vehicles')
    .all() as Record<string, unknown>[];

  const transMap = getVehicleTransmissionsMap(vehicleRows.map((r) => Number(r.id)));
  let totalVehiclesUnits = 0;
  let availableVehiclesUnits = 0;
  let reservedVehiclesUnits = 0;
  let maintenanceVehiclesUnits = 0;

  for (const row of vehicleRows) {
    const v = hydrateVehicle(row, transMap.get(Number(row.id)));
    const inv = getDbVehicleInventory(v.id);
    const enabledTrans = inv.transmissions.filter((t) => t.enabled);
    if (enabledTrans.length > 0) {
      for (const t of enabledTrans) {
        const qty = Math.max(0, Math.floor(Number(t.total_quantity ?? 0)));
        totalVehiclesUnits += qty;
        if (t.status === 'maintenance' || t.conflict_reason === 'maintenance_overlap') {
          maintenanceVehiclesUnits += qty;
        } else {
          availableVehiclesUnits += Math.max(0, Number(t.available_quantity ?? 0));
          reservedVehiclesUnits += Math.max(0, Number(t.reserved_quantity ?? 0));
        }
      }
    } else {
      totalVehiclesUnits += inv.total_quantity;
      if (v.status === 'maintenance') {
        maintenanceVehiclesUnits += inv.total_quantity;
      } else {
        availableVehiclesUnits += inv.available_quantity;
        reservedVehiclesUnits += inv.reserved_quantity;
      }
    }
  }

  const ongoingRow = db
    .prepare(`SELECT COUNT(*) AS c FROM reservations WHERE status = 'ongoing'`)
    .get() as { c: number };

  const publishedVehiclesCount = vehicleRows.filter((r) => Number(r.active ?? 1) === 1).length;

  const vStats = {
    total_vehicles: totalVehiclesUnits,
    published_vehicles: publishedVehiclesCount,
    total_models: vehicleRows.length,
    available_vehicles: availableVehiclesUnits,
    rented_vehicles: Number(ongoingRow.c || 0),
    reserved_vehicles: reservedVehiclesUnits,
    maintenance_vehicles: maintenanceVehiclesUnits,
  };

  const rStats = db
    .prepare(
      `SELECT
         COUNT(*) AS total_reservations,
         SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_reservations,
         SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed_reservations,
         SUM(CASE WHEN status = 'ongoing' THEN 1 ELSE 0 END) AS ongoing_reservations,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_reservations,
         SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_reservations
       FROM reservations`
    )
    .get() as Record<string, number>;

  const now = new Date();
  const currentMonthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

  const monthlyRevRow = db
    .prepare(
      `SELECT COALESCE(SUM(total_price), 0) AS rev
       FROM reservations
       WHERE status IN ('confirmed', 'ongoing', 'completed') AND strftime('%Y-%m', pickup_date) = ?`
    )
    .get(currentMonthKey) as { rev: number };

  const totalRevRow = db
    .prepare(
      `SELECT COALESCE(SUM(total_price), 0) AS rev
       FROM reservations
       WHERE status != 'cancelled'`
    )
    .get() as { rev: number };

  const customerCountRow = db
    .prepare('SELECT COUNT(*) AS c FROM customers')
    .get() as { c: number };

  // Build exact last 6 calendar months from current date
  const monthNamesFr = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];
  const monthly_reservations: Array<{
    month_key: string;
    label: string;
    bookings: number;
    revenue: number;
  }> = [];

  for (let i = 5; i >= 0; i--) {
    const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    const agg = db
      .prepare(
        `SELECT COUNT(*) AS bookings,
                COALESCE(SUM(CASE WHEN status IN ('confirmed', 'ongoing', 'completed') THEN total_price ELSE 0 END), 0) AS revenue
         FROM reservations
         WHERE strftime('%Y-%m', pickup_date) = ?`
      )
      .get(key) as { bookings: number; revenue: number };
    monthly_reservations.push({
      month_key: key,
      label: `${monthNamesFr[dt.getUTCMonth()]} ${String(dt.getUTCFullYear()).slice(2)}`,
      bookings: Number(agg.bookings || 0),
      revenue: Number(agg.revenue || 0),
    });
  }

  const status_breakdown = [
    {
      status: 'pending',
      label: 'En attente',
      count: Number(rStats.pending_reservations || 0),
      color: '#F59E0B',
    },
    {
      status: 'confirmed',
      label: 'Confirmée',
      count: Number(rStats.confirmed_reservations || 0),
      color: '#0D9488',
    },
    {
      status: 'ongoing',
      label: 'Location en cours',
      count: Number(rStats.ongoing_reservations || 0),
      color: '#2563EB',
    },
    {
      status: 'completed',
      label: 'Terminée',
      count: Number(rStats.completed_reservations || 0),
      color: '#16A34A',
    },
    {
      status: 'cancelled',
      label: 'Annulée',
      count: Number(rStats.cancelled_reservations || 0),
      color: '#EF4444',
    },
  ];

  const recentRows = db
    .prepare(
      `SELECT r.*,
              COALESCE(v.name, NULLIF(r.archived_vehicle_name, ''), 'Véhicule archivé') AS vehicle_name,
              COALESCE(v.brand, NULLIF(r.archived_vehicle_brand, ''), '') AS vehicle_brand,
              COALESCE(v.images_json, CASE WHEN r.archived_vehicle_image != '' THEN json_array(r.archived_vehicle_image) ELSE '[]' END) AS vehicle_images_json,
              COALESCE(v.license_plate, '') AS vehicle_plate,
              COALESCE(v.transmission, NULLIF(r.transmission, ''), '') AS vehicle_default_transmission,
              c.full_name AS customer_name, c.email AS customer_email, c.phone AS customer_phone, c.country AS customer_country
       FROM reservations r
       LEFT JOIN vehicles v ON v.id = r.vehicle_id
       JOIN customers c ON c.id = r.customer_id
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT 8`
    )
    .all() as Record<string, unknown>[];

  res.json({
    stats: {
      total_vehicles: Number(vStats.total_vehicles || 0),
      published_vehicles: Number(vStats.published_vehicles || 0),
      total_models: Number(vStats.total_models || 0),
      available_vehicles: Number(vStats.available_vehicles || 0),
      rented_vehicles: Number(vStats.rented_vehicles || 0),
      reserved_vehicles: Number(vStats.reserved_vehicles || 0),
      maintenance_vehicles: Number(vStats.maintenance_vehicles || 0),
      total_reservations: Number(rStats.total_reservations || 0),
      pending_reservations: Number(rStats.pending_reservations || 0),
      confirmed_reservations: Number(rStats.confirmed_reservations || 0),
      ongoing_reservations: Number(rStats.ongoing_reservations || 0),
      completed_reservations: Number(rStats.completed_reservations || 0),
      cancelled_reservations: Number(rStats.cancelled_reservations || 0),
      monthly_revenue: Number(monthlyRevRow.rev || 0),
      total_revenue: Number(totalRevRow.rev || 0),
      total_customers: Number(customerCountRow.c || 0),
    },
    monthly_reservations,
    status_breakdown,
    recent_reservations: recentRows.map(hydrateReservation),
    integrations: getIntegrationHealth(),
  });
});

// ==================== ADMIN HOTELS & RIADS CRUD ====================

app.get('/api/admin/hotels-riads', requireAdmin, (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ hotels_riads: getHotelsRiads() });
});

app.post('/api/admin/hotels-riads', requireAdmin, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const category = String(req.body?.category || '').trim();
  const area = String(req.body?.area || 'Marrakech').trim();
  const address = String(req.body?.address || '').trim();
  const lat = req.body?.latitude !== undefined && req.body?.latitude !== '' ? Number(req.body.latitude) : null;
  const lng = req.body?.longitude !== undefined && req.body?.longitude !== '' ? Number(req.body.longitude) : null;

  if (!name || (category !== 'Hotels & Resorts' && category !== 'Riads')) {
    res.status(400).json({ error: 'Nom et catégorie valides (Hotels & Resorts ou Riads) requis.' });
    return;
  }

  try {
    const id = addHotelRiad(name, category as any, area, address, Number.isFinite(lat!) ? lat : null, Number.isFinite(lng!) ? lng : null);
    res.status(201).json({ ok: true, id, hotels_riads: getHotelsRiads() });
  } catch (err: any) {
    res.status(400).json({ error: err?.message?.includes('UNIQUE') ? 'Ce nom existe déjà.' : 'Erreur lors de l’ajout.' });
  }
});

app.put('/api/admin/hotels-riads/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const name = String(req.body?.name || '').trim();
  const category = String(req.body?.category || '').trim();
  const area = String(req.body?.area || 'Marrakech').trim();
  const address = String(req.body?.address || '').trim();
  const lat = req.body?.latitude !== undefined && req.body?.latitude !== '' ? Number(req.body.latitude) : null;
  const lng = req.body?.longitude !== undefined && req.body?.longitude !== '' ? Number(req.body.longitude) : null;

  if (!Number.isInteger(id) || id <= 0 || !name || (category !== 'Hotels & Resorts' && category !== 'Riads')) {
    res.status(400).json({ error: 'Identifiant, nom et catégorie valides requis.' });
    return;
  }

  try {
    updateHotelRiad(id, name, category as any, area, address, Number.isFinite(lat!) ? lat : null, Number.isFinite(lng!) ? lng : null);
    res.json({ ok: true, hotels_riads: getHotelsRiads() });
  } catch (err: any) {
    res.status(400).json({ error: err?.message?.includes('UNIQUE') ? 'Ce nom existe déjà.' : 'Erreur lors de la modification.' });
  }
});

app.delete('/api/admin/hotels-riads/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Identifiant invalide.' });
    return;
  }
  deleteHotelRiad(id);
  res.json({ ok: true, hotels_riads: getHotelsRiads() });
});

// ==================== ADMIN VEHICLES CRUD ====================

app.get('/api/admin/vehicles', requireAdmin, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const pickupDate = typeof req.query.pickup_date === 'string' ? req.query.pickup_date.trim() : '';
  const returnDate = typeof req.query.return_date === 'string' ? req.query.return_date.trim() : '';

  const rows = db
    .prepare('SELECT * FROM vehicles ORDER BY display_order ASC, id ASC')
    .all() as Record<string, unknown>[];

  const transMap = getVehicleTransmissionsMap(rows.map((r) => Number(r.id)));
  const vehicles = rows.map((row) =>
    enrichVehicleWithInventory(row, transMap, pickupDate || undefined, returnDate || undefined, false)
  );

  res.json({ vehicles });
});

app.put('/api/admin/vehicles/order', requireAdmin, (req, res) => {
  const orderedIds = req.body?.ordered_ids;
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    res.status(400).json({ error: 'Liste ordered_ids requise pour réorganiser les voitures.' });
    return;
  }
  const cleanIds = orderedIds.map(Number);
  if (cleanIds.some((id) => !Number.isInteger(id) || id <= 0)) {
    res.status(400).json({ error: 'Identifiants de véhicules invalides.' });
    return;
  }

  reorderVehiclesByIds(cleanIds);

  const rows = db
    .prepare('SELECT * FROM vehicles ORDER BY display_order ASC, id ASC')
    .all() as Record<string, unknown>[];
  const transMap = getVehicleTransmissionsMap(rows.map((r) => Number(r.id)));
  const vehicles = rows.map((row) =>
    enrichVehicleWithInventory(row, transMap, undefined, undefined, false)
  );
  res.json({ ok: true, vehicles });
});

app.patch('/api/admin/vehicles/:id/order', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const position = req.body?.position;
  if (
    !Number.isInteger(id) ||
    id <= 0 ||
    (typeof position !== 'string' && typeof position !== 'number')
  ) {
    res.status(400).json({ error: 'Identifiant véhicule et position valides requis.' });
    return;
  }

  const moved = moveVehicleToPosition(id, position);
  if (!moved) {
    res.status(404).json({ error: 'Véhicule ou position introuvable.' });
    return;
  }

  const rows = db
    .prepare('SELECT * FROM vehicles ORDER BY display_order ASC, id ASC')
    .all() as Record<string, unknown>[];
  const transMap = getVehicleTransmissionsMap(rows.map((r) => Number(r.id)));
  const vehicles = rows.map((row) =>
    enrichVehicleWithInventory(row, transMap, undefined, undefined, false)
  );
  res.json({ ok: true, vehicles });
});

app.get('/api/admin/vehicles/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const pickupDate = typeof req.query.pickup_date === 'string' ? req.query.pickup_date.trim() : '';
  const returnDate = typeof req.query.return_date === 'string' ? req.query.return_date.trim() : '';
  const row = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Véhicule introuvable.' });
    return;
  }
  const transMap = getVehicleTransmissionsMap([id]);
  const vehicle = enrichVehicleWithInventory(
    row,
    transMap,
    pickupDate || undefined,
    returnDate || undefined,
    false
  );
  const maintenance_schedules = db
    .prepare('SELECT * FROM maintenance_schedules WHERE vehicle_id = ? ORDER BY start_date DESC')
    .all(id);
  const reservations = (
    db
      .prepare(
        `SELECT r.*, c.full_name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
                v.name AS vehicle_name, v.images_json AS vehicle_images_json, v.transmission AS vehicle_default_transmission
         FROM reservations r
         JOIN customers c ON c.id = r.customer_id
         JOIN vehicles v ON v.id = r.vehicle_id
         WHERE r.vehicle_id = ?
         ORDER BY r.pickup_date DESC`
      )
      .all(id) as Record<string, unknown>[]
  ).map(hydrateReservation);

  res.json({ vehicle, maintenance_schedules, reservations });
});

function parseTransmissionsPayload(
  rawList: unknown
): {
  error?: string;
  items?: Array<{
    transmission: TransmissionType;
    enabled: boolean;
    daily_price: number;
    total_quantity: number;
    status?: VehicleStatus;
    images?: string[];
  }>;
} {
  if (!Array.isArray(rawList)) return {};
  const validStatuses = new Set<VehicleStatus>(['available', 'reserved', 'rented', 'maintenance']);
  const items: Array<{
    transmission: TransmissionType;
    enabled: boolean;
    daily_price: number;
    total_quantity: number;
    status?: VehicleStatus;
    images?: string[];
  }> = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const tName = parseTransmissionParam((item as any).transmission);
    if (!tName) {
      return { error: 'Transmission invalide dans la configuration.' };
    }
    const enabled = Boolean((item as any).enabled);
    const price = Number((item as any).daily_price ?? 0);
    const qtyRaw = (item as any).total_quantity;
    const qty = qtyRaw === undefined || qtyRaw === null || qtyRaw === '' ? (enabled ? 1 : 0) : Number(qtyRaw);

    if (!Number.isFinite(price) || price < 0 || (enabled && price <= 0)) {
      return { error: `Le prix journalier pour ${tName} doit être supérieur à 0.` };
    }
    if (!Number.isInteger(qty) || qty < 0 || qty > 10000) {
      return { error: `La quantité totale pour ${tName} doit être un entier entre 0 et 10 000.` };
    }
    const rawStatus = String((item as any).status || 'available') as VehicleStatus;
    const status: VehicleStatus = validStatuses.has(rawStatus) ? rawStatus : 'available';
    const images = Array.isArray((item as any).images)
      ? (item as any).images.map(String).filter(Boolean)
      : undefined;

    items.push({
      transmission: tName,
      enabled,
      daily_price: price,
      total_quantity: qty,
      status,
      images,
    });
  }

  if (items.length > 0 && !items.some((i) => i.enabled)) {
    return { error: 'Au moins une transmission (Manuelle ou Automatique) doit être activée.' };
  }
  return { items };
}

app.post('/api/admin/vehicles', requireAdmin, (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const brand = String(b.brand || '').trim();
  const model = String(b.model || '').trim();

  const parsedTrans = parseTransmissionsPayload(b.transmissions);
  if (parsedTrans.error) {
    res.status(400).json({ error: parsedTrans.error });
    return;
  }

  let transItems = parsedTrans.items;
  if (!transItems || transItems.length === 0) {
    const dailyPrice = Number(b.daily_price);
    const totalQuantity =
      b.total_quantity === undefined || b.total_quantity === null || b.total_quantity === ''
        ? 1
        : Number(b.total_quantity);
    const primaryTrans = parseTransmissionParam(b.transmission) || 'Manuelle';
    const otherTrans: TransmissionType = primaryTrans === 'Manuelle' ? 'Automatique' : 'Manuelle';

    if (!Number.isFinite(dailyPrice) || dailyPrice <= 0) {
      res.status(400).json({ error: 'Nom, marque et prix journalier positif requis.' });
      return;
    }
    if (!Number.isInteger(totalQuantity) || totalQuantity < 0 || totalQuantity > 10000) {
      res.status(400).json({ error: 'Le nombre total de voitures doit être un entier valide (0 à 10 000).' });
      return;
    }
    transItems = [
      {
        transmission: primaryTrans,
        enabled: true,
        daily_price: dailyPrice,
        total_quantity: totalQuantity,
        status: (String(b.status || 'available') as VehicleStatus) || 'available',
        images: [],
      },
      {
        transmission: otherTrans,
        enabled: false,
        daily_price: dailyPrice,
        total_quantity: 0,
        status: 'available',
        images: [],
      },
    ];
  }

  if (!name || !brand) {
    res.status(400).json({ error: 'Nom et marque du véhicule requis.' });
    return;
  }

  const enabledItems = transItems.filter((i) => i.enabled);
  const summaryPrice = Math.min(...enabledItems.map((i) => i.daily_price));
  const summaryTrans = enabledItems[0].transmission;
  const summaryQty = enabledItems.reduce((s, i) => s + i.total_quantity, 0);

  if (b.featured && b.active !== false) {
    const featuredCount = (
      db
        .prepare('SELECT COUNT(*) as c FROM vehicles WHERE featured = 1 AND active = 1')
        .get() as { c: number }
    ).c;
    if (featuredCount >= 8) {
      res.status(400).json({
        error:
          'Maximum 8 véhicules peuvent être mis en vedette sur la page d’accueil. Désélectionnez-en un autre d’abord.',
      });
      return;
    }
  }

  const images = Array.isArray(b.images) ? b.images : [];
  const createdId = db.transaction(() => {
    const nextOrder =
      (
        db.prepare('SELECT COALESCE(MAX(display_order), 0) as max_order FROM vehicles').get() as {
          max_order: number;
        }
      ).max_order + 1;

    const info = db
      .prepare(
        `INSERT INTO vehicles
          (slug, name, brand, model, year, category, daily_price, transmission, fuel_type, seats, doors, air_conditioning, luggage_capacity, insurance_info, description_fr, description_en, description_ar, status, license_plate, featured, active, total_quantity, display_order, images_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        slugify(name),
        name,
        brand,
        model || name,
        Number(b.year || 2026),
        String(b.category || 'Économique'),
        summaryPrice,
        summaryTrans,
        String(b.fuel_type || 'Diesel'),
        Number(b.seats || 5),
        Number(b.doors || 4),
        b.air_conditioning === false ? 0 : 1,
        Number(b.luggage_capacity || 3),
        String(b.insurance_info || 'Assurance responsabilité civile incluse'),
        String(b.description_fr || ''),
        String(b.description_en || b.description_fr || ''),
        String(b.description_ar || ''),
        String(b.status || 'available'),
        String(b.license_plate || ''),
        b.featured ? 1 : 0,
        b.active === false ? 0 : 1,
        summaryQty,
        nextOrder,
        JSON.stringify(images)
      );

    const newId = Number(info.lastInsertRowid);
    upsertVehicleTransmissions(newId, transItems);
    const preserveMaint = new Set<TransmissionType>(
      transItems.filter((t) => t.status === 'maintenance').map((t) => t.transmission)
    );
    syncVehicleAvailabilityAndStatus(
      newId,
      preserveMaint.size > 0 ? preserveMaint : undefined
    );

    if (b.target_position !== undefined && b.target_position !== null && b.target_position !== '') {
      moveVehicleToPosition(newId, b.target_position);
    }
    return newId;
  })();

  const created = db
    .prepare('SELECT * FROM vehicles WHERE id = ?')
    .get(createdId) as Record<string, unknown>;
  const transMap = getVehicleTransmissionsMap([createdId]);
  res.status(201).json({
    vehicle: enrichVehicleWithInventory(created, transMap, undefined, undefined, false),
  });
});

app.put('/api/admin/vehicles/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Véhicule introuvable.' });
    return;
  }

  const b = req.body || {};
  const existingTransMap = getVehicleTransmissionsMap([id]);
  const current = hydrateVehicle(existing, existingTransMap.get(id));

  const parsedTrans = parseTransmissionsPayload(b.transmissions);
  if (parsedTrans.error) {
    res.status(400).json({ error: parsedTrans.error });
    return;
  }

  const hasExplicitTransFields =
    b.transmissions !== undefined ||
    b.daily_price !== undefined ||
    b.transmission !== undefined ||
    b.total_quantity !== undefined ||
    b.status !== undefined;

  let totalQuantity =
    b.total_quantity === undefined || b.total_quantity === null || b.total_quantity === ''
      ? (current.total_quantity ?? 1)
      : Number(b.total_quantity);

  if (!parsedTrans.items) {
    if (!Number.isInteger(totalQuantity) || totalQuantity < 0 || totalQuantity > 10000) {
      res.status(400).json({ error: 'Le nombre total de voitures doit être un entier valide (0 à 10 000).' });
      return;
    }
  } else {
    totalQuantity = parsedTrans.items
      .filter((t) => t.enabled)
      .reduce((s, t) => s + t.total_quantity, 0);
  }

  const nextFeatured = Boolean(b.featured ?? current.featured);
  const nextActive = Boolean(b.active ?? current.active);
  if (nextFeatured && nextActive && !(current.featured && current.active)) {
    const featuredCount = (
      db
        .prepare('SELECT COUNT(*) as c FROM vehicles WHERE featured = 1 AND active = 1 AND id != ?')
        .get(id) as { c: number }
    ).c;
    if (featuredCount >= 8) {
      res.status(400).json({
        error:
          'Maximum 8 véhicules peuvent être mis en vedette sur la page d’accueil. Désélectionnez-en un autre d’abord.',
      });
      return;
    }
  }

  const images = Array.isArray(b.images) ? b.images : current.images;

  db.transaction(() => {
    db.prepare(
      `UPDATE vehicles SET
         name = ?, brand = ?, model = ?, year = ?, category = ?, daily_price = ?,
         transmission = ?, fuel_type = ?, seats = ?, doors = ?, air_conditioning = ?,
         luggage_capacity = ?, insurance_info = ?, description_fr = ?,
         description_en = ?, description_ar = ?, status = ?, license_plate = ?,
         featured = ?, active = ?, total_quantity = ?, images_json = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      String(b.name ?? current.name).trim(),
      String(b.brand ?? current.brand).trim(),
      String(b.model ?? current.model).trim(),
      Number(b.year ?? current.year),
      String(b.category ?? current.category),
      Number(b.daily_price ?? current.daily_price),
      String(b.transmission ?? current.transmission),
      String(b.fuel_type ?? current.fuel_type),
      Number(b.seats ?? current.seats),
      Number(b.doors ?? current.doors),
      (b.air_conditioning ?? current.air_conditioning) ? 1 : 0,
      Number(b.luggage_capacity ?? current.luggage_capacity),
      String(b.insurance_info ?? current.insurance_info),
      String(b.description_fr ?? current.description_fr),
      String(b.description_en ?? current.description_en),
      String(b.description_ar ?? current.description_ar),
      String(b.status ?? current.status),
      String(b.license_plate ?? current.license_plate),
      (b.featured ?? current.featured) ? 1 : 0,
      (b.active ?? current.active) ? 1 : 0,
      totalQuantity,
      JSON.stringify(images),
      id
    );

    const preserveMaint = new Set<TransmissionType>();
    if (parsedTrans.items && parsedTrans.items.length > 0) {
      upsertVehicleTransmissions(id, parsedTrans.items);
      for (const t of parsedTrans.items) {
        if (t.status === 'maintenance') preserveMaint.add(t.transmission);
      }
      syncVehicleAvailabilityAndStatus(id, preserveMaint.size > 0 ? preserveMaint : undefined);
    } else if (hasExplicitTransFields) {
      // Legacy single-transmission update keeps vehicle_transmissions synced
      const targetTrans = parseTransmissionParam(b.transmission) || current.transmission;
      const prevOpts = current.transmissions || [];
      const hasExplicitQty =
        b.total_quantity !== undefined && b.total_quantity !== null && b.total_quantity !== '';
      const mapped = (['Manuelle', 'Automatique'] as TransmissionType[]).map((tName) => {
        const prev = prevOpts.find((p) => p.transmission === tName);
        if (tName === targetTrans) {
          return {
            transmission: tName,
            enabled: true,
            daily_price: Number(b.daily_price ?? prev?.daily_price ?? current.daily_price),
            total_quantity: hasExplicitQty ? Number(b.total_quantity) : (prev?.total_quantity ?? 1),
            status: (String(b.status ?? prev?.status ?? 'available') as VehicleStatus) || 'available',
            images: prev?.images ?? [],
          };
        }
        return {
          transmission: tName,
          enabled: prev?.enabled ?? false,
          daily_price: prev?.daily_price ?? Number(b.daily_price ?? current.daily_price),
          total_quantity: prev?.total_quantity ?? 0,
          status: prev?.status ?? 'available',
          images: prev?.images ?? [],
        };
      });
      upsertVehicleTransmissions(id, mapped);
      if (b.status === 'maintenance') {
        preserveMaint.add(targetTrans);
      }
      syncVehicleAvailabilityAndStatus(id, preserveMaint.size > 0 ? preserveMaint : undefined);
    }

    if (b.target_position !== undefined && b.target_position !== null && b.target_position !== '') {
      moveVehicleToPosition(id, b.target_position);
    }
  })();

  const updated = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id) as Record<
    string,
    unknown
  >;
  const transMap = getVehicleTransmissionsMap([id]);
  res.json({
    vehicle: enrichVehicleWithInventory(updated, transMap, undefined, undefined, false),
  });
});

app.delete('/api/admin/vehicles/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, name, brand, images_json FROM vehicles WHERE id = ?').get(id) as
    | { id: number; name: string; brand: string; images_json: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Véhicule introuvable.' });
    return;
  }

  const activeCount = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM reservations WHERE vehicle_id = ? AND status IN ('pending', 'confirmed', 'ongoing')`
      )
      .get(id) as { c: number }
  ).c;

  if (activeCount > 0) {
    res.status(409).json({
      error:
        'Impossible de supprimer un véhicule ayant des réservations actives. Annulez ou terminez-les d’abord.',
    });
    return;
  }

  let firstImage = '';
  try {
    const parsed = JSON.parse(String(existing.images_json || '[]'));
    if (Array.isArray(parsed) && parsed.length > 0) firstImage = String(parsed[0]);
  } catch {
    firstImage = '';
  }

  db.transaction(() => {
    db.prepare(
      `UPDATE reservations
       SET archived_vehicle_name = CASE WHEN archived_vehicle_name = '' THEN ? ELSE archived_vehicle_name END,
           archived_vehicle_brand = CASE WHEN archived_vehicle_brand = '' THEN ? ELSE archived_vehicle_brand END,
           archived_vehicle_image = CASE WHEN archived_vehicle_image = '' THEN ? ELSE archived_vehicle_image END,
           vehicle_id = NULL
       WHERE vehicle_id = ?`
    ).run(existing.name, existing.brand, firstImage, id);

    db.prepare('DELETE FROM maintenance_schedules WHERE vehicle_id = ?').run(id);
    db.prepare('DELETE FROM vehicle_availability WHERE vehicle_id = ?').run(id);
    db.prepare('DELETE FROM vehicle_transmissions WHERE vehicle_id = ?').run(id);
    db.prepare('DELETE FROM vehicles WHERE id = ?').run(id);
  })();
  normalizeVehicleDisplayOrders();
  res.json({ ok: true });
});

app.post(
  '/api/admin/vehicles/:id/photos',
  requireAdmin,
  vehiclePhotoUpload.array('photos', 8),
  (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Véhicule introuvable.' });
      return;
    }
    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) {
      res.status(400).json({ error: 'Aucune photo valide sélectionnée.' });
      return;
    }

    const rawTrans = typeof req.query.transmission === 'string' ? req.query.transmission.trim() : '';
    const targetTrans = parseTransmissionParam(rawTrans);
    if (rawTrans && !targetTrans) {
      res.status(400).json({ error: 'Type de transmission invalide pour l’upload photo.' });
      return;
    }

    const newUrls = files.map((f) => `/uploads/vehicles/${f.filename}`);
    const transList = getVehicleTransmissionsMap([id]).get(id) || [];
    const current = hydrateVehicle(existing, transList);

    if (targetTrans) {
      const existingTrans = transList.find((t) => t.transmission === targetTrans);
      if (existingTrans) {
        const merged = [...existingTrans.images, ...newUrls];
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = ?, updated_at = datetime('now') WHERE vehicle_id = ? AND transmission = ?`
        ).run(JSON.stringify(merged), id, targetTrans);
      } else {
        db.prepare(
          `INSERT INTO vehicle_transmissions (vehicle_id, transmission, enabled, daily_price, total_quantity, status, images_json)
           VALUES (?, ?, 1, ?, ?, ?, ?)`
        ).run(id, targetTrans, current.daily_price, current.total_quantity ?? 1, current.status, JSON.stringify(newUrls));
      }
      recomputeVehicleSummaryFromTransmissions(id);
    } else {
      const merged = [...current.images, ...newUrls];
      db.prepare(`UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`).run(
        JSON.stringify(merged),
        id
      );
    }

    const updated = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id) as Record<
      string,
      unknown
    >;
    const updatedTransMap = getVehicleTransmissionsMap([id]);
    res.json({
      vehicle: enrichVehicleWithInventory(updated, updatedTransMap, undefined, undefined, false),
      added: newUrls,
    });
  }
);

app.post('/api/admin/vehicles/:id/maintenance', requireAdmin, (req, res) => {
  const vehicleId = Number(req.params.id);
  const title = String(req.body?.title || '').trim();
  const startDate = String(req.body?.start_date || '').trim();
  const endDate = String(req.body?.end_date || '').trim();
  const status = String(req.body?.status || 'scheduled');
  const cost = Number(req.body?.cost || 0);
  const notes = String(req.body?.notes || '').trim();
  const rawTrans = String(req.body?.transmission || '').trim();
  const targetTrans = parseTransmissionParam(rawTrans) || '';

  if (rawTrans && !targetTrans) {
    res.status(400).json({ error: 'Type de transmission invalide.' });
    return;
  }

  if (!title || !startDate || !endDate || calculateRentalDays(startDate, endDate) === null) {
    res.status(400).json({ error: 'Titre et période de maintenance valides requis.' });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO maintenance_schedules (vehicle_id, transmission, title, start_date, end_date, status, cost, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(vehicleId, targetTrans, title, startDate, endDate, status, cost, notes);

  syncVehicleAvailabilityAndStatus(vehicleId);
  const created = db
    .prepare('SELECT * FROM maintenance_schedules WHERE id = ?')
    .get(Number(info.lastInsertRowid));
  res.status(201).json({ maintenance: created });
});

app.put('/api/admin/maintenance/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT * FROM maintenance_schedules WHERE id = ?')
    .get(id) as { id: number; vehicle_id: number; status: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Entretien introuvable.' });
    return;
  }
  const status = String(req.body?.status || existing.status);
  const cost = req.body?.cost !== undefined ? Number(req.body.cost) : undefined;
  const notes = req.body?.notes !== undefined ? String(req.body.notes) : undefined;

  db.prepare(
    `UPDATE maintenance_schedules
     SET status = ?,
         cost = COALESCE(?, cost),
         notes = COALESCE(?, notes)
     WHERE id = ?`
  ).run(status, cost ?? null, notes ?? null, id);

  syncVehicleAvailabilityAndStatus(existing.vehicle_id);
  const updated = db.prepare('SELECT * FROM maintenance_schedules WHERE id = ?').get(id);
  res.json({ maintenance: updated });
});

app.delete('/api/admin/maintenance/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT vehicle_id FROM maintenance_schedules WHERE id = ?')
    .get(id) as { vehicle_id: number } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Entretien introuvable.' });
    return;
  }
  db.prepare('DELETE FROM maintenance_schedules WHERE id = ?').run(id);
  syncVehicleAvailabilityAndStatus(existing.vehicle_id);
  res.json({ ok: true });
});

// ==================== ADMIN RESERVATIONS CRUD ====================

app.get('/api/admin/reservations', requireAdmin, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const status = String(req.query.status || '').trim();
  const vehicleId = req.query.vehicle_id ? Number(req.query.vehicle_id) : 0;
  const dateFrom = String(req.query.date_from || '').trim();
  const dateTo = String(req.query.date_to || '').trim();

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (q) {
    conditions.push(
      `(LOWER(r.reference) LIKE ? OR LOWER(c.full_name) LIKE ? OR LOWER(c.phone) LIKE ? OR LOWER(c.email) LIKE ?)`
    );
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  if (status && status !== 'all') {
    conditions.push('r.status = ?');
    params.push(status);
  }
  if (vehicleId > 0) {
    conditions.push('r.vehicle_id = ?');
    params.push(vehicleId);
  }
  if (dateFrom) {
    conditions.push('r.return_date >= ?');
    params.push(dateFrom);
  }
  if (dateTo) {
    conditions.push('r.pickup_date <= ?');
    params.push(dateTo);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT r.*,
              COALESCE(v.name, NULLIF(r.archived_vehicle_name, ''), 'Véhicule archivé') AS vehicle_name,
              COALESCE(v.brand, NULLIF(r.archived_vehicle_brand, ''), '') AS vehicle_brand,
              COALESCE(v.images_json, CASE WHEN r.archived_vehicle_image != '' THEN json_array(r.archived_vehicle_image) ELSE '[]' END) AS vehicle_images_json,
              COALESCE(v.license_plate, '') AS vehicle_plate,
              COALESCE(v.transmission, NULLIF(r.transmission, ''), '') AS vehicle_default_transmission,
              c.full_name AS customer_name, c.email AS customer_email, c.phone AS customer_phone, c.country AS customer_country,
              COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.reservation_id = r.id AND p.status = 'completed'), 0) AS amount_paid
       FROM reservations r
       LEFT JOIN vehicles v ON v.id = r.vehicle_id
       JOIN customers c ON c.id = r.customer_id
       ${whereClause}
       ORDER BY r.created_at DESC, r.id DESC`
    )
    .all(...params) as Record<string, unknown>[];

  res.json({ reservations: rows.map(hydrateReservation) });
});

app.get('/api/admin/reservations/:id', requireAdmin, (req, res) => {
  const reservation = getReservationFullById(Number(req.params.id));
  if (!reservation) {
    res.status(404).json({ error: 'Réservation introuvable.' });
    return;
  }
  res.json({ reservation });
});

app.patch('/api/admin/reservations/:id/status', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const nextStatus = String(req.body?.status || '') as ReservationStatus;
  if (!['pending', 'confirmed', 'ongoing', 'completed', 'cancelled'].includes(nextStatus)) {
    res.status(400).json({ error: 'Statut de réservation invalide.' });
    return;
  }

  const current = getReservationFullById(id);
  if (!current) {
    res.status(404).json({ error: 'Réservation introuvable.' });
    return;
  }

  const txResult = db.transaction(() => {
    // Verify available fleet capacity whenever transitioning to an active blocking status
    if (['pending', 'confirmed', 'ongoing'].includes(nextStatus)) {
      if (!current.vehicle_id) {
        return {
          ok: false as const,
          error: 'Ce véhicule n’est plus au catalogue actif ; assignez un véhicule actif avant de réactiver cette réservation.',
          status: 409 as const,
        };
      }
      const targetTrans = parseTransmissionParam(current.transmission);
      const conflict = checkDbVehicleAvailability(
        current.vehicle_id,
        current.pickup_date,
        current.return_date,
        id,
        targetTrans
      );
      if (!conflict.available) {
        return {
          ok: false as const,
          error: 'Capacité insuffisante ou conflit de maintenance sur ces dates pour ce modèle.',
          status: 409 as const,
        };
      }
    }

    db.prepare(`UPDATE reservations SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
      nextStatus,
      id
    );
    if (current.vehicle_id) {
      syncVehicleAvailabilityAndStatus(current.vehicle_id);
    }
    return { ok: true as const };
  })();

  if (!txResult.ok) {
    res.status(txResult.status).json({ error: txResult.error });
    return;
  }

  let notifications: unknown[] = [];
  if (nextStatus === 'confirmed' || nextStatus === 'cancelled') {
    notifications = await dispatchReservationStatusNotification(
      {
        reservationId: id,
        reference: current.reference,
        customerName: current.customer_name || '',
        customerEmail: current.customer_email || '',
        customerPhone: current.customer_phone || '',
        vehicleName: current.vehicle_name || '',
        transmission: current.transmission || '',
        pickupDate: current.pickup_date,
        returnDate: current.return_date,
        pickupLocation: current.pickup_location,
        returnLocation: current.return_location,
        totalPrice: current.total_price,
        statusLabel: STATUS_LABELS_FR[nextStatus],
      },
      nextStatus === 'confirmed' ? 'reservation_confirmed' : 'reservation_cancelled'
    );
  }

  const updated = getReservationFullById(id);
  res.json({ reservation: updated, notifications });
});

app.put('/api/admin/reservations/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const current = getReservationFullById(id);
  if (!current) {
    res.status(404).json({ error: 'Réservation introuvable.' });
    return;
  }

  const b = req.body || {};
  const vehicleId = Number(b.vehicle_id ?? current.vehicle_id);
  const rawTransmission = b.transmission !== undefined ? String(b.transmission).trim() : '';
  const requestedTrans = parseTransmissionParam(rawTransmission);
  if (b.transmission !== undefined && rawTransmission && !requestedTrans) {
    res.status(400).json({ error: 'Type de transmission invalide.' });
    return;
  }

  const pickupDate = String(b.pickup_date ?? current.pickup_date).trim();
  const returnDate = String(b.return_date ?? current.return_date).trim();
  const pickupTime = String(b.pickup_time ?? current.pickup_time ?? '10:00').trim() || '10:00';
  const returnTime = String(b.return_time ?? current.return_time ?? '10:00').trim() || '10:00';
  const pickupLocation = String(b.pickup_location ?? current.pickup_location).trim();
  const returnLocation = String(b.return_location ?? current.return_location).trim();
  const notes = String(b.notes ?? current.notes).trim();

  if (!isValidTime24(pickupTime) || !isValidTime24(returnTime)) {
    res.status(400).json({ error: 'Format d’heure invalide (format 24h HH:MM requis).' });
    return;
  }

  const days = calculateRentalDays(pickupDate, returnDate, pickupTime, returnTime);
  if (days === null) {
    res.status(400).json({ error: 'La date et l’heure de retour doivent être postérieures au départ.' });
    return;
  }

  const settings = getWebsiteSettings();
  const locationPricing = calculateLocationFees(
    pickupLocation,
    returnLocation,
    settings.delivery_locations,
    {
      airportEnabled: settings.airport_delivery_enabled,
      airportFallbackFee: settings.airport_delivery_fee,
      hotelEnabled: settings.hotel_delivery_enabled,
      hotelFallbackFee: settings.hotel_delivery_fee,
    }
  );

  const txResult = db.transaction(() => {
    const vehRow = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId) as
      | Record<string, unknown>
      | undefined;
    if (!vehRow) {
      return { ok: false as const, error: 'Véhicule introuvable.', status: 404 as const };
    }

    const transList = getVehicleTransmissionsMap([vehicleId]).get(vehicleId) || [];
    const hydratedVeh = hydrateVehicle(vehRow, transList);
    const currentTrans = parseTransmissionParam(current.transmission);
    const enabledOpts = transList.filter((t) => t.enabled);

    const targetTrans: TransmissionType =
      requestedTrans ||
      (currentTrans && enabledOpts.some((o) => o.transmission === currentTrans)
        ? currentTrans
        : enabledOpts[0]?.transmission || hydratedVeh.transmission);

    const transOpt = transList.find((t) => t.transmission === targetTrans);
    if (transOpt && !transOpt.enabled) {
      return {
        ok: false as const,
        error: 'Cette transmission est désactivée pour ce véhicule.',
        status: 400 as const,
      };
    }

    if (['pending', 'confirmed', 'ongoing'].includes(current.status)) {
      const conflict = checkDbVehicleAvailability(vehicleId, pickupDate, returnDate, id, targetTrans);
      if (!conflict.available) {
        return {
          ok: false as const,
          error: 'Ce véhicule est indisponible sur la nouvelle période sélectionnée.',
          status: 409 as const,
        };
      }
    }

    const dailyRate =
      b.daily_rate !== undefined
        ? Number(b.daily_rate)
        : transOpt?.daily_price ?? hydratedVeh.daily_price;
    let insDaily = 0;
    if (current.days_count > 0) {
      if (current.insurance_original_price && current.insurance_original_price > 0) {
        insDaily = current.insurance_original_price / current.days_count;
      } else {
        insDaily = (current.insurance_price + (current.insurance_discount_amount || 0)) / current.days_count;
      }
    }

    const breakdown = calculatePriceBreakdown({
      dailyPrice: dailyRate,
      days,
      insuranceDailyPrice: insDaily,
      insuranceName: current.insurance_name,
      deliveryFee: locationPricing.totalLocationFee,
      extras: current.extras.map((e) => ({
        id: e.id,
        code: e.code,
        name: e.name,
        price: e.price,
        pricing_type: e.pricing_type,
      })),
    });

    db.prepare(
      `UPDATE reservations
       SET vehicle_id = ?, transmission = ?, pickup_date = ?, return_date = ?, pickup_time = ?, return_time = ?, pickup_location = ?, return_location = ?,
           pickup_fee = ?, return_fee = ?, delivery_fee = ?,
           days_count = ?, daily_rate = ?, base_price = ?, discount_percent = ?, discount_amount = ?,
           insurance_price = ?, insurance_original_price = ?, insurance_discount_percent = ?, insurance_discount_amount = ?,
           extras_json = ?, extras_price = ?, total_price = ?, notes = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      vehicleId,
      targetTrans,
      pickupDate,
      returnDate,
      pickupTime,
      returnTime,
      pickupLocation,
      returnLocation,
      locationPricing.pickupFee,
      locationPricing.effectiveReturnFee,
      breakdown.deliveryFee,
      breakdown.days,
      breakdown.dailyRate,
      breakdown.basePrice,
      breakdown.discountPercent,
      breakdown.discountAmount,
      breakdown.insurancePrice,
      breakdown.insuranceOriginalPrice,
      breakdown.insuranceDiscountPercent,
      breakdown.insuranceDiscountAmount,
      JSON.stringify(breakdown.extrasItems),
      breakdown.extrasPrice,
      breakdown.totalPrice,
      notes,
      id
    );

    if (current.vehicle_id) {
      syncVehicleAvailabilityAndStatus(current.vehicle_id);
    }
    if (vehicleId && vehicleId !== current.vehicle_id) {
      syncVehicleAvailabilityAndStatus(vehicleId);
    }
    return { ok: true as const };
  })();

  if (!txResult.ok) {
    res.status(txResult.status).json({ error: txResult.error });
    return;
  }

  const updated = getReservationFullById(id)!;
  const notifications = await dispatchReservationStatusNotification(
    {
      reservationId: id,
      reference: updated.reference,
      customerName: updated.customer_name || '',
      customerEmail: updated.customer_email || '',
      customerPhone: updated.customer_phone || '',
      vehicleName: updated.vehicle_name || '',
      transmission: updated.transmission || '',
      pickupDate: updated.pickup_date,
      returnDate: updated.return_date,
      pickupLocation: updated.pickup_location,
      returnLocation: updated.return_location,
      totalPrice: updated.total_price,
      statusLabel: STATUS_LABELS_FR[updated.status],
    },
    'reservation_modified'
  );

  res.json({ reservation: getReservationFullById(id), notifications });
});

app.post('/api/admin/reservations/:id/payments', requireAdmin, (req, res) => {
  const reservationId = Number(req.params.id);
  const current = getReservationFullById(reservationId);
  if (!current) {
    res.status(404).json({ error: 'Réservation introuvable.' });
    return;
  }

  const amount = Number(req.body?.amount);
  const method = String(req.body?.method || 'Espèces').trim();
  const referenceNote = String(req.body?.reference_note || '').trim();

  if (!Number.isFinite(amount) || amount <= 0) {
    res.status(400).json({ error: 'Veuillez saisir un montant valide en MAD.' });
    return;
  }

  db.prepare(
    `INSERT INTO payments (reservation_id, amount, currency, method, status, reference_note)
     VALUES (?, ?, 'MAD', ?, 'completed', ?)`
  ).run(reservationId, amount, method, referenceNote);

  const sumRow = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS total_paid FROM payments WHERE reservation_id = ? AND status = 'completed'`
    )
    .get(reservationId) as { total_paid: number };

  let payStatus: PaymentStatus = 'unpaid';
  if (sumRow.total_paid >= current.total_price) payStatus = 'paid';
  else if (sumRow.total_paid > 0) payStatus = 'partial';

  db.prepare(`UPDATE reservations SET payment_status = ?, updated_at = datetime('now') WHERE id = ?`).run(
    payStatus,
    reservationId
  );

  res.status(201).json({ reservation: getReservationFullById(reservationId) });
});

// ==================== ADMIN CALENDAR API ====================

app.get('/api/admin/calendar', requireAdmin, (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const vehRows = db.prepare('SELECT * FROM vehicles ORDER BY display_order ASC, name ASC').all() as Record<
    string,
    unknown
  >[];
  const transMap = getVehicleTransmissionsMap(vehRows.map((r) => Number(r.id)));
  const vehicles = vehRows.map((row) =>
    enrichVehicleWithInventory(row, transMap, undefined, undefined, false)
  );

  const reservations = (
    db
      .prepare(
        `SELECT r.*,
                COALESCE(v.name, NULLIF(r.archived_vehicle_name, ''), 'Véhicule archivé') AS vehicle_name,
                COALESCE(v.images_json, CASE WHEN r.archived_vehicle_image != '' THEN json_array(r.archived_vehicle_image) ELSE '[]' END) AS vehicle_images_json,
                COALESCE(v.transmission, NULLIF(r.transmission, ''), '') AS vehicle_default_transmission,
                c.full_name AS customer_name, c.phone AS customer_phone, c.email AS customer_email
         FROM reservations r
         LEFT JOIN vehicles v ON v.id = r.vehicle_id
         JOIN customers c ON c.id = r.customer_id
         ORDER BY r.pickup_date ASC`
      )
      .all() as Record<string, unknown>[]
  ).map(hydrateReservation);

  const maintenance = db
    .prepare(
      `SELECT m.*, v.name AS vehicle_name
       FROM maintenance_schedules m
       JOIN vehicles v ON v.id = m.vehicle_id
       ORDER BY m.start_date ASC`
    )
    .all();

  res.json({ vehicles, reservations, maintenance });
});

// ==================== ADMIN CUSTOMERS & PROTECTED DOCUMENTS ====================

app.get('/api/admin/customers', requireAdmin, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const where = q
    ? `WHERE LOWER(c.full_name) LIKE ? OR LOWER(c.email) LIKE ? OR LOWER(c.phone) LIKE ? OR LOWER(c.country) LIKE ?`
    : '';
  const params = q ? [`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`] : [];

  const rows = db
    .prepare(
      `SELECT c.*,
              COUNT(r.id) AS total_bookings,
              COALESCE(SUM(CASE WHEN r.status != 'cancelled' THEN r.total_price ELSE 0 END), 0) AS total_spent,
              (SELECT r2.pickup_date FROM reservations r2 WHERE r2.customer_id = c.id ORDER BY r2.created_at DESC LIMIT 1) AS last_reservation_date,
              (SELECT r2.status FROM reservations r2 WHERE r2.customer_id = c.id ORDER BY r2.created_at DESC LIMIT 1) AS last_reservation_status
       FROM customers c
       LEFT JOIN reservations r ON r.customer_id = c.id
       ${where}
       GROUP BY c.id
       ORDER BY c.created_at DESC`
    )
    .all(...params);

  res.json({ customers: rows });
});

app.get('/api/admin/customers/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const customer = db
    .prepare(
      `SELECT c.*,
              COUNT(r.id) AS total_bookings,
              COALESCE(SUM(CASE WHEN r.status != 'cancelled' THEN r.total_price ELSE 0 END), 0) AS total_spent
       FROM customers c
       LEFT JOIN reservations r ON r.customer_id = c.id
       WHERE c.id = ?
       GROUP BY c.id`
    )
    .get(id);
  if (!customer) {
    res.status(404).json({ error: 'Client introuvable.' });
    return;
  }

  const reservations = (
    db
      .prepare(
        `SELECT r.*,
                COALESCE(v.name, NULLIF(r.archived_vehicle_name, ''), 'Véhicule archivé') AS vehicle_name,
                COALESCE(v.images_json, CASE WHEN r.archived_vehicle_image != '' THEN json_array(r.archived_vehicle_image) ELSE '[]' END) AS vehicle_images_json,
                COALESCE(v.transmission, NULLIF(r.transmission, ''), '') AS vehicle_default_transmission,
                c.full_name AS customer_name, c.phone AS customer_phone, c.email AS customer_email
         FROM reservations r
         LEFT JOIN vehicles v ON v.id = r.vehicle_id
         JOIN customers c ON c.id = r.customer_id
         WHERE r.customer_id = ?
         ORDER BY r.created_at DESC`
      )
      .all(id) as Record<string, unknown>[]
  ).map(hydrateReservation);

  res.json({ customer, reservations });
});

app.put('/api/admin/customers/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Client introuvable.' });
    return;
  }
  const b = req.body || {};
  db.prepare(
    `UPDATE customers
     SET full_name = ?, email = ?, phone = ?, country = ?, driver_license_number = ?, notes = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    String(b.full_name ?? existing.full_name).trim(),
    String(b.email ?? existing.email).trim().toLowerCase(),
    String(b.phone ?? existing.phone).trim(),
    String(b.country ?? existing.country).trim(),
    String(b.driver_license_number ?? existing.driver_license_number).trim(),
    String(b.notes ?? existing.notes).trim(),
    id
  );
  const updated = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  res.json({ customer: updated });
});

// Protected customer document retrieval (admin-only!)
app.get('/api/admin/documents/:filename', requireAdmin, (req, res) => {
  const safeName = path.basename(String(req.params.filename || ''));
  const filePath = path.join(DOCUMENT_UPLOADS_DIR, safeName);
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Document introuvable.' });
    return;
  }
  res.sendFile(filePath);
});

// ==================== ADMIN SETTINGS, INSURANCE & EXTRAS ====================

app.get('/api/admin/settings', requireAdmin, (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const settings = getWebsiteSettings();
  const insurance_options = db
    .prepare('SELECT * FROM insurance_options ORDER BY sort_order ASC, id ASC')
    .all()
    .map((r: any) => ({ ...r, active: Boolean(r.active) }));
  const additional_services = db
    .prepare('SELECT * FROM additional_services ORDER BY sort_order ASC, id ASC')
    .all()
    .map((r: any) => ({ ...r, active: Boolean(r.active) }));

  res.json({
    settings,
    insurance_options,
    additional_services,
    integrations: getIntegrationHealth(),
  });
});

const ALLOWED_SETTING_KEYS = new Set([
  'agency_name',
  'slogan',
  'logo_url',
  'phone',
  'whatsapp',
  'email',
  'address',
  'city',
  'google_maps_url',
  'opening_hours',
  'facebook_url',
  'instagram_url',
  'currency',
  'rate_eur',
  'rate_usd',
  'rate_gbp',
  'supported_languages',
  'min_rental_days',
  'deposit_amount_mad',
  'cancellation_policy_fr',
  'cancellation_policy_en',
  'cancellation_policy_ar',
  'rental_conditions_fr',
  'rental_conditions_en',
  'rental_conditions_ar',
  'airport_delivery_enabled',
  'airport_delivery_fee',
  'hotel_delivery_enabled',
  'hotel_delivery_fee',
  'locations',
  'delivery_locations',
]);

const URL_SETTING_KEYS = new Set(['google_maps_url', 'facebook_url', 'instagram_url']);
const POSITIVE_RATE_KEYS = new Set(['rate_eur', 'rate_usd', 'rate_gbp']);
const NON_NEGATIVE_NUM_KEYS = new Set([
  'min_rental_days',
  'deposit_amount_mad',
  'airport_delivery_fee',
  'hotel_delivery_fee',
]);
const BOOLEAN_SETTING_KEYS = new Set(['airport_delivery_enabled', 'hotel_delivery_enabled']);

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const payload = req.body && typeof req.body === 'object' ? req.body : {};
  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );

  try {
    const entries: Array<[string, string]> = [];
    let syncedActiveLocations: string[] | null = null;

    for (const [k, raw] of Object.entries(payload)) {
      if (!ALLOWED_SETTING_KEYS.has(k) || raw === undefined || raw === null) continue;

      if (BOOLEAN_SETTING_KEYS.has(k)) {
        const boolVal = raw === true || raw === 'true' || raw === 1 || raw === '1';
        entries.push([k, boolVal ? 'true' : 'false']);
      } else if (POSITIVE_RATE_KEYS.has(k)) {
        const num = Number(typeof raw === 'string' ? raw.replace(',', '.') : raw);
        if (!Number.isFinite(num) || num <= 0) {
          res.status(400).json({ error: `Taux de change invalide pour ${k}.` });
          return;
        }
        entries.push([k, String(num)]);
      } else if (NON_NEGATIVE_NUM_KEYS.has(k)) {
        const num = Number(typeof raw === 'string' ? raw.replace(',', '.') : raw);
        if (!Number.isFinite(num) || num < 0) {
          res.status(400).json({ error: `Valeur numérique invalide pour ${k}.` });
          return;
        }
        entries.push([k, String(num)]);
      } else if (URL_SETTING_KEYS.has(k)) {
        let str = String(raw).trim();
        if (str && str !== '#' && !/^https?:\/\//i.test(str) && !str.startsWith('/')) {
          str = `https://${str}`;
        }
        entries.push([k, str]);
      } else if (k === 'delivery_locations') {
        if (!Array.isArray(raw)) continue;
        const cleaned = [];
        for (let idx = 0; idx < raw.length; idx++) {
          const item: any = raw[idx];
          if (!item || typeof item.name !== 'string' || !item.name.trim()) continue;
          const rawFee = item.fee === undefined || item.fee === null || item.fee === '' ? 0 : item.fee;
          const parsedFee = Number(typeof rawFee === 'string' ? rawFee.replace(',', '.') : rawFee);
          if (!Number.isFinite(parsedFee) || parsedFee < 0 || parsedFee > 100000) {
            res.status(400).json({ error: `Tarif de lieu invalide pour ${item.name.trim()}.` });
            return;
          }
          const validType =
            item.type === 'Agence' ||
            item.type === 'Aéroport' ||
            item.type === 'Hôtel' ||
            item.type === 'Gare' ||
            item.type === 'Ville'
              ? item.type
              : 'Aéroport';
          cleaned.push({
            id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `loc-${Date.now()}-${idx}`,
            name: item.name.trim(),
            type: validType,
            fee: Math.round(parsedFee),
            active: Boolean(item.active),
          });
        }
        entries.push(['delivery_locations', JSON.stringify(cleaned)]);
        syncedActiveLocations = cleaned.filter((l) => l.active).map((l) => l.name);
        // Keep hotel_delivery_fee in sync when admin edits the Hotel/Riad location price
        const hotelLoc = cleaned.find((l) => l.type === 'Hôtel');
        if (hotelLoc && !('hotel_delivery_fee' in payload)) {
          entries.push(['hotel_delivery_fee', String(hotelLoc.fee)]);
        }
      } else if (k === 'locations' || k === 'supported_languages') {
        if (Array.isArray(raw)) {
          entries.push([k, JSON.stringify(raw)]);
        }
      } else {
        entries.push([k, typeof raw === 'string' ? raw.trim() : JSON.stringify(raw)]);
      }
    }

    // If hotel_delivery_fee was updated directly without delivery_locations, sync the Hotel/Riad location fee too
    if ('hotel_delivery_fee' in payload && !('delivery_locations' in payload)) {
      const hotelFeeEntry = entries.find(([k]) => k === 'hotel_delivery_fee');
      if (hotelFeeEntry) {
        const feeNum = Math.round(Number(hotelFeeEntry[1]) || 0);
        const currentSettings = getWebsiteSettings();
        const updatedLocations = currentSettings.delivery_locations.map((loc) =>
          loc.type === 'Hôtel' ? { ...loc, fee: feeNum } : loc
        );
        entries.push(['delivery_locations', JSON.stringify(updatedLocations)]);
      }
    }

    if (syncedActiveLocations !== null) {
      const idx = entries.findIndex(([k]) => k === 'locations');
      const serialized = JSON.stringify(syncedActiveLocations);
      if (idx >= 0) {
        entries[idx] = ['locations', serialized];
      } else {
        entries.push(['locations', serialized]);
      }
    }

    const tx = db.transaction(() => {
      for (const [k, v] of entries) {
        upsert.run(k, v);
      }
    });
    tx();

    res.json({ settings: getWebsiteSettings() });
  } catch (err) {
    console.error('Failed to save admin settings:', err);
    res.status(500).json({ error: 'Impossible de sauvegarder les paramètres.' });
  }
});

app.post(
  '/api/admin/settings/logo',
  requireAdmin,
  vehiclePhotoUpload.single('logo'),
  (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'Aucun fichier logo valide fourni.' });
      return;
    }
    const logoUrl = `/uploads/vehicles/${req.file.filename}`;
    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at)
       VALUES ('logo_url', ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    ).run(logoUrl);
    res.json({ logo_url: logoUrl, settings: getWebsiteSettings() });
  }
);

app.post('/api/admin/insurance-options', requireAdmin, (req, res) => {
  const b = req.body || {};
  const code = slugify(String(b.name_fr || 'ins')).slice(0, 24);
  const info = db
    .prepare(
      `INSERT INTO insurance_options
        (code, name_fr, name_en, name_ar, description_fr, description_en, description_ar, daily_price, coverage_details, active, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      code,
      String(b.name_fr || '').trim(),
      String(b.name_en || b.name_fr || '').trim(),
      String(b.name_ar || '').trim(),
      String(b.description_fr || '').trim(),
      String(b.description_en || b.description_fr || '').trim(),
      String(b.description_ar || '').trim(),
      Number(b.daily_price || 0),
      String(b.coverage_details || '').trim(),
      b.active === false ? 0 : 1,
      Number(b.sort_order || 10)
    );
  const item = db
    .prepare('SELECT * FROM insurance_options WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as any;
  res.status(201).json({ option: { ...item, active: Boolean(item.active) } });
});

app.put('/api/admin/insurance-options/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const b = req.body || {};
  db.prepare(
    `UPDATE insurance_options
     SET name_fr = ?, name_en = ?, name_ar = ?, description_fr = ?, description_en = ?, description_ar = ?,
         daily_price = ?, coverage_details = ?, active = ?
     WHERE id = ?`
  ).run(
    String(b.name_fr || '').trim(),
    String(b.name_en || b.name_fr || '').trim(),
    String(b.name_ar || '').trim(),
    String(b.description_fr || '').trim(),
    String(b.description_en || b.description_fr || '').trim(),
    String(b.description_ar || '').trim(),
    Number(b.daily_price || 0),
    String(b.coverage_details || '').trim(),
    b.active === false ? 0 : 1,
    id
  );
  const item = db.prepare('SELECT * FROM insurance_options WHERE id = ?').get(id) as any;
  res.json({ option: { ...item, active: Boolean(item.active) } });
});

app.delete('/api/admin/insurance-options/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM insurance_options WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.post('/api/admin/additional-services', requireAdmin, (req, res) => {
  const b = req.body || {};
  const code = slugify(String(b.name_fr || 'svc')).slice(0, 24);
  const info = db
    .prepare(
      `INSERT INTO additional_services
        (code, name_fr, name_en, name_ar, description_fr, description_en, description_ar, price, pricing_type, active, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      code,
      String(b.name_fr || '').trim(),
      String(b.name_en || b.name_fr || '').trim(),
      String(b.name_ar || '').trim(),
      String(b.description_fr || '').trim(),
      String(b.description_en || b.description_fr || '').trim(),
      String(b.description_ar || '').trim(),
      Number(b.price || 0),
      b.pricing_type === 'flat' ? 'flat' : 'per_day',
      b.active === false ? 0 : 1,
      Number(b.sort_order || 10)
    );
  const item = db
    .prepare('SELECT * FROM additional_services WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as any;
  res.status(201).json({ service: { ...item, active: Boolean(item.active) } });
});

app.put('/api/admin/additional-services/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const b = req.body || {};
  db.prepare(
    `UPDATE additional_services
     SET name_fr = ?, name_en = ?, name_ar = ?, description_fr = ?, description_en = ?, description_ar = ?,
         price = ?, pricing_type = ?, active = ?
     WHERE id = ?`
  ).run(
    String(b.name_fr || '').trim(),
    String(b.name_en || b.name_fr || '').trim(),
    String(b.name_ar || '').trim(),
    String(b.description_fr || '').trim(),
    String(b.description_en || b.description_fr || '').trim(),
    String(b.description_ar || '').trim(),
    Number(b.price || 0),
    b.pricing_type === 'flat' ? 'flat' : 'per_day',
    b.active === false ? 0 : 1,
    id
  );
  const item = db.prepare('SELECT * FROM additional_services WHERE id = ?').get(id) as any;
  res.json({ service: { ...item, active: Boolean(item.active) } });
});

app.delete('/api/admin/additional-services/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM additional_services WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// Ensure unmatched /api/* routes never fall through to SPA HTML
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Route API introuvable.' });
});

// Multer & API error handler
app.use('/api', (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(400).json({ error: err?.message || 'Requête invalide.' });
});

// ==================== SEO ENDPOINTS (/robots.txt, /sitemap.xml) ====================

app.get('/robots.txt', (req, res) => {
  const origin = resolveRequestOrigin(req);
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(buildRobotsTxt(origin));
});

app.get('/sitemap.xml', (req, res) => {
  const origin = resolveRequestOrigin(req);
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=1800');
  res.send(buildSitemapXml(origin, db));
});

// ==================== FRONTEND SERVING (VITE DEV / DIST PROD) ====================

function resolveDistDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'dist'),
    path.resolve(process.cwd(), '..', 'dist'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return candidates[0];
}

function attachProductionStaticAndSpa(): void {
  const distDir = resolveDistDir();
  const distIndexPath = path.join(distDir, 'index.html');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir, { index: false }));
  }
  app.get('*', (req, res, next) => {
    if (!shouldHandleSeoHtmlRequest(req)) {
      return next();
    }
    const redirectTarget = getCanonicalRedirectTarget(req.path);
    if (redirectTarget) {
      const qs = req.originalUrl.includes('?')
        ? req.originalUrl.slice(req.originalUrl.indexOf('?'))
        : '';
      return res.redirect(301, `${redirectTarget}${qs}`);
    }
    if (!fs.existsSync(distIndexPath)) {
      return next();
    }
    const rawHtml = fs.readFileSync(distIndexPath, 'utf-8');
    const { html, route, notFound } = renderSeoHtml(rawHtml, req, db);
    if (!route.indexable || notFound) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    res
      .status(notFound ? 404 : 200)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      .send(html);
  });
}

if (isVercelRuntime) {
  attachProductionStaticAndSpa();
}

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const viteReady = createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    viteReady.catch((err) => {
      console.error('Failed to initialize Vite dev server:', err);
    });

    app.use(async (req, res, next) => {
      if (!shouldHandleSeoHtmlRequest(req)) {
        return next();
      }
      let vite: Awaited<typeof viteReady> | null = null;
      try {
        const redirectTarget = getCanonicalRedirectTarget(req.path);
        if (redirectTarget) {
          const qs = req.originalUrl.includes('?')
            ? req.originalUrl.slice(req.originalUrl.indexOf('?'))
            : '';
          return res.redirect(301, `${redirectTarget}${qs}`);
        }
        vite = await viteReady;
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const { html, route, notFound } = renderSeoHtml(transformed, req, db);
        if (!route.indexable || notFound) {
          res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        }
        res
          .status(notFound ? 404 : 200)
          .setHeader('Content-Type', 'text/html; charset=utf-8')
          .end(html);
      } catch (err) {
        if (vite) vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    app.use((req, res, next) => {
      viteReady
        .then((vite) => vite.middlewares(req, res, next))
        .catch(next);
    });
  } else {
    attachProductionStaticAndSpa();
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BN.LOC server running on http://0.0.0.0:${PORT}`);
  });
}

const isDirectExecution =
  !isVercelRuntime &&
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  startServer();
}

export { app };
export default app;


