import type { Language, Vehicle, WebsiteSettings } from '../types/rental';
import {
  PUBLIC_COPY,
  resolveVehicleFuelType,
  translateCategory,
  translateFuel,
  translateTransmission,
} from '../i18n/publicCopy';

export type PublicRouteKind =
  | 'home'
  | 'car-rental-marrakech'
  | 'automatic-car-rental-marrakech'
  | 'fleet'
  | 'vehicle'
  | 'how'
  | 'contact'
  | 'book'
  | 'admin'
  | 'login';

export interface ParsedRoute {
  lang: Language;
  explicitLangInUrl: boolean;
  kind: PublicRouteKind;
  slug?: string;
  canonicalPath: string; // language-prefixed canonical path (e.g. '/fleet', '/en/fleet')
  basePath: string; // language-neutral path (e.g. '/fleet', '/cars/dacia-duster-prestige')
  indexable: boolean;
}

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export interface FaqSchemaItem {
  q: string;
  a: string;
}

export interface SeoMetaPayload {
  title: string;
  description: string;
  robots: string;
  canonicalUrl: string;
  ogType: 'website' | 'product';
  ogLocale: string;
  ogAlternateLocales: string[];
  ogImage: string;
  siteName: string;
  hreflangs: Array<{ hreflang: string; href: string }>;
  breadcrumbs: BreadcrumbItem[];
  h1: string;
  summaryText: string;
  schemas: Record<string, unknown>[];
}

export const CANONICAL_ORIGIN = 'https://www.bnloc.com';
export const DEFAULT_HERO_IMAGE = '/assets/aistudio/b__Photorealistic_nigh_0afbd72b.webp';
export const DEFAULT_LOGO_IMAGE = '/assets/bnloc-logo-wide-2x.png';

export const SUPPORTED_LANGUAGES: readonly Language[] = ['fr', 'en', 'ar'];

export const STATIC_INDEXABLE_ROUTES: ReadonlyArray<{
  kind: Exclude<PublicRouteKind, 'vehicle' | 'book' | 'admin' | 'login'>;
  basePath: string;
  priority: string;
  changefreq: string;
}> = [
  { kind: 'home', basePath: '/', priority: '1.0', changefreq: 'daily' },
  {
    kind: 'car-rental-marrakech',
    basePath: '/car-rental-marrakech',
    priority: '0.9',
    changefreq: 'weekly',
  },
  {
    kind: 'automatic-car-rental-marrakech',
    basePath: '/automatic-car-rental-marrakech',
    priority: '0.9',
    changefreq: 'weekly',
  },
  { kind: 'fleet', basePath: '/fleet', priority: '0.9', changefreq: 'daily' },
  { kind: 'how', basePath: '/how-it-works', priority: '0.7', changefreq: 'monthly' },
  { kind: 'contact', basePath: '/contact', priority: '0.8', changefreq: 'monthly' },
];

export function stripTrailingSlash(p: string): string {
  if (!p || p === '/') return '/';
  return p.replace(/\/+$/, '') || '/';
}

export function buildLocalizedPath(basePath: string, lang: Language): string {
  const clean = stripTrailingSlash(basePath);
  if (lang === 'fr') return clean;
  return clean === '/' ? `/${lang}` : `/${lang}${clean}`;
}

