import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import {
  CANONICAL_ORIGIN,
  STATIC_INDEXABLE_ROUTES,
  SUPPORTED_LANGUAGES,
  buildLocalizedPath,
  buildOrganizationSchema,
  buildSeoMetadata,
  buildVehicleImageAlt,
  buildVehicleSchema,
  formatVehicleDisplayName,
  getCanonicalRedirectTarget,
  parseRoutePath,
} from './seoConfig';
import {
  buildRobotsTxt,
  buildSitemapXml,
  renderSeoHtml,
  resolveRequestOrigin,
} from '../../server/seo';
import { db, initDatabase } from '../../server/db';
import type { Vehicle } from '../types/rental';

const SAMPLE_VEHICLE: Vehicle = {
  id: 1,
  slug: 'dacia-duster-prestige',
  name: 'Dacia Duster Prestige',
  brand: 'Dacia',
  model: 'Duster Prestige',
  year: 2024,
  category: 'SUV',
  daily_price: 450,
  transmission: 'Automatique',
  transmissions: [
    {
      vehicle_id: 1,
      transmission: 'Manuelle',
      enabled: true,
      daily_price: 400,
      total_quantity: 2,
      status: 'available',
      images: ['/uploads/vehicles/duster-manual.webp'],
    },
    {
      vehicle_id: 1,
      transmission: 'Automatique',
      enabled: true,
      daily_price: 450,
      total_quantity: 2,
      status: 'available',
      images: ['/uploads/vehicles/duster-auto.webp'],
    },
  ],
  fuel_type: 'Diesel',
  seats: 5,
  doors: 5,
  air_conditioning: true,
  luggage_capacity: 4,
  insurance_info: '',
  description_fr: 'SUV spacieux pour Marrakech et le Maroc.',
  description_en: 'Spacious SUV for Marrakech and Morocco.',
  description_ar: 'سيارة دفع رباعي واسعة في مراكش.',
  status: 'available',
  license_plate: '',
  featured: true,
  active: true,
  display_order: 1,
  total_quantity: 4,
  images: ['/uploads/vehicles/duster-1.webp', '/uploads/vehicles/duster-2.webp'],
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
};

test('parseRoutePath resolves multilingual URLs and non-indexable private routes', () => {
  assert.equal(parseRoutePath('/').canonicalPath, '/');
  assert.equal(parseRoutePath('/').lang, 'fr');
  assert.equal(parseRoutePath('/').indexable, true);

  assert.equal(parseRoutePath('/en').canonicalPath, '/en');
  assert.equal(parseRoutePath('/en').lang, 'en');
  assert.equal(parseRoutePath('/en/fleet').canonicalPath, '/en/fleet');
  assert.equal(parseRoutePath('/en/cars/dacia-duster-prestige').kind, 'vehicle');
  assert.equal(parseRoutePath('/en/cars/dacia-duster-prestige').canonicalPath, '/en/cars/dacia-duster-prestige');

  assert.equal(parseRoutePath('/ar/car-rental-marrakech').lang, 'ar');
  assert.equal(parseRoutePath('/ar/car-rental-marrakech').indexable, true);

  assert.equal(parseRoutePath('/admin').indexable, false);
  assert.equal(parseRoutePath('/en/admin').indexable, false);
  assert.equal(parseRoutePath('/login').indexable, false);
  assert.equal(parseRoutePath('/book/dacia-duster-prestige').indexable, false);
  assert.equal(parseRoutePath('/en/book/dacia-duster-prestige').indexable, false);
});

