import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hashPassword } from './auth';
import {
  addDaysISO,
  calculatePeakConcurrentReservations,
  checkVehiclePeriodConflicts,
  getFullyBookedRanges,
  todayISO,
} from '../src/lib/rentalLogic';
import type {
  ReservationStatus,
  TransmissionType,
  Vehicle,
  VehicleStatus,
  VehicleTransmissionOption,
  WebsiteSettings,
} from '../src/types/rental';

const isVercelRuntime = Boolean(process.env.VERCEL);

function findBundledDataDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'data'),
    path.resolve(process.cwd(), '..', 'data'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'bnloc.db'))) {
      return dir;
    }
  }
  return candidates[0];
}

function resolveDatabasePath(): string {
  const explicitDbPath = process.env.DATABASE_PATH?.trim();
  if (explicitDbPath) {
    const resolved = path.resolve(explicitDbPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    return resolved;
  }

  const explicitDataDir = process.env.DATA_DIR?.trim();
  if (explicitDataDir) {
    const resolvedDir = path.resolve(explicitDataDir);
    fs.mkdirSync(resolvedDir, { recursive: true });
    return path.join(resolvedDir, 'bnloc.db');
  }

  if (isVercelRuntime) {
    const tmpDir = path.join(os.tmpdir(), 'bnloc-data');
    const tmpDbPath = path.join(tmpDir, 'bnloc.db');
    if (!fs.existsSync(tmpDbPath)) {
      fs.mkdirSync(tmpDir, { recursive: true });
      const bundledDir = findBundledDataDir();
      const bundledDb = path.join(bundledDir, 'bnloc.db');
      if (fs.existsSync(bundledDb)) {
        fs.copyFileSync(bundledDb, tmpDbPath);
        for (const suffix of ['-wal', '-shm']) {
          const srcSidecar = `${bundledDb}${suffix}`;
          if (fs.existsSync(srcSidecar) && fs.statSync(srcSidecar).size > 0) {
            fs.copyFileSync(srcSidecar, `${tmpDbPath}${suffix}`);
          }
        }
      }
    }
    return tmpDbPath;
  }

  const dataDir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return path.join(dataDir, 'bnloc.db');
}

const DB_PATH = resolveDatabasePath();
export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('synchronous = FULL');
db.pragma('foreign_keys = ON');

export const DEFAULT_SETTINGS: WebsiteSettings = {
  agency_name: 'BN.LOC',
  slogan: 'Location de Voiture',
  logo_url: '/assets/bnloc-logo-wide-2x.png',
  phone: '+212 777882400',
  whatsapp: '+212 777882400',
  email: 'contact@bnloc.com',
  address: 'Gh1 N°20 Imm9, Jardins Abrar, 4eme Etage, Mhamid, Marrakech 40000',
  city: '',
  google_maps_url: 'https://maps.app.goo.gl/j8e2zXNxcrYMU4MJ9',
  opening_hours: '24h/24 et 7j/7',
  facebook_url: 'https://www.facebook.com/bnloc.voitures',
  instagram_url: 'https://www.instagram.com/bnlocation/',
  currency: 'MAD',
  rate_eur: 0.09,
  rate_usd: 0.095,
  rate_gbp: 0.085,
  supported_languages: ['fr', 'en', 'ar'],
  min_rental_days: 1,
  deposit_amount_mad: 5000,
  cancellation_policy_fr:
    'Annulation gratuite jusqu’à 48 heures avant la prise en charge. Au-delà, des frais équivalents à une journée de location peuvent s’appliquer.',
  cancellation_policy_en:
    'Free cancellation up to 48 hours prior to pickup. Within 48 hours, a fee equivalent to one rental day may apply.',
  cancellation_policy_ar:
    'إلغاء مجاني حتى 48 ساعة قبل موعد الاستلام. بعد ذلك قد تُطبق رسوم تعادل يوم إيجار واحد.',
  rental_conditions_fr:
    'Conducteur âgé de 21 ans minimum, titulaire d’un permis de conduire valide depuis au moins 1 an. Passeport ou CIN requis à la remise des clés. Kilométrage illimité dès 3 jours de location.',
  rental_conditions_en:
    'Minimum driver age 21 with a valid driving license held for at least 1 year. Passport or national ID required at handover. Unlimited mileage on rentals of 3+ days.',
  rental_conditions_ar:
    'العمر الأدنى للسائق 21 سنة مع رخصة قيادة سارية المفعول لمدة سنة واحدة على الأقل. جواز السفر أو البطاقة الوطنية مطلوبة عند التسليم. كيلومترات غير محدودة ابتداءً من 3 أيام.',
  airport_delivery_enabled: true,
  airport_delivery_fee: 0,
  hotel_delivery_enabled: true,
  hotel_delivery_fee: 0,
  locations: [
    'Aéroport Marrakech Menara',
    'Hôtel / Riad (Marrakech)',
    'Gare de Marrakech',
    'Agence BN.LOC',
    'Aéroport Mohammed V (Casablanca)',
    'Aéroport Agadir Al Massira',
  ],
  delivery_locations: [
    { id: 'loc-rak', name: 'Aéroport Marrakech Menara', type: 'Aéroport', fee: 0, active: true },
    { id: 'loc-hotel', name: 'Hôtel / Riad (Marrakech)', type: 'Hôtel', fee: 0, active: true },
    { id: 'loc-train', name: 'Gare de Marrakech', type: 'Gare', fee: 0, active: true },
    { id: 'loc-agency', name: 'Agence BN.LOC', type: 'Agence', fee: 0, active: true },
    { id: 'loc-cmn', name: 'Aéroport Mohammed V (Casablanca)', type: 'Aéroport', fee: 700, active: true },
    { id: 'loc-aga', name: 'Aéroport Agadir Al Massira', type: 'Aéroport', fee: 600, active: true },
  ],
};

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'super_admin',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      brand TEXT NOT NULL,
      model TEXT NOT NULL,
      year INTEGER NOT NULL DEFAULT 2025,
      category TEXT NOT NULL,
      daily_price REAL NOT NULL,
      transmission TEXT NOT NULL,
      fuel_type TEXT NOT NULL,
      seats INTEGER NOT NULL DEFAULT 5,
      air_conditioning INTEGER NOT NULL DEFAULT 1,
      luggage_capacity INTEGER NOT NULL DEFAULT 3,
      insurance_info TEXT NOT NULL DEFAULT 'Assurance responsabilité civile incluse',
      description_fr TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      description_ar TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'available',
      license_plate TEXT NOT NULL DEFAULT '',
      featured INTEGER NOT NULL DEFAULT 0,
      total_quantity INTEGER NOT NULL DEFAULT 1,
      display_order INTEGER NOT NULL DEFAULT 0,
      images_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'Maroc',
      driver_license_number TEXT NOT NULL DEFAULT '',
      document_filename TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS insurance_options (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_fr TEXT NOT NULL,
      name_en TEXT NOT NULL,
      name_ar TEXT NOT NULL,
      description_fr TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      description_ar TEXT NOT NULL DEFAULT '',
      daily_price REAL NOT NULL DEFAULT 0,
      coverage_details TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS additional_services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name_fr TEXT NOT NULL,
      name_en TEXT NOT NULL,
      name_ar TEXT NOT NULL,
      description_fr TEXT NOT NULL DEFAULT '',
      description_en TEXT NOT NULL DEFAULT '',
      description_ar TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL DEFAULT 0,
      pricing_type TEXT NOT NULL DEFAULT 'per_day',
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS reservations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT NOT NULL UNIQUE,
      vehicle_id INTEGER,
      customer_id INTEGER NOT NULL,
      pickup_date TEXT NOT NULL,
      return_date TEXT NOT NULL,
      pickup_location TEXT NOT NULL,
      return_location TEXT NOT NULL,
      days_count INTEGER NOT NULL,
      daily_rate REAL NOT NULL,
      base_price REAL NOT NULL,
      insurance_option_id INTEGER,
      insurance_name TEXT NOT NULL DEFAULT '',
      insurance_price REAL NOT NULL DEFAULT 0,
      extras_json TEXT NOT NULL DEFAULT '[]',
      extras_price REAL NOT NULL DEFAULT 0,
      total_price REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      payment_status TEXT NOT NULL DEFAULT 'unpaid',
      notes TEXT NOT NULL DEFAULT '',
      archived_vehicle_name TEXT NOT NULL DEFAULT '',
      archived_vehicle_brand TEXT NOT NULL DEFAULT '',
      archived_vehicle_image TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT,
      FOREIGN KEY (insurance_option_id) REFERENCES insurance_options(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reservation_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'MAD',
      method TEXT NOT NULL DEFAULT 'Espèces',
      status TEXT NOT NULL DEFAULT 'completed',
      reference_note TEXT NOT NULL DEFAULT '',
      paid_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS maintenance_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'scheduled',
      cost REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS vehicle_availability (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_id INTEGER NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      type TEXT NOT NULL,
      reference_id INTEGER,
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS website_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notification_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reservation_id INTEGER,
      channel TEXT NOT NULL,
      recipient TEXT NOT NULL,
      event_type TEXT NOT NULL,
      status TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      whatsapp TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicle_transmissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_id INTEGER NOT NULL,
      transmission TEXT NOT NULL CHECK (transmission IN ('Manuelle', 'Automatique')),
      enabled INTEGER NOT NULL DEFAULT 1,
      daily_price REAL NOT NULL DEFAULT 0,
      total_quantity INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'available',
      images_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(vehicle_id, transmission),
      FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS hotels_riads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL CHECK (category IN ('Hotels & Resorts', 'Riads')),
      area TEXT NOT NULL DEFAULT 'Marrakech',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_reservations_vehicle_dates ON reservations(vehicle_id, pickup_date, return_date);
    CREATE INDEX IF NOT EXISTS idx_reservations_status ON reservations(status);
    CREATE INDEX IF NOT EXISTS idx_maintenance_vehicle_dates ON maintenance_schedules(vehicle_id, start_date, end_date);
    CREATE INDEX IF NOT EXISTS idx_availability_vehicle ON vehicle_availability(vehicle_id, start_date, end_date);
    CREATE INDEX IF NOT EXISTS idx_vehicle_transmissions_veh ON vehicle_transmissions(vehicle_id);
    CREATE INDEX IF NOT EXISTS idx_hotels_riads_cat ON hotels_riads(category);
  `);

  runSafeMigrations();
  ensureReservationsNullableVehicleV1();
  seedInitialData();
  seedHotelsRiadsDb();
  ensureCatalogV2Sync();
  ensureAllVehiclesAvailableSync();
  ensureLocationsCleanedV1();
  ensureInsuranceTextV2();
  ensureInsuranceTextV3();
  ensureInsuranceTextV4();
  ensureHotelRiadLocationV1();
  ensureBrandNameBnLocV1();
  ensureLocationPricingV1();
  ensureLocationPricingV2();
  ensureFleet13AndTransmissionsV1();
  ensureFleet13OnlyReplaceV2();
  ensureVehicleDisplayOrderV1();
  ensureFleet8OnlyReplaceV1();
  ensureFleet8PricingV3();
  ensureDaciaDuster6PhotosV1();
  ensureDaciaSandero6PhotosV1();
  ensureHyundaiTucson6PhotosV1();
  ensureKiaCarnival6PhotosV1();
  ensureKiaSportage6PhotosV1();
  ensurePeugeot208PhotosV1();
  ensureRenaultClio56PhotosV1();
  ensureRenaultKardian6PhotosV1();
  ensurePestanaCr7V1();
  ensureContactAndRatesV1();
  ensureRatesV2();
  ensureFleetQuantity500V1();
  ensureWhatsappNumberV1();
  ensurePhoneNumberV1();
  ensureHyundaiTucsonSlugV1();
  ensureValidAssetPathsV1();
  ensureHyundaiTucson2026UpdateV2();
  ensurePeugeot2082026UpdateV2();
  ensureKiaSportage2026UpdateV2();
  ensureKiaCarnival2026UpdateV2();
  ensureDaciaLoganRemovedV1();
  ensureDaciaSandero2024UpdateV2();
  ensureDaciaDuster2024UpdateV2();
  ensureRenaultClio52025UpdateV2();
  ensureRenaultKardian2025UpdateV2();
  ensureDaciaDusterInteriorPhotoUpdateV3();
  ensureDualFuelCleanBaseFuelV1();
  ensureVehiclePhotosRestoredWebpV1();
}

const HYUNDAI_TUCSON_2026_PHOTOS = [
  '/assets/aistudio/1_6943f9d7.webp',
  '/assets/aistudio/2_d92ca47f.webp',
  '/assets/aistudio/3_42306dae.webp',
  '/assets/aistudio/4_dfcd3378.webp',
  '/assets/aistudio/5_c3ce838c.webp',
  '/assets/aistudio/6_a06f1dcc.webp',
];

function ensureHyundaiTucson2026UpdateV2(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'hyundai_tucson_2026_update_v2'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const descriptionFr =
    'Un SUV moderne et spacieux alliant design élégant, excellent confort et technologie avancée. Sa boîte automatique fluide rend chaque trajet agréable, aussi bien en ville que pour explorer le Maroc. Idéal pour les familles et les longs voyages.';
  const descriptionEn =
    'A modern and spacious SUV combining elegant design, excellent comfort and advanced technology. Its smooth automatic transmission makes every journey enjoyable, whether driving around the city or exploring Morocco. Ideal for families and long-distance travel.';
  const descriptionAr =
    'سيارة دفع رباعي عصرية وواسعة تجمع بين التصميم الأنيق والراحة الفائقة والتكنولوجيا المتطورة. ناقل حركتها الأوتوماتيكي السلس يجعل كل رحلة ممتعة، سواء داخل المدينة أو لاستكشاف المغرب. مثالية للعائلات والرحلات الطويلة.';

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (nameNorm.includes('hyundai tucson') || bmNorm.includes('hyundai tucson')) {
        db.prepare(
          `UPDATE vehicles
           SET year = 2026,
               transmission = 'Automatique',
               description_fr = ?,
               description_en = ?,
               description_ar = ?,
               images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          descriptionFr,
          descriptionEn,
          descriptionAr,
          JSON.stringify(HYUNDAI_TUCSON_2026_PHOTOS),
          row.id
        );

        db.prepare(
          `UPDATE vehicle_transmissions
           SET images_json = '[]',
               enabled = CASE WHEN transmission = 'Automatique' THEN 1 ELSE 0 END,
               updated_at = datetime('now')
           WHERE vehicle_id = ?`
        ).run(row.id);

        recomputeVehicleSummaryFromTransmissions(row.id);
        syncVehicleAvailabilityAndStatus(row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('hyundai_tucson_2026_update_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

const PEUGEOT_208_2026_PHOTOS = [
  '/assets/aistudio/1_66d7ee6d.webp',
  '/assets/aistudio/2_cd516270.webp',
  '/assets/aistudio/3_3374e20d.webp',
  '/assets/aistudio/4_6170db84.webp',
  '/assets/aistudio/5_f5b9681e.webp',
  '/assets/aistudio/6_07facab4.webp',
];

function ensurePeugeot2082026UpdateV2(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'peugeot_208_2026_update_v2'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const descriptionFr =
    "Une citadine élégante et compacte offrant une excellente maniabilité, un design moderne et une conduite confortable. Facile à garer et pratique pour les trajets quotidiens, c'est un excellent choix pour découvrir Marrakech et ses environs.";
  const descriptionEn =
    'A stylish and compact city car offering excellent manoeuvrability, modern design and comfortable driving. Easy to park and practical for everyday journeys, making it a great choice for discovering Marrakech and its surroundings.';
  const descriptionAr =
    'سيارة مدينة أنيقة ومدمجة توفر سهولة ممتازة في المناورة، وتصميماً عصرياً وقيادة مريحة. سهلة الركن وعملية للتنقلات اليومية، مما يجعلها خياراً رائعاً لاكتشاف مراكش ونواحيها.';

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (nameNorm.includes('peugeot 208') || bmNorm.includes('peugeot 208')) {
        db.prepare(
          `UPDATE vehicles
           SET year = 2026,
               transmission = 'Manuelle',
               fuel_type = 'Diesel',
               description_fr = ?,
               description_en = ?,
               description_ar = ?,
               images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          descriptionFr,
          descriptionEn,
          descriptionAr,
          JSON.stringify(PEUGEOT_208_2026_PHOTOS),
          row.id
        );

        db.prepare(
          `UPDATE vehicle_transmissions
           SET images_json = '[]',
               enabled = CASE WHEN transmission = 'Manuelle' THEN 1 ELSE 0 END,
               updated_at = datetime('now')
           WHERE vehicle_id = ?`
        ).run(row.id);

        recomputeVehicleSummaryFromTransmissions(row.id);
        syncVehicleAvailabilityAndStatus(row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('peugeot_208_2026_update_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

const KIA_SPORTAGE_2026_PHOTOS = [
  '/assets/aistudio/1_1da87557.webp',
  '/assets/aistudio/2_a9924350.webp',
  '/assets/aistudio/3_aa57d55d.webp',
  '/assets/aistudio/4_dcd4ea56.webp',
  '/assets/aistudio/5_a3077234.webp',
  '/assets/aistudio/6_196bf6e2.jpeg',
];

function ensureKiaSportage2026UpdateV2(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'kia_sportage_2026_update_v2'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const descriptionFr =
    'Découvrez le confort et la polyvalence avec le Kia Sportage. Ce SUV raffiné offre un intérieur spacieux, un style élégant et une expérience de conduite agréable. Idéal pour les vacances en famille, la conduite en ville et les longs trajets à travers le Maroc.';
  const descriptionEn =
    'Discover comfort and versatility with the Kia Sportage. This sophisticated SUV offers a spacious interior, attractive styling and a comfortable driving experience. Perfect for family holidays, city driving and road trips across Morocco.';
  const descriptionAr =
    'اكتشف الراحة وتعدد الاستخدامات مع كيا سبورتاج. توفر هذه السيارة الرياضية متعددة الاستخدامات تصميماً جذاباً ومقصورة رحبة وتجربة قيادة مريحة. مثالية لعطلات العائلة والقيادة داخل المدينة والرحلات البرية عبر المغرب.';

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (nameNorm.includes('kia sportage') || bmNorm.includes('kia sportage')) {
        db.prepare(
          `UPDATE vehicles
           SET year = 2026,
               transmission = 'Automatique',
               description_fr = ?,
               description_en = ?,
               description_ar = ?,
               images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          descriptionFr,
          descriptionEn,
          descriptionAr,
          JSON.stringify(KIA_SPORTAGE_2026_PHOTOS),
          row.id
        );

        db.prepare(
          `UPDATE vehicle_transmissions
           SET images_json = '[]',
               enabled = CASE WHEN transmission = 'Automatique' THEN 1 ELSE 0 END,
               updated_at = datetime('now')
           WHERE vehicle_id = ?`
        ).run(row.id);

        recomputeVehicleSummaryFromTransmissions(row.id);
        syncVehicleAvailabilityAndStatus(row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('kia_sportage_2026_update_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

const KIA_CARNIVAL_2026_PHOTOS = [
  '/assets/aistudio/1_8b2a79ed.webp',
  '/assets/aistudio/2_dff3b6cb.webp',
  '/assets/aistudio/3_95ae9ae3.webp',
  '/assets/aistudio/4_147ed5a5.webp',
  '/assets/aistudio/5_20da1c49.webp',
  '/assets/aistudio/6_a61ff43d.webp',
];

function ensureKiaCarnival2026UpdateV2(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'kia_carnival_2026_update_v2'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const descriptionFr =
    "Profitez d'un espace généreux et d'un grand confort avec le Kia Carnival, conçu pour les familles et les voyages en groupe. Son habitacle spacieux, son agencement de sièges pratique et sa boîte automatique fluide en font un excellent choix pour les transferts aéroport, les vacances et les longs trajets.";
  const descriptionEn =
    'Enjoy spaciousness and comfort with the Kia Carnival, designed for families and group travel. Its generous cabin, practical seating arrangement and smooth automatic transmission make it an excellent choice for airport transfers, holidays and long journeys.';
  const descriptionAr =
    'استمتع بالمساحة الواسعة والراحة الفائقة مع كيا كارنيفال المصممة للعائلات ورحلات المجموعات. مقصورتها الرحبة، وترتيب مقاعدها العملي، وناقل حركتها الأوتوماتيكي السلس تجعلها خياراً ممتازاً لتنقلات المطار والعطلات والرحلات الطويلة.';

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (nameNorm.includes('kia carnival') || bmNorm.includes('kia carnival')) {
        db.prepare(
          `UPDATE vehicles
           SET year = 2026,
               transmission = 'Automatique',
               description_fr = ?,
               description_en = ?,
               description_ar = ?,
               images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          descriptionFr,
          descriptionEn,
          descriptionAr,
          JSON.stringify(KIA_CARNIVAL_2026_PHOTOS),
          row.id
        );

        db.prepare(
          `UPDATE vehicle_transmissions
           SET images_json = '[]',
               enabled = CASE WHEN transmission = 'Automatique' THEN 1 ELSE 0 END,
               updated_at = datetime('now')
           WHERE vehicle_id = ?`
        ).run(row.id);

        recomputeVehicleSummaryFromTransmissions(row.id);
        syncVehicleAvailabilityAndStatus(row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('kia_carnival_2026_update_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensureDaciaLoganRemovedV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'dacia_logan_removed_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (nameNorm.includes('dacia logan') || bmNorm.includes('dacia logan')) {
        db.prepare(
          `UPDATE reservations
           SET archived_vehicle_name = CASE WHEN archived_vehicle_name = '' THEN ? ELSE archived_vehicle_name END,
               archived_vehicle_brand = CASE WHEN archived_vehicle_brand = '' THEN ? ELSE archived_vehicle_brand END,
               vehicle_id = NULL
           WHERE vehicle_id = ?`
        ).run(String(row.name || ''), String(row.brand || ''), row.id);

        db.prepare('DELETE FROM maintenance_schedules WHERE vehicle_id = ?').run(row.id);
        db.prepare('DELETE FROM vehicle_availability WHERE vehicle_id = ?').run(row.id);
        db.prepare('DELETE FROM vehicle_transmissions WHERE vehicle_id = ?').run(row.id);
        db.prepare('DELETE FROM vehicles WHERE id = ?').run(row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('dacia_logan_removed_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

const DACIA_SANDERO_2024_PHOTOS = [
  '/assets/aistudio/1_a859ca39.webp',
  '/assets/aistudio/2_21ca4c5a.webp',
  '/assets/aistudio/3_753690eb.webp',
  '/assets/aistudio/4_f22c00a4.webp',
  '/assets/aistudio/5_f4563623.webp',
  '/assets/aistudio/6_62f06801.webp',
];

function ensureDaciaSandero2024UpdateV2(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'dacia_sandero_2024_update_v2'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const descriptionFr =
    'Une voiture pratique et économique offrant des sièges confortables, un coffre généreux et une prise en main facile. Un choix fiable pour les trajets quotidiens, les visites en ville et les longs voyages à travers le Maroc.';
  const descriptionEn =
    'A practical and economical sedan offering comfortable seating, generous luggage space and easy handling. A reliable choice for everyday transportation, city visits and longer journeys throughout Morocco.';
  const descriptionAr =
    'سيارة عملية واقتصادية توفر مقاعد مريحة ومساحة أمتعة رحبة وسهولة في القيادة. خيار موثوق للتنقلات اليومية وزيارة المدن والرحلات الطويلة عبر المغرب.';

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (nameNorm.includes('dacia sandero') || bmNorm.includes('dacia sandero')) {
        db.prepare(
          `UPDATE vehicles
           SET year = 2024,
               transmission = 'Manuelle',
               description_fr = ?,
               description_en = ?,
               description_ar = ?,
               images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          descriptionFr,
          descriptionEn,
          descriptionAr,
          JSON.stringify(DACIA_SANDERO_2024_PHOTOS),
          row.id
        );

        db.prepare(
          `UPDATE vehicle_transmissions
           SET images_json = '[]',
               enabled = CASE WHEN transmission = 'Manuelle' THEN 1 ELSE enabled END,
               updated_at = datetime('now')
           WHERE vehicle_id = ?`
        ).run(row.id);

        recomputeVehicleSummaryFromTransmissions(row.id);
        syncVehicleAvailabilityAndStatus(row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('dacia_sandero_2024_update_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

const DACIA_DUSTER_2024_PHOTOS = [
  '/assets/aistudio/1_d00a6d72.webp',
  '/assets/aistudio/2_0e077adb.webp',
  '/assets/aistudio/3_e79767d2.webp',
  '/assets/aistudio/4_7375ec17.webp',
  '/assets/aistudio/5555_a6a93f7d.webp',
  '/assets/aistudio/6_e2b91d9a.webp',
];

function ensureDaciaDuster2024UpdateV2(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'dacia_duster_2024_update_v2'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const descriptionFr =
    "Le Dacia Duster est un SUV polyvalent conçu pour le confort et l'aventure. Avec sa position de conduite surélevée, son habitacle spacieux et son design pratique, il est idéal pour explorer les villes marocaines, les routes de campagne et les destinations de montagne.";
  const descriptionEn =
    'The Dacia Duster is a versatile SUV built for comfort and adventure. With its elevated driving position, spacious cabin and practical design, it is perfect for exploring Moroccan cities, countryside roads and mountain destinations.';
  const descriptionAr =
    'داسيا داستر سيارة دفع رباعي متعددة الاستخدامات صُممت للراحة والمغامرة. بفضل وضعية القيادة المرتفعة ومقصورتها الرحبة وتصميمها العملي، فهي مثالية لاستكشاف المدن المغربية والطرق الريفية والوجهات الجبلية.';

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (nameNorm.includes('dacia duster') || bmNorm.includes('dacia duster')) {
        db.prepare(
          `UPDATE vehicles
           SET year = 2024,
               transmission = 'Manuelle',
               description_fr = ?,
               description_en = ?,
               description_ar = ?,
               images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          descriptionFr,
          descriptionEn,
          descriptionAr,
          JSON.stringify(DACIA_DUSTER_2024_PHOTOS),
          row.id
        );

        db.prepare(
          `UPDATE vehicle_transmissions
           SET images_json = '[]',
               enabled = 1,
               updated_at = datetime('now')
           WHERE vehicle_id = ?`
        ).run(row.id);

        recomputeVehicleSummaryFromTransmissions(row.id);
        syncVehicleAvailabilityAndStatus(row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('dacia_duster_2024_update_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensureDaciaDusterInteriorPhotoUpdateV3(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'dacia_duster_interior_photo_v3'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (nameNorm.includes('dacia duster') || bmNorm.includes('dacia duster')) {
        db.prepare(
          `UPDATE vehicles
           SET images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(JSON.stringify(DACIA_DUSTER_2024_PHOTOS), row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('dacia_duster_interior_photo_v3', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensureDualFuelCleanBaseFuelV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'dual_fuel_clean_base_fuel_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model, transmission, fuel_type FROM vehicles ORDER BY id ASC')
      .all() as Array<{
      id: number;
      name: string;
      brand: string;
      model: string;
      transmission: string;
      fuel_type: string;
    }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      const isDualFuel =
        nameNorm.includes('clio 5') ||
        bmNorm.includes('clio 5') ||
        nameNorm.includes('kardian') ||
        bmNorm.includes('kardian') ||
        nameNorm.includes('duster') ||
        bmNorm.includes('duster') ||
        nameNorm.includes('sandero') ||
        bmNorm.includes('sandero');

      if (isDualFuel || String(row.fuel_type || '').includes('/')) {
        const cleanFuel = row.transmission === 'Automatique' ? 'Essence' : 'Diesel';
        db.prepare(
          `UPDATE vehicles SET fuel_type = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(cleanFuel, row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('dual_fuel_clean_base_fuel_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensureVehiclePhotosRestoredWebpV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'vehicle_photos_restored_webp_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const photoMap: Array<{ tokens: string[]; photos: string[] }> = [
    { tokens: ['hyundai tucson'], photos: HYUNDAI_TUCSON_2026_PHOTOS },
    { tokens: ['peugeot 208'], photos: PEUGEOT_208_2026_PHOTOS },
    { tokens: ['kia sportage'], photos: KIA_SPORTAGE_2026_PHOTOS },
    { tokens: ['kia carnival'], photos: KIA_CARNIVAL_2026_PHOTOS },
    { tokens: ['dacia sandero'], photos: DACIA_SANDERO_2024_PHOTOS },
    { tokens: ['dacia duster'], photos: DACIA_DUSTER_2024_PHOTOS },
    { tokens: ['renault clio 5', 'clio 5'], photos: RENAULT_CLIO_5_2025_PHOTOS },
    { tokens: ['renault kardian'], photos: RENAULT_KARDIAN_2025_PHOTOS },
  ];

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      const match = photoMap.find((m) =>
        m.tokens.some((tok) => nameNorm.includes(tok) || bmNorm.includes(tok))
      );
      if (match) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(match.photos), row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('vehicle_photos_restored_webp_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

const RENAULT_CLIO_5_2025_PHOTOS = [
  '/assets/aistudio/1_e6b65669.webp',
  '/assets/aistudio/2_b65b144e.webp',
  '/assets/aistudio/3_8caa62fc.webp',
  '/assets/aistudio/4_3d36c0d8.webp',
  '/assets/aistudio/5_d8185810.webp',
  '/assets/aistudio/6_1b485343.webp',
];

function ensureRenaultClio52025UpdateV2(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'renault_clio5_2025_update_v2'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const descriptionFr =
    'Une citadine compacte moderne et confortable alliant style élégant, faible consommation et prise en main facile. La Renault Clio 5 est idéale pour les couples, les petites familles et les voyageurs recherchant une voiture pratique pour la ville et les longs trajets.';
  const descriptionEn =
    'A modern and comfortable compact car combining elegant styling, fuel efficiency and easy handling. The Renault Clio 5 is ideal for couples, small families and travellers looking for a practical car for city driving and road trips.';
  const descriptionAr =
    'سيارة مدمجة عصرية ومريحة تجمع بين التصميم الأنيق وكفاءة استهلاك الوقود وسهولة القيادة. تُعد رينو كليو 5 مثالية للأزواج والعائلات الصغيرة والمسافرين الباحثين عن سيارة عملية للقيادة داخل المدينة والرحلات البرية.';

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (
        nameNorm.includes('renault clio 5') ||
        nameNorm.includes('clio 5') ||
        bmNorm.includes('renault clio 5')
      ) {
        db.prepare(
          `UPDATE vehicles
           SET year = 2025,
               transmission = 'Manuelle',
               description_fr = ?,
               description_en = ?,
               description_ar = ?,
               images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          descriptionFr,
          descriptionEn,
          descriptionAr,
          JSON.stringify(RENAULT_CLIO_5_2025_PHOTOS),
          row.id
        );

        db.prepare(
          `UPDATE vehicle_transmissions
           SET images_json = '[]',
               enabled = 1,
               updated_at = datetime('now')
           WHERE vehicle_id = ?`
        ).run(row.id);

        recomputeVehicleSummaryFromTransmissions(row.id);
        syncVehicleAvailabilityAndStatus(row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('renault_clio5_2025_update_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

const RENAULT_KARDIAN_2025_PHOTOS = [
  '/assets/aistudio/1_78130ea5.webp',
  '/assets/aistudio/2_4c285981.webp',
  '/assets/aistudio/3_521fadd5.webp',
  '/assets/aistudio/4_e4e5ddb8.webp',
  '/assets/aistudio/5_f649a6e4.webp',
  '/assets/aistudio/6_fbe57f98.webp',
];

function ensureRenaultKardian2025UpdateV2(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'renault_kardian_2025_update_v2'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const descriptionFr =
    'Découvrez le moderne Renault Kardian, un SUV compact élégant offrant un habitacle confortable, un design contemporain et une polyvalence pratique. Sa position de conduite surélevée et ses dimensions compactes le rendent idéal aussi bien pour la conduite urbaine que pour découvrir le Maroc.';
  const descriptionEn =
    'Experience the modern Renault Kardian, a stylish compact SUV offering a comfortable cabin, contemporary design and practical versatility. Its elevated driving position and compact dimensions make it suitable for both urban driving and discovering Morocco.';
  const descriptionAr =
    'اكتشف رينو كارديان العصرية، سيارة دفع رباعي مدمجة وأنيقة توفر مقصورة مريحة وتصميماً عصرياً ومرونة عملية. وبفضل وضعية القيادة المرتفعة وأبعادها المدمجة، فهي مثالية للقيادة داخل المدينة ولاكتشاف المغرب.';

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (nameNorm.includes('renault kardian') || bmNorm.includes('renault kardian')) {
        db.prepare(
          `UPDATE vehicles
           SET year = 2025,
               transmission = 'Manuelle',
               description_fr = ?,
               description_en = ?,
               description_ar = ?,
               images_json = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          descriptionFr,
          descriptionEn,
          descriptionAr,
          JSON.stringify(RENAULT_KARDIAN_2025_PHOTOS),
          row.id
        );

        db.prepare(
          `UPDATE vehicle_transmissions
           SET images_json = '[]',
               enabled = 1,
               updated_at = datetime('now')
           WHERE vehicle_id = ?`
        ).run(row.id);

        recomputeVehicleSummaryFromTransmissions(row.id);
        syncVehicleAvailabilityAndStatus(row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('renault_kardian_2025_update_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensureHyundaiTucsonSlugV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'hyundai_tucson_slug_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  db.transaction(() => {
    const existingClean = db
      .prepare("SELECT id FROM vehicles WHERE slug = 'hyundai-tucson'")
      .get() as { id: number } | undefined;

    if (!existingClean) {
      db.prepare(
        `UPDATE vehicles
         SET slug = 'hyundai-tucson', updated_at = datetime('now')
         WHERE slug = 'hyundai-tucson-2023'`
      ).run();
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('hyundai_tucson_slug_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensurePhoneNumberV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'phone_777882400_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  db.transaction(() => {
    upsert.run('phone', '+212 777882400');
    upsert.run('phone_777882400_v1', '1');
  })();
}

function ensureWhatsappNumberV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'whatsapp_777882400_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  db.transaction(() => {
    upsert.run('whatsapp', '+212 777882400');
    upsert.run('whatsapp_777882400_v1', '1');
  })();
}

function addColumnIfMissing(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function runSafeMigrations(): void {
  addColumnIfMissing('vehicles', 'doors', 'INTEGER NOT NULL DEFAULT 4');
  addColumnIfMissing('vehicles', 'active', 'INTEGER NOT NULL DEFAULT 1');
  addColumnIfMissing('vehicles', 'total_quantity', 'INTEGER NOT NULL DEFAULT 1');
  addColumnIfMissing('vehicles', 'display_order', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing('vehicle_transmissions', 'manual_status', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('reservations', 'pickup_time', "TEXT NOT NULL DEFAULT '10:00'");
  addColumnIfMissing('reservations', 'return_time', "TEXT NOT NULL DEFAULT '10:00'");
  addColumnIfMissing('reservations', 'flight_number', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('reservations', 'pickup_fee', 'REAL NOT NULL DEFAULT 0');
  addColumnIfMissing('reservations', 'return_fee', 'REAL NOT NULL DEFAULT 0');
  addColumnIfMissing('reservations', 'delivery_fee', 'REAL NOT NULL DEFAULT 0');
  addColumnIfMissing('reservations', 'discount_percent', 'REAL NOT NULL DEFAULT 0');
  addColumnIfMissing('reservations', 'discount_amount', 'REAL NOT NULL DEFAULT 0');
  addColumnIfMissing('reservations', 'insurance_original_price', 'REAL NOT NULL DEFAULT 0');
  addColumnIfMissing('reservations', 'insurance_discount_percent', 'REAL NOT NULL DEFAULT 0');
  addColumnIfMissing('reservations', 'insurance_discount_amount', 'REAL NOT NULL DEFAULT 0');
  addColumnIfMissing('reservations', 'transmission', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('reservations', 'archived_vehicle_name', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('reservations', 'archived_vehicle_brand', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('reservations', 'archived_vehicle_image', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('maintenance_schedules', 'transmission', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('vehicle_availability', 'transmission', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('hotels_riads', 'address', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('hotels_riads', 'latitude', 'REAL');
  addColumnIfMissing('hotels_riads', 'longitude', 'REAL');
}

function ensureReservationsNullableVehicleV1(): void {
  const cols = db.prepare('PRAGMA table_info(reservations)').all() as Array<{
    name: string;
    notnull: number;
  }>;
  const vehCol = cols.find((c) => c.name === 'vehicle_id');
  if (!vehCol || vehCol.notnull === 0) return;

  const colNames = cols.map((c) => c.name).join(', ');
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE reservations_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          reference TEXT NOT NULL UNIQUE,
          vehicle_id INTEGER,
          customer_id INTEGER NOT NULL,
          pickup_date TEXT NOT NULL,
          return_date TEXT NOT NULL,
          pickup_location TEXT NOT NULL,
          return_location TEXT NOT NULL,
          days_count INTEGER NOT NULL,
          daily_rate REAL NOT NULL,
          base_price REAL NOT NULL,
          insurance_option_id INTEGER,
          insurance_name TEXT NOT NULL DEFAULT '',
          insurance_price REAL NOT NULL DEFAULT 0,
          extras_json TEXT NOT NULL DEFAULT '[]',
          extras_price REAL NOT NULL DEFAULT 0,
          total_price REAL NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending',
          payment_status TEXT NOT NULL DEFAULT 'unpaid',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          pickup_time TEXT NOT NULL DEFAULT '10:00',
          return_time TEXT NOT NULL DEFAULT '10:00',
          flight_number TEXT NOT NULL DEFAULT '',
          pickup_fee REAL NOT NULL DEFAULT 0,
          return_fee REAL NOT NULL DEFAULT 0,
          delivery_fee REAL NOT NULL DEFAULT 0,
          discount_percent REAL NOT NULL DEFAULT 0,
          discount_amount REAL NOT NULL DEFAULT 0,
          insurance_original_price REAL NOT NULL DEFAULT 0,
          insurance_discount_percent REAL NOT NULL DEFAULT 0,
          insurance_discount_amount REAL NOT NULL DEFAULT 0,
          transmission TEXT NOT NULL DEFAULT '',
          archived_vehicle_name TEXT NOT NULL DEFAULT '',
          archived_vehicle_brand TEXT NOT NULL DEFAULT '',
          archived_vehicle_image TEXT NOT NULL DEFAULT '',
          FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL,
          FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT,
          FOREIGN KEY (insurance_option_id) REFERENCES insurance_options(id) ON DELETE SET NULL
        );
        INSERT INTO reservations_migrated (${colNames}) SELECT ${colNames} FROM reservations;
        DROP TABLE reservations;
        ALTER TABLE reservations_migrated RENAME TO reservations;
        CREATE INDEX IF NOT EXISTS idx_reservations_vehicle_dates ON reservations(vehicle_id, pickup_date, return_date);
        CREATE INDEX IF NOT EXISTS idx_reservations_status ON reservations(status);
      `);
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

function ensureCatalogV2Sync(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'catalog_v2_synced'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  // 1. Align settings with reference screenshots (delivery fees, exchange rates, contact info)
  const upsertSetting = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  const v2Settings: Record<string, unknown> = {
    slogan: DEFAULT_SETTINGS.slogan,
    phone: DEFAULT_SETTINGS.phone,
    whatsapp: DEFAULT_SETTINGS.whatsapp,
    address: DEFAULT_SETTINGS.address,
    city: DEFAULT_SETTINGS.city,
    google_maps_url: DEFAULT_SETTINGS.google_maps_url,
    opening_hours: DEFAULT_SETTINGS.opening_hours,
    facebook_url: DEFAULT_SETTINGS.facebook_url,
    instagram_url: DEFAULT_SETTINGS.instagram_url,
    rate_eur: DEFAULT_SETTINGS.rate_eur,
    rate_usd: DEFAULT_SETTINGS.rate_usd,
    rate_gbp: DEFAULT_SETTINGS.rate_gbp,
    airport_delivery_enabled: DEFAULT_SETTINGS.airport_delivery_enabled,
    airport_delivery_fee: DEFAULT_SETTINGS.airport_delivery_fee,
    hotel_delivery_enabled: DEFAULT_SETTINGS.hotel_delivery_enabled,
    hotel_delivery_fee: DEFAULT_SETTINGS.hotel_delivery_fee,
    locations: DEFAULT_SETTINGS.locations,
    delivery_locations: DEFAULT_SETTINGS.delivery_locations,
  };
  for (const [k, v] of Object.entries(v2Settings)) {
    upsertSetting.run(k, typeof v === 'string' ? v : JSON.stringify(v));
  }

  // 2. Align 3 insurance tiers to Assurance Normale (0) / Assurance Pro (150) / Assurance Full (300)
  const insRows = db
    .prepare('SELECT id, code FROM insurance_options ORDER BY sort_order ASC, id ASC')
    .all() as Array<{ id: number; code: string }>;
  const updateIns = db.prepare(`
    UPDATE insurance_options
    SET name_fr = ?, name_en = ?, name_ar = ?, description_fr = ?, description_en = ?, description_ar = ?, daily_price = ?, coverage_details = ?, active = 1, sort_order = ?
    WHERE id = ?
  `);
  if (insRows[0]) {
    updateIns.run(
      'Assurance Normale',
      'Standard Insurance',
      'التأمين العادي',
      'Incluse dans le prix de la location · Franchise standard en cas de dommage',
      'Included in rental price · Standard deductible in case of damage',
      'مشمول في سعر الإيجار · تحمل قياسي في حالة الضرر',
      0,
      'Incluse dans le prix de la location|Franchise standard en cas de dommage',
      1,
      insRows[0].id
    );
  }
  if (insRows[1]) {
    updateIns.run(
      'Assurance Pro',
      'Pro Insurance',
      'التأمين الاحترافي',
      'Franchise réduite · Couverture verre brisé et vol',
      'Reduced deductible · Glass breakage and theft coverage',
      'مبلغ تحمل مخفض · تغطية كسر الزجاج والسرقة',
      150,
      'Franchise réduite|Couverture verre brisé et vol',
      2,
      insRows[1].id
    );
  }
  if (insRows[2]) {
    updateIns.run(
      'Assurance Full',
      'Full Insurance',
      'التأمين الشامل',
      'Couverture complète · Franchise zéro · Assistance prioritaire 24h/7j',
      'Full coverage · Zero deductible · Priority 24/7 roadside assistance',
      'تغطية كاملة · بدون مبلغ تحمل · مساعدة فورية 24/7',
      300,
      'Couverture complète|Franchise zéro|Assistance prioritaire 24h/7j',
      3,
      insRows[2].id
    );
  }

  // 3. Align existing 6 vehicles' pricing/names to screenshots and insert the 4 additional fleet models (total 10)
  const alignExisting = [
    { slug: 'range-rover-evoque-dynamic', name: 'Range Rover Evoque', brand: 'Land Rover', model: 'Range Rover Evoque', year: 2022, category: 'Luxe', daily_price: 1400, doors: 5, featured: 1 },
    { slug: 'mercedes-classe-c-amg', name: 'Mercedes C-Class 220d', brand: 'Mercedes-Benz', model: 'Classe C 220d', year: 2023, category: 'Premium', daily_price: 900, doors: 4, featured: 1 },
    { slug: 'volkswagen-t-roc-r-line', name: 'Volkswagen T-Roc', brand: 'Volkswagen', model: 'T-Roc', year: 2022, category: 'SUV', daily_price: 550, doors: 5, featured: 0 },
    { slug: 'dacia-duster-prestige', name: 'Dacia Duster 4x2', brand: 'Dacia', model: 'Duster', year: 2023, category: 'SUV', daily_price: 450, doors: 5, featured: 1 },
    { slug: 'renault-clio-5-techno', name: 'Renault Clio 5', brand: 'Renault', model: 'Clio 5', year: 2023, category: 'Compacte', daily_price: 300, doors: 5, featured: 1 },
    { slug: 'peugeot-208-gt', name: 'Kia Picanto', brand: 'Kia', model: 'Picanto', year: 2022, category: 'Économique', daily_price: 250, doors: 5, featured: 0 },
  ];
  const updateVeh = db.prepare(`
    UPDATE vehicles
    SET name = ?, brand = ?, model = ?, year = ?, category = ?, daily_price = ?, doors = ?, featured = ?, active = 1
    WHERE slug = ?
  `);
  for (const v of alignExisting) {
    updateVeh.run(v.name, v.brand, v.model, v.year, v.category, v.daily_price, v.doors, v.featured, v.slug);
  }

  const extraVehicles = [
    {
      slug: 'dacia-logan-essence',
      name: 'Dacia Logan Essence',
      brand: 'Dacia',
      model: 'Logan',
      year: 2023,
      category: 'Économique',
      daily_price: 250,
      transmission: 'Manuelle',
      fuel_type: 'Essence',
      seats: 5,
      doors: 4,
      luggage_capacity: 3,
      insurance_info: 'Assurance responsabilité civile incluse. Options Pro et Full disponibles.',
      description_fr: 'Berline économique fiable et spacieuse, idéale pour les trajets urbains et inter-villes au Maroc avec un grand coffre.',
      description_en: 'Reliable and spacious economy sedan, ideal for city driving and intercity travel across Morocco with a large boot.',
      description_ar: 'سيارة سيدان اقتصادية موثوقة وواسعة، مثالية للتنقل داخل المدينة وبين المدن المغربية.',
      status: 'available',
      license_plate: '18422-A-26',
      featured: 1,
      images: ['/src/assets/images/car_renault_clio_1795171194664.jpg'],
    },
    {
      slug: 'hyundai-tucson',
      name: 'Hyundai Tucson 2023',
      brand: 'Hyundai',
      model: 'Tucson',
      year: 2023,
      category: 'SUV',
      daily_price: 600,
      transmission: 'Automatique',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      insurance_info: 'Assurance incluse, kilométrage illimité dès 3 jours de location.',
      description_fr: 'SUV familial moderne offrant un confort autoroutier supérieur, aides à la conduite avancées et grand espace passagers.',
      description_en: 'Modern family SUV offering superior highway comfort, advanced driver assistance, and generous passenger space.',
      description_ar: 'سيارة دفع رباعي عائلية حديثة توفر راحة فائقة على الطريق السريع ومساحة رحبة للركاب.',
      status: 'available',
      license_plate: '62910-B-26',
      featured: 1,
      images: ['/src/assets/images/car_hyundai_tucson_1797072283902.jpg'],
    },
    {
      slug: 'mercedes-e-class-200',
      name: 'Mercedes E-Class 200',
      brand: 'Mercedes-Benz',
      model: 'Classe E 200',
      year: 2022,
      category: 'Luxe',
      daily_price: 1200,
      transmission: 'Automatique',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 4,
      luggage_capacity: 4,
      insurance_info: 'Assurance incluse, couverture complète Zéro Franchise disponible.',
      description_fr: 'Grande routière exécutive Mercedes-Benz Classe E au raffinement absolu pour déplacements d’affaires et événements VIP.',
      description_en: 'Executive Mercedes-Benz E-Class luxury saloon crafted for business travel and VIP events across Morocco.',
      description_ar: 'سيارة مرسيدس فاخرة من الفئة E مثالية لرحلات الأعمال والمناسبات الراقية.',
      status: 'available',
      license_plate: '90415-A-26',
      featured: 0,
      images: ['/src/assets/images/car_mercedes_c_class_1795171194376.jpg'],
    },
    {
      slug: 'mercedes-vito-tourer-9',
      name: 'Mercedes Vito Tourer 9 seats',
      brand: 'Mercedes-Benz',
      model: 'Vito Tourer',
      year: 2022,
      category: 'Familiale',
      daily_price: 1000,
      transmission: 'Automatique',
      fuel_type: 'Diesel',
      seats: 9,
      doors: 5,
      luggage_capacity: 6,
      insurance_info: 'Assurance passagers incluse, idéal transferts groupes et familles.',
      description_fr: 'Minivan 9 places haut de gamme parfait pour les familles nombreuses, excursions privées et transferts aéroport.',
      description_en: 'Premium 9-seater minivan perfect for large families, private excursions, and airport group transfers.',
      description_ar: 'حافلة صغيرة فاخرة بـ 9 مقاعد مثالية للعائلات الكبيرة والرحلات الجماعية والتوصيل من المطار.',
      status: 'available',
      license_plate: '77501-D-26',
      featured: 0,
      images: ['/src/assets/images/car_kia_carnival_1797072286298.jpg'],
    },
  ];

  const insertVeh = db.prepare(`
    INSERT OR IGNORE INTO vehicles
      (slug, name, brand, model, year, category, daily_price, transmission, fuel_type, seats, doors, air_conditioning, luggage_capacity, insurance_info, description_fr, description_en, description_ar, status, license_plate, featured, active, images_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  for (const v of extraVehicles) {
    insertVeh.run(
      v.slug,
      v.name,
      v.brand,
      v.model,
      v.year,
      v.category,
      v.daily_price,
      v.transmission,
      v.fuel_type,
      v.seats,
      v.doors,
      v.luggage_capacity,
      v.insurance_info,
      v.description_fr,
      v.description_en,
      v.description_ar,
      v.status,
      v.license_plate,
      v.featured,
      JSON.stringify(v.images)
    );
  }

  upsertSetting.run('catalog_v2_synced', '1');
}

function ensureAllVehiclesAvailableSync(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'all_vehicles_available_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  // Complete any active/scheduled seeded maintenance blocks and ongoing/blocking reservations
  db.prepare(
    `UPDATE maintenance_schedules
     SET status = 'completed'
     WHERE status IN ('scheduled', 'in_progress')`
  ).run();

  db.prepare(
    `UPDATE reservations
     SET status = 'completed', updated_at = datetime('now')
     WHERE status IN ('ongoing', 'confirmed', 'pending')`
  ).run();

  db.prepare(`DELETE FROM vehicle_availability`).run();

  db.prepare(
    `UPDATE vehicles
     SET status = 'available', active = 1, updated_at = datetime('now')`
  ).run();

  db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES ('all_vehicles_available_v1', '1', datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
  ).run();
}

function ensureLocationsCleanedV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'locations_cleaned_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const isRemovedAirport = (name: string) =>
    /rabat-sal[eé]|tanger\s+ibn\s+batt?outa|f[eè]s-sa[iï]ss/i.test(name);

  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );

  const locRow = db
    .prepare("SELECT value FROM website_settings WHERE key = 'locations'")
    .get() as { value: string } | undefined;
  if (locRow) {
    try {
      const parsed = JSON.parse(locRow.value);
      if (Array.isArray(parsed)) {
        const filtered = parsed.filter((item) => typeof item === 'string' && !isRemovedAirport(item));
        upsert.run('locations', JSON.stringify(filtered));
      }
    } catch {
      upsert.run('locations', JSON.stringify(DEFAULT_SETTINGS.locations));
    }
  }

  const delivRow = db
    .prepare("SELECT value FROM website_settings WHERE key = 'delivery_locations'")
    .get() as { value: string } | undefined;
  if (delivRow) {
    try {
      const parsed = JSON.parse(delivRow.value);
      if (Array.isArray(parsed)) {
        const filtered = parsed.filter(
          (item: { name?: string }) => !item?.name || !isRemovedAirport(item.name)
        );
        upsert.run('delivery_locations', JSON.stringify(filtered));
      }
    } catch {
      upsert.run('delivery_locations', JSON.stringify(DEFAULT_SETTINGS.delivery_locations));
    }
  }

  upsert.run('locations_cleaned_v1', '1');
}

function ensureInsuranceTextV2(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'insurance_text_v2_synced'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const insRows = db
    .prepare('SELECT id, daily_price FROM insurance_options ORDER BY sort_order ASC, id ASC')
    .all() as Array<{ id: number; daily_price: number }>;

  const updateIns = db.prepare(`
    UPDATE insurance_options
    SET name_fr = ?, name_en = ?, name_ar = ?, description_fr = ?, description_en = ?, description_ar = ?, coverage_details = ?, active = 1, sort_order = ?
    WHERE id = ?
  `);

  if (insRows[0]) {
    updateIns.run(
      'Assurance Basique (Incluse)',
      'Basic Insurance (Included)',
      'التأمين الأساسي (مشمول)',
      'Incluse dans le prix de la location.',
      'Included in rental price.',
      'مشمول في سعر الكراء.',
      'Responsabilité civile au tiers (TPL).|Couvre les dommages ou blessures causés à autrui.|Le client paie une franchise en cas de dommages au véhicule loué.',
      1,
      insRows[0].id
    );
  }
  if (insRows[1]) {
    updateIns.run(
      'Assurance Standard (CDW)',
      'Standard Insurance (CDW)',
      'التأمين القياسي (CDW)',
      'Option facultative.',
      'Optional upgrade.',
      'ترقية اختيارية.',
      'Exonération en cas de dommages par collision (CDW).|Réduit la responsabilité financière du client en cas de dommages au véhicule loué.|Une franchise peut s’appliquer.|Certaines exclusions et conditions s’appliquent.',
      2,
      insRows[1].id
    );
  }
  if (insRows[2]) {
    updateIns.run(
      'Assurance Premium (Protection Complète)',
      'Premium Insurance (Full Protection)',
      'التأمين المميز (حماية شاملة)',
      'Protection maximale.',
      'Maximum protection.',
      'أقصى درجات الحماية.',
      'Franchise réduite ou nulle, selon les conditions du contrat.|Peut couvrir le vol (TP).|Peut inclure le bris de glace, les pneus et l’assistance routière.|Soumis aux exclusions et conditions du contrat.',
      3,
      insRows[2].id
    );
  }

  db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES ('insurance_text_v2_synced', '1', datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
  ).run();
}

function ensureInsuranceTextV3(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'insurance_text_v3_synced'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const insRows = db
    .prepare('SELECT id, daily_price FROM insurance_options ORDER BY sort_order ASC, id ASC')
    .all() as Array<{ id: number; daily_price: number }>;

  const updateIns = db.prepare(`
    UPDATE insurance_options
    SET name_fr = ?, name_en = ?, name_ar = ?, description_fr = ?, description_en = ?, description_ar = ?, coverage_details = ?, active = 1, sort_order = ?
    WHERE id = ?
  `);

  if (insRows[0]) {
    updateIns.run(
      'Assurance Basique (Incluse)',
      'Basic Insurance (Included)',
      'التأمين الأساسي (مشمول)',
      'Couverture essentielle incluse avec chaque location.',
      'Essential coverage included with every rental.',
      'تغطية أساسية مشمولة مع كل حجز.',
      'Incluse dans le tarif de la location.|Protection responsabilité civile aux tiers.|Couverture essentielle selon les termes du contrat d’assurance.',
      1,
      insRows[0].id
    );
  }
  if (insRows[1]) {
    updateIns.run(
      'Assurance Standard (CDW)',
      'Standard Insurance (CDW)',
      'التأمين القياسي (CDW)',
      'Protection renforcée pour conduire en toute confiance.',
      'Enhanced Protection for confident driving.',
      'حماية معززة لقيادة بكل ثقة.',
      'Protection complémentaire contre les dommages au véhicule.|Réduit la responsabilité financière du client de 50 %.|Protection renforcée.',
      2,
      insRows[1].id
    );
  }
  if (insRows[2]) {
    updateIns.run(
      'Assurance Premium (Protection Complète)',
      'Premium Insurance (Full Protection)',
      'التأمين المميز (حماية شاملة)',
      'Protection maximale pour voyager en toute confiance.',
      'Maximum Protection to travel with confidence.',
      'أقصى درجات الحماية لتسافر بكل ثقة.',
      'Niveau de protection le plus élevé disponible.|Franchise nulle pour les dommages éligibles couverts.|Protection complémentaire contre le vol, le bris de glace et les pneus, selon couverture.|Protection maximale.',
      3,
      insRows[2].id
    );
  }

  db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES ('insurance_text_v3_synced', '1', datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
  ).run();
}

function ensureInsuranceTextV4(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'insurance_text_v4_synced'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const insRows = db
    .prepare('SELECT id FROM insurance_options ORDER BY sort_order ASC, id ASC')
    .all() as Array<{ id: number }>;

  if (insRows[0]) {
    db.prepare('UPDATE insurance_options SET coverage_details = ? WHERE id = ?').run(
      'Couverture basique offerte.|Protection responsabilité civile aux tiers.|Couverture essentielle selon les termes du contrat d’assurance.',
      insRows[0].id
    );
  }

  db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES ('insurance_text_v4_synced', '1', datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
  ).run();
}

function ensureHotelRiadLocationV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'hotel_riad_location_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );

  const isHotelEntry = (name: string) => /h[oô]tel|riad/i.test(name);

  const locRow = db
    .prepare("SELECT value FROM website_settings WHERE key = 'locations'")
    .get() as { value: string } | undefined;
  if (locRow) {
    try {
      const parsed = JSON.parse(locRow.value);
      if (Array.isArray(parsed)) {
        const hasHotel = parsed.some((item) => typeof item === 'string' && isHotelEntry(item));
        if (!hasHotel) {
          upsert.run('locations', JSON.stringify([...parsed, 'Hôtel / Riad']));
        }
      }
    } catch {
      upsert.run('locations', JSON.stringify(DEFAULT_SETTINGS.locations));
    }
  }

  const delivRow = db
    .prepare("SELECT value FROM website_settings WHERE key = 'delivery_locations'")
    .get() as { value: string } | undefined;
  if (delivRow) {
    try {
      const parsed = JSON.parse(delivRow.value);
      if (Array.isArray(parsed)) {
        const hasHotel = parsed.some(
          (item: { name?: string; type?: string }) =>
            item?.type === 'Hôtel' || (typeof item?.name === 'string' && isHotelEntry(item.name))
        );
        if (!hasHotel) {
          upsert.run(
            'delivery_locations',
            JSON.stringify([
              ...parsed,
              { id: 'loc-hotel', name: 'Hôtel / Riad', type: 'Hôtel', active: true },
            ])
          );
        }
      }
    } catch {
      upsert.run('delivery_locations', JSON.stringify(DEFAULT_SETTINGS.delivery_locations));
    }
  }

  upsert.run('hotel_riad_location_v1', '1');
}

function ensureBrandNameBnLocV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'brand_name_bnloc_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  );

  const agencyRow = db
    .prepare("SELECT value FROM website_settings WHERE key = 'agency_name'")
    .get() as { value: string } | undefined;
  if (!agencyRow || agencyRow.value === 'B.N LOC') {
    upsert.run('agency_name', 'BN.LOC');
  }

  const locRow = db
    .prepare("SELECT value FROM website_settings WHERE key = 'locations'")
    .get() as { value: string } | undefined;
  if (locRow) {
    try {
      const parsed = JSON.parse(locRow.value);
      if (Array.isArray(parsed)) {
        const updated = parsed.map((item) =>
          typeof item === 'string' ? item.replace(/B\.N LOC/g, 'BN.LOC') : item
        );
        upsert.run('locations', JSON.stringify(updated));
      }
    } catch {
      // ignore malformed JSON
    }
  }

  const delivRow = db
    .prepare("SELECT value FROM website_settings WHERE key = 'delivery_locations'")
    .get() as { value: string } | undefined;
  if (delivRow) {
    try {
      const parsed = JSON.parse(delivRow.value);
      if (Array.isArray(parsed)) {
        const updated = parsed.map((item: { name?: string }) =>
          item && typeof item.name === 'string'
            ? { ...item, name: item.name.replace(/B\.N LOC/g, 'BN.LOC') }
            : item
        );
        upsert.run('delivery_locations', JSON.stringify(updated));
      }
    } catch {
      // ignore malformed JSON
    }
  }

  db.prepare("UPDATE admin_users SET name = 'Direction BN.LOC' WHERE name = 'Direction B.N LOC'").run();
  upsert.run('brand_name_bnloc_v1', '1');
}

function inferDefaultLocationFee(name: string, type?: string): number {
  const n = name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (type === 'Agence' || /\b(?:b\.?n\.?\s*loc|agence|agency)\b/.test(n)) return 0;
  if (type === 'Hôtel' || /hotel|riad/.test(n)) return 0;
  if (type === 'Gare' || /\b(?:gare|train\s*station)\b/.test(n)) return 0;
  if (/\b(?:casablanca|mohammed\s*v)\b/.test(n)) return 700;
  if (/\b(?:agadir|al\s*massira)\b/.test(n)) return 600;
  if (/\b(?:marrakech|menara)\b/.test(n) && /aeroport|airport/.test(n)) return 0;
  return 0;
}

function ensureLocationPricingV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'location_pricing_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );

  const delivRow = db
    .prepare("SELECT value FROM website_settings WHERE key = 'delivery_locations'")
    .get() as { value: string } | undefined;

  let items: WebsiteSettings['delivery_locations'] = [];
  if (delivRow) {
    try {
      const parsed = JSON.parse(delivRow.value);
      if (Array.isArray(parsed)) {
        items = parsed
          .filter((item: any) => item && typeof item.name === 'string' && item.name.trim())
          .map((item: any, idx: number) => {
            const rawName = item.name.trim();
            const isHotel = item.type === 'Hôtel' || /h[oô]tel|riad/i.test(rawName);
            const normalizedName =
              isHotel && /^h[oô]tel\s*\/\s*riad$/i.test(rawName)
                ? 'Hôtel / Riad (Marrakech)'
                : rawName;
            const validType =
              item.type === 'Agence' ||
              item.type === 'Aéroport' ||
              item.type === 'Hôtel' ||
              item.type === 'Gare' ||
              item.type === 'Ville'
                ? item.type
                : isHotel
                  ? 'Hôtel'
                  : 'Aéroport';
            return {
              id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `loc-${idx}`,
              name: normalizedName,
              type: validType,
              fee: inferDefaultLocationFee(normalizedName, validType),
              active: item.active !== false,
            };
          });
      }
    } catch {
      items = [];
    }
  }

  if (items.length === 0) {
    items = [...DEFAULT_SETTINGS.delivery_locations];
  } else {
    // Ensure all 6 core BN.LOC locations exist with their corrected prices
    const hasLocation = (matcher: RegExp) =>
      items.some((item) => matcher.test(item.name.toLowerCase()));

    if (!hasLocation(/\b(?:gare|train\s*station)\b/)) {
      items.push({
        id: 'loc-train',
        name: 'Gare de Marrakech',
        type: 'Gare',
        fee: 100,
        active: true,
      });
    }
    if (!hasLocation(/marrakech.*m[eé]nara|m[eé]nara/)) {
      items.push({
        id: 'loc-rak',
        name: 'Aéroport Marrakech Menara',
        type: 'Aéroport',
        fee: 0,
        active: true,
      });
    }
    if (!hasLocation(/casablanca|mohammed\s*v/)) {
      items.push({
        id: 'loc-cmn',
        name: 'Aéroport Mohammed V (Casablanca)',
        type: 'Aéroport',
        fee: 800,
        active: true,
      });
    }
    if (!hasLocation(/agadir|massira/)) {
      items.push({
        id: 'loc-aga',
        name: 'Aéroport Agadir Al Massira',
        type: 'Aéroport',
        fee: 600,
        active: true,
      });
    }
    if (!hasLocation(/h[oô]tel|riad/)) {
      items.push({
        id: 'loc-hotel',
        name: 'Hôtel / Riad (Marrakech)',
        type: 'Hôtel',
        fee: 100,
        active: true,
      });
    }
  }

  upsert.run('delivery_locations', JSON.stringify(items));
  upsert.run('locations', JSON.stringify(items.filter((l) => l.active).map((l) => l.name)));
  upsert.run('airport_delivery_fee', '0');
  upsert.run('hotel_delivery_fee', '0');
  upsert.run('location_pricing_v1', '1');
}

function ensureLocationPricingV2(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'location_pricing_v2'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );

  const delivRow = db
    .prepare("SELECT value FROM website_settings WHERE key = 'delivery_locations'")
    .get() as { value: string } | undefined;

  let existing: WebsiteSettings['delivery_locations'] = [];
  if (delivRow) {
    try {
      const parsed = JSON.parse(delivRow.value);
      if (Array.isArray(parsed)) {
        existing = parsed.filter((item: any) => item && typeof item.name === 'string' && item.name.trim());
      }
    } catch {
      existing = [];
    }
  }

  // Update standard location prices to the new Marrakech FREE (0 DH), Casablanca 700 DH, Agadir 600 DH schedule
  const standardOrder = ['loc-rak', 'loc-hotel', 'loc-train', 'loc-agency', 'loc-cmn', 'loc-aga'];
  const standardIds = new Set(standardOrder);

  const updatedStandard = DEFAULT_SETTINGS.delivery_locations.map((defItem) => {
    const match = existing.find((item) => item.id === defItem.id);
    return {
      ...defItem,
      active: match ? match.active !== false : true,
    };
  });

  const customLocations = existing
    .filter((item) => !standardIds.has(item.id))
    .map((item, idx) => ({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `loc-custom-${idx}`,
      name: item.name.trim(),
      type: item.type || 'Aéroport',
      fee: Number.isFinite(Number(item.fee)) && Number(item.fee) >= 0
        ? Math.round(Number(item.fee))
        : inferDefaultLocationFee(item.name, item.type),
      active: item.active !== false,
    }));

  const merged = [...updatedStandard, ...customLocations];
  upsert.run('delivery_locations', JSON.stringify(merged));
  upsert.run('locations', JSON.stringify(merged.filter((l) => l.active).map((l) => l.name)));
  upsert.run('airport_delivery_fee', '0');
  upsert.run('hotel_delivery_fee', '0');
  upsert.run('location_pricing_v2', '1');
}

function normalizeModelToken(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function ensureFleet13AndTransmissionsV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'fleet_13_transmissions_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  // 1. Backfill vehicle_transmissions for all existing vehicles without inventing fake secondary availability
  const existingVehicles = db
    .prepare('SELECT id, name, brand, model, daily_price, transmission, total_quantity, status FROM vehicles')
    .all() as Array<{
    id: number;
    name: string;
    brand: string;
    model: string;
    daily_price: number;
    transmission: TransmissionType;
    total_quantity: number;
    status: VehicleStatus;
  }>;

  const insertTrans = db.prepare(`
    INSERT OR IGNORE INTO vehicle_transmissions
      (vehicle_id, transmission, enabled, daily_price, total_quantity, status, images_json)
    VALUES (?, ?, ?, ?, ?, ?, '[]')
  `);

  for (const v of existingVehicles) {
    const primary: TransmissionType = v.transmission === 'Manuelle' ? 'Manuelle' : 'Automatique';
    const secondary: TransmissionType = primary === 'Manuelle' ? 'Automatique' : 'Manuelle';
    const qty = Math.max(0, Math.floor(Number(v.total_quantity ?? 1)));
    insertTrans.run(v.id, primary, 1, Number(v.daily_price), qty, v.status || 'available');
    insertTrans.run(v.id, secondary, 0, Number(v.daily_price), 0, 'available');
  }

  // 2. Backfill transmission on historical reservations using the vehicle's primary transmission
  db.prepare(`
    UPDATE reservations
    SET transmission = COALESCE(
      (SELECT v.transmission FROM vehicles v WHERE v.id = reservations.vehicle_id),
      'Automatique'
    )
    WHERE transmission = '' OR transmission IS NULL
  `).run();

  // 3. Seed the missing models among the 13 requested car models (preserving existing IDs, prices, slugs, bookings)
  const fleet13Addons: Array<{
    matchTokens: string[];
    slug: string;
    name: string;
    brand: string;
    model: string;
    year: number;
    category: string;
    fuel_type: Vehicle['fuel_type'];
    seats: number;
    doors: number;
    luggage_capacity: number;
    license_plate: string;
    featured: number;
    images: string[];
    insurance_info: string;
    description_fr: string;
    description_en: string;
    description_ar: string;
    transmissions: {
      Manuelle: { enabled: boolean; daily_price: number; total_quantity: number };
      Automatique: { enabled: boolean; daily_price: number; total_quantity: number };
    };
  }> = [
    {
      matchTokens: ['renault kardian'],
      slug: 'renault-kardian',
      name: 'Renault Kardian',
      brand: 'Renault',
      model: 'Kardian',
      year: 2025,
      category: 'SUV',
      fuel_type: 'Essence',
      seats: 5,
      doors: 5,
      luggage_capacity: 3,
      license_plate: '31408-E-26',
      featured: 1,
      images: ['/src/assets/images/car_renault_clio_1795171194664.jpg'],
      insurance_info: 'Assurance responsabilité civile incluse. Options Standard et Premium disponibles.',
      description_fr: 'Crossover urbain moderne offrant confort de conduite, écran tactile multimédia et agilité sur toutes les routes du Maroc.',
      description_en: 'Modern urban crossover offering driving comfort, multimedia touchscreen, and agility across Moroccan roads.',
      description_ar: 'سيارة كروس أوفر عصرية مريحة ومجهزة بشاشة وسائط متعددة ومثالية للتنقل في المغرب.',
      transmissions: {
        Manuelle: { enabled: true, daily_price: 350, total_quantity: 1 },
        Automatique: { enabled: true, daily_price: 420, total_quantity: 1 },
      },
    },
    {
      matchTokens: ['dacia sandero'],
      slug: 'dacia-sandero',
      name: 'Dacia Sandero',
      brand: 'Dacia',
      model: 'Sandero',
      year: 2024,
      category: 'Économique',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 5,
      luggage_capacity: 3,
      license_plate: '42519-E-26',
      featured: 1,
      images: ['/src/assets/images/car_peugeot_208_1795171195386.jpg'],
      insurance_info: 'Assurance incluse, consommation économique pour ville et longs trajets.',
      description_fr: 'Citadine polyvalente et économique, appréciée pour sa fiabilité, son confort et son excellent rapport qualité-prix.',
      description_en: 'Versatile and economical hatchback praised for reliability, comfort, and exceptional value.',
      description_ar: 'سيارة اقتصادية وعملية تجمع بين الراحة والموثوقية وأفضل قيمة مقابل السعر.',
      transmissions: {
        Manuelle: { enabled: true, daily_price: 260, total_quantity: 1 },
        Automatique: { enabled: true, daily_price: 320, total_quantity: 1 },
      },
    },
    {
      matchTokens: ['dacia jogger'],
      slug: 'dacia-jogger',
      name: 'Dacia Jogger',
      brand: 'Dacia',
      model: 'Jogger',
      year: 2024,
      category: 'Familiale',
      fuel_type: 'Diesel',
      seats: 7,
      doors: 5,
      luggage_capacity: 5,
      license_plate: '53620-E-26',
      featured: 1,
      images: ['/src/assets/images/car_dacia_duster_1795171236433.jpg'],
      insurance_info: 'Assurance incluse, idéale familles et bagages volumineux.',
      description_fr: 'Break familial spacieux 7 places avec grand volume de chargement pour vos voyages en famille ou entre amis.',
      description_en: 'Spacious 7-seater family wagon with generous luggage room for group road trips across Morocco.',
      description_ar: 'سيارة عائلية واسعة بـ 7 مقاعد وصندوق أمتعة كبير للرحلات العائلية.',
      transmissions: {
        Manuelle: { enabled: true, daily_price: 450, total_quantity: 1 },
        Automatique: { enabled: false, daily_price: 520, total_quantity: 0 },
      },
    },
    {
      matchTokens: ['hyundai accent'],
      slug: 'hyundai-accent',
      name: 'Hyundai Accent',
      brand: 'Hyundai',
      model: 'Accent',
      year: 2024,
      category: 'Berline',
      fuel_type: 'Essence',
      seats: 5,
      doors: 4,
      luggage_capacity: 3,
      license_plate: '64731-E-26',
      featured: 0,
      images: ['/src/assets/images/car_mercedes_c_class_1795171194376.jpg'],
      insurance_info: 'Assurance incluse, berline fluide pour déplacements pro et tourisme.',
      description_fr: 'Berline élégante et silencieuse dotée d’un habitacle confortable et d’un grand coffre.',
      description_en: 'Sleek and quiet sedan featuring a comfortable cabin and generous boot space.',
      description_ar: 'سيارة سيدان أنيقة وهادئة بمقصورة مريحة وصندوق أمتعة واسع.',
      transmissions: {
        Manuelle: { enabled: true, daily_price: 320, total_quantity: 1 },
        Automatique: { enabled: true, daily_price: 370, total_quantity: 1 },
      },
    },
    {
      matchTokens: ['hyundai creta'],
      slug: 'hyundai-creta',
      name: 'Hyundai Creta',
      brand: 'Hyundai',
      model: 'Creta',
      year: 2024,
      category: 'SUV',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: '75842-E-26',
      featured: 1,
      images: ['/src/assets/images/car_vw_troc_1795171201192.jpg'],
      insurance_info: 'Assurance incluse, confort SUV urbain et autoroute.',
      description_fr: 'SUV compact raffiné combinant position de conduite haute, technologies embarquées et sobriété.',
      description_en: 'Refined compact SUV combining elevated driving position, modern tech, and efficiency.',
      description_ar: 'سيارة دفع رباعي مدمجة تجمع بين وضعية القيادة المرتفعة والتجهيزات الحديثة.',
      transmissions: {
        Manuelle: { enabled: true, daily_price: 480, total_quantity: 1 },
        Automatique: { enabled: true, daily_price: 550, total_quantity: 1 },
      },
    },
    {
      matchTokens: ['hyundai grand i10', 'grand i10'],
      slug: 'hyundai-grand-i10',
      name: 'Hyundai Grand i10',
      brand: 'Hyundai',
      model: 'Grand i10',
      year: 2024,
      category: 'Économique',
      fuel_type: 'Essence',
      seats: 5,
      doors: 5,
      luggage_capacity: 2,
      license_plate: '86953-E-26',
      featured: 0,
      images: ['/src/assets/images/car_renault_clio_1795171194664.jpg'],
      insurance_info: 'Assurance incluse, idéale déplacements urbains.',
      description_fr: 'Citadine agile et très facile à stationner en ville avec climatisation performante et faible consommation.',
      description_en: 'Agile city hatchback, effortless to park with strong air conditioning and low fuel consumption.',
      description_ar: 'سيارة مدينة مرنة وسهلة الركن مع تكييف ممتاز واستهلاك منخفض للوقود.',
      transmissions: {
        Manuelle: { enabled: true, daily_price: 240, total_quantity: 1 },
        Automatique: { enabled: true, daily_price: 290, total_quantity: 1 },
      },
    },
    {
      matchTokens: ['kia sportage'],
      slug: 'kia-sportage',
      name: 'Kia Sportage',
      brand: 'Kia',
      model: 'Sportage',
      year: 2024,
      category: 'SUV',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: '97064-E-26',
      featured: 1,
      images: ['/src/assets/images/car_vw_troc_1795171201192.jpg'],
      insurance_info: 'Assurance incluse, kilométrage illimité dès 3 jours.',
      description_fr: 'SUV familial premium au style affirmé, idéal pour les longs trajets à travers le Maroc dans un confort optimal.',
      description_en: 'Bold premium family SUV tailored for comfortable long-distance journeys across Morocco.',
      description_ar: 'سيارة دفع رباعي عائلية فاخرة مثالية للرحلات الطويلة عبر المغرب بأعلى درجات الراحة.',
      transmissions: {
        Manuelle: { enabled: false, daily_price: 580, total_quantity: 0 },
        Automatique: { enabled: true, daily_price: 650, total_quantity: 1 },
      },
    },
    {
      matchTokens: ['kia carnival'],
      slug: 'kia-carnival',
      name: 'Kia Carnival',
      brand: 'Kia',
      model: 'Carnival',
      year: 2024,
      category: 'Familiale',
      fuel_type: 'Diesel',
      seats: 7,
      doors: 5,
      luggage_capacity: 6,
      license_plate: '18175-E-26',
      featured: 1,
      images: ['/src/assets/images/hero_morocco_luxury_car_1795171193880.jpg'],
      insurance_info: 'Assurance passagers incluse, grand monospace VIP.',
      description_fr: 'Grand monospace haut de gamme à 7 places offrant espace salon, confort grand tourisme et grand coffre.',
      description_en: 'Executive 7-seater MPV offering lounge-like space, grand-touring comfort, and large luggage capacity.',
      description_ar: 'سيارة عائلية فاخرة بـ 7 مقاعد توفر مساحة رحبة وراحة فائقة للرحلات والمجموعات.',
      transmissions: {
        Manuelle: { enabled: false, daily_price: 850, total_quantity: 0 },
        Automatique: { enabled: true, daily_price: 950, total_quantity: 1 },
      },
    },
    {
      matchTokens: ['peugeot 208'],
      slug: 'peugeot-208-allure',
      name: 'Peugeot 208',
      brand: 'Peugeot',
      model: '208',
      year: 2024,
      category: 'Compacte',
      fuel_type: 'Essence',
      seats: 5,
      doors: 5,
      luggage_capacity: 2,
      license_plate: '29286-E-26',
      featured: 1,
      images: ['/src/assets/images/car_peugeot_208_1795171195386.jpg'],
      insurance_info: 'Assurance incluse, assistance 24h/24.',
      description_fr: 'Citadine moderne au design dynamique avec poste de conduite i-Cockpit, disponible en boîte manuelle ou automatique.',
      description_en: 'Modern dynamic hatchback with Peugeot i-Cockpit, available in both manual and automatic transmissions.',
      description_ar: 'سيارة مدينة عصرية بتصميم جذاب متوفرة بناقل حركة يدوي أو أوتوماتيكي.',
      transmissions: {
        Manuelle: { enabled: true, daily_price: 300, total_quantity: 1 },
        Automatique: { enabled: true, daily_price: 360, total_quantity: 1 },
      },
    },
  ];

  const insertVeh = db.prepare(`
    INSERT INTO vehicles
      (slug, name, brand, model, year, category, daily_price, transmission, fuel_type, seats, doors, air_conditioning, luggage_capacity, insurance_info, description_fr, description_en, description_ar, status, license_plate, featured, active, total_quantity, images_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, 'available', ?, ?, 1, ?, ?)
  `);

  const existingTokens = existingVehicles.map((v) => ({
    id: v.id,
    nameNorm: normalizeModelToken(v.name),
    brandModelNorm: normalizeModelToken(`${v.brand} ${v.model}`),
  }));

  for (const item of fleet13Addons) {
    const alreadyExists = existingTokens.some((ev) =>
      item.matchTokens.some(
        (tok) => ev.nameNorm.includes(tok) || ev.brandModelNorm.includes(tok)
      )
    );
    if (alreadyExists) continue;

    const man = item.transmissions.Manuelle;
    const auto = item.transmissions.Automatique;
    const defaultTrans: TransmissionType = man.enabled ? 'Manuelle' : 'Automatique';
    const enabledPrices = [man, auto].filter((t) => t.enabled).map((t) => t.daily_price);
    const minPrice = enabledPrices.length > 0 ? Math.min(...enabledPrices) : man.daily_price;
    const totalQty =
      (man.enabled ? man.total_quantity : 0) + (auto.enabled ? auto.total_quantity : 0);

    const info = insertVeh.run(
      item.slug,
      item.name,
      item.brand,
      item.model,
      item.year,
      item.category,
      minPrice,
      defaultTrans,
      item.fuel_type,
      item.seats,
      item.doors,
      item.luggage_capacity,
      item.insurance_info,
      item.description_fr,
      item.description_en,
      item.description_ar,
      item.license_plate,
      item.featured,
      totalQty,
      JSON.stringify(item.images)
    );
    const newId = Number(info.lastInsertRowid);
    insertTrans.run(
      newId,
      'Manuelle',
      man.enabled ? 1 : 0,
      man.daily_price,
      man.total_quantity,
      'available'
    );
    insertTrans.run(
      newId,
      'Automatique',
      auto.enabled ? 1 : 0,
      auto.daily_price,
      auto.total_quantity,
      'available'
    );
    recomputeVehicleSummaryFromTransmissions(newId);
    syncVehicleAvailabilityAndStatus(newId);
  }

  db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES ('fleet_13_transmissions_v1', '1', datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
  ).run();
}

function ensureFleet13OnlyReplaceV2(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'fleet_13_only_v2'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  interface Fleet13Spec {
    matchTokens: string[];
    slug: string;
    name: string;
    brand: string;
    model: string;
    year: number;
    category: string;
    fuel_type: Vehicle['fuel_type'];
    seats: number;
    doors: number;
    luggage_capacity: number;
    license_plate: string;
    featured: number;
    images: string[];
    insurance_info: string;
    description_fr: string;
    description_en: string;
    description_ar: string;
    manual_price: number;
    auto_price: number;
  }

  const TARGET_FLEET_13: Fleet13Spec[] = [
    {
      matchTokens: ['renault clio 5', 'clio 5'],
      slug: 'renault-clio-5-techno',
      name: 'Renault Clio 5',
      brand: 'Renault',
      model: 'Clio 5',
      year: 2024,
      category: 'Compacte',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 5,
      luggage_capacity: 2,
      license_plate: '21873-B-26',
      featured: 1,
      images: ['/src/assets/images/car_renault_clio_1795171194664.jpg'],
      insurance_info: 'Assurance incluse, consommation ultra-économique',
      description_fr: 'Compacte polyvalente, économique et confortable. Parfaite pour les déplacements urbains et inter-villes au Maroc.',
      description_en: 'Economical and comfortable compact hatchback—ideal for city and intercity trips across Morocco.',
      description_ar: 'سيارة مدمجة اقتصادية ومريحة، مثالية للتنقل داخل المدينة وبين المدن المغربية.',
      manual_price: 300,
      auto_price: 350,
    },
    {
      matchTokens: ['renault kardian'],
      slug: 'renault-kardian',
      name: 'Renault Kardian',
      brand: 'Renault',
      model: 'Kardian',
      year: 2025,
      category: 'SUV',
      fuel_type: 'Essence',
      seats: 5,
      doors: 5,
      luggage_capacity: 3,
      license_plate: '31408-E-26',
      featured: 1,
      images: ['/src/assets/images/car_renault_clio_1795171194664.jpg'],
      insurance_info: 'Assurance responsabilité civile incluse. Options Standard et Premium disponibles.',
      description_fr: 'Crossover urbain moderne offrant confort de conduite, écran tactile multimédia et agilité sur toutes les routes du Maroc.',
      description_en: 'Modern urban crossover offering driving comfort, multimedia touchscreen, and agility across Moroccan roads.',
      description_ar: 'سيارة كروس أوفر عصرية مريحة ومجهزة بشاشة وسائط متعددة ومثالية للتنقل في المغرب.',
      manual_price: 350,
      auto_price: 420,
    },
    {
      matchTokens: ['dacia duster'],
      slug: 'dacia-duster-prestige',
      name: 'Dacia Duster',
      brand: 'Dacia',
      model: 'Duster',
      year: 2024,
      category: 'SUV',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: '30945-D-26',
      featured: 1,
      images: ['/src/assets/images/car_dacia_duster_1795171236433.jpg'],
      insurance_info: 'Assurance incluse, idéal routes de l’Atlas et longs trajets',
      description_fr: 'SUV robuste et polyvalent avec garde au sol généreuse, grand coffre et faible consommation diesel.',
      description_en: 'Robust and versatile SUV with generous ground clearance, spacious trunk, and efficient diesel economy.',
      description_ar: 'سيارة دفع رباعي قوية ومتعددة الاستخدامات بمساحة واسعة واقتصاد في استهلاك الوقود.',
      manual_price: 450,
      auto_price: 520,
    },
    {
      matchTokens: ['dacia sandero'],
      slug: 'dacia-sandero',
      name: 'Dacia Sandero',
      brand: 'Dacia',
      model: 'Sandero',
      year: 2024,
      category: 'Économique',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 5,
      luggage_capacity: 3,
      license_plate: '42519-E-26',
      featured: 1,
      images: ['/src/assets/images/car_peugeot_208_1795171195386.jpg'],
      insurance_info: 'Assurance incluse, consommation économique pour ville et longs trajets.',
      description_fr: 'Citadine polyvalente et économique, appréciée pour sa fiabilité, son confort et son excellent rapport qualité-prix.',
      description_en: 'Versatile and economical hatchback praised for reliability, comfort, and exceptional value.',
      description_ar: 'سيارة اقتصادية وعملية تجمع بين الراحة والموثوقية وأفضل قيمة مقابل السعر.',
      manual_price: 260,
      auto_price: 320,
    },
    {
      matchTokens: ['dacia jogger'],
      slug: 'dacia-jogger',
      name: 'Dacia Jogger',
      brand: 'Dacia',
      model: 'Jogger',
      year: 2024,
      category: 'Familiale',
      fuel_type: 'Diesel',
      seats: 7,
      doors: 5,
      luggage_capacity: 5,
      license_plate: '53620-E-26',
      featured: 1,
      images: ['/src/assets/images/car_dacia_duster_1795171236433.jpg'],
      insurance_info: 'Assurance incluse, idéale familles et bagages volumineux.',
      description_fr: 'Break familial spacieux 7 places avec grand volume de chargement pour vos voyages en famille ou entre amis.',
      description_en: 'Spacious 7-seater family wagon with generous luggage room for group road trips across Morocco.',
      description_ar: 'سيارة عائلية واسعة بـ 7 مقاعد وصندوق أمتعة كبير للرحلات العائلية.',
      manual_price: 450,
      auto_price: 520,
    },
    {
      matchTokens: ['hyundai accent'],
      slug: 'hyundai-accent',
      name: 'Hyundai Accent',
      brand: 'Hyundai',
      model: 'Accent',
      year: 2024,
      category: 'Berline',
      fuel_type: 'Essence',
      seats: 5,
      doors: 4,
      luggage_capacity: 3,
      license_plate: '64731-E-26',
      featured: 0,
      images: ['/src/assets/images/car_mercedes_c_class_1795171194376.jpg'],
      insurance_info: 'Assurance incluse, berline fluide pour déplacements pro et tourisme.',
      description_fr: 'Berline élégante et silencieuse dotée d’un habitacle confortable et d’un grand coffre.',
      description_en: 'Sleek and quiet sedan featuring a comfortable cabin and generous boot space.',
      description_ar: 'سيارة سيدان أنيقة وهادئة بمقصورة مريحة وصندوق أمتعة واسع.',
      manual_price: 320,
      auto_price: 370,
    },
    {
      matchTokens: ['hyundai creta'],
      slug: 'hyundai-creta',
      name: 'Hyundai Creta',
      brand: 'Hyundai',
      model: 'Creta',
      year: 2024,
      category: 'SUV',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: '75842-E-26',
      featured: 1,
      images: ['/src/assets/images/car_vw_troc_1795171201192.jpg'],
      insurance_info: 'Assurance incluse, confort SUV urbain et autoroute.',
      description_fr: 'SUV compact raffiné combinant position de conduite haute, technologies embarquées et sobriété.',
      description_en: 'Refined compact SUV combining elevated driving position, modern tech, and efficiency.',
      description_ar: 'سيارة دفع رباعي مدمجة تجمع بين وضعية القيادة المرتفعة والتجهيزات الحديثة.',
      manual_price: 480,
      auto_price: 550,
    },
    {
      matchTokens: ['hyundai tucson'],
      slug: 'hyundai-tucson',
      name: 'Hyundai Tucson',
      brand: 'Hyundai',
      model: 'Tucson',
      year: 2024,
      category: 'SUV',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: '62910-B-26',
      featured: 1,
      images: ['/src/assets/images/car_vw_troc_1795171201192.jpg'],
      insurance_info: 'Assurance incluse, kilométrage illimité dès 3 jours de location.',
      description_fr: 'SUV familial moderne offrant un confort autoroutier supérieur, aides à la conduite avancées et grand espace passagers.',
      description_en: 'Modern family SUV offering superior highway comfort, advanced driver assistance, and generous passenger space.',
      description_ar: 'سيارة دفع رباعي عائلية حديثة توفر راحة فائقة على الطريق السريع ومساحة رحبة للركاب.',
      manual_price: 540,
      auto_price: 600,
    },
    {
      matchTokens: ['hyundai grand i10', 'grand i10'],
      slug: 'hyundai-grand-i10',
      name: 'Hyundai Grand i10',
      brand: 'Hyundai',
      model: 'Grand i10',
      year: 2024,
      category: 'Économique',
      fuel_type: 'Essence',
      seats: 5,
      doors: 5,
      luggage_capacity: 2,
      license_plate: '86953-E-26',
      featured: 0,
      images: ['/src/assets/images/car_renault_clio_1795171194664.jpg'],
      insurance_info: 'Assurance incluse, idéale déplacements urbains.',
      description_fr: 'Citadine agile et très facile à stationner en ville avec climatisation performante et faible consommation.',
      description_en: 'Agile city hatchback, effortless to park with strong air conditioning and low fuel consumption.',
      description_ar: 'سيارة مدينة مرنة وسهلة الركن مع تكييف ممتاز واستهلاك منخفض للوقود.',
      manual_price: 240,
      auto_price: 290,
    },
    {
      matchTokens: ['kia picanto'],
      slug: 'kia-picanto',
      name: 'Kia Picanto',
      brand: 'Kia',
      model: 'Picanto',
      year: 2024,
      category: 'Économique',
      fuel_type: 'Essence',
      seats: 5,
      doors: 5,
      luggage_capacity: 2,
      license_plate: '84210-A-26',
      featured: 0,
      images: ['/src/assets/images/car_peugeot_208_1795171195386.jpg'],
      insurance_info: 'Assurance incluse, assistance 24h/24',
      description_fr: 'Citadine compacte, économique et maniable pour vos déplacements quotidiens en ville.',
      description_en: 'Compact, economical and nimble hatchback ideal for city driving.',
      description_ar: 'سيارة مدينة مدمجة واقتصادية وسهلة القيادة للتنقل اليومي.',
      manual_price: 220,
      auto_price: 250,
    },
    {
      matchTokens: ['kia sportage'],
      slug: 'kia-sportage',
      name: 'Kia Sportage',
      brand: 'Kia',
      model: 'Sportage',
      year: 2024,
      category: 'SUV',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: '97064-E-26',
      featured: 1,
      images: ['/src/assets/images/car_vw_troc_1795171201192.jpg'],
      insurance_info: 'Assurance incluse, kilométrage illimité dès 3 jours.',
      description_fr: 'SUV familial premium au style affirmé, idéal pour les longs trajets à travers le Maroc dans un confort optimal.',
      description_en: 'Bold premium family SUV tailored for comfortable long-distance journeys across Morocco.',
      description_ar: 'سيارة دفع رباعي عائلية فاخرة مثالية للرحلات الطويلة عبر المغرب بأعلى درجات الراحة.',
      manual_price: 580,
      auto_price: 650,
    },
    {
      matchTokens: ['kia carnival'],
      slug: 'kia-carnival',
      name: 'Kia Carnival',
      brand: 'Kia',
      model: 'Carnival',
      year: 2024,
      category: 'Familiale',
      fuel_type: 'Diesel',
      seats: 7,
      doors: 5,
      luggage_capacity: 6,
      license_plate: '18175-E-26',
      featured: 1,
      images: ['/src/assets/images/hero_morocco_luxury_car_1795171193880.jpg'],
      insurance_info: 'Assurance passagers incluse, grand monospace VIP.',
      description_fr: 'Grand monospace haut de gamme à 7 places offrant espace salon, confort grand tourisme et grand coffre.',
      description_en: 'Executive 7-seater MPV offering lounge-like space, grand-touring comfort, and large luggage capacity.',
      description_ar: 'سيارة عائلية فاخرة بـ 7 مقاعد توفر مساحة رحبة وراحة فائقة للرحلات والمجموعات.',
      manual_price: 850,
      auto_price: 950,
    },
    {
      matchTokens: ['peugeot 208'],
      slug: 'peugeot-208-allure',
      name: 'Peugeot 208',
      brand: 'Peugeot',
      model: '208',
      year: 2024,
      category: 'Compacte',
      fuel_type: 'Essence',
      seats: 5,
      doors: 5,
      luggage_capacity: 2,
      license_plate: '29286-E-26',
      featured: 1,
      images: ['/src/assets/images/car_peugeot_208_1795171195386.jpg'],
      insurance_info: 'Assurance incluse, assistance 24h/24.',
      description_fr: 'Citadine moderne au design dynamique avec poste de conduite i-Cockpit, disponible en boîte manuelle ou automatique.',
      description_en: 'Modern dynamic hatchback with Peugeot i-Cockpit, available in both manual and automatic transmissions.',
      description_ar: 'سيارة مدينة عصرية بتصميم جذاب متوفرة بناقل حركة يدوي أو أوتوماتيكي.',
      manual_price: 300,
      auto_price: 360,
    },
  ];

  db.transaction(() => {
    const existingRows = db
      .prepare('SELECT * FROM vehicles ORDER BY id ASC')
      .all() as Array<Record<string, unknown>>;

    const keepIds = new Set<number>();

    const insertVeh = db.prepare(`
      INSERT INTO vehicles
        (slug, name, brand, model, year, category, daily_price, transmission, fuel_type, seats, doors, air_conditioning, luggage_capacity, insurance_info, description_fr, description_en, description_ar, status, license_plate, featured, active, total_quantity, images_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Manuelle', ?, ?, ?, 1, ?, ?, ?, ?, ?, 'available', ?, ?, 1, 2, ?)
    `);

    const upsertTrans = db.prepare(`
      INSERT INTO vehicle_transmissions
        (vehicle_id, transmission, enabled, daily_price, total_quantity, status, images_json, updated_at)
      VALUES (?, ?, 1, ?, ?, 'available', '[]', datetime('now'))
      ON CONFLICT(vehicle_id, transmission) DO UPDATE SET
        enabled = 1,
        daily_price = excluded.daily_price,
        total_quantity = excluded.total_quantity,
        updated_at = datetime('now')
    `);

    for (const spec of TARGET_FLEET_13) {
      const matches = existingRows.filter((row) => {
        const nameNorm = normalizeModelToken(String(row.name || ''));
        const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
        return spec.matchTokens.some((tok) => nameNorm.includes(tok) || bmNorm.includes(tok));
      });

      let targetId: number;

      if (matches.length > 0) {
        const primary = matches[0];
        targetId = Number(primary.id);
        keepIds.add(targetId);

        // Normalize model display name without losing existing images/metadata
        db.prepare(
          `UPDATE vehicles SET name = ?, brand = ?, model = ?, active = 1, updated_at = datetime('now') WHERE id = ?`
        ).run(spec.name, spec.brand, spec.model, targetId);

        // Deduplicate if any extra row matched the same model
        for (let i = 1; i < matches.length; i++) {
          const dupId = Number(matches[i].id);
          db.prepare('UPDATE reservations SET vehicle_id = ? WHERE vehicle_id = ?').run(targetId, dupId);
          db.prepare('UPDATE maintenance_schedules SET vehicle_id = ? WHERE vehicle_id = ?').run(targetId, dupId);
          db.prepare('DELETE FROM vehicle_availability WHERE vehicle_id = ?').run(dupId);
          db.prepare('DELETE FROM vehicle_transmissions WHERE vehicle_id = ?').run(dupId);
          db.prepare('DELETE FROM vehicles WHERE id = ?').run(dupId);
        }
      } else {
        const info = insertVeh.run(
          spec.slug,
          spec.name,
          spec.brand,
          spec.model,
          spec.year,
          spec.category,
          spec.manual_price,
          spec.fuel_type,
          spec.seats,
          spec.doors,
          spec.luggage_capacity,
          spec.insurance_info,
          spec.description_fr,
          spec.description_en,
          spec.description_ar,
          spec.license_plate,
          spec.featured,
          JSON.stringify(spec.images)
        );
        targetId = Number(info.lastInsertRowid);
        keepIds.add(targetId);
      }

      // Ensure both Manuelle & Automatique exist, enabled = 1, with distinct separate prices
      const curOpts = getVehicleTransmissionsMap([targetId]).get(targetId) || [];
      const curMan = curOpts.find((o) => o.transmission === 'Manuelle');
      const curAuto = curOpts.find((o) => o.transmission === 'Automatique');

      const hasValidDistinctPrices =
        curMan?.enabled &&
        curAuto?.enabled &&
        curMan.daily_price > 0 &&
        curAuto.daily_price > 0 &&
        curMan.daily_price !== curAuto.daily_price;

      const finalManPrice = hasValidDistinctPrices
        ? curMan!.daily_price
        : curMan?.enabled && curMan.daily_price > 0 && curMan.daily_price !== spec.auto_price
          ? curMan.daily_price
          : spec.manual_price;

      const finalAutoPrice = hasValidDistinctPrices
        ? curAuto!.daily_price
        : curAuto?.enabled && curAuto.daily_price > 0 && curAuto.daily_price !== finalManPrice
          ? curAuto.daily_price
          : spec.auto_price;

      const manQty =
        curMan && curMan.enabled && Number(curMan.total_quantity ?? 0) > 0
          ? Number(curMan.total_quantity)
          : 1;
      const autoQty =
        curAuto && curAuto.enabled && Number(curAuto.total_quantity ?? 0) > 0
          ? Number(curAuto.total_quantity)
          : 1;

      upsertTrans.run(targetId, 'Manuelle', finalManPrice, manQty);
      upsertTrans.run(targetId, 'Automatique', finalAutoPrice, autoQty);
      recomputeVehicleSummaryFromTransmissions(targetId);
      syncVehicleAvailabilityAndStatus(targetId);
    }

    // Archive reservations & remove all old vehicles not in the 13-model list
    for (const row of existingRows) {
      const vid = Number(row.id);
      if (keepIds.has(vid)) continue;

      let firstImage = '';
      try {
        const parsed = JSON.parse(String(row.images_json || '[]'));
        if (Array.isArray(parsed) && parsed.length > 0) firstImage = String(parsed[0]);
      } catch {
        firstImage = '';
      }

      db.prepare(
        `UPDATE reservations
         SET archived_vehicle_name = CASE WHEN archived_vehicle_name = '' THEN ? ELSE archived_vehicle_name END,
             archived_vehicle_brand = CASE WHEN archived_vehicle_brand = '' THEN ? ELSE archived_vehicle_brand END,
             archived_vehicle_image = CASE WHEN archived_vehicle_image = '' THEN ? ELSE archived_vehicle_image END,
             vehicle_id = NULL
         WHERE vehicle_id = ?`
      ).run(String(row.name || ''), String(row.brand || ''), firstImage, vid);

      db.prepare('DELETE FROM maintenance_schedules WHERE vehicle_id = ?').run(vid);
      db.prepare('DELETE FROM vehicle_availability WHERE vehicle_id = ?').run(vid);
      db.prepare('DELETE FROM vehicle_transmissions WHERE vehicle_id = ?').run(vid);
      db.prepare('DELETE FROM vehicles WHERE id = ?').run(vid);
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('fleet_13_only_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensureVehicleDisplayOrderV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'vehicle_display_order_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id FROM vehicles ORDER BY featured DESC, daily_price ASC, id ASC')
      .all() as Array<{ id: number }>;

    const upd = db.prepare('UPDATE vehicles SET display_order = ? WHERE id = ?');
    rows.forEach((row, index) => {
      upd.run(index + 1, row.id);
    });

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('vehicle_display_order_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensureFleet8OnlyReplaceV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'fleet_8_only_v2'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  interface Fleet8Spec {
    matchTokens: string[];
    slug: string;
    name: string;
    brand: string;
    model: string;
    year: number;
    category: string;
    fuel_type: Vehicle['fuel_type'];
    seats: number;
    doors: number;
    luggage_capacity: number;
    license_plate: string;
    featured: number;
    images: string[];
    insurance_info: string;
    description_fr: string;
    description_en: string;
    description_ar: string;
    manual_price: number;
    auto_price: number;
    manual_enabled: boolean;
    auto_enabled: boolean;
  }

  const TARGET_FLEET_8: Fleet8Spec[] = [
    {
      matchTokens: ['renault clio 5', 'clio 5'],
      slug: 'renault-clio-5-techno',
      name: 'Renault Clio 5',
      brand: 'Renault',
      model: 'Clio 5',
      year: 2025,
      category: 'Compacte',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 5,
      luggage_capacity: 2,
      license_plate: '21873-B-26',
      featured: 1,
      images: RENAULT_CLIO_5_2025_PHOTOS,
      insurance_info: 'Assurance incluse, consommation ultra-économique',
      description_fr:
        'Une citadine compacte moderne et confortable alliant style élégant, faible consommation et prise en main facile. La Renault Clio 5 est idéale pour les couples, les petites familles et les voyageurs recherchant une voiture pratique pour la ville et les longs trajets.',
      description_en:
        'A modern and comfortable compact car combining elegant styling, fuel efficiency and easy handling. The Renault Clio 5 is ideal for couples, small families and travellers looking for a practical car for city driving and road trips.',
      description_ar:
        'سيارة مدمجة عصرية ومريحة تجمع بين التصميم الأنيق وكفاءة استهلاك الوقود وسهولة القيادة. تُعد رينو كليو 5 مثالية للأزواج والعائلات الصغيرة والمسافرين الباحثين عن سيارة عملية للقيادة داخل المدينة والرحلات البرية.',
      manual_price: 300,
      auto_price: 350,
      manual_enabled: true,
      auto_enabled: true,
    },
    {
      matchTokens: ['peugeot 208'],
      slug: 'peugeot-208-allure',
      name: 'Peugeot 208',
      brand: 'Peugeot',
      model: '208',
      year: 2026,
      category: 'Compacte',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 5,
      luggage_capacity: 2,
      license_plate: '29286-E-26',
      featured: 1,
      images: PEUGEOT_208_2026_PHOTOS,
      insurance_info: 'Assurance incluse, assistance 24h/24.',
      description_fr:
        "Une citadine élégante et compacte offrant une excellente maniabilité, un design moderne et une conduite confortable. Facile à garer et pratique pour les trajets quotidiens, c'est un excellent choix pour découvrir Marrakech et ses environs.",
      description_en:
        'A stylish and compact city car offering excellent manoeuvrability, modern design and comfortable driving. Easy to park and practical for everyday journeys, making it a great choice for discovering Marrakech and its surroundings.',
      description_ar:
        'سيارة مدينة أنيقة ومدمجة توفر سهولة ممتازة في المناورة، وتصميماً عصرياً وقيادة مريحة. سهلة الركن وعملية للتنقلات اليومية، مما يجعلها خياراً رائعاً لاكتشاف مراكش ونواحيها.',
      manual_price: 320,
      auto_price: 350,
      manual_enabled: true,
      auto_enabled: true,
    },
    {
      matchTokens: ['renault kardian'],
      slug: 'renault-kardian',
      name: 'Renault Kardian',
      brand: 'Renault',
      model: 'Kardian',
      year: 2025,
      category: 'SUV',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 5,
      luggage_capacity: 3,
      license_plate: '31408-E-26',
      featured: 1,
      images: RENAULT_KARDIAN_2025_PHOTOS,
      insurance_info: 'Assurance responsabilité civile incluse. Options Standard et Premium disponibles.',
      description_fr:
        'Découvrez le moderne Renault Kardian, un SUV compact élégant offrant un habitacle confortable, un design contemporain et une polyvalence pratique. Sa position de conduite surélevée et ses dimensions compactes le rendent idéal aussi bien pour la conduite urbaine que pour découvrir le Maroc.',
      description_en:
        'Experience the modern Renault Kardian, a stylish compact SUV offering a comfortable cabin, contemporary design and practical versatility. Its elevated driving position and compact dimensions make it suitable for both urban driving and discovering Morocco.',
      description_ar:
        'اكتشف رينو كارديان العصرية، سيارة دفع رباعي مدمجة وأنيقة توفر مقصورة مريحة وتصميماً عصرياً ومرونة عملية. وبفضل وضعية القيادة المرتفعة وأبعادها المدمجة، فهي مثالية للقيادة داخل المدينة ولاكتشاف المغرب.',
      manual_price: 380,
      auto_price: 430,
      manual_enabled: true,
      auto_enabled: true,
    },
    {
      matchTokens: ['dacia duster'],
      slug: 'dacia-duster-prestige',
      name: 'Dacia Duster',
      brand: 'Dacia',
      model: 'Duster',
      year: 2024,
      category: 'SUV',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: '30945-D-26',
      featured: 1,
      images: DACIA_DUSTER_2024_PHOTOS,
      insurance_info: 'Assurance incluse, idéal routes de l’Atlas et longs trajets',
      description_fr:
        "Le Dacia Duster est un SUV polyvalent conçu pour le confort et l'aventure. Avec sa position de conduite surélevée, son habitacle spacieux et son design pratique, il est idéal pour explorer les villes marocaines, les routes de campagne et les destinations de montagne.",
      description_en:
        'The Dacia Duster is a versatile SUV built for comfort and adventure. With its elevated driving position, spacious cabin and practical design, it is perfect for exploring Moroccan cities, countryside roads and mountain destinations.',
      description_ar:
        'داسيا داستر سيارة دفع رباعي متعددة الاستخدامات صُممت للراحة والمغامرة. بفضل وضعية القيادة المرتفعة ومقصورتها الرحبة وتصميمها العملي، فهي مثالية لاستكشاف المدن المغربية والطرق الريفية والوجهات الجبلية.',
      manual_price: 400,
      auto_price: 480,
      manual_enabled: true,
      auto_enabled: true,
    },
    {
      matchTokens: ['dacia sandero'],
      slug: 'dacia-sandero',
      name: 'Dacia Sandero',
      brand: 'Dacia',
      model: 'Sandero',
      year: 2024,
      category: 'Économique',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 5,
      luggage_capacity: 3,
      license_plate: '42519-E-26',
      featured: 1,
      images: DACIA_SANDERO_2024_PHOTOS,
      insurance_info: 'Assurance incluse, consommation économique pour ville et longs trajets.',
      description_fr:
        'Une voiture pratique et économique offrant des sièges confortables, un coffre généreux et une prise en main facile. Un choix fiable pour les trajets quotidiens, les visites en ville et les longs voyages à travers le Maroc.',
      description_en:
        'A practical and economical sedan offering comfortable seating, generous luggage space and easy handling. A reliable choice for everyday transportation, city visits and longer journeys throughout Morocco.',
      description_ar:
        'سيارة عملية واقتصادية توفر مقاعد مريحة ومساحة أمتعة رحبة وسهولة في القيادة. خيار موثوق للتنقلات اليومية وزيارة المدن والرحلات الطويلة عبر المغرب.',
      manual_price: 270,
      auto_price: 310,
      manual_enabled: true,
      auto_enabled: true,
    },
    {
      matchTokens: ['hyundai tucson'],
      slug: 'hyundai-tucson',
      name: 'Hyundai Tucson',
      brand: 'Hyundai',
      model: 'Tucson',
      year: 2026,
      category: 'SUV',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: '62910-B-26',
      featured: 1,
      images: HYUNDAI_TUCSON_2026_PHOTOS,
      insurance_info: 'Assurance incluse, kilométrage illimité dès 3 jours de location.',
      description_fr:
        'Un SUV moderne et spacieux alliant design élégant, excellent confort et technologie avancée. Sa boîte automatique fluide rend chaque trajet agréable, aussi bien en ville que pour explorer le Maroc. Idéal pour les familles et les longs voyages.',
      description_en:
        'A modern and spacious SUV combining elegant design, excellent comfort and advanced technology. Its smooth automatic transmission makes every journey enjoyable, whether driving around the city or exploring Morocco. Ideal for families and long-distance travel.',
      description_ar:
        'سيارة دفع رباعي عصرية وواسعة تجمع بين التصميم الأنيق والراحة الفائقة والتكنولوجيا المتطورة. ناقل حركتها الأوتوماتيكي السلس يجعل كل رحلة ممتعة، سواء داخل المدينة أو لاستكشاف المغرب. مثالية للعائلات والرحلات الطويلة.',
      manual_price: 650,
      auto_price: 650,
      manual_enabled: false,
      auto_enabled: true,
    },
    {
      matchTokens: ['kia carnival'],
      slug: 'kia-carnival',
      name: 'Kia Carnival',
      brand: 'Kia',
      model: 'Carnival',
      year: 2026,
      category: 'Familiale',
      fuel_type: 'Diesel',
      seats: 7,
      doors: 5,
      luggage_capacity: 6,
      license_plate: '18175-E-26',
      featured: 1,
      images: KIA_CARNIVAL_2026_PHOTOS,
      insurance_info: 'Assurance passagers incluse, grand monospace VIP.',
      description_fr:
        "Profitez d'un espace généreux et d'un grand confort avec le Kia Carnival, conçu pour les familles et les voyages en groupe. Son habitacle spacieux, son agencement de sièges pratique et sa boîte automatique fluide en font un excellent choix pour les transferts aéroport, les vacances et les longs trajets.",
      description_en:
        'Enjoy spaciousness and comfort with the Kia Carnival, designed for families and group travel. Its generous cabin, practical seating arrangement and smooth automatic transmission make it an excellent choice for airport transfers, holidays and long journeys.',
      description_ar:
        'استمتع بالمساحة الواسعة والراحة الفائقة مع كيا كارنيفال المصممة للعائلات ورحلات المجموعات. مقصورتها الرحبة، وترتيب مقاعدها العملي، وناقل حركتها الأوتوماتيكي السلس تجعلها خياراً ممتازاً لتنقلات المطار والعطلات والرحلات الطويلة.',
      manual_price: 900,
      auto_price: 900,
      manual_enabled: false,
      auto_enabled: true,
    },
    {
      matchTokens: ['kia sportage'],
      slug: 'kia-sportage',
      name: 'Kia Sportage',
      brand: 'Kia',
      model: 'Sportage',
      year: 2026,
      category: 'SUV',
      fuel_type: 'Diesel',
      seats: 5,
      doors: 5,
      luggage_capacity: 4,
      license_plate: '97064-E-26',
      featured: 1,
      images: KIA_SPORTAGE_2026_PHOTOS,
      insurance_info: 'Assurance incluse, kilométrage illimité dès 3 jours.',
      description_fr:
        'Découvrez le confort et la polyvalence avec le Kia Sportage. Ce SUV raffiné offre un intérieur spacieux, un style élégant et une expérience de conduite agréable. Idéal pour les vacances en famille, la conduite en ville et les longs trajets à travers le Maroc.',
      description_en:
        'Discover comfort and versatility with the Kia Sportage. This sophisticated SUV offers a spacious interior, attractive styling and a comfortable driving experience. Perfect for family holidays, city driving and road trips across Morocco.',
      description_ar:
        'اكتشف الراحة وتعدد الاستخدامات مع كيا سبورتاج. توفر هذه السيارة الرياضية متعددة الاستخدامات تصميماً جذاباً ومقصورة رحبة وتجربة قيادة مريحة. مثالية لعطلات العائلة والقيادة داخل المدينة والرحلات البرية عبر المغرب.',
      manual_price: 650,
      auto_price: 650,
      manual_enabled: false,
      auto_enabled: true,
    },
  ];

  db.transaction(() => {
    const existingRows = db
      .prepare('SELECT * FROM vehicles ORDER BY id ASC')
      .all() as Array<Record<string, unknown>>;

    const keepIds = new Set<number>();

    const insertVeh = db.prepare(`
      INSERT INTO vehicles
        (slug, name, brand, model, year, category, daily_price, transmission, fuel_type, seats, doors, air_conditioning, luggage_capacity, insurance_info, description_fr, description_en, description_ar, status, license_plate, featured, active, total_quantity, display_order, images_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Manuelle', ?, ?, ?, 1, ?, ?, ?, ?, ?, 'available', ?, ?, 1, 2, ?, ?)
    `);

    const insertTransIfMissing = db.prepare(`
      INSERT OR IGNORE INTO vehicle_transmissions
        (vehicle_id, transmission, enabled, daily_price, total_quantity, status, images_json, updated_at)
      VALUES (?, ?, ?, ?, ?, 'available', '[]', datetime('now'))
    `);

    TARGET_FLEET_8.forEach((spec, idx) => {
      const displayOrder = idx + 1;
      const matches = existingRows.filter((row) => {
        const nameNorm = normalizeModelToken(String(row.name || ''));
        const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
        return spec.matchTokens.some((tok) => nameNorm.includes(tok) || bmNorm.includes(tok));
      });

      let targetId: number;

      if (matches.length > 0) {
        const primary = matches[0];
        targetId = Number(primary.id);
        keepIds.add(targetId);

        const legacySlug = String(primary.slug || '');
        const shouldNormalizeSlug =
          legacySlug === 'hyundai-tucson-2023' &&
          !existingRows.some((r) => Number(r.id) !== targetId && r.slug === spec.slug);

        db.prepare(
          `UPDATE vehicles
           SET slug = ?, name = ?, brand = ?, model = ?, year = ?, display_order = ?, active = 1, updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          shouldNormalizeSlug ? spec.slug : legacySlug || spec.slug,
          spec.name,
          spec.brand,
          spec.model,
          spec.year,
          displayOrder,
          targetId
        );

        for (let i = 1; i < matches.length; i++) {
          const dupId = Number(matches[i].id);
          db.prepare('UPDATE reservations SET vehicle_id = ? WHERE vehicle_id = ?').run(targetId, dupId);
          db.prepare('UPDATE maintenance_schedules SET vehicle_id = ? WHERE vehicle_id = ?').run(targetId, dupId);
          db.prepare('DELETE FROM vehicle_availability WHERE vehicle_id = ?').run(dupId);
          db.prepare('DELETE FROM vehicle_transmissions WHERE vehicle_id = ?').run(dupId);
          db.prepare('DELETE FROM vehicles WHERE id = ?').run(dupId);
        }
      } else {
        const info = insertVeh.run(
          spec.slug,
          spec.name,
          spec.brand,
          spec.model,
          spec.year,
          spec.category,
          spec.manual_enabled ? spec.manual_price : spec.auto_price,
          spec.fuel_type,
          spec.seats,
          spec.doors,
          spec.luggage_capacity,
          spec.insurance_info,
          spec.description_fr,
          spec.description_en,
          spec.description_ar,
          spec.license_plate,
          spec.featured,
          displayOrder,
          JSON.stringify(spec.images)
        );
        targetId = Number(info.lastInsertRowid);
        keepIds.add(targetId);
      }

      insertTransIfMissing.run(targetId, 'Manuelle', spec.manual_enabled ? 1 : 0, spec.manual_price, spec.manual_enabled ? 1 : 0);
      insertTransIfMissing.run(targetId, 'Automatique', spec.auto_enabled ? 1 : 0, spec.auto_price, spec.auto_enabled ? 1 : 0);
      recomputeVehicleSummaryFromTransmissions(targetId);
      syncVehicleAvailabilityAndStatus(targetId);
    });

    for (const row of existingRows) {
      const vid = Number(row.id);
      if (keepIds.has(vid)) continue;

      let firstImage = '';
      try {
        const parsed = JSON.parse(String(row.images_json || '[]'));
        if (Array.isArray(parsed) && parsed.length > 0) firstImage = String(parsed[0]);
      } catch {
        firstImage = '';
      }

      db.prepare(
        `UPDATE reservations
         SET archived_vehicle_name = CASE WHEN archived_vehicle_name = '' THEN ? ELSE archived_vehicle_name END,
             archived_vehicle_brand = CASE WHEN archived_vehicle_brand = '' THEN ? ELSE archived_vehicle_brand END,
             archived_vehicle_image = CASE WHEN archived_vehicle_image = '' THEN ? ELSE archived_vehicle_image END,
             vehicle_id = NULL
         WHERE vehicle_id = ?`
      ).run(String(row.name || ''), String(row.brand || ''), firstImage, vid);

      db.prepare('DELETE FROM maintenance_schedules WHERE vehicle_id = ?').run(vid);
      db.prepare('DELETE FROM vehicle_availability WHERE vehicle_id = ?').run(vid);
      db.prepare('DELETE FROM vehicle_transmissions WHERE vehicle_id = ?').run(vid);
      db.prepare('DELETE FROM vehicles WHERE id = ?').run(vid);
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('fleet_8_only_v2', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensureFleet8PricingV3(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'fleet_8_pricing_v3'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const PRICING_SPECS: Array<{
    matchTokens: string[];
    manualEnabled: boolean;
    manualPrice: number;
    autoEnabled: boolean;
    autoPrice: number;
  }> = [
    { matchTokens: ['renault clio 5', 'clio 5'], manualEnabled: true, manualPrice: 300, autoEnabled: true, autoPrice: 350 },
    { matchTokens: ['peugeot 208'], manualEnabled: true, manualPrice: 320, autoEnabled: true, autoPrice: 350 },
    { matchTokens: ['renault kardian'], manualEnabled: true, manualPrice: 380, autoEnabled: true, autoPrice: 430 },
    { matchTokens: ['dacia duster'], manualEnabled: true, manualPrice: 400, autoEnabled: true, autoPrice: 480 },
    { matchTokens: ['dacia sandero'], manualEnabled: true, manualPrice: 270, autoEnabled: true, autoPrice: 310 },
    { matchTokens: ['hyundai tucson'], manualEnabled: false, manualPrice: 650, autoEnabled: true, autoPrice: 650 },
    { matchTokens: ['kia carnival'], manualEnabled: false, manualPrice: 900, autoEnabled: true, autoPrice: 900 },
    { matchTokens: ['kia sportage'], manualEnabled: false, manualPrice: 650, autoEnabled: true, autoPrice: 650 },
  ];

  db.transaction(() => {
    const existingRows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY display_order ASC, id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    const upsertTrans = db.prepare(`
      INSERT INTO vehicle_transmissions
        (vehicle_id, transmission, enabled, daily_price, total_quantity, status, images_json, updated_at)
      VALUES (?, ?, ?, ?, ?, 'available', '[]', datetime('now'))
      ON CONFLICT(vehicle_id, transmission) DO UPDATE SET
        enabled = excluded.enabled,
        daily_price = excluded.daily_price,
        total_quantity = CASE
          WHEN excluded.enabled = 1 THEN MAX(1, vehicle_transmissions.total_quantity)
          ELSE 0
        END,
        updated_at = datetime('now')
    `);

    for (const row of existingRows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      const spec = PRICING_SPECS.find((s) =>
        s.matchTokens.some((tok) => nameNorm.includes(tok) || bmNorm.includes(tok))
      );
      if (!spec) continue;

      upsertTrans.run(
        row.id,
        'Manuelle',
        spec.manualEnabled ? 1 : 0,
        spec.manualPrice,
        spec.manualEnabled ? 1 : 0
      );
      upsertTrans.run(
        row.id,
        'Automatique',
        spec.autoEnabled ? 1 : 0,
        spec.autoPrice,
        spec.autoEnabled ? 1 : 0
      );

      recomputeVehicleSummaryFromTransmissions(row.id);
      syncVehicleAvailabilityAndStatus(row.id);
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('fleet_8_pricing_v3', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensureDaciaDuster6PhotosV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'dacia_duster_6_photos_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const DUSTER_PHOTOS = [
    '/assets/aistudio/1_a4a4e41a.webp',
    '/assets/aistudio/2_eec4e510.webp',
    '/assets/aistudio/3_f27b5640.webp',
    '/assets/aistudio/4_b353894b.webp',
    '/assets/aistudio/5_c54d3741.webp',
    '/assets/aistudio/6_dcaaed9a.webp',
  ];

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (nameNorm.includes('dacia duster') || bmNorm.includes('dacia duster')) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(DUSTER_PHOTOS), row.id);
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = '[]', updated_at = datetime('now') WHERE vehicle_id = ?`
        ).run(row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('dacia_duster_6_photos_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensureDaciaSandero6PhotosV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'dacia_sandero_6_photos_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const SANDERO_PHOTOS = [
    '/assets/aistudio/1_52f0d41f.webp',
    '/assets/aistudio/2_0844cb0a.webp',
    '/assets/aistudio/3_35bd4677.webp',
    '/assets/aistudio/4_3edad9fd.webp',
    '/assets/aistudio/5_4598e4be.webp',
    '/assets/aistudio/6_041230d2.webp',
  ];

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (nameNorm.includes('dacia sandero') || bmNorm.includes('dacia sandero')) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(SANDERO_PHOTOS), row.id);
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = '[]', updated_at = datetime('now') WHERE vehicle_id = ?`
        ).run(row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('dacia_sandero_6_photos_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensureHyundaiTucson6PhotosV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'hyundai_tucson_6_photos_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const TUCSON_PHOTOS = [
    '/assets/aistudio/1_1d70bf6e.webp',
    '/assets/aistudio/2_fc527d57.webp',
    '/assets/aistudio/3_474e2144.webp',
    '/assets/aistudio/4_71fe48c4.webp',
    '/assets/aistudio/5_287ea05e.webp',
    '/assets/aistudio/6_35178d69.webp',
  ];

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (nameNorm.includes('hyundai tucson') || bmNorm.includes('hyundai tucson')) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(TUCSON_PHOTOS), row.id);
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = '[]', updated_at = datetime('now') WHERE vehicle_id = ?`
        ).run(row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('hyundai_tucson_6_photos_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensureKiaCarnival6PhotosV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'kia_carnival_6_photos_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const CARNIVAL_PHOTOS = [
    '/assets/aistudio/1_c0a40aec.webp',
    '/assets/aistudio/2_3bc89eed.webp',
    '/assets/aistudio/3_2774a88c.webp',
    '/assets/aistudio/4_33e212cc.webp',
    '/assets/aistudio/5_6fd86554.webp',
    '/assets/aistudio/6_f4b9e7a7.webp',
  ];

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (nameNorm.includes('kia carnival') || bmNorm.includes('kia carnival')) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(CARNIVAL_PHOTOS), row.id);
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = '[]', updated_at = datetime('now') WHERE vehicle_id = ?`
        ).run(row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('kia_carnival_6_photos_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensureKiaSportage6PhotosV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'kia_sportage_6_photos_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const SPORTAGE_PHOTOS = [
    '/assets/aistudio/1_a7e23ada.webp',
    '/assets/aistudio/2_5bb8df75.webp',
    '/assets/aistudio/3_20305582.webp',
    '/assets/aistudio/4_dc190698.webp',
    '/assets/aistudio/5_6b3c40f9.webp',
    '/assets/aistudio/6_1e08fcb4.webp',
  ];

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (nameNorm.includes('kia sportage') || bmNorm.includes('kia sportage')) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(SPORTAGE_PHOTOS), row.id);
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = '[]', updated_at = datetime('now') WHERE vehicle_id = ?`
        ).run(row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('kia_sportage_6_photos_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensurePeugeot208PhotosV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'peugeot_208_photos_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const PEUGEOT_208_PHOTOS = [
    '/assets/aistudio/1_f639f801.webp',
    '/assets/aistudio/2_70bd1715.webp',
    '/assets/aistudio/3_3f1adc6b.webp',
    '/assets/aistudio/4_cb629db6.webp',
    '/assets/aistudio/5_507b4137.webp',
  ];

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (nameNorm.includes('peugeot 208') || bmNorm.includes('peugeot 208')) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(PEUGEOT_208_PHOTOS), row.id);
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = '[]', updated_at = datetime('now') WHERE vehicle_id = ?`
        ).run(row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('peugeot_208_photos_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensureRenaultClio56PhotosV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'renault_clio5_6_photos_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const CLIO5_PHOTOS = [
    '/assets/aistudio/1_4e239c7b.webp',
    '/assets/aistudio/2_30ac6625.webp',
    '/assets/aistudio/3_e4b7049e.webp',
    '/assets/aistudio/4_6a9f5a97.webp',
    '/assets/aistudio/5_4863a3b1.webp',
    '/assets/aistudio/6_c3313143.webp',
  ];

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (nameNorm.includes('renault clio 5') || bmNorm.includes('renault clio 5')) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(CLIO5_PHOTOS), row.id);
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = '[]', updated_at = datetime('now') WHERE vehicle_id = ?`
        ).run(row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('renault_clio5_6_photos_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensureRenaultKardian6PhotosV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'renault_kardian_6_photos_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const KARDIAN_PHOTOS = [
    '/assets/aistudio/1_d07138eb.webp',
    '/assets/aistudio/2_26254d9b.webp',
    '/assets/aistudio/3_7c9a5935.webp',
    '/assets/aistudio/4_d647c1a8.webp',
    '/assets/aistudio/5_d1e4902a.webp',
    '/assets/aistudio/6_8bbc900c.webp',
  ];

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, name, brand, model FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; name: string; brand: string; model: string }>;

    for (const row of rows) {
      const nameNorm = normalizeModelToken(row.name || '');
      const bmNorm = normalizeModelToken(`${row.brand || ''} ${row.model || ''}`);
      if (nameNorm.includes('renault kardian') || bmNorm.includes('renault kardian')) {
        db.prepare(
          `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(JSON.stringify(KARDIAN_PHOTOS), row.id);
        db.prepare(
          `UPDATE vehicle_transmissions SET images_json = '[]', updated_at = datetime('now') WHERE vehicle_id = ?`
        ).run(row.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('renault_kardian_6_photos_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensureValidAssetPathsV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'valid_asset_paths_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const MODEL_FALLBACK_IMAGES: Array<{ tokens: string[]; images: string[] }> = [
    {
      tokens: ['renault clio', 'clio 5'],
      images: RENAULT_CLIO_5_2025_PHOTOS,
    },
    {
      tokens: ['peugeot 208'],
      images: PEUGEOT_208_2026_PHOTOS,
    },
    {
      tokens: ['renault kardian'],
      images: RENAULT_KARDIAN_2025_PHOTOS,
    },
    {
      tokens: ['dacia duster'],
      images: DACIA_DUSTER_2024_PHOTOS,
    },
    {
      tokens: ['dacia sandero'],
      images: DACIA_SANDERO_2024_PHOTOS,
    },
    {
      tokens: ['hyundai tucson'],
      images: HYUNDAI_TUCSON_2026_PHOTOS,
    },
    {
      tokens: ['kia carnival'],
      images: KIA_CARNIVAL_2026_PHOTOS,
    },
    {
      tokens: ['kia sportage'],
      images: KIA_SPORTAGE_2026_PHOTOS,
    },
  ];

  const resolveLocalAssetDiskPaths = (urlPath: string): string[] | null => {
    if (!urlPath.startsWith('/')) return null;
    if (urlPath.startsWith('/assets/')) {
      return [
        path.resolve(process.cwd(), 'public', urlPath.slice(1)),
        path.resolve(process.cwd(), 'dist', urlPath.slice(1)),
      ];
    }
    if (urlPath.startsWith('/src/assets/')) {
      return [
        path.resolve(process.cwd(), urlPath.slice(1)),
        path.resolve(process.cwd(), 'dist', urlPath.slice(1)),
      ];
    }
    if (urlPath.startsWith('/uploads/vehicles/')) {
      return [path.resolve(process.cwd(), urlPath.slice(1))];
    }
    return null;
  };

  const assetExists = (urlPath: string): boolean => {
    if (isVercelRuntime) return true;
    const diskPaths = resolveLocalAssetDiskPaths(urlPath);
    if (!diskPaths) return true;
    return diskPaths.some((p) => fs.existsSync(p));
  };

  const findModelImages = (name: string, brand: string, model: string): string[] => {
    const hay = normalizeModelToken(`${name} ${brand} ${model}`);
    for (const entry of MODEL_FALLBACK_IMAGES) {
      if (entry.tokens.some((t) => hay.includes(t))) {
        return entry.images;
      }
    }
    return ['/src/assets/images/car_dacia_duster_1795171236433.jpg'];
  };

  db.transaction(() => {
    const logoRow = db
      .prepare("SELECT value FROM website_settings WHERE key = 'logo_url'")
      .get() as { value: string } | undefined;
    if (
      !logoRow?.value ||
      logoRow.value === '/assets/aistudio/image_a286fff9.png' ||
      !assetExists(logoRow.value)
    ) {
      db.prepare(
        `INSERT INTO website_settings (key, value, updated_at) VALUES ('logo_url', '/assets/bnloc-logo-wide-2x.png', datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
      ).run();
    }

    const vehicleRows = db
      .prepare('SELECT id, name, brand, model, images_json FROM vehicles')
      .all() as Array<{ id: number; name: string; brand: string; model: string; images_json: string }>;

    const updateVeh = db.prepare(
      `UPDATE vehicles SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
    );
    const updateTrans = db.prepare(
      `UPDATE vehicle_transmissions SET images_json = ?, updated_at = datetime('now') WHERE id = ?`
    );

    for (const v of vehicleRows) {
      let currentImgs: string[] = [];
      try {
        const parsed = JSON.parse(v.images_json || '[]');
        if (Array.isArray(parsed)) {
          currentImgs = parsed.filter((item): item is string => typeof item === 'string' && item.trim() !== '');
        }
      } catch {
        currentImgs = [];
      }

      const validImgs = currentImgs.filter(assetExists);
      const nextImgs = validImgs.length > 0 ? validImgs : findModelImages(v.name, v.brand, v.model);
      if (JSON.stringify(nextImgs) !== v.images_json) {
        updateVeh.run(JSON.stringify(nextImgs), v.id);
      }

      const transRows = db
        .prepare('SELECT id, images_json FROM vehicle_transmissions WHERE vehicle_id = ?')
        .all(v.id) as Array<{ id: number; images_json: string }>;
      for (const tr of transRows) {
        let tImgs: string[] = [];
        try {
          const parsed = JSON.parse(tr.images_json || '[]');
          if (Array.isArray(parsed)) {
            tImgs = parsed.filter((item): item is string => typeof item === 'string' && item.trim() !== '');
          }
        } catch {
          tImgs = [];
        }
        const validTImgs = tImgs.filter(assetExists);
        if (JSON.stringify(validTImgs) !== tr.images_json) {
          updateTrans.run(JSON.stringify(validTImgs), tr.id);
        }
      }
    }

    const resRows = db
      .prepare("SELECT id, vehicle_id, archived_vehicle_image FROM reservations WHERE archived_vehicle_image != ''")
      .all() as Array<{ id: number; vehicle_id: number | null; archived_vehicle_image: string }>;
    const updateResImg = db.prepare(
      `UPDATE reservations SET archived_vehicle_image = ?, updated_at = datetime('now') WHERE id = ?`
    );
    for (const r of resRows) {
      if (!assetExists(r.archived_vehicle_image)) {
        let fallback = '';
        if (r.vehicle_id) {
          const veh = db.prepare('SELECT images_json FROM vehicles WHERE id = ?').get(r.vehicle_id) as { images_json: string } | undefined;
          if (veh) {
            try {
              const arr = JSON.parse(veh.images_json || '[]');
              if (Array.isArray(arr) && typeof arr[0] === 'string') fallback = arr[0];
            } catch {
              // ignore
            }
          }
        }
        updateResImg.run(fallback, r.id);
      }
    }

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('valid_asset_paths_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function ensureContactAndRatesV1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'contact_and_rates_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );

  db.transaction(() => {
    upsert.run('email', 'contact@bnloc.com');
    upsert.run('address', 'Gh1 N°20 Imm9, Jardins Abrar, 4eme Etage, Mhamid, Marrakech 40000');
    upsert.run('city', '');
    upsert.run('rate_eur', '0.09');
    upsert.run('rate_usd', '0.095');
    upsert.run('rate_gbp', '0.085');
    upsert.run('contact_and_rates_v1', '1');
  })();
}

function ensureRatesV2(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'currency_rates_v2'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  const upsert = db.prepare(
    `INSERT INTO website_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );

  db.transaction(() => {
    upsert.run('rate_eur', '0.09');
    upsert.run('rate_usd', '0.095');
    upsert.run('rate_gbp', '0.085');
    upsert.run('currency_rates_v2', '1');
  })();
}

function ensureFleetQuantity500V1(): void {
  const already = db
    .prepare("SELECT value FROM website_settings WHERE key = 'fleet_quantity_500_v1'")
    .get() as { value: string } | undefined;
  if (already?.value === '1') return;

  db.transaction(() => {
    db.prepare(
      `UPDATE vehicle_transmissions
       SET total_quantity = 500,
           updated_at = datetime('now')`
    ).run();

    db.prepare(
      `UPDATE vehicles
       SET total_quantity = COALESCE(
         (SELECT SUM(total_quantity)
          FROM vehicle_transmissions
          WHERE vehicle_transmissions.vehicle_id = vehicles.id
            AND vehicle_transmissions.enabled = 1),
         500
       ),
       updated_at = datetime('now')`
    ).run();

    db.prepare(
      `INSERT INTO website_settings (key, value, updated_at) VALUES ('fleet_quantity_500_v1', '1', datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    ).run();
  })();
}

function seedInitialData(): void {
  // 1. Seed default admin user if none exists
  const adminCount = (
    db.prepare('SELECT COUNT(*) as c FROM admin_users').get() as { c: number }
  ).c;
  if (adminCount === 0) {
    db.prepare(
      'INSERT INTO admin_users (name, email, password_hash, role) VALUES (?, ?, ?, ?)'
    ).run('Direction BN.LOC', 'admin@bnloc.ma', hashPassword('BnLocAdmin2026!'), 'super_admin');
  }

  // 2. Seed website settings
  const upsertSetting = db.prepare(
    `INSERT OR IGNORE INTO website_settings (key, value) VALUES (?, ?)`
  );
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    upsertSetting.run(k, typeof v === 'string' ? v : JSON.stringify(v));
  }

  // 3. Seed insurance options
  const insCount = (
    db.prepare('SELECT COUNT(*) as c FROM insurance_options').get() as { c: number }
  ).c;
  if (insCount === 0) {
    const insertIns = db.prepare(`
      INSERT INTO insurance_options
        (code, name_fr, name_en, name_ar, description_fr, description_en, description_ar, daily_price, coverage_details, active, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insertIns.run(
      'basic',
      'Assurance Basique (Incluse)',
      'Basic Insurance (Included)',
      'التأمين الأساسي (مشمول)',
      'Couverture essentielle incluse avec chaque location.',
      'Essential coverage included with every rental.',
      'تغطية أساسية مشمولة مع كل حجز.',
      0,
      'Couverture basique offerte.|Protection responsabilité civile aux tiers.|Couverture essentielle selon les termes du contrat d’assurance.',
      1
    );
    insertIns.run(
      'standard',
      'Assurance Standard (CDW)',
      'Standard Insurance (CDW)',
      'التأمين القياسي (CDW)',
      'Protection renforcée pour conduire en toute confiance.',
      'Enhanced Protection for confident driving.',
      'حماية معززة لقيادة بكل ثقة.',
      150,
      'Protection complémentaire contre les dommages au véhicule.|Réduit la responsabilité financière du client de 50 %.|Protection renforcée.',
      2
    );
    insertIns.run(
      'premium',
      'Assurance Premium (Protection Complète)',
      'Premium Insurance (Full Protection)',
      'التأمين المميز (حماية شاملة)',
      'Protection maximale pour voyager en toute confiance.',
      'Maximum Protection to travel with confidence.',
      'أقصى درجات الحماية لتسافر بكل ثقة.',
      300,
      'Niveau de protection le plus élevé disponible.|Franchise nulle pour les dommages éligibles couverts.|Protection complémentaire contre le vol, le bris de glace et les pneus, selon couverture.|Protection maximale.',
      3
    );
  }

  // 4. Seed additional services
  const svcCount = (
    db.prepare('SELECT COUNT(*) as c FROM additional_services').get() as { c: number }
  ).c;
  if (svcCount === 0) {
    const insertSvc = db.prepare(`
      INSERT INTO additional_services
        (code, name_fr, name_en, name_ar, description_fr, description_en, description_ar, price, pricing_type, active, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insertSvc.run(
      'airport_delivery',
      'Livraison & Reprise Aéroport',
      'Airport Delivery & Pickup',
      'التسليم والاستلام في المطار',
      'Accueil personnalisé avec panneau nominatif directement à la sortie du terminal.',
      'Personal meet-and-greet right outside the arrivals terminal.',
      'استقبال شخصي عند مخرج المطار مع تسليم فوري للسيارة.',
      0,
      'flat',
      1
    );
    insertSvc.run(
      'hotel_delivery',
      'Livraison Hôtel ou Riad',
      'Hotel or Riad Delivery',
      'التوصيل إلى الفندق أو الرياض',
      'Remise des clés directement à votre hôtel ou riad à Marrakech ou Casablanca.',
      'Doorstep handover directly at your hotel or riad in Marrakech or Casablanca.',
      'تسليم السيارة مباشرة أمام الفندق أو الرياض.',
      0,
      'flat',
      2
    );
    insertSvc.run(
      'baby_seat',
      'Siège Bébé / Enfant Isofix',
      'Isofix Baby / Child Seat',
      'مقعد أطفال Isofix',
      'Siège homologué norme européenne installé avant votre arrivée.',
      'European-certified child seat installed prior to arrival.',
      'مقعد أطفال معتمد ومثبت مسبقاً قبل وصولكم.',
      50,
      'per_day',
      3
    );
    insertSvc.run(
      'extra_driver',
      'Conducteur Additionnel',
      'Additional Driver',
      'سائق إضافي',
      'Ajoutez un deuxième conducteur assuré sur le contrat de location.',
      'Add a second fully insured driver to the rental agreement.',
      'إضافة سائق ثانٍ مؤمن بالكامل في عقد الإيجار.',
      60,
      'per_day',
      4
    );
    insertSvc.run(
      'wifi_4g',
      'Boîtier Wi-Fi 4G Illimité',
      'Unlimited 4G Pocket Wi-Fi',
      'جهاز واي فاي 4G غير محدود',
      'Connexion haut débit dans tout le Maroc jusqu’à 5 appareils simultanés.',
      'High-speed mobile internet across Morocco for up to 5 devices.',
      'إنترنت عالي السرعة في جميع أنحاء المغرب لـ 5 أجهزة.',
      70,
      'per_day',
      5
    );
  }

  // 5. Seed vehicles with generated photography
  const vehicleCount = (
    db.prepare('SELECT COUNT(*) as c FROM vehicles').get() as { c: number }
  ).c;
  if (vehicleCount === 0) {
    const insertVehicle = db.prepare(`
      INSERT INTO vehicles
        (slug, name, brand, model, year, category, daily_price, transmission, fuel_type, seats, air_conditioning, luggage_capacity, insurance_info, description_fr, description_en, description_ar, status, license_plate, featured, images_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const seedVehicles = [
      {
        slug: 'range-rover-evoque-dynamic',
        name: 'Range Rover Evoque R-Dynamic',
        brand: 'Land Rover',
        model: 'Evoque R-Dynamic SE',
        year: 2025,
        category: 'Luxe',
        daily_price: 1650,
        transmission: 'Automatique',
        fuel_type: 'Diesel',
        seats: 5,
        air_conditioning: 1,
        luggage_capacity: 4,
        insurance_info: 'Assurance tous risques disponible, assistance VIP 24/7',
        description_fr:
          'SUV de prestige alliant élégance britannique, sellerie cuir Windsor, toit panoramique et caméra 360°. Idéal pour vos déplacements VIP à Marrakech, Casablanca ou vers les stations balnéaires.',
        description_en:
          'Prestigious luxury SUV combining British refinement, Windsor leather interior, panoramic roof, and 360° camera. Perfect for VIP transfers in Marrakech, Casablanca, and coastal retreats.',
        description_ar:
          'سيارة دفع رباعي فاخرة تجمع بين الأناقة البريطانية ومقاعد الجلد الفاخر والسقف البانورامي وكاميرا 360 درجة. مثالية لرحلاتكم المميزة في مراكش والدار البيضاء.',
        status: 'available',
        license_plate: '48219-A-26',
        featured: 1,
        images: [
          '/src/assets/images/car_range_rover_evoque_1795171197741.jpg',
          '/src/assets/images/hero_morocco_luxury_car_1795171193880.jpg',
        ],
      },
      {
        slug: 'mercedes-classe-c-amg',
        name: 'Mercedes-Benz Classe C AMG Line',
        brand: 'Mercedes-Benz',
        model: 'C 220d AMG Line',
        year: 2025,
        category: 'Luxe',
        daily_price: 1350,
        transmission: 'Automatique',
        fuel_type: 'Diesel',
        seats: 5,
        air_conditioning: 1,
        luggage_capacity: 3,
        insurance_info: 'Assurance responsabilité civile incluse, option Zéro Franchise',
        description_fr:
          'Berline statutaire finition AMG Line avec boîte 9G-TRONIC, système MBUX dernière génération et confort acoustique remarquable pour vos séjours d’affaires ou mariages.',
        description_en:
          'Executive AMG Line sedan equipped with 9G-TRONIC automatic transmission, next-gen MBUX cockpit, and whisper-quiet comfort for business travel or special occasions.',
        description_ar:
          'سيارة سيدان فاخرة بفئة AMG Line مع ناقل حركة أوتوماتيكي ونظام MBUX الحديث لراحة استثنائية في رحلات الأعمال والمناسبات.',
        status: 'available',
        license_plate: '71904-B-26',
        featured: 1,
        images: ['/src/assets/images/car_mercedes_c_class_1795171194376.jpg'],
      },
      {
        slug: 'volkswagen-t-roc-r-line',
        name: 'Volkswagen T-Roc R-Line',
        brand: 'Volkswagen',
        model: 'T-Roc 2.0 TDI DSG',
        year: 2025,
        category: 'SUV',
        daily_price: 650,
        transmission: 'Automatique',
        fuel_type: 'Diesel',
        seats: 5,
        air_conditioning: 1,
        luggage_capacity: 4,
        insurance_info: 'Assurance incluse, kilométrage illimité dès 3 jours',
        description_fr:
          'Crossover moderne agile en ville comme sur autoroute, équipé d’un cockpit digital, régulateur adaptatif et Apple CarPlay / Android Auto sans fil.',
        description_en:
          'Modern versatile crossover equally refined in city traffic and on Moroccan highways, featuring digital cockpit, adaptive cruise control, and wireless CarPlay.',
        description_ar:
          'سيارة كروس أوفر عصرية مرنة داخل المدينة وعلى الطرق السريعة، مجهزة بشاشة رقمية ومثبت سرعة ذكي.',
        status: 'available',
        license_plate: '55102-A-26',
        featured: 1,
        images: ['/src/assets/images/car_vw_troc_1795171201192.jpg'],
      },
      {
        slug: 'dacia-duster-prestige',
        name: 'Dacia Duster Prestige 4x4',
        brand: 'Dacia',
        model: 'Duster 1.5 dCi Prestige',
        year: 2024,
        category: 'SUV',
        daily_price: 420,
        transmission: 'Manuelle',
        fuel_type: 'Diesel',
        seats: 5,
        air_conditioning: 1,
        luggage_capacity: 4,
        insurance_info: 'Assurance incluse, idéal routes de l’Atlas et désert',
        description_fr:
          'Le compagnon incontournable des circuits au Maroc : garde au sol généreuse, faible consommation diesel, grand coffre familial et climatisation automatique.',
        description_en:
          'Morocco’s favorite road-trip SUV with generous ground clearance, thrifty diesel economy, spacious family trunk, and automatic climate control.',
        description_ar:
          'الرفيق المثالي لرحلات استكشاف المغرب بفضل ارتفاعها المريح واقتصادها في استهلاك الديزل وصندوقها الواسع.',
        status: 'available',
        license_plate: '30945-D-26',
        featured: 1,
        images: ['/src/assets/images/car_dacia_duster_1795171236433.jpg'],
      },
      {
        slug: 'peugeot-208-gt',
        name: 'Peugeot 208 GT Line',
        brand: 'Peugeot',
        model: '208 1.2 PureTech EAT8',
        year: 2025,
        category: 'Compacte',
        daily_price: 360,
        transmission: 'Automatique',
        fuel_type: 'Essence',
        seats: 5,
        air_conditioning: 1,
        luggage_capacity: 2,
        insurance_info: 'Assurance incluse, assistance 24h/24',
        description_fr:
          'Citadine dynamique au design affirmé avec i-Cockpit 3D, boîte automatique fluide et caméra de recul pour stationner sans effort en centre-ville.',
        description_en:
          'Sharp urban hatchback featuring Peugeot 3D i-Cockpit, smooth automatic gearbox, and rearview camera for effortless city parking.',
        description_ar:
          'سيارة مدينة أنيقة وديناميكية مع لوحة قيادة ثلاثية الأبعاد وناقل حركة أوتوماتيكي وكاميرا خلفية.',
        status: 'available',
        license_plate: '84210-A-26',
        featured: 1,
        images: ['/src/assets/images/car_peugeot_208_1795171195386.jpg'],
      },
      {
        slug: 'renault-clio-5-techno',
        name: 'Renault Clio 5 Techno',
        brand: 'Renault',
        model: 'Clio V 1.5 Blue dCi',
        year: 2024,
        category: 'Compacte',
        daily_price: 310,
        transmission: 'Manuelle',
        fuel_type: 'Diesel',
        seats: 5,
        air_conditioning: 1,
        luggage_capacity: 2,
        insurance_info: 'Assurance incluse, consommation ultra-économique',
        description_fr:
          'Compacte polyvalente, économique et confortable. Parfaite pour les couples et voyageurs recherchant fiabilité et tarif maîtrisé en MAD.',
        description_en:
          'Economical and comfortable compact hatchback—ideal for couples and solo travelers seeking reliability and transparent MAD pricing.',
        description_ar:
          'سيارة مدمجة اقتصادية ومريحة، مثالية للأزواج والمسافرين الباحثين عن الموثوقية والسعر المناسب بالدرهم المغربي.',
        status: 'available',
        license_plate: '21873-B-26',
        featured: 1,
        images: ['/src/assets/images/car_renault_clio_1795171194664.jpg'],
      },
    ];

    for (const v of seedVehicles) {
      insertVehicle.run(
        v.slug,
        v.name,
        v.brand,
        v.model,
        v.year,
        v.category,
        v.daily_price,
        v.transmission,
        v.fuel_type,
        v.seats,
        v.air_conditioning,
        v.luggage_capacity,
        v.insurance_info,
        v.description_fr,
        v.description_en,
        v.description_ar,
        v.status,
        v.license_plate,
        v.featured,
        JSON.stringify(v.images)
      );
    }
  }

  // 6. Seed customers, historical reservations across last 6 months (Jun–Nov 2026), payments & maintenance
  const resCount = (
    db.prepare('SELECT COUNT(*) as c FROM reservations').get() as { c: number }
  ).c;
  if (resCount === 0) {
    const vehicles = db
      .prepare('SELECT id, slug, daily_price FROM vehicles ORDER BY id ASC')
      .all() as Array<{ id: number; slug: string; daily_price: number }>;
    const vBySlug = Object.fromEntries(vehicles.map((v) => [v.slug, v]));

    const insRows = db
      .prepare('SELECT id, code, name_fr, daily_price FROM insurance_options')
      .all() as Array<{ id: number; code: string; name_fr: string; daily_price: number }>;
    const insByCode = Object.fromEntries(insRows.map((i) => [i.code, i]));

    const insertCustomer = db.prepare(`
      INSERT INTO customers (full_name, email, phone, country, driver_license_number, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    // Seed historical completed maintenance record for Renault Clio 5
    const clio = vBySlug['renault-clio-5-techno'];
    if (clio) {
      db.prepare(
        `INSERT INTO maintenance_schedules (vehicle_id, title, start_date, end_date, status, cost, notes)
         VALUES (?, ?, ?, ?, 'completed', ?, ?)`
      ).run(
        clio.id,
        'Révision complète 40 000 km & freins',
        '2026-11-01',
        '2026-11-03',
        1450,
        'Vidange synthétique, filtres, plaquettes avant et contrôle climatisation.'
      );
    }
  }
}

export function getWebsiteSettings(): WebsiteSettings {
  const rows = db.prepare('SELECT key, value FROM website_settings').all() as Array<{
    key: string;
    value: string;
  }>;
  const map: Record<string, string> = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }

  const parseJson = <T,>(key: string, fallback: T): T => {
    if (!(key in map)) return fallback;
    try {
      return JSON.parse(map[key]) as T;
    } catch {
      return fallback;
    }
  };

  return {
    agency_name: map.agency_name ?? DEFAULT_SETTINGS.agency_name,
    slogan: map.slogan ?? DEFAULT_SETTINGS.slogan,
    logo_url: map.logo_url ?? DEFAULT_SETTINGS.logo_url,
    phone: map.phone ?? DEFAULT_SETTINGS.phone,
    whatsapp: map.whatsapp ?? DEFAULT_SETTINGS.whatsapp,
    email: map.email ?? DEFAULT_SETTINGS.email,
    address: map.address ?? DEFAULT_SETTINGS.address,
    city: map.city ?? DEFAULT_SETTINGS.city,
    google_maps_url: map.google_maps_url ?? DEFAULT_SETTINGS.google_maps_url,
    opening_hours: map.opening_hours ?? DEFAULT_SETTINGS.opening_hours,
    facebook_url: map.facebook_url ?? DEFAULT_SETTINGS.facebook_url,
    instagram_url: map.instagram_url ?? DEFAULT_SETTINGS.instagram_url,
    currency: map.currency ?? DEFAULT_SETTINGS.currency,
    rate_eur: Number(map.rate_eur ?? DEFAULT_SETTINGS.rate_eur),
    rate_usd: Number(map.rate_usd ?? DEFAULT_SETTINGS.rate_usd),
    rate_gbp: Number(map.rate_gbp ?? DEFAULT_SETTINGS.rate_gbp),
    supported_languages: parseJson('supported_languages', DEFAULT_SETTINGS.supported_languages),
    min_rental_days: Number(map.min_rental_days ?? DEFAULT_SETTINGS.min_rental_days),
    deposit_amount_mad: Number(map.deposit_amount_mad ?? DEFAULT_SETTINGS.deposit_amount_mad),
    cancellation_policy_fr:
      map.cancellation_policy_fr ?? DEFAULT_SETTINGS.cancellation_policy_fr,
    cancellation_policy_en:
      map.cancellation_policy_en ?? DEFAULT_SETTINGS.cancellation_policy_en,
    cancellation_policy_ar:
      map.cancellation_policy_ar ?? DEFAULT_SETTINGS.cancellation_policy_ar,
    rental_conditions_fr: map.rental_conditions_fr ?? DEFAULT_SETTINGS.rental_conditions_fr,
    rental_conditions_en: map.rental_conditions_en ?? DEFAULT_SETTINGS.rental_conditions_en,
    rental_conditions_ar: map.rental_conditions_ar ?? DEFAULT_SETTINGS.rental_conditions_ar,
    airport_delivery_enabled:
      map.airport_delivery_enabled !== undefined
        ? map.airport_delivery_enabled === 'true' || map.airport_delivery_enabled === '1'
        : DEFAULT_SETTINGS.airport_delivery_enabled,
    airport_delivery_fee: Number(
      map.airport_delivery_fee ?? DEFAULT_SETTINGS.airport_delivery_fee
    ),
    hotel_delivery_enabled:
      map.hotel_delivery_enabled !== undefined
        ? map.hotel_delivery_enabled === 'true' || map.hotel_delivery_enabled === '1'
        : DEFAULT_SETTINGS.hotel_delivery_enabled,
    hotel_delivery_fee: Number(map.hotel_delivery_fee ?? DEFAULT_SETTINGS.hotel_delivery_fee),
    locations: parseJson('locations', DEFAULT_SETTINGS.locations),
    delivery_locations: parseJson<any[]>('delivery_locations', DEFAULT_SETTINGS.delivery_locations).map(
      (item, idx) => {
        const name = typeof item?.name === 'string' ? item.name.trim() : '';
        const type =
          item?.type === 'Agence' ||
          item?.type === 'Aéroport' ||
          item?.type === 'Hôtel' ||
          item?.type === 'Gare' ||
          item?.type === 'Ville'
            ? item.type
            : 'Aéroport';
        const parsedFee = Number(item?.fee);
        const fee =
          Number.isFinite(parsedFee) && parsedFee >= 0
            ? Math.round(parsedFee)
            : inferDefaultLocationFee(name, type);
        return {
          id: typeof item?.id === 'string' && item.id.trim() ? item.id.trim() : `loc-${idx}`,
          name,
          type,
          fee,
          active: item?.active !== false,
        };
      }
    ),
  };
}

const VALID_TRANSMISSIONS: TransmissionType[] = ['Manuelle', 'Automatique'];

export function getVehicleTransmissionsMap(
  vehicleIds?: number[]
): Map<number, VehicleTransmissionOption[]> {
  let rows: Array<Record<string, unknown>> = [];
  if (vehicleIds && vehicleIds.length > 0) {
    const placeholders = vehicleIds.map(() => '?').join(', ');
    rows = db
      .prepare(
        `SELECT * FROM vehicle_transmissions
         WHERE vehicle_id IN (${placeholders})
         ORDER BY CASE transmission WHEN 'Manuelle' THEN 0 ELSE 1 END, id ASC`
      )
      .all(...vehicleIds) as Array<Record<string, unknown>>;
  } else {
    rows = db
      .prepare(
        `SELECT * FROM vehicle_transmissions
         ORDER BY vehicle_id ASC, CASE transmission WHEN 'Manuelle' THEN 0 ELSE 1 END, id ASC`
      )
      .all() as Array<Record<string, unknown>>;
  }

  const map = new Map<number, VehicleTransmissionOption[]>();
  for (const r of rows) {
    const vid = Number(r.vehicle_id);
    let images: string[] = [];
    try {
      const parsed = JSON.parse(String(r.images_json || '[]'));
      if (Array.isArray(parsed)) images = parsed.map(String);
    } catch {
      images = [];
    }
    const opt: VehicleTransmissionOption = {
      id: Number(r.id),
      vehicle_id: vid,
      transmission: String(r.transmission) === 'Manuelle' ? 'Manuelle' : 'Automatique',
      enabled: Boolean(r.enabled),
      daily_price: Number(r.daily_price ?? 0),
      total_quantity: Math.max(0, Math.floor(Number(r.total_quantity ?? 0))),
      status: String(r.status || 'available') as VehicleStatus,
      manual_status: String(r.manual_status || '') as VehicleStatus | '',
      images,
    };
    const list = map.get(vid) || [];
    list.push(opt);
    map.set(vid, list);
  }
  return map;
}

export function recomputeVehicleSummaryFromTransmissions(vehicleId: number): void {
  const vehRow = db
    .prepare('SELECT id, transmission, daily_price, status, total_quantity FROM vehicles WHERE id = ?')
    .get(vehicleId) as
    | {
        id: number;
        transmission: TransmissionType;
        daily_price: number;
        status: VehicleStatus;
        total_quantity: number;
      }
    | undefined;
  if (!vehRow) return;

  const opts = getVehicleTransmissionsMap([vehicleId]).get(vehicleId) || [];
  if (opts.length === 0) return;

  const enabledOpts = opts.filter((o) => o.enabled);
  const activePool = enabledOpts.length > 0 ? enabledOpts : opts;

  const minPrice = Math.min(...activePool.map((o) => Number(o.daily_price || 0)));
  const totalQty = enabledOpts.reduce(
    (sum, o) => sum + Math.max(0, Math.floor(Number(o.total_quantity ?? 0))),
    0
  );

  const preferred =
    enabledOpts.find((o) => o.transmission === vehRow.transmission) ||
    enabledOpts[0] ||
    opts[0];

  let nextStatus: VehicleStatus = 'available';
  if (enabledOpts.length === 0) {
    nextStatus = vehRow.status || 'available';
  } else if (enabledOpts.every((o) => o.status === 'maintenance')) {
    nextStatus = 'maintenance';
  } else if (enabledOpts.some((o) => o.status === 'available')) {
    nextStatus = 'available';
  } else if (enabledOpts.some((o) => o.status === 'rented')) {
    nextStatus = 'rented';
  } else {
    nextStatus = enabledOpts[0].status || 'available';
  }

  db.prepare(
    `UPDATE vehicles
     SET daily_price = ?, transmission = ?, total_quantity = ?, status = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(minPrice, preferred.transmission, totalQty, nextStatus, vehicleId);
}

export function upsertVehicleTransmissions(
  vehicleId: number,
  options: Array<{
    transmission: TransmissionType;
    enabled: boolean;
    daily_price: number;
    total_quantity: number;
    status?: VehicleStatus;
    manual_status?: VehicleStatus | '';
    images?: string[];
  }>
): void {
  const existing = getVehicleTransmissionsMap([vehicleId]).get(vehicleId) || [];
  const existingByTrans = new Map(existing.map((e) => [e.transmission, e]));

  const stmt = db.prepare(`
    INSERT INTO vehicle_transmissions
      (vehicle_id, transmission, enabled, daily_price, total_quantity, status, manual_status, images_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(vehicle_id, transmission) DO UPDATE SET
      enabled = excluded.enabled,
      daily_price = excluded.daily_price,
      total_quantity = excluded.total_quantity,
      status = excluded.status,
      manual_status = excluded.manual_status,
      images_json = excluded.images_json,
      updated_at = datetime('now')
  `);

  for (const tName of VALID_TRANSMISSIONS) {
    const incoming = options.find((o) => o.transmission === tName);
    const prev = existingByTrans.get(tName);
    if (!incoming && prev) continue;

    const enabled = incoming ? Boolean(incoming.enabled) : Boolean(prev?.enabled);
    const dailyPrice = Math.max(
      0,
      Number(incoming?.daily_price ?? prev?.daily_price ?? 0)
    );
    const totalQty = Math.max(
      0,
      Math.floor(Number(incoming?.total_quantity ?? prev?.total_quantity ?? (enabled ? 1 : 0)))
    );
    const status: VehicleStatus =
      incoming?.status ?? prev?.status ?? 'available';

    let manualStatus: VehicleStatus | '' = prev?.manual_status ?? '';
    if (incoming?.manual_status !== undefined) {
      manualStatus = incoming.manual_status;
    } else if (incoming?.status !== undefined) {
      if (incoming.status === 'available') {
        manualStatus = '';
      } else if (!prev) {
        manualStatus = incoming.status;
      } else if (incoming.status !== prev.status) {
        manualStatus = incoming.status;
      } else {
        manualStatus = prev.manual_status === incoming.status ? incoming.status : '';
      }
    }

    const images = Array.isArray(incoming?.images)
      ? incoming.images
      : prev?.images ?? [];

    stmt.run(
      vehicleId,
      tName,
      enabled ? 1 : 0,
      dailyPrice,
      totalQty,
      status,
      manualStatus,
      JSON.stringify(images)
    );
  }

  recomputeVehicleSummaryFromTransmissions(vehicleId);
}

export function normalizeVehicleDisplayOrders(): void {
  db.transaction(() => {
    const rows = db
      .prepare('SELECT id FROM vehicles ORDER BY display_order ASC, id ASC')
      .all() as Array<{ id: number }>;
    const upd = db.prepare('UPDATE vehicles SET display_order = ? WHERE id = ?');
    rows.forEach((r, idx) => upd.run(idx + 1, r.id));
  })();
}

export function reorderVehiclesByIds(orderedIds: number[]): void {
  const cleanIds: number[] = [];
  const seen = new Set<number>();
  for (const raw of orderedIds) {
    const num = Number(raw);
    if (Number.isInteger(num) && num > 0 && !seen.has(num)) {
      seen.add(num);
      cleanIds.push(num);
    }
  }

  db.transaction(() => {
    const allRows = db
      .prepare('SELECT id FROM vehicles ORDER BY display_order ASC, id ASC')
      .all() as Array<{ id: number }>;
    const existingSet = new Set(allRows.map((r) => r.id));

    const finalOrder: number[] = [];
    for (const id of cleanIds) {
      if (existingSet.has(id)) {
        finalOrder.push(id);
      }
    }
    for (const r of allRows) {
      if (!finalOrder.includes(r.id)) {
        finalOrder.push(r.id);
      }
    }

    const upd = db.prepare(
      `UPDATE vehicles SET display_order = ?, updated_at = datetime('now') WHERE id = ?`
    );
    finalOrder.forEach((id, idx) => {
      upd.run(idx + 1, id);
    });
  })();
}

export function resolveTargetPositionIndex(
  position: string | number,
  totalCount: number
): number | null {
  if (totalCount <= 0) return null;
  if (typeof position === 'number' && Number.isFinite(position)) {
    const p = Math.round(position);
    return Math.max(0, Math.min(totalCount - 1, p - 1));
  }
  const token = String(position).trim().toLowerCase();
  if (token === 'first' || token === 'top' || token === 'premier') return 0;
  if (token === 'second' || token === 'deuxieme' || token === 'deuxième') {
    return Math.min(totalCount - 1, 1);
  }
  if (token === 'third' || token === 'troisieme' || token === 'troisième') {
    return Math.min(totalCount - 1, 2);
  }
  if (token === 'fourth' || token === 'quatrieme' || token === 'quatrième') {
    return Math.min(totalCount - 1, 3);
  }
  if (token === 'middle' || token === 'milieu') {
    return Math.floor((totalCount - 1) / 2);
  }
  if (token === 'last' || token === 'bottom' || token === 'dernier' || token === 'bas') {
    return totalCount - 1;
  }
  const parsed = Number(token);
  if (Number.isFinite(parsed) && parsed >= 1) {
    return Math.max(0, Math.min(totalCount - 1, Math.round(parsed) - 1));
  }
  return null;
}

export function moveVehicleToPosition(vehicleId: number, position: string | number): boolean {
  let moved = false;
  db.transaction(() => {
    const rows = db
      .prepare('SELECT id FROM vehicles ORDER BY display_order ASC, id ASC')
      .all() as Array<{ id: number }>;
    const currentIdx = rows.findIndex((r) => r.id === vehicleId);
    if (currentIdx === -1) return;

    const targetIdx = resolveTargetPositionIndex(position, rows.length);
    if (targetIdx === null) return;

    const ids = rows.map((r) => r.id);
    const [item] = ids.splice(currentIdx, 1);
    ids.splice(targetIdx, 0, item);

    const upd = db.prepare(
      `UPDATE vehicles SET display_order = ?, updated_at = datetime('now') WHERE id = ?`
    );
    ids.forEach((id, idx) => {
      upd.run(idx + 1, id);
    });
    moved = true;
  })();
  return moved;
}

export function hydrateVehicle(
  row: Record<string, unknown>,
  transOptions?: VehicleTransmissionOption[]
): Vehicle {
  let images: string[] = [];
  try {
    const parsed = JSON.parse(String(row.images_json || '[]'));
    if (Array.isArray(parsed)) images = parsed.map(String);
  } catch {
    images = [];
  }
  const id = Number(row.id);
  const primaryTrans = String(row.transmission) as Vehicle['transmission'];
  const rawPrice = Number(row.daily_price);
  const rawQty = Math.max(0, Math.floor(Number(row.total_quantity ?? 1)));
  const rawStatus = String(row.status) as VehicleStatus;

  const transmissions =
    transOptions && transOptions.length > 0
      ? transOptions
      : [
          {
            vehicle_id: id,
            transmission: primaryTrans,
            enabled: true,
            daily_price: rawPrice,
            total_quantity: rawQty,
            status: rawStatus,
            images: [],
          },
        ];

  return {
    id,
    slug: String(row.slug),
    name: String(row.name),
    brand: String(row.brand),
    model: String(row.model),
    year: Number(row.year),
    category: String(row.category),
    daily_price: rawPrice,
    transmission: primaryTrans,
    transmissions,
    fuel_type: String(row.fuel_type) as Vehicle['fuel_type'],
    seats: Number(row.seats),
    doors: Number(row.doors ?? 4),
    air_conditioning: Boolean(row.air_conditioning),
    luggage_capacity: Number(row.luggage_capacity),
    insurance_info: String(row.insurance_info || ''),
    description_fr: String(row.description_fr || ''),
    description_en: String(row.description_en || ''),
    description_ar: String(row.description_ar || ''),
    status: rawStatus,
    license_plate: String(row.license_plate || ''),
    featured: Boolean(row.featured),
    active: row.active === undefined ? true : Boolean(row.active),
    display_order: Number(row.display_order ?? 0),
    total_quantity: rawQty,
    images,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

/**
 * Strip private fleet inventory fields before sending a vehicle object
 * to any public/customer-facing API endpoint.
 */
export function toPublicVehicle(vehicle: Vehicle): Vehicle {
  const {
    total_quantity: _tq,
    reserved_quantity: _rq,
    available_quantity: _aq,
    transmissions,
    ...publicFields
  } = vehicle;

  const publicTransmissions = Array.isArray(transmissions)
    ? transmissions
        .filter((t) => t.enabled)
        .map((t) => {
          const {
            total_quantity: _ttq,
            reserved_quantity: _trq,
            available_quantity: _taq,
            manual_status: _tms,
            ...publicTrans
          } = t;
          return publicTrans;
        })
    : undefined;

  return {
    ...publicFields,
    ...(publicTransmissions ? { transmissions: publicTransmissions } : {}),
  };
}

type BookedRange = {
  start_date: string;
  end_date: string;
  type?: string;
  reason?: string;
};

function intersectTwoRangeLists(aList: BookedRange[], bList: BookedRange[]): BookedRange[] {
  const out: BookedRange[] = [];
  for (const a of aList) {
    for (const b of bList) {
      const start = a.start_date > b.start_date ? a.start_date : b.start_date;
      const end = a.end_date < b.end_date ? a.end_date : b.end_date;
      if (start <= end) {
        out.push({
          start_date: start,
          end_date: end,
          type:
            a.type === 'maintenance' && b.type === 'maintenance'
              ? 'maintenance'
              : 'reservation',
          reason: a.reason || b.reason,
        });
      }
    }
  }
  out.sort((x, y) => x.start_date.localeCompare(y.start_date));
  return out;
}

function intersectBookedRanges(lists: BookedRange[][]): BookedRange[] {
  if (lists.length === 0) return [];
  let acc = lists[0];
  for (let i = 1; i < lists.length; i++) {
    acc = intersectTwoRangeLists(acc, lists[i]);
  }
  return acc;
}

export function getDbVehicleInventory(
  vehicleId: number,
  pickupDate?: string,
  returnDate?: string,
  excludeReservationId?: number,
  transmission?: TransmissionType
) {
  const vehicleRow = db
    .prepare('SELECT id, total_quantity, status, active, transmission, daily_price FROM vehicles WHERE id = ?')
    .get(vehicleId) as
    | {
        id: number;
        total_quantity: number;
        status: VehicleStatus;
        active: number;
        transmission: TransmissionType;
        daily_price: number;
      }
    | undefined;

  const transRows = getVehicleTransmissionsMap([vehicleId]).get(vehicleId) || [];
  const primaryTrans: TransmissionType =
    vehicleRow?.transmission === 'Manuelle' ? 'Manuelle' : 'Automatique';

  const effectiveTransRows: VehicleTransmissionOption[] =
    transRows.length > 0
      ? transRows
      : vehicleRow
        ? [
            {
              vehicle_id: vehicleId,
              transmission: primaryTrans,
              enabled: true,
              daily_price: Number(vehicleRow.daily_price ?? 0),
              total_quantity: Math.max(0, Math.floor(Number(vehicleRow.total_quantity ?? 1))),
              status: vehicleRow.status || 'available',
              images: [],
            },
          ]
        : [];

  const reservations = db
    .prepare(
      `SELECT id, pickup_date, return_date, status, reference, transmission
       FROM reservations
       WHERE vehicle_id = ? AND status IN ('pending', 'confirmed', 'ongoing')`
    )
    .all(vehicleId) as Array<{
    id: number;
    pickup_date: string;
    return_date: string;
    status: ReservationStatus;
    reference: string;
    transmission: string;
  }>;

  const maintenanceSchedules = db
    .prepare(
      `SELECT id, start_date, end_date, status, title, transmission
       FROM maintenance_schedules
       WHERE vehicle_id = ? AND status IN ('scheduled', 'in_progress')`
    )
    .all(vehicleId) as Array<{
    id: number;
    start_date: string;
    end_date: string;
    status: 'scheduled' | 'in_progress' | 'completed';
    title: string;
    transmission: string;
  }>;

  const today = todayISO();

  const computeForOption = (opt: VehicleTransmissionOption) => {
    const qty = Math.max(0, Math.floor(Number(opt.total_quantity ?? 0)));
    const matchingRes = reservations.filter(
      (r) =>
        r.transmission === opt.transmission ||
        ((!r.transmission || r.transmission === '') && opt.transmission === primaryTrans)
    );
    const matchingMaint = maintenanceSchedules.filter(
      (m) => !m.transmission || m.transmission === '' || m.transmission === opt.transmission
    );

    const booked_ranges = getFullyBookedRanges({
      totalQuantity: qty,
      reservations: matchingRes,
      maintenanceSchedules: matchingMaint,
    });

    if (!vehicleRow || vehicleRow.active === 0 || !opt.enabled) {
      return {
        option: opt,
        total_quantity: qty,
        reserved_quantity: qty,
        available_quantity: 0,
        available: false,
        reason: 'reservation_overlap' as const,
        booked_ranges,
      };
    }

    if (opt.status === 'maintenance') {
      return {
        option: opt,
        total_quantity: qty,
        reserved_quantity: 0,
        available_quantity: 0,
        available: false,
        reason: 'maintenance_overlap' as const,
        booked_ranges,
      };
    }

    if (pickupDate && returnDate) {
      const conflict = checkVehiclePeriodConflicts({
        pickupDate,
        returnDate,
        totalQuantity: qty,
        reservations: matchingRes,
        maintenanceSchedules: matchingMaint,
        excludeReservationId,
        allowOverlappingReservations: false,
      });

      const peakReserved = calculatePeakConcurrentReservations(
        pickupDate,
        returnDate,
        matchingRes,
        excludeReservationId
      );
      const reserved_quantity = Math.min(qty, peakReserved);
      const available_quantity =
        conflict.reason === 'maintenance_overlap' || conflict.reason === 'invalid_dates'
          ? 0
          : Math.max(0, qty - peakReserved);

      return {
        option: opt,
        total_quantity: qty,
        reserved_quantity,
        available_quantity,
        available: conflict.available,
        reason: conflict.reason,
        booked_ranges,
      };
    }

    const upcomingRes = matchingRes.filter((r) => r.return_date >= today);
    let reserved_quantity = 0;
    if (upcomingRes.length > 0) {
      const maxReturn = upcomingRes.reduce(
        (max, r) => (r.return_date > max ? r.return_date : max),
        today
      );
      const windowEnd = addDaysISO(maxReturn, 1);
      reserved_quantity = Math.min(
        qty,
        calculatePeakConcurrentReservations(today, windowEnd, upcomingRes, excludeReservationId)
      );
    }

    const inMaintToday =
      matchingMaint.some(
        (m) => m.status === 'in_progress' || (m.start_date <= today && m.end_date >= today)
      );

    const available_quantity = inMaintToday ? 0 : Math.max(0, qty - reserved_quantity);

    return {
      option: opt,
      total_quantity: qty,
      reserved_quantity,
      available_quantity,
      available: !inMaintToday && available_quantity > 0,
      reason: inMaintToday ? ('maintenance_overlap' as const) : null,
      booked_ranges,
    };
  };

  const perTransStats = effectiveTransRows.map(computeForOption);
  const enrichedTransmissions: VehicleTransmissionOption[] = perTransStats.map((s) => ({
    ...s.option,
    total_quantity: s.total_quantity,
    reserved_quantity: s.reserved_quantity,
    available_quantity: s.available_quantity,
    is_available_for_dates: s.available,
    conflict_reason: s.reason,
  }));

  if (transmission) {
    const found = perTransStats.find((s) => s.option.transmission === transmission);
    if (!found) {
      return {
        total_quantity: 0,
        reserved_quantity: 0,
        available_quantity: 0,
        available: false,
        reason: 'reservation_overlap' as const,
        booked_ranges: [] as BookedRange[],
        transmissions: enrichedTransmissions,
      };
    }
    return {
      total_quantity: found.total_quantity,
      reserved_quantity: found.reserved_quantity,
      available_quantity: found.available_quantity,
      available: found.available,
      reason: found.reason,
      booked_ranges: found.booked_ranges,
      transmissions: enrichedTransmissions,
    };
  }

  const enabledStats = perTransStats.filter((s) => s.option.enabled);
  const total_quantity = enabledStats.reduce((sum, s) => sum + s.total_quantity, 0);
  const reserved_quantity = enabledStats.reduce((sum, s) => sum + s.reserved_quantity, 0);
  const available_quantity = enabledStats.reduce((sum, s) => sum + s.available_quantity, 0);
  const available = Boolean(vehicleRow && vehicleRow.active !== 0 && enabledStats.some((s) => s.available));
  const reason = available
    ? null
    : enabledStats.length > 0 && enabledStats.every((s) => s.reason === 'maintenance_overlap')
      ? ('maintenance_overlap' as const)
      : ('reservation_overlap' as const);
  const booked_ranges =
    enabledStats.length > 0
      ? intersectBookedRanges(enabledStats.map((s) => s.booked_ranges))
      : [];

  return {
    total_quantity,
    reserved_quantity,
    available_quantity,
    available,
    reason,
    booked_ranges,
    transmissions: enrichedTransmissions,
  };
}

export function checkDbVehicleAvailability(
  vehicleId: number,
  pickupDate: string,
  returnDate: string,
  excludeReservationId?: number,
  transmission?: TransmissionType
) {
  const inv = getDbVehicleInventory(
    vehicleId,
    pickupDate,
    returnDate,
    excludeReservationId,
    transmission
  );
  return {
    available: inv.available,
    reason: inv.reason,
  };
}

/**
 * Synchronize vehicle_availability records and derive live vehicle & transmission status
 * whenever a reservation or maintenance schedule changes.
 * Never alters total_quantity.
 */
export function syncVehicleAvailabilityAndStatus(
  vehicleId: number,
  preserveMaintenanceTrans?: Set<TransmissionType>
): void {
  const today = todayISO();
  const vehicleRow = db
    .prepare('SELECT id, total_quantity, transmission FROM vehicles WHERE id = ?')
    .get(vehicleId) as
    | { id: number; total_quantity: number; transmission: TransmissionType }
    | undefined;
  if (!vehicleRow) return;

  const primaryTrans: TransmissionType =
    vehicleRow.transmission === 'Manuelle' ? 'Manuelle' : 'Automatique';
  const transOpts = getVehicleTransmissionsMap([vehicleId]).get(vehicleId) || [];

  // Rebuild fully-booked & maintenance availability rows for this vehicle
  db.prepare(
    `DELETE FROM vehicle_availability WHERE vehicle_id = ? AND type IN ('reservation', 'maintenance')`
  ).run(vehicleId);

  const activeRes = db
    .prepare(
      `SELECT id, reference, pickup_date, return_date, status, transmission
       FROM reservations
       WHERE vehicle_id = ? AND status IN ('pending', 'confirmed', 'ongoing')`
    )
    .all(vehicleId) as Array<{
    id: number;
    reference: string;
    pickup_date: string;
    return_date: string;
    status: ReservationStatus;
    transmission: string;
  }>;

  const activeMaint = db
    .prepare(
      `SELECT id, title, start_date, end_date, status, transmission
       FROM maintenance_schedules
       WHERE vehicle_id = ? AND status IN ('scheduled', 'in_progress')`
    )
    .all(vehicleId) as Array<{
    id: number;
    title: string;
    start_date: string;
    end_date: string;
    status: 'scheduled' | 'in_progress' | 'completed';
    transmission: string;
  }>;

  const insAvail = db.prepare(
    `INSERT INTO vehicle_availability (vehicle_id, start_date, end_date, type, reference_id, reason, transmission)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  for (const m of activeMaint) {
    insAvail.run(
      vehicleId,
      m.start_date,
      m.end_date,
      'maintenance',
      m.id,
      m.title,
      m.transmission || ''
    );
  }

  const tomorrow = addDaysISO(today, 1);

  if (transOpts.length > 0) {
    const updateTransStatus = db.prepare(
      `UPDATE vehicle_transmissions SET status = ?, updated_at = datetime('now') WHERE vehicle_id = ? AND transmission = ?`
    );

    for (const opt of transOpts) {
      const qty = Math.max(0, Math.floor(Number(opt.total_quantity ?? 0)));
      const resForT = activeRes.filter(
        (r) =>
          r.transmission === opt.transmission ||
          ((!r.transmission || r.transmission === '') && opt.transmission === primaryTrans)
      );
      const maintForT = activeMaint.filter(
        (m) => !m.transmission || m.transmission === '' || m.transmission === opt.transmission
      );

      if (opt.enabled) {
        const fullResRanges = getFullyBookedRanges({
          totalQuantity: qty,
          reservations: resForT,
          maintenanceSchedules: [],
        });
        for (const range of fullResRanges) {
          insAvail.run(
            vehicleId,
            range.start_date,
            range.end_date,
            'reservation',
            null,
            'Complet sur cette période',
            opt.transmission
          );
        }
      }

      const hasCurrentMaint = maintForT.some(
        (m) => m.status === 'in_progress' || (m.start_date <= today && m.end_date >= today)
      );
      const ongoingToday = calculatePeakConcurrentReservations(
        today,
        tomorrow,
        resForT.filter((r) => r.status === 'ongoing')
      );
      const blockingToday = calculatePeakConcurrentReservations(today, tomorrow, resForT);

      let tStatus: VehicleStatus = 'available';
      if (preserveMaintenanceTrans?.has(opt.transmission) || hasCurrentMaint || opt.manual_status === 'maintenance') {
        tStatus = 'maintenance';
      } else if (qty > 0 && ongoingToday >= qty) {
        tStatus = 'rented';
      } else if (opt.manual_status === 'rented') {
        tStatus = 'rented';
      } else if (qty > 0 && blockingToday >= qty) {
        tStatus = 'reserved';
      } else if (opt.manual_status === 'reserved') {
        tStatus = 'reserved';
      }
      updateTransStatus.run(tStatus, vehicleId, opt.transmission);
    }

    recomputeVehicleSummaryFromTransmissions(vehicleId);
    return;
  }

  // Fallback if vehicle_transmissions doesn't exist yet
  const totalQty = Math.max(0, Math.floor(Number(vehicleRow.total_quantity ?? 1)));
  const fullResRanges = getFullyBookedRanges({
    totalQuantity: totalQty,
    reservations: activeRes,
    maintenanceSchedules: [],
  });
  for (const range of fullResRanges) {
    insAvail.run(
      vehicleId,
      range.start_date,
      range.end_date,
      'reservation',
      null,
      'Complet sur cette période',
      ''
    );
  }

  const hasCurrentMaint = activeMaint.some(
    (m) => m.status === 'in_progress' || (m.start_date <= today && m.end_date >= today)
  );
  const ongoingToday = calculatePeakConcurrentReservations(
    today,
    tomorrow,
    activeRes.filter((r) => r.status === 'ongoing')
  );
  const blockingToday = calculatePeakConcurrentReservations(today, tomorrow, activeRes);

  let nextStatus: VehicleStatus = 'available';
  if (hasCurrentMaint) {
    nextStatus = 'maintenance';
  } else if (totalQty > 0 && ongoingToday >= totalQty) {
    nextStatus = 'rented';
  } else if (totalQty > 0 && blockingToday >= totalQty) {
    nextStatus = 'reserved';
  }

  db.prepare(
    `UPDATE vehicles SET status = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(nextStatus, vehicleId);
}

function seedHotelsRiadsDb(): void {
  const countRow = db.prepare('SELECT COUNT(*) AS c FROM hotels_riads').get() as { c: number };
  if (countRow.c > 0) return;

  const hotels = [
    '2Ciels Boutique Hôtel', 'AG Hotel & Spa', 'Amanjena Marrakech', 'Appart Hotel Amina Resort', 'Aqua Mirage Club Marrakech',
    'Barceló Palmeraie Oasis Resort', 'Be Live Collection Marrakech', 'Dellarosa Boutique Hotel', 'Diwane Hotel & Spa Marrakech', 'Es Saadi Marrakech Resort',
    'Fairmont Royal Palm Marrakech', 'Four Seasons Resort Marrakech', 'Grand Plaza Marrakech', 'Hotel du Golf By Pickalbatros', 'Hotel du Golf Rotana',
    'Hotel Jadali & Spa', 'Hotel Racine Marrakech', 'Iberostar Club Palmeraie Marrakech', 'Jaal Riad Resort', 'Kech Boutique Hotel & Spa',
    'Kenzi Club Agdal Medina', 'Kenzi Menara Palace', 'Kenzi Rose Garden', 'La Mamounia', 'La Maison des Oliviers',
    'Labranda Targa Club Aquapark', 'Longue Vie Hotels', 'Mandarin Oriental Marrakech', 'Marrakech Ryads Parc & Spa', 'Medina Gardens Marrakech Adults Only',
    'Mövenpick Hotel Mansour Eddahbi Marrakech', 'Nobu Hotel Marrakech', 'Palais Namaskar', 'Park Hyatt Marrakech', 'Pickalbatros Aqua Fun Club Resort',
    'Pickalbatros Sungo Club', 'Pickalbatros Hôtel du Golf – Adults Friendly', 'Rawabi Hotel & Spa Marrakech', 'RIU Tikida Palmeraie', 'Savoy Le Grand Hotel Marrakech',
    'Selman Marrakech', 'Sirayane Boutique Hotel & Spa', 'Sofitel Marrakech Palais Impérial & Spa', 'Sol Oasis Marrakech', 'Taj Atlas Wellness Boutique',
    'The Oberoi Marrakech', 'Valeria Dar Atlas Resort', 'Valeria Madina Club Resort', 'ZALAGH Kasbah Hotel & Spa',
    'Hôtel El Andalous Lounge & Spa', 'Adam Park Marrakech Hotel & Spa', 'Grand Mogador Menara & Spa', 'Grand Mogador Agdal', "Le Méridien N'Fis",
    'Atlas Asni', 'Hotel Oudaya & Spa', 'Hôtel Almas', "Hotel Lawrence d'Arabie", 'Hotel Farah Marrakech',
    'Imperial Holiday Hôtel & Spa', 'Hotel Marrakech Le Semiramis', 'Wazo Hotel', 'Ibis Marrakech Palmeraie', 'Kennedy Hospitality Resort',
    'Pestana CR7 Marrakech'
  ];

  const riads = [
    'Angsana Riads Collection', 'El Fenn', 'Maison Daouia', 'Nelia Marrakech', 'Riad Adore',
    'Riad Africa', 'Riad Al Jazira', 'Riad Al Ksar & Spa', 'Riad Altair', 'Riad Anabel',
    'Riad Armelle', 'Riad BE Marrakech', 'Riad Catalina', 'Riad Chayma', 'Riad Dar Al Assad',
    'Riad Dar Anika', 'Riad Dar Bounouar', 'Riad Dar One', 'Riad Dar Saad', 'Riad Dar Zaman',
    'Riad El Grably', 'Riad Explore', 'Riad Idra', 'Riad Karmela', 'Riad Karmela Princesse',
    'Riad Kheirredine', 'Riad Kniza', 'Riad Les Bougainvilliers', 'Riad Les Hibiscus', 'Riad Les Jardins de la Medina',
    'Riad Le Clos des Arts', "Riad L'Orangeraie", "Riad Noir d'Ivoire", 'Riad O', 'Riad Palais El Miria',
    'Riad Palais Sebban', 'Riad Shaden', 'Riad Yasmine', 'Riad Zayane', 'Riad Et Spa Misria Les Orangers',
    'Riad Les Yeux Bleus', 'Riad Dar Kheir', 'Riad Koutoubia Garden'
  ];

  const ins = db.prepare('INSERT OR IGNORE INTO hotels_riads (name, category, area) VALUES (?, ?, ?)');
  db.transaction(() => {
    for (const h of hotels) {
      ins.run(h, 'Hotels & Resorts', 'Marrakech');
    }
    for (const r of riads) {
      ins.run(r, 'Riads', 'Medina, Marrakech');
    }
  })();
}

function ensurePestanaCr7V1(): void {
  db.prepare(
    `INSERT OR IGNORE INTO hotels_riads (name, category, area) VALUES (?, 'Hotels & Resorts', 'Marrakech')`
  ).run('Pestana CR7 Marrakech');
}

export interface DbHotelRiad {
  id: number;
  name: string;
  category: 'Hotels & Resorts' | 'Riads';
  area: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  created_at: string;
}

export function getHotelsRiads(): DbHotelRiad[] {
  return db.prepare('SELECT * FROM hotels_riads ORDER BY category ASC, name ASC').all() as DbHotelRiad[];
}

export function findHotelRiadByName(name: string): DbHotelRiad | null {
  if (!name) return null;
  const clean = name.trim().toLowerCase();
  const exact = db.prepare('SELECT * FROM hotels_riads WHERE LOWER(name) = ?').get(clean) as DbHotelRiad | undefined;
  if (exact) return exact;
  const partial = db.prepare('SELECT * FROM hotels_riads WHERE LOWER(name) LIKE ?').get(`%${clean}%`) as DbHotelRiad | undefined;
  return partial || null;
}

export function addHotelRiad(
  name: string,
  category: 'Hotels & Resorts' | 'Riads',
  area = 'Marrakech',
  address = '',
  latitude: number | null = null,
  longitude: number | null = null
): number {
  const finalAddress = address.trim() || `${name.trim()}, Marrakech, Morocco`;
  const info = db.prepare(
    `INSERT INTO hotels_riads (name, category, area, address, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(name.trim(), category, area.trim(), finalAddress, latitude, longitude);
  return Number(info.lastInsertRowid);
}

export function updateHotelRiad(
  id: number,
  name: string,
  category: 'Hotels & Resorts' | 'Riads',
  area = 'Marrakech',
  address = '',
  latitude: number | null = null,
  longitude: number | null = null
): void {
  const finalAddress = address.trim() || `${name.trim()}, Marrakech, Morocco`;
  db.prepare(
    `UPDATE hotels_riads SET name = ?, category = ?, area = ?, address = ?, latitude = ?, longitude = ? WHERE id = ?`
  ).run(name.trim(), category, area.trim(), finalAddress, latitude, longitude, id);
}

export function deleteHotelRiad(id: number): void {
  db.prepare('DELETE FROM hotels_riads WHERE id = ?').run(id);
}