export function parseRoutePath(rawPathname: string, fallbackLang: Language = 'fr'): ParsedRoute {
  const normalized = stripTrailingSlash(rawPathname.split('?')[0].split('#')[0] || '/');
  const segments = normalized.split('/').filter(Boolean);

  let lang: Language = fallbackLang;
  let explicitLangInUrl = false;
  let restSegments = segments;

  if (segments[0] === 'fr' || segments[0] === 'en' || segments[0] === 'ar') {
    lang = segments[0];
    explicitLangInUrl = true;
    restSegments = segments.slice(1);
  }

  const restPath = '/' + restSegments.join('/');

  if (restPath === '/admin' || restPath.startsWith('/admin/')) {
    return {
      lang: 'fr',
      explicitLangInUrl: false,
      kind: 'admin',
      canonicalPath: '/admin',
      basePath: '/admin',
      indexable: false,
    };
  }

  if (restPath === '/login' || restPath.startsWith('/login/')) {
    return {
      lang: 'fr',
      explicitLangInUrl: false,
      kind: 'login',
      canonicalPath: '/login',
      basePath: '/login',
      indexable: false,
    };
  }

  if (restPath === '/book' || restPath.startsWith('/book/')) {
    const slug = restSegments[1];
    const basePath = slug ? `/book/${encodeURIComponent(decodeURIComponent(slug))}` : '/book';
    return {
      lang,
      explicitLangInUrl,
      kind: 'book',
      slug,
      canonicalPath: buildLocalizedPath(basePath, lang),
      basePath,
      indexable: false,
    };
  }

  if (restPath === '/cars' && !restSegments[1]) {
    return {
      lang,
      explicitLangInUrl,
      kind: 'fleet',
      canonicalPath: buildLocalizedPath('/fleet', lang),
      basePath: '/fleet',
      indexable: true,
    };
  }

  if (restSegments[0] === 'cars' && restSegments[1]) {
    const slug = decodeURIComponent(restSegments[1]);
    const basePath = `/cars/${encodeURIComponent(slug)}`;
    return {
      lang,
      explicitLangInUrl,
      kind: 'vehicle',
      slug,
      canonicalPath: buildLocalizedPath(basePath, lang),
      basePath,
      indexable: true,
    };
  }

  if (restPath === '/fleet' || restPath === '/flotte') {
    return {
      lang,
      explicitLangInUrl,
      kind: 'fleet',
      canonicalPath: buildLocalizedPath('/fleet', lang),
      basePath: '/fleet',
      indexable: true,
    };
  }

  if (
    restPath === '/car-rental-marrakech' ||
    restPath === '/location-voiture-marrakech' ||
    restPath === '/rent-a-car-marrakech'
  ) {
    return {
      lang,
      explicitLangInUrl,
      kind: 'car-rental-marrakech',
      canonicalPath: buildLocalizedPath('/car-rental-marrakech', lang),
      basePath: '/car-rental-marrakech',
      indexable: true,
    };
  }

  if (
    restPath === '/automatic-car-rental-marrakech' ||
    restPath === '/location-voiture-automatique-marrakech' ||
    restPath === '/automatic-car-rental'
  ) {
    return {
      lang,
      explicitLangInUrl,
      kind: 'automatic-car-rental-marrakech',
      canonicalPath: buildLocalizedPath('/automatic-car-rental-marrakech', lang),
      basePath: '/automatic-car-rental-marrakech',
      indexable: true,
    };
  }

  if (restPath === '/how-it-works' || restPath === '/comment-ca-marche') {
    return {
      lang,
      explicitLangInUrl,
      kind: 'how',
      canonicalPath: buildLocalizedPath('/how-it-works', lang),
      basePath: '/how-it-works',
      indexable: true,
    };
  }

  if (restPath === '/contact') {
    return {
      lang,
      explicitLangInUrl,
      kind: 'contact',
      canonicalPath: buildLocalizedPath('/contact', lang),
      basePath: '/contact',
      indexable: true,
    };
  }

  return {
    lang,
    explicitLangInUrl,
    kind: 'home',
    canonicalPath: buildLocalizedPath('/', lang),
    basePath: '/',
    indexable: true,
  };
}

/**
 * Returns a canonical redirect target path for legacy/alias/duplicate URLs
 * (e.g. `/fr/...`, `/flotte`, `/cars/hyundai-tucson-2023`, trailing slashes),
 * or `null` if the pathname is already canonical.
 */
export function getCanonicalRedirectTarget(rawPathname: string): string | null {
  const cleanPath = rawPathname.split('?')[0].split('#')[0] || '/';
  const parsed = parseRoutePath(cleanPath, 'fr');

  if (parsed.kind === 'admin' || parsed.kind === 'login') {
    return null;
  }

  // Legacy vehicle slug redirect
  if (
    parsed.kind === 'vehicle' &&
    parsed.slug &&
    parsed.slug.toLowerCase() === 'hyundai-tucson-2023'
  ) {
    return buildLocalizedPath('/cars/hyundai-tucson', parsed.lang);
  }

  // Explicitly prefixed /fr -> canonical French path without /fr
  if (cleanPath === '/fr' || cleanPath.startsWith('/fr/')) {
    return parsed.canonicalPath;
  }

  // Trailing slash normalization or alias path normalization (for known public/book routes)
  const knownAliases = new Set([
    '/flotte',
    '/cars',
    '/location-voiture-marrakech',
    '/rent-a-car-marrakech',
    '/location-voiture-automatique-marrakech',
    '/automatic-car-rental',
    '/comment-ca-marche',
  ]);
  const stripped = stripTrailingSlash(cleanPath);
  const segs = stripped.split('/').filter(Boolean);
  const withoutLang =
    segs[0] === 'en' || segs[0] === 'ar' || segs[0] === 'fr'
      ? '/' + segs.slice(1).join('/')
      : stripped;

  if (knownAliases.has(withoutLang.toLowerCase())) {
    return parsed.canonicalPath;
  }

  if (cleanPath.length > 1 && cleanPath.endsWith('/')) {
    return stripped;
  }

  return null;
}