test('getCanonicalRedirectTarget returns 301 targets for duplicate/legacy aliases and trailing slashes', () => {
  assert.equal(getCanonicalRedirectTarget('/fr'), '/');
  assert.equal(getCanonicalRedirectTarget('/fr/'), '/');
  assert.equal(getCanonicalRedirectTarget('/fr/fleet'), '/fleet');
  assert.equal(getCanonicalRedirectTarget('/flotte'), '/fleet');
  assert.equal(getCanonicalRedirectTarget('/en/flotte'), '/en/fleet');
  assert.equal(getCanonicalRedirectTarget('/location-voiture-marrakech'), '/car-rental-marrakech');
  assert.equal(getCanonicalRedirectTarget('/rent-a-car-marrakech'), '/car-rental-marrakech');
  assert.equal(getCanonicalRedirectTarget('/location-voiture-automatique-marrakech'), '/automatic-car-rental-marrakech');
  assert.equal(getCanonicalRedirectTarget('/comment-ca-marche'), '/how-it-works');
  assert.equal(getCanonicalRedirectTarget('/cars'), '/fleet');
  assert.equal(getCanonicalRedirectTarget('/cars/hyundai-tucson-2023'), '/cars/hyundai-tucson');
  assert.equal(getCanonicalRedirectTarget('/en/cars/hyundai-tucson-2023'), '/en/cars/hyundai-tucson');
  assert.equal(getCanonicalRedirectTarget('/en/'), '/en');
  assert.equal(getCanonicalRedirectTarget('/fleet/'), '/fleet');

  assert.equal(getCanonicalRedirectTarget('/'), null);
  assert.equal(getCanonicalRedirectTarget('/en'), null);
  assert.equal(getCanonicalRedirectTarget('/fleet'), null);
  assert.equal(getCanonicalRedirectTarget('/en/fleet'), null);
  assert.equal(getCanonicalRedirectTarget('/cars/dacia-duster-prestige'), null);
  assert.equal(getCanonicalRedirectTarget('/admin'), null);
});

test('buildSeoMetadata produces unique titles & descriptions across all public routes and languages', () => {
  const seenTitles = new Set<string>();
  const seenDescriptions = new Set<string>();

  for (const lang of SUPPORTED_LANGUAGES) {
    for (const staticRoute of STATIC_INDEXABLE_ROUTES) {
      const pathStr = buildLocalizedPath(staticRoute.basePath, lang);
      const parsed = parseRoutePath(pathStr, lang);
      const meta = buildSeoMetadata({
        origin: CANONICAL_ORIGIN,
        route: parsed,
        vehicles: [SAMPLE_VEHICLE],
      });

      assert.equal(meta.canonicalUrl, `${CANONICAL_ORIGIN}${pathStr}`);
      assert.equal(meta.robots, 'index, follow');
      assert.equal(meta.hreflangs.length, SUPPORTED_LANGUAGES.length + 1);
      assert.ok(!seenTitles.has(meta.title), `Duplicate title: ${meta.title}`);
      assert.ok(!seenDescriptions.has(meta.description), `Duplicate description: ${meta.description}`);
      seenTitles.add(meta.title);
      seenDescriptions.add(meta.description);
    }
  }
});

test('buildSeoMetadata marks private routes and missing vehicles as noindex, nofollow', () => {
  const missingMeta = buildSeoMetadata({
    origin: CANONICAL_ORIGIN,
    route: parseRoutePath('/cars/non-existent-vehicle'),
    vehicles: [SAMPLE_VEHICLE],
    vehicle: null,
    notFound: true,
  });
  assert.equal(missingMeta.robots, 'noindex, nofollow');
  assert.equal(missingMeta.schemas.length, 0);

  const bookMeta = buildSeoMetadata({
    origin: CANONICAL_ORIGIN,
    route: parseRoutePath('/en/book/dacia-duster-prestige'),
    vehicles: [SAMPLE_VEHICLE],
  });
  assert.equal(bookMeta.robots, 'noindex, nofollow');
});

