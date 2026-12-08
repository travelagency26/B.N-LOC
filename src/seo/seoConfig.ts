import type { Language, Vehicle, WebsiteSettings } from '../types/rental';

export type PublicRouteKind =
  | 'home'
  | 'car-rental-marrakech'
  | 'marrakech-airport-car-rental'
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

export interface SeoMetaPayload {
  title: string;
  description: string;
  robots: string;
  canonicalUrl: string;
  ogType: 'website' | 'product';
  ogLocale: string;
  ogImage: string;
  siteName: string;
  hreflangs: Array<{ hreflang: string; href: string }>;
  breadcrumbs: BreadcrumbItem[];
  h1: string;
  summaryText: string;
  schemas: Record<string, unknown>[];
}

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
    kind: 'marrakech-airport-car-rental',
    basePath: '/marrakech-airport-car-rental',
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
    const basePath = slug ? `/book/${slug}` : '/book';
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
    restPath === '/marrakech-airport-car-rental' ||
    restPath === '/location-voiture-aeroport-marrakech'
  ) {
    return {
      lang,
      explicitLangInUrl,
      kind: 'marrakech-airport-car-rental',
      canonicalPath: buildLocalizedPath('/marrakech-airport-car-rental', lang),
      basePath: '/marrakech-airport-car-rental',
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

export function resolveAbsoluteUrl(origin: string, maybeRelative: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  if (!maybeRelative) return `${cleanOrigin}/assets/aistudio/hero_airport_desktop_v2.webp`;
  if (/^https?:\/\//i.test(maybeRelative)) return maybeRelative;
  const pathPart = maybeRelative.startsWith('/') ? maybeRelative : `/${maybeRelative}`;
  return `${cleanOrigin}${pathPart}`;
}

export function buildVehicleImageAlt(
  vehicle: Pick<Vehicle, 'name' | 'brand' | 'model' | 'year' | 'category' | 'transmission'>,
  lang: Language,
  photoIndex?: number
): string {
  const suffix = typeof photoIndex === 'number' && photoIndex > 0 ? ` (${photoIndex + 1})` : '';
  if (lang === 'en') {
    return `${vehicle.name} ${vehicle.year} ${vehicle.category} ${vehicle.transmission} – Car rental Marrakech | BN.LOC${suffix}`;
  }
  if (lang === 'ar') {
    return `${vehicle.name} ${vehicle.year} ${vehicle.category} – كراء السيارات مراكش | BN.LOC${suffix}`;
  }
  return `${vehicle.name} ${vehicle.year} ${vehicle.category} ${vehicle.transmission} – Location de voiture Marrakech | BN.LOC${suffix}`;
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
    '@type': 'CarRental',
    '@id': `${cleanOrigin}/#organization`,
    name: brandName,
    url: cleanOrigin,
    logo: resolveAbsoluteUrl(
      cleanOrigin,
      settings?.logo_url || '/assets/aistudio/bn_loc_logo_black_text_dots_a6826463.png'
    ),
    image: resolveAbsoluteUrl(cleanOrigin, '/assets/aistudio/hero_airport_desktop_v2.webp'),
    telephone: phone,
    email,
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
      { '@type': 'Country', name: 'Morocco' },
    ],
    openingHoursSpecification: is247
      ? [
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
        ]
      : undefined,
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: phone,
      contactType: 'reservations',
      availableLanguage: ['French', 'English', 'Arabic'],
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

  const images = (vehicle.images || []).map((img) => resolveAbsoluteUrl(cleanOrigin, img));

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
    name: `${vehicle.name} (${vehicle.year})`,
    description:
      description ||
      buildVehicleImageAlt(vehicle, lang),
    sku: vehicle.slug,
    brand: {
      '@type': 'Brand',
      name: vehicle.brand,
    },
    model: vehicle.model,
    vehicleModelDate: String(vehicle.year),
    bodyType: vehicle.category,
    fuelType: vehicle.fuel_type,
    vehicleTransmission:
      enabledTrans.length > 1
        ? enabledTrans.map((t) => t.transmission).join(' / ')
        : vehicle.transmission,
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
}): SeoMetaPayload {
  const cleanOrigin = params.origin.replace(/\/+$/, '');
  const { route, settings } = params;
  const vehicles = params.vehicles || [];
  const brandName = settings?.agency_name?.trim() || 'BN.LOC';
  const lang = route.lang;
  const defaultOgImage = resolveAbsoluteUrl(
    cleanOrigin,
    '/assets/aistudio/hero_airport_desktop_v2.webp'
  );

  // Non-indexable private routes
  if (!route.indexable) {
    const title =
      route.kind === 'admin' || route.kind === 'login'
        ? `${brandName} – Espace Administration`
        : lang === 'en'
          ? `Complete Your Booking – ${brandName}`
          : lang === 'ar'
            ? `إتمام الحجز – ${brandName}`
            : `Finaliser votre réservation – ${brandName}`;

    return {
      title,
      description: `Réservation et gestion privée ${brandName}.`,
      robots: 'noindex, nofollow',
      canonicalUrl: `${cleanOrigin}${route.canonicalPath}`,
      ogType: 'website',
      ogLocale: getOgLocale(lang),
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
    const vTitle =
      lang === 'en'
        ? `Rent ${v.name} Marrakech – ${vMin} MAD/day | ${brandName}`
        : lang === 'ar'
          ? `كراء ${v.name} مراكش – ${vMin} درهم/يوم | ${brandName}`
          : `Location ${v.name} Marrakech – ${vMin} MAD/j | ${brandName}`;

    const vDesc =
      lang === 'en'
        ? `Book ${v.name} (${v.year}, ${v.transmission}, ${v.fuel_type}) in Marrakech from ${vMin} MAD/day. Marrakech airport & hotel delivery available 24/7 with ${brandName}.`
        : lang === 'ar'
          ? `احجز ${v.name} (${v.year}، ${v.transmission}) في مراكش ابتداءً من ${vMin} درهم/يوم مع توصيل إلى المطار والفندق 24/7 من ${brandName}.`
          : `Louez ${v.name} (${v.year}, ${v.transmission}, ${v.fuel_type}) à Marrakech dès ${vMin} MAD/jour. Livraison aéroport & hôtel 24h/24 avec ${brandName}.`;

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

  switch (route.kind) {
    case 'car-rental-marrakech':
      title =
        lang === 'en'
          ? `Car Rental Marrakech${fromPriceEn} | ${brandName}`
          : lang === 'ar'
            ? `كراء السيارات مراكش${fromPriceAr} | ${brandName}`
            : `Location Voiture Marrakech${fromPriceFr} | ${brandName}`;
      description =
        lang === 'en'
          ? `Rent a car in Marrakech${fromPriceEn} with hotel car delivery Marrakech & transparent MAD pricing. Compact, SUV & automatic cars at ${brandName}.`
          : lang === 'ar'
            ? `كراء سيارات في مراكش${fromPriceAr} مع توصيل للفنادق والرياض وأسعار واضحة بالدرهم. سيارات اقتصادية وعائلية وأوتوماتيك لدى ${brandName}.`
            : `Location de voiture à Marrakech${fromPriceFr} avec livraison hôtel & riad et tarifs clairs en MAD. Citadines, SUV et automatiques chez ${brandName}.`;
      h1 =
        lang === 'en'
          ? 'Car Rental Marrakech – Rent a Car Morocco'
          : lang === 'ar'
            ? 'كراء السيارات في مراكش – خدمة التوصيل للفنادق والمطار'
            : 'Location de Voiture Marrakech – Agence BN.LOC';
      breadcrumbs = [
        { name: getHomeBreadcrumbLabel(lang), path: homePath },
        {
          name:
            lang === 'en'
              ? 'Car Rental Marrakech'
              : lang === 'ar'
                ? 'كراء السيارات مراكش'
                : 'Location Voiture Marrakech',
          path: route.canonicalPath,
        },
      ];
      break;

    case 'marrakech-airport-car-rental':
      title =
        lang === 'en'
          ? `Marrakech Airport Car Rental (RAK) 24/7 | ${brandName}`
          : lang === 'ar'
            ? `كراء السيارات مطار مراكش المنارة 24/7 | ${brandName}`
            : `Location Voiture Aéroport Marrakech (RAK) | ${brandName}`;
      description =
        lang === 'en'
          ? `Marrakech airport car rental (RAK) with 24/7 meet & greet, fast handover and transparent MAD pricing. Reserve your car online at ${brandName}.`
          : lang === 'ar'
            ? `كراء السيارات في مطار مراكش المنارة مع استقبال 24/7 وتسليم سريع وأسعار واضحة بالدرهم المغربي من ${brandName}.`
            : `Location de voiture à l'aéroport Marrakech Menara (RAK) 24h/24 avec accueil terminal, remise rapide des clés et tarifs en MAD chez ${brandName}.`;
      h1 =
        lang === 'en'
          ? 'Marrakech Airport Car Rental (RAK)'
          : lang === 'ar'
            ? 'كراء السيارات في مطار مراكش المنارة (RAK)'
            : 'Location de Voiture Aéroport Marrakech Menara';
      breadcrumbs = [
        { name: getHomeBreadcrumbLabel(lang), path: homePath },
        {
          name:
            lang === 'en'
              ? 'Marrakech Airport Car Rental'
              : lang === 'ar'
                ? 'مطار مراكش المنارة'
                : 'Aéroport Marrakech',
          path: route.canonicalPath,
        },
      ];
      break;

    case 'automatic-car-rental-marrakech':
      title =
        lang === 'en'
          ? `Automatic Car Rental Marrakech | ${brandName}`
          : lang === 'ar'
            ? `كراء سيارات أوتوماتيك في مراكش | ${brandName}`
            : `Location Voiture Automatique Marrakech | ${brandName}`;
      description =
        lang === 'en'
          ? `Book automatic car rental in Marrakech with ${brandName}: SUVs & 7-seater family cars with Marrakech airport and hotel delivery.`
          : lang === 'ar'
            ? `احجز سيارة أوتوماتيك في مراكش مع ${brandName}: سيارات دفع رباعي وعائلية 7 مقاعد مع توصيل للمطار والفندق.`
            : `Louez une voiture automatique à Marrakech avec ${brandName} : SUV et familiales 7 places avec livraison aéroport et hôtel.`;
      h1 =
        lang === 'en'
          ? 'Automatic Car Rental Marrakech'
          : lang === 'ar'
            ? 'كراء سيارات أوتوماتيك في مراكش'
            : 'Location de Voiture Automatique Marrakech';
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
          ? `Our Fleet – Car Hire Morocco & Marrakech | ${brandName}`
          : lang === 'ar'
            ? `أسطول السيارات – كراء السيارات في مراكش | ${brandName}`
            : `Notre Flotte – Location Voiture Marrakech | ${brandName}`;
      description =
        lang === 'en'
          ? `Browse all ${vehicles.length || ''} available cars at ${brandName} in Marrakech${fromPriceEn}. Filter by automatic, SUV, economy, diesel or petrol.`
          : lang === 'ar'
            ? `تصفح أسطول سيارات ${brandName} في مراكش${fromPriceAr}. اختر بين السيارات الاقتصادية والأوتوماتيك والدفع الرباعي.`
            : `Découvrez toute la flotte ${brandName} à Marrakech${fromPriceFr}. Filtrez par citadine, SUV, automatique, manuelle, diesel ou essence.`;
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
          ? `Simple 3-step car hire in Marrakech with ${brandName}: choose your dates, select airport or hotel delivery, and pick up your vehicle in minutes.`
          : lang === 'ar'
            ? `خطوات بسيطة لكراء سيارة في مراكش مع ${brandName}: اختر التواريخ ومكان الاستلام بالمطار أو الفندق واحجز في دقائق.`
            : `Louez votre voiture à Marrakech en 3 étapes avec ${brandName} : dates, livraison aéroport ou hôtel/riad, et remise rapide des clés.`;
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
            : `Contact ${brandName} – Location Voiture Marrakech`;
      description =
        lang === 'en'
          ? `Contact ${brandName} in Marrakech (+212 777882400) via WhatsApp, email or visit Jardins Abrar Mhamid for 24/7 airport & hotel car delivery.`
          : lang === 'ar'
            ? `تواصل مع ${brandName} في مراكش (+212 777882400) عبر واتساب أو البريد الإلكتروني لتوصيل السيارات للمطار والفنادق 24/7.`
            : `Contactez ${brandName} à Marrakech (+212 777882400) par WhatsApp, e-mail ou à notre agence Jardins Abrar Mhamid 24h/24 et 7j/7.`;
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
          ? `${brandName} – Car Rental Marrakech & Morocco`
          : lang === 'ar'
            ? `${brandName} – كراء السيارات في مراكش والمغرب`
            : `${brandName} – Location de Voitures Marrakech & Maroc`;
      description =
        lang === 'en'
          ? `Car rental Marrakech & Morocco${fromPriceEn}. Marrakech airport car rental (RAK), hotel & riad delivery, automatic & cheap cars at ${brandName}.`
          : lang === 'ar'
            ? `كراء السيارات في مراكش والمغرب${fromPriceAr} مع توصيل مجاني لمطار مراكش المنارة والفنادق والرياض لدى ${brandName}.`
            : `Location de voiture Marrakech & Maroc${fromPriceFr}. Livraison aéroport Marrakech (RAK), hôtel et riad 24h/24 avec ${brandName}.`;
      h1 =
        lang === 'en'
          ? `Car Rental Marrakech with ${brandName}`
          : lang === 'ar'
            ? `كراء السيارات في مراكش مع ${brandName}`
            : `Location de Voitures à Marrakech avec ${brandName}`;
      breadcrumbs = [{ name: getHomeBreadcrumbLabel(lang), path: homePath }];
      break;
  }

  return {
    title,
    description,
    robots: 'index, follow',
    canonicalUrl,
    ogType: 'website',
    ogLocale: getOgLocale(lang),
    ogImage: defaultOgImage,
    siteName: brandName,
    hreflangs,
    breadcrumbs,
    h1,
    summaryText: description,
    schemas: [orgSchema, websiteSchema, buildBreadcrumbSchema(cleanOrigin, breadcrumbs)],
  };
}