export function resolveAbsoluteUrl(origin: string, maybeRelative: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  if (!maybeRelative) return `${cleanOrigin}${DEFAULT_HERO_IMAGE}`;
  if (/^https?:\/\//i.test(maybeRelative)) return maybeRelative;
  const pathPart = maybeRelative.startsWith('/') ? maybeRelative : `/${maybeRelative}`;
  return `${cleanOrigin}${pathPart}`;
}

export function formatVehicleDisplayName(
  vehicle: Pick<Vehicle, 'name' | 'year'>
): string {
  const yearStr = String(vehicle.year);
  return vehicle.name.includes(yearStr) ? vehicle.name : `${vehicle.name} (${yearStr})`;
}

export function buildVehicleImageAlt(
  vehicle: Pick<Vehicle, 'name' | 'brand' | 'model' | 'year' | 'category' | 'transmission'>,
  lang: Language,
  photoIndex?: number
): string {
  const suffix = typeof photoIndex === 'number' && photoIndex > 0 ? ` – ${photoIndex + 1}` : '';
  const nameWithYear = vehicle.name.includes(String(vehicle.year))
    ? vehicle.name
    : `${vehicle.name} ${vehicle.year}`;
  const catLabel = translateCategory(vehicle.category, lang);
  const transLabel = translateTransmission(vehicle.transmission, lang);

  if (lang === 'en') {
    return `${nameWithYear} (${catLabel}, ${transLabel}) car rental in Marrakech – BN.LOC${suffix}`;
  }
  if (lang === 'ar') {
    return `${nameWithYear} (${catLabel}، ${transLabel}) لكراء السيارات في مراكش – BN.LOC${suffix}`;
  }
  return `${nameWithYear} (${catLabel}, ${transLabel}) en location à Marrakech – BN.LOC${suffix}`;
}

function getVehicleLowestDailyPrice(vehicle: Vehicle): number {
  const enabledPrices = (vehicle.transmissions || [])
    .filter((t) => t.enabled && t.daily_price > 0)
    .map((t) => t.daily_price);
  if (enabledPrices.length > 0) {
    return Math.min(...enabledPrices);
  }
  return vehicle.daily_price;
}

function getPriceRangeText(vehicles: Vehicle[]): string | undefined {
  const prices = vehicles
    .flatMap((v) => {
      const tp = (v.transmissions || []).filter((t) => t.enabled).map((t) => t.daily_price);
      return tp.length > 0 ? tp : [v.daily_price];
    })
    .filter((p) => Number.isFinite(p) && p > 0);
  if (prices.length === 0) return undefined;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return min === max ? `${min} MAD` : `${min} - ${max} MAD`;
}

function getOgLocale(lang: Language): string {
  if (lang === 'en') return 'en_US';
  if (lang === 'ar') return 'ar_MA';
  return 'fr_MA';
}

function getOgAlternateLocales(lang: Language): string[] {
  return SUPPORTED_LANGUAGES.filter((l) => l !== lang).map(getOgLocale);
}

function getHomeBreadcrumbLabel(lang: Language): string {
  return lang === 'en' ? 'Home' : lang === 'ar' ? 'الرئيسية' : 'Accueil';
}

function getFleetBreadcrumbLabel(lang: Language): string {
  return lang === 'en' ? 'Our Fleet' : lang === 'ar' ? 'الأسطول' : 'Notre Flotte';
}

export function buildOrganizationSchema(
  origin: string,
  settings: Partial<WebsiteSettings> | null | undefined,
  vehicles: Vehicle[]
): Record<string, unknown> {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const brandName = settings?.agency_name?.trim() || 'BN.LOC';
  const phone = settings?.phone?.trim() || '+212 777882400';
  const email = settings?.email?.trim() || 'contact@bnloc.com';
  const streetAddress =
    settings?.address?.trim() ||
    'Gh1 N°20 Imm9, Jardins Abrar, 4eme Etage, Mhamid, Marrakech 40000';
  const city = settings?.city?.trim() || 'Marrakech';
  const mapsUrl = settings?.google_maps_url?.trim() || 'https://maps.app.goo.gl/j8e2zXNxcrYMU4MJ9';
  const sameAs = [settings?.facebook_url, settings?.instagram_url, mapsUrl].filter(
    (u): u is string => Boolean(u && u.trim())
  );
  const priceRange = getPriceRangeText(vehicles);
  const is247 = /24/i.test(settings?.opening_hours || '24h/24 et 7j/7');

  return {
    '@context': 'https://schema.org',
    '@type': ['LocalBusiness', 'CarRental'],
    '@id': `${cleanOrigin}/#organization`,
    name: brandName,
    description:
      'Car rental agency in Marrakech, Morocco offering 24/7 Marrakech Menara Airport delivery, hotel and riad delivery, and manual or automatic vehicles.',
    url: cleanOrigin,
    logo: resolveAbsoluteUrl(cleanOrigin, settings?.logo_url || DEFAULT_LOGO_IMAGE),
    image: resolveAbsoluteUrl(cleanOrigin, DEFAULT_HERO_IMAGE),
    telephone: phone,
    email,
    currenciesAccepted: 'MAD, EUR, USD, GBP',
    ...(priceRange ? { priceRange } : {}),
    address: {
      '@type': 'PostalAddress',
      streetAddress,
      addressLocality: city,
      postalCode: '40000',
      addressCountry: 'MA',
    },
    hasMap: mapsUrl,
    areaServed: [
      { '@type': 'City', name: 'Marrakech' },
      { '@type': 'Airport', name: 'Marrakech Menara Airport (RAK)' },
      { '@type': 'Country', name: 'Morocco' },
    ],
    ...(is247
      ? {
          openingHoursSpecification: [
            {
              '@type': 'OpeningHoursSpecification',
              dayOfWeek: [
                'Monday',
                'Tuesday',
                'Wednesday',
                'Thursday',
                'Friday',
                'Saturday',
                'Sunday',
              ],
              opens: '00:00',
              closes: '23:59',
            },
          ],
        }
      : {}),
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: phone,
      email,
      contactType: 'reservations',
      availableLanguage: ['French', 'English', 'Arabic'],
    },
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: 'BN.LOC Car Rental Services in Marrakech',
      itemListElement: [
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Marrakech Menara Airport Car Delivery',
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Marrakech Hotel & Riad Car Delivery',
          },
        },
        {
          '@type': 'Offer',
          itemOffered: {
            '@type': 'Service',
            name: 'Manual and Automatic Car Rentals in Marrakech',
          },
        },
      ],
    },
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };
}