test('Structured data uses verified BN.LOC facts and avoids duplicate years on vehicles', () => {
  const org = buildOrganizationSchema(CANONICAL_ORIGIN, null, [SAMPLE_VEHICLE]);
  assert.deepEqual(org['@type'], ['LocalBusiness', 'CarRental']);
  assert.equal(org.telephone, '+212 777882400');
  assert.equal(org.email, 'contact@bnloc.com');
  assert.ok(org.hasOfferCatalog);

  const vAlreadyYear: Vehicle = { ...SAMPLE_VEHICLE, name: 'Hyundai Tucson 2023', year: 2023 };
  assert.equal(formatVehicleDisplayName(vAlreadyYear), 'Hyundai Tucson 2023');
  assert.equal(formatVehicleDisplayName(SAMPLE_VEHICLE), 'Dacia Duster Prestige (2024)');

  const alt = buildVehicleImageAlt(vAlreadyYear, 'en');
  assert.ok(alt.includes('Hyundai Tucson 2023'));
  assert.ok(!alt.includes('2023 2023'));

  const vSchema = buildVehicleSchema(
    CANONICAL_ORIGIN,
    SAMPLE_VEHICLE,
    'en',
    '/en/cars/dacia-duster-prestige'
  );
  assert.deepEqual(vSchema['@type'], ['Car', 'Product']);
  assert.equal(vSchema.bodyType, 'SUV');
  assert.equal(vSchema.fuelType, 'Petrol');

  const vSchemaManual = buildVehicleSchema(
    CANONICAL_ORIGIN,
    { ...SAMPLE_VEHICLE, transmission: 'Manuelle' },
    'en',
    '/en/cars/dacia-duster-prestige'
  );
  assert.equal(vSchemaManual.fuelType, 'Diesel');
});

test('Server SEO helpers: robots.txt, sitemap.xml, origin normalization, and SSR HTML', () => {
  initDatabase();

  const robots = buildRobotsTxt(CANONICAL_ORIGIN);
  assert.ok(robots.includes('Disallow: /admin'));
  assert.ok(robots.includes('Disallow: /login'));
  assert.ok(robots.includes('Disallow: /en/book'));
  assert.ok(robots.includes('Disallow: /api/'));
  assert.ok(robots.includes(`Sitemap: ${CANONICAL_ORIGIN}/sitemap.xml`));

  const sitemap = buildSitemapXml(CANONICAL_ORIGIN, db);
  assert.ok(sitemap.includes(`<loc>${CANONICAL_ORIGIN}/</loc>`));
  assert.ok(sitemap.includes(`<loc>${CANONICAL_ORIGIN}/en</loc>`));
  assert.ok(sitemap.includes(`<loc>${CANONICAL_ORIGIN}/en/fleet</loc>`));
  assert.ok(!sitemap.includes('/admin'));
  assert.ok(!sitemap.includes('/book'));

  const templateHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
  const mockReq = (reqPath: string, host = 'bnloc.com') =>
    ({
      method: 'GET',
      path: reqPath,
      originalUrl: reqPath,
      protocol: 'https',
      headers: {},
      get: (header: string) => (header.toLowerCase() === 'host' ? host : undefined),
    }) as unknown as express.Request;

  assert.equal(resolveRequestOrigin(mockReq('/')), CANONICAL_ORIGIN);

  const enHome = renderSeoHtml(templateHtml, mockReq('/en'), db);
  assert.equal(enHome.notFound, false);
  assert.ok(enHome.html.includes('<html lang="en" dir="ltr">'));
  assert.ok(enHome.html.includes('<link rel="canonical" href="https://www.bnloc.com/en" />'));
  assert.ok(enHome.html.includes('og:locale:alternate'));
  assert.ok(enHome.html.includes('FAQPage'));

  const missingCar = renderSeoHtml(templateHtml, mockReq('/cars/non-existent-slug-999'), db);
  assert.equal(missingCar.notFound, true);
  assert.ok(missingCar.html.includes('content="noindex, nofollow"'));

  // Verify live vehicle SSR injects actual vehicle photo (not generic hero fallback)
  const firstActiveRow = db
    .prepare('SELECT slug, images_json FROM vehicles WHERE active = 1 ORDER BY display_order ASC, id ASC LIMIT 1')
    .get() as { slug: string; images_json: string } | undefined;
  if (firstActiveRow) {
    const imgs = JSON.parse(firstActiveRow.images_json || '[]') as string[];
    const carSsr = renderSeoHtml(templateHtml, mockReq(`/cars/${firstActiveRow.slug}`), db);
    assert.equal(carSsr.notFound, false);
    if (imgs[0]) {
      assert.ok(
        carSsr.html.includes(imgs[0]),
        `Expected SSR HTML for /cars/${firstActiveRow.slug} to include vehicle image ${imgs[0]}`
      );
    }
  }
});