export function buildWebsiteSchema(
  origin: string,
  settings: Partial<WebsiteSettings> | null | undefined,
  lang: Language
): Record<string, unknown> {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const brandName = settings?.agency_name?.trim() || 'BN.LOC';
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${cleanOrigin}/#website`,
    url: cleanOrigin,
    name: brandName,
    inLanguage: ['fr', 'en', 'ar'],
    publisher: { '@id': `${cleanOrigin}/#organization` },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${cleanOrigin}${buildLocalizedPath('/fleet', lang)}?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildBreadcrumbSchema(
  origin: string,
  items: BreadcrumbItem[]
): Record<string, unknown> {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: `${cleanOrigin}${item.path}`,
    })),
  };
}

export function buildFaqSchema(faqs: FaqSchemaItem[]): Record<string, unknown> | null {
  if (!faqs || faqs.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.a,
      },
    })),
  };
}

export function buildVehicleSchema(
  origin: string,
  vehicle: Vehicle,
  lang: Language,
  pagePath: string
): Record<string, unknown> {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const enabledTrans = (vehicle.transmissions || []).filter((t) => t.enabled);
  const price = getVehicleLowestDailyPrice(vehicle);
  const maxPrice =
    enabledTrans.length > 0
      ? Math.max(...enabledTrans.map((t) => t.daily_price))
      : vehicle.daily_price;
  const isAvailable =
    vehicle.status !== 'maintenance' && vehicle.is_available_for_dates !== false;
  const description =
    lang === 'en'
      ? vehicle.description_en || vehicle.description_fr
      : lang === 'ar'
        ? vehicle.description_ar || vehicle.description_fr
        : vehicle.description_fr;

  const images = (vehicle.images || [])
    .filter(Boolean)
    .map((img) => resolveAbsoluteUrl(cleanOrigin, img));

  const transLabel =
    enabledTrans.length > 1
      ? enabledTrans.map((t) => translateTransmission(t.transmission, lang)).join(' / ')
      : translateTransmission(vehicle.transmission, lang);

  const offer =
    enabledTrans.length > 1 && price !== maxPrice
      ? {
          '@type': 'AggregateOffer',
          priceCurrency: 'MAD',
          lowPrice: price,
          highPrice: maxPrice,
          offerCount: enabledTrans.length,
          availability: isAvailable
            ? 'https://schema.org/InStock'
            : 'https://schema.org/OutOfStock',
          url: `${cleanOrigin}${pagePath}`,
          offeredBy: { '@id': `${cleanOrigin}/#organization` },
        }
      : {
          '@type': 'Offer',
          priceCurrency: 'MAD',
          price,
          availability: isAvailable
            ? 'https://schema.org/InStock'
            : 'https://schema.org/OutOfStock',
          url: `${cleanOrigin}${pagePath}`,
          seller: { '@id': `${cleanOrigin}/#organization` },
        };

  return {
    '@context': 'https://schema.org',
    '@type': ['Car', 'Product'],
    '@id': `${cleanOrigin}${pagePath}#vehicle`,
    name: formatVehicleDisplayName(vehicle),
    description: description || buildVehicleImageAlt(vehicle, lang),
    sku: vehicle.slug,
    brand: {
      '@type': 'Brand',
      name: vehicle.brand,
    },
    model: vehicle.model,
    vehicleModelDate: String(vehicle.year),
    bodyType: translateCategory(vehicle.category, lang),
    fuelType: translateFuel(resolveVehicleFuelType(vehicle), lang),
    vehicleTransmission: transLabel,
    seatingCapacity: vehicle.seats,
    numberOfDoors: vehicle.doors || 4,
    image: images.length > 0 ? images : [resolveAbsoluteUrl(cleanOrigin, '')],
    url: `${cleanOrigin}${pagePath}`,
    offers: offer,
  };
}

export function buildSeoMetadata(params: {
  origin: string;
  route: ParsedRoute;
  settings?: Partial<WebsiteSettings> | null;
  vehicles?: Vehicle[];
  vehicle?: Vehicle | null;
  faqs?: FaqSchemaItem[];
  notFound?: boolean;
}): SeoMetaPayload {
  const cleanOrigin = params.origin.replace(/\/+$/, '');
  const { route, settings } = params;
  const vehicles = params.vehicles || [];
  const brandName = settings?.agency_name?.trim() || 'BN.LOC';
  const lang = route.lang;
  const defaultOgImage = resolveAbsoluteUrl(cleanOrigin, DEFAULT_HERO_IMAGE);

  // Non-indexable private routes or missing vehicle 404
  if (!route.indexable || params.notFound) {
    const title = params.notFound
      ? lang === 'en'
        ? `Vehicle Not Found | ${brandName}`
        : lang === 'ar'
          ? `السيارة غير متوفرة | ${brandName}`
          : `Véhicule introuvable | ${brandName}`
      : route.kind === 'admin' || route.kind === 'login'
        ? `${brandName} – Administration`
        : lang === 'en'
          ? `Complete Your Booking – ${brandName}`
          : lang === 'ar'
            ? `إتمام الحجز – ${brandName}`
            : `Finaliser votre réservation – ${brandName}`;

    return {
      title,
      description:
        params.notFound
          ? `Ce véhicule n'est plus disponible dans notre flotte ${brandName}.`
          : `Réservation et gestion privée ${brandName}.`,
      robots: 'noindex, nofollow',
      canonicalUrl: `${cleanOrigin}${route.canonicalPath}`,
      ogType: 'website',
      ogLocale: getOgLocale(lang),
      ogAlternateLocales: [],
      ogImage: defaultOgImage,
      siteName: brandName,
      hreflangs: [],
      breadcrumbs: [],
      h1: title,
      summaryText: title,
      schemas: [],
    };
  }

  const hreflangs = [
    ...SUPPORTED_LANGUAGES.map((l) => ({
      hreflang: l,
      href: `${cleanOrigin}${buildLocalizedPath(route.basePath, l)}`,
    })),
    {
      hreflang: 'x-default',
      href: `${cleanOrigin}${buildLocalizedPath(route.basePath, 'fr')}`,
    },
  ];

  const homePath = buildLocalizedPath('/', lang);
  const fleetPath = buildLocalizedPath('/fleet', lang);
  const canonicalUrl = `${cleanOrigin}${route.canonicalPath}`;
  const minPrice = vehicles.length
    ? Math.min(...vehicles.map((v) => getVehicleLowestDailyPrice(v)))
    : null;
  const fromPriceFr = minPrice ? ` dès ${minPrice} MAD/j` : '';
  const fromPriceEn = minPrice ? ` from ${minPrice} MAD/day` : '';
  const fromPriceAr = minPrice ? ` ابتداءً من ${minPrice} درهم/يوم` : '';

  const orgSchema = buildOrganizationSchema(cleanOrigin, settings, vehicles);
  const websiteSchema = buildWebsiteSchema(cleanOrigin, settings, lang);

  if (route.kind === 'vehicle' && params.vehicle) {
    const v = params.vehicle;
    const vMin = getVehicleLowestDailyPrice(v);
    const displayName = formatVehicleDisplayName(v);
    const transLabel = translateTransmission(v.transmission, lang);
    const fuelLabel = translateFuel(resolveVehicleFuelType(v), lang);

    const vTitle =
      lang === 'en'
        ? `Rent ${v.name} in Marrakech – ${vMin} MAD/day | ${brandName}`
        : lang === 'ar'
          ? `كراء ${v.name} مراكش – ${vMin} درهم/يوم | ${brandName}`
          : `Location ${v.name} Marrakech – ${vMin} MAD/j | ${brandName}`;

    const vDesc =
      lang === 'en'
        ? `Rent ${displayName} (${transLabel}, ${fuelLabel}, ${v.seats} seats) in Marrakech${vMin ? ` from ${vMin} MAD/day` : ''}. 24/7 airport, hotel & riad delivery with ${brandName}.`
        : lang === 'ar'
          ? `احجز ${displayName} (${transLabel}، ${fuelLabel}، ${v.seats} مقاعد) في مراكش ابتداءً من ${vMin} درهم/يوم مع توصيل للمطار والفندق 24/7 من ${brandName}.`
          : `Louez ${displayName} (${transLabel}, ${fuelLabel}, ${v.seats} places) à Marrakech dès ${vMin} MAD/j. Livraison aéroport Menara, hôtel et riad 24h/24.`;

    const breadcrumbs: BreadcrumbItem[] = [
      { name: getHomeBreadcrumbLabel(lang), path: homePath },
      { name: getFleetBreadcrumbLabel(lang), path: fleetPath },
      { name: v.name, path: route.canonicalPath },
    ];

    const vImg = resolveAbsoluteUrl(cleanOrigin, v.images?.[0] || '');
    return {
      title: vTitle,
      description: vDesc,
      robots: 'index, follow',
      canonicalUrl,
      ogType: 'product',
      ogLocale: getOgLocale(lang),
      ogAlternateLocales: getOgAlternateLocales(lang),
      ogImage: vImg,
      siteName: brandName,
      hreflangs,
      breadcrumbs,
      h1: v.name,
      summaryText: vDesc,
      schemas: [
        orgSchema,
        websiteSchema,
        buildVehicleSchema(cleanOrigin, v, lang, route.canonicalPath),
        buildBreadcrumbSchema(cleanOrigin, breadcrumbs),
      ],
    };
  }

  let title = '';
  let description = '';
  let h1 = '';
  let breadcrumbs: BreadcrumbItem[] = [{ name: getHomeBreadcrumbLabel(lang), path: homePath }];
  let pageFaqs: FaqSchemaItem[] = params.faqs || [];

  switch (route.kind) {
    case 'car-rental-marrakech':
      title =
        lang === 'en'
          ? `Car Rental Marrakech – Hotel & Riad Delivery | ${brandName}`
          : lang === 'ar'
            ? `كراء السيارات مراكش – توصيل للفنادق | ${brandName}`
            : `Location Voiture Marrakech – Livraison Hôtel | ${brandName}`;
      description =
        lang === 'en'
          ? `Book a car in Marrakech${fromPriceEn} with direct hotel or riad delivery. Choose compact, SUV, manual, or automatic rentals with ${brandName}.`
          : lang === 'ar'
            ? `كراء سيارات في مراكش${fromPriceAr} مع توصيل مباشر للفنادق والرياض وأسعار واضحة بالدرهم لدى ${brandName}.`
            : `Location de voiture à Marrakech${fromPriceFr} avec livraison à votre hôtel ou riad. Citadines, SUV, boîtes manuelles et automatiques chez ${brandName}.`;
      h1 =
        lang === 'en'
          ? 'Car Rental in Marrakech'
          : lang === 'ar'
            ? 'كراء السيارات في مراكش'
            : 'Location de Voiture à Marrakech';
      breadcrumbs = [
        { name: getHomeBreadcrumbLabel(lang), path: homePath },
        { name: h1, path: route.canonicalPath },
      ];
      break;

    case 'automatic-car-rental-marrakech':
      title =
        lang === 'en'
          ? `Automatic Car Rental in Marrakech | ${brandName}`
          : lang === 'ar'
            ? `كراء سيارات أوتوماتيك في مراكش | ${brandName}`
            : `Location Voiture Automatique Marrakech | ${brandName}`;
      description =
        lang === 'en'
          ? `Rent an automatic car in Marrakech${fromPriceEn} with ${brandName}. Modern SUVs, sedans, and family cars with 24/7 airport, hotel, and riad delivery.`
          : lang === 'ar'
            ? `احجز سيارة أوتوماتيك في مراكش مع ${brandName}: سيارات دفع رباعي وعائلية مع توصيل للمطار والفندق والرياض 24/7.`
            : `Louez une voiture automatique à Marrakech${fromPriceFr} : SUV, berlines et familiales livrés à l'aéroport ou à votre hôtel par ${brandName}.`;
      h1 =
        lang === 'en'
          ? 'Automatic Car Rental in Marrakech'
          : lang === 'ar'
            ? 'كراء سيارات أوتوماتيك في مراكش'
            : 'Location de Voiture Automatique à Marrakech';
      breadcrumbs = [
        { name: getHomeBreadcrumbLabel(lang), path: homePath },
        {
          name:
            lang === 'en'
              ? 'Automatic Car Rental'
              : lang === 'ar'
                ? 'سيارات أوتوماتيك'
                : 'Voiture Automatique',
          path: route.canonicalPath,
        },
      ];
      break;

    case 'fleet':
      title =
        lang === 'en'
          ? `Our Car Rental Fleet in Marrakech | ${brandName}`
          : lang === 'ar'
            ? `أسطول السيارات في مراكش | ${brandName}`
            : `Notre Flotte de Voitures à Marrakech | ${brandName}`;
      description =
        lang === 'en'
          ? `Browse ${vehicles.length || 'our'} well-maintained cars in Marrakech${fromPriceEn}. Filter by manual or automatic transmission, SUV, economy, and live dates.`
          : lang === 'ar'
            ? `تصفح أسطول سيارات ${brandName} في مراكش${fromPriceAr}. اختر بين السيارات الاقتصادية والأوتوماتيك واليدوية والدفع الرباعي.`
            : `Comparez les ${vehicles.length || ''} véhicules ${brandName} à Marrakech${fromPriceFr}. Filtrez par boîte manuelle ou automatique, catégorie et disponibilités.`;
      h1 = getFleetBreadcrumbLabel(lang);
      breadcrumbs = [
        { name: getHomeBreadcrumbLabel(lang), path: homePath },
        { name: getFleetBreadcrumbLabel(lang), path: route.canonicalPath },
      ];
      break;

    case 'how':
      title =
        lang === 'en'
          ? `How Car Rental Works in Marrakech | ${brandName}`
          : lang === 'ar'
            ? `كيف يتم كراء السيارات في مراكش | ${brandName}`
            : `Comment Louer une Voiture à Marrakech | ${brandName}`;
      description =
        lang === 'en'
          ? `Book in 3 simple steps: pick your dates, choose airport, hotel, or riad delivery in Marrakech, and get instant confirmation from ${brandName}.`
          : lang === 'ar'
            ? `خطوات بسيطة لكراء سيارة في مراكش مع ${brandName}: اختر التواريخ ومكان الاستلام بالمطار أو الفندق والرياض واحجز في دقائق.`
            : `Réservez en 3 étapes à Marrakech : choisissez vos dates, le lieu de livraison (aéroport, hôtel ou riad) et confirmez votre voiture avec ${brandName}.`;
      h1 =
        lang === 'en'
          ? `How It Works with ${brandName}`
          : lang === 'ar'
            ? `كيف تعمل الخدمة مع ${brandName}`
            : `Comment ça marche avec ${brandName}`;
      breadcrumbs = [
        { name: getHomeBreadcrumbLabel(lang), path: homePath },
        {
          name:
            lang === 'en'
              ? 'How It Works'
              : lang === 'ar'
                ? 'كيف تعمل الخدمة'
                : 'Comment ça marche',
          path: route.canonicalPath,
        },
      ];
      break;

    case 'contact':
      title =
        lang === 'en'
          ? `Contact ${brandName} – Marrakech Car Rental 24/7`
          : lang === 'ar'
            ? `اتصل بـ ${brandName} – كراء السيارات مراكش 24/7`
            : `Contact ${brandName} – Agence Location Marrakech 24/7`;
      description =
        lang === 'en'
          ? `Reach ${brandName} in Marrakech (+212 777882400) by WhatsApp, email, or at our Mhamid office for 24/7 airport, hotel, and riad car delivery.`
          : lang === 'ar'
            ? `تواصل مع ${brandName} في مراكش (+212 777882400) عبر واتساب أو البريد الإلكتروني لتوصيل السيارات للمطار والفنادق 24/7.`
            : `Contactez ${brandName} à Marrakech (+212 777882400) via WhatsApp, e-mail ou à Mhamid, Jardins Abrar pour toute livraison aéroport et hôtel 24h/24.`;
      h1 =
        lang === 'en' ? 'Contact Us' : lang === 'ar' ? 'اتصل بنا' : 'Contactez-nous';
      breadcrumbs = [
        { name: getHomeBreadcrumbLabel(lang), path: homePath },
        { name: h1, path: route.canonicalPath },
      ];
      break;

    case 'home':
    default:
      title =
        lang === 'en'
          ? `${brandName} – Car Rental in Marrakech, Morocco`
          : lang === 'ar'
            ? `${brandName} – كراء السيارات في مراكش والمغرب`
            : `${brandName} – Location de Voitures à Marrakech & Maroc`;
      description =
        lang === 'en'
          ? `Rent a car in Marrakech with ${brandName}${fromPriceEn}. 24/7 Marrakech airport, hotel & riad delivery with manual and automatic cars.`
          : lang === 'ar'
            ? `كراء السيارات في مراكش والمغرب${fromPriceAr} مع توصيل لمطار مراكش المنارة والفنادق والرياض 24/7 لدى ${brandName}.`
            : `Louez une voiture à Marrakech avec ${brandName}${fromPriceFr}. Livraison 24h/24 à l'aéroport Menara, hôtel ou riad. Boîte manuelle et automatique.`;
      h1 =
        lang === 'en'
          ? `Rent a Car in Morocco with ${brandName}`
          : lang === 'ar'
            ? `استأجر سيارة في المغرب مع ${brandName}`
            : `Louez une Voiture au Maroc avec ${brandName}`;
      breadcrumbs = [{ name: getHomeBreadcrumbLabel(lang), path: homePath }];
      if (pageFaqs.length === 0) {
        pageFaqs = PUBLIC_COPY[lang].home.faqs;
      }
      break;
  }

  const schemas: Record<string, unknown>[] = [
    orgSchema,
    websiteSchema,
    buildBreadcrumbSchema(cleanOrigin, breadcrumbs),
  ];
  const faqSchema = buildFaqSchema(pageFaqs);
  if (faqSchema) {
    schemas.push(faqSchema);
  }

  return {
    title,
    description,
    robots: 'index, follow',
    canonicalUrl,
    ogType: 'website',
    ogLocale: getOgLocale(lang),
    ogAlternateLocales: getOgAlternateLocales(lang),
    ogImage: defaultOgImage,
    siteName: brandName,
    hreflangs,
    breadcrumbs,
    h1,
    summaryText: description,
    schemas,
  };
}
