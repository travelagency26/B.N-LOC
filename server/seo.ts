import type express from 'express';
import type Database from 'better-sqlite3';
import {
  CANONICAL_ORIGIN,
  STATIC_INDEXABLE_ROUTES,
  SUPPORTED_LANGUAGES,
  buildLocalizedPath,
  buildSeoMetadata,
  parseRoutePath,
  type ParsedRoute,
} from '../src/seo/seoConfig';
import {
  getVehicleTransmissionsMap,
  getWebsiteSettings,
  hydrateVehicle,
  toPublicVehicle,
} from './db';
import type { Vehicle } from '../src/types/rental';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function resolveRequestOrigin(req: express.Request): string {
  const host = req.get('host');
  if (host) {
    const cleanHost = host.split(':')[0].toLowerCase();
    if (cleanHost === 'bnloc.com' || cleanHost === 'www.bnloc.com') {
      return CANONICAL_ORIGIN;
    }
  }
  const configured = process.env.APP_URL?.trim();
  if (
    configured &&
    configured !== 'MY_APP_URL' &&
    /^https?:\/\/.+/i.test(configured)
  ) {
    const cleanConfigured = configured.replace(/\/+$/, '');
    if (/^https?:\/\/(www\.)?bnloc\.com$/i.test(cleanConfigured)) {
      return CANONICAL_ORIGIN;
    }
    return cleanConfigured;
  }
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto =
    typeof forwardedProto === 'string' && forwardedProto.length > 0
      ? forwardedProto.split(',')[0].trim()
      : req.protocol || 'https';
  if (host) {
    return `${proto}://${host}`.replace(/\/+$/, '');
  }
  return CANONICAL_ORIGIN;
}

function loadPublicVehiclesForSeo(dbInstance: Database.Database): Vehicle[] {
  const rows = dbInstance
    .prepare('SELECT * FROM vehicles WHERE active = 1 ORDER BY display_order ASC, id ASC')
    .all() as Record<string, unknown>[];
  const transMap = getVehicleTransmissionsMap(rows.map((r) => Number(r.id)));
  return rows.map((row) => {
    const id = Number(row.id);
    const hydrated = hydrateVehicle(row, transMap.get(id));
    return toPublicVehicle(hydrated);
  });
}

export function buildRobotsTxt(origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /admin/',
    'Disallow: /login',
    'Disallow: /login/',
    'Disallow: /en/admin',
    'Disallow: /en/login',
    'Disallow: /ar/admin',
    'Disallow: /ar/login',
    'Disallow: /book',
    'Disallow: /book/',
    'Disallow: /en/book',
    'Disallow: /en/book/',
    'Disallow: /ar/book',
    'Disallow: /ar/book/',
    'Disallow: /api/',
    'Disallow: /uploads/documents/',
    '',
    `Sitemap: ${cleanOrigin}/sitemap.xml`,
    '',
  ].join('\n');
}

export function buildSitemapXml(
  origin: string,
  dbInstance: Database.Database
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const vehicles = loadPublicVehiclesForSeo(dbInstance);
  const today = new Date().toISOString().slice(0, 10);

  const entries: Array<{
    basePath: string;
    lastmod: string;
    changefreq: string;
    priority: string;
  }> = [];

  for (const r of STATIC_INDEXABLE_ROUTES) {
    entries.push({
      basePath: r.basePath,
      lastmod: today,
      changefreq: r.changefreq,
      priority: r.priority,
    });
  }

  for (const v of vehicles) {
    if (!v.slug) continue;
    const lastmod =
      typeof v.updated_at === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v.updated_at)
        ? v.updated_at.slice(0, 10)
        : today;
    entries.push({
      basePath: `/cars/${encodeURIComponent(v.slug)}`,
      lastmod,
      changefreq: 'weekly',
      priority: v.featured ? '0.85' : '0.8',
    });
  }

  const urlBlocks: string[] = [];

  for (const entry of entries) {
    const alternates = [
      ...SUPPORTED_LANGUAGES.map(
        (l) =>
          `    <xhtml:link rel="alternate" hreflang="${l}" href="${escapeXml(
            `${cleanOrigin}${buildLocalizedPath(entry.basePath, l)}`
          )}" />`
      ),
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(
        `${cleanOrigin}${buildLocalizedPath(entry.basePath, 'fr')}`
      )}" />`,
    ].join('\n');

    for (const lang of SUPPORTED_LANGUAGES) {
      const loc = `${cleanOrigin}${buildLocalizedPath(entry.basePath, lang)}`;
      urlBlocks.push(
        [
          '  <url>',
          `    <loc>${escapeXml(loc)}</loc>`,
          `    <lastmod>${entry.lastmod}</lastmod>`,
          `    <changefreq>${entry.changefreq}</changefreq>`,
          `    <priority>${entry.priority}</priority>`,
          alternates,
          '  </url>',
        ].join('\n')
      );
    }
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urlBlocks,
    '</urlset>',
    '',
  ].join('\n');
}

export function shouldHandleSeoHtmlRequest(req: express.Request): boolean {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const p = req.path || '/';
  if (
    p === '/hero.html' ||
    p === '/trust-badges' ||
    p.startsWith('/trust-badges/') ||
    p.startsWith('/api') ||
    p.startsWith('/assets/') ||
    p.startsWith('/uploads/') ||
    p.startsWith('/src/') ||
    p.startsWith('/@') ||
    p.startsWith('/node_modules/')
  ) {
    return false;
  }
  if (
    /\.(js|mjs|ts|tsx|jsx|css|png|jpg|jpeg|webp|gif|svg|ico|woff|woff2|ttf|eot|map|json|xml|txt|pdf)$/i.test(
      p
    )
  ) {
    return false;
  }
  return true;
}

export function renderSeoHtml(
  templateHtml: string,
  req: express.Request,
  dbInstance: Database.Database
): { html: string; route: ParsedRoute; notFound: boolean } {
  const origin = resolveRequestOrigin(req);
  const route = parseRoutePath(req.path, 'fr');
  const settings = getWebsiteSettings();
  const vehicles = loadPublicVehiclesForSeo(dbInstance);

  const matchedVehicle =
    route.kind === 'vehicle' && route.slug
      ? vehicles.find((v) => v.slug.toLowerCase() === route.slug!.toLowerCase()) || null
      : null;

  const notFound = route.kind === 'vehicle' && !matchedVehicle;

  const meta = buildSeoMetadata({
    origin,
    route,
    settings,
    vehicles,
    vehicle: matchedVehicle,
    notFound,
  });

  const dir = route.lang === 'ar' ? 'rtl' : 'ltr';
  const gscToken = (
    process.env.GOOGLE_SITE_VERIFICATION ||
    process.env.VITE_GOOGLE_SITE_VERIFICATION ||
    ''
  ).trim();
  const ga4Id = (
    process.env.GA4_MEASUREMENT_ID ||
    process.env.VITE_GA4_MEASUREMENT_ID ||
    ''
  ).trim();

  const hreflangTags = meta.hreflangs
    .map(
      (alt) =>
        `    <link rel="alternate" hreflang="${escapeHtml(alt.hreflang)}" href="${escapeHtml(alt.href)}" />`
    )
    .join('\n');

  const ogAlternateTags = meta.ogAlternateLocales
    .map(
      (loc) =>
        `    <meta property="og:locale:alternate" content="${escapeHtml(loc)}" />`
    )
    .join('\n');

  const gscMeta = gscToken
    ? `    <meta name="google-site-verification" content="${escapeHtml(gscToken)}" />`
    : '';

  const ga4Scripts =
    ga4Id && /^G-[A-Z0-9]+$/i.test(ga4Id) && route.kind !== 'admin' && route.kind !== 'login'
      ? `    <script async src="https://www.googletagmanager.com/gtag/js?id=${escapeHtml(ga4Id)}"></script>
    <script>
      window.dataLayer = window.dataLayer || [];
      function gtag(){dataLayer.push(arguments);}
      gtag('js', new Date());
      gtag('config', '${escapeHtml(ga4Id)}');
    </script>`
      : '';

  const jsonLdScript =
    meta.schemas.length > 0
      ? `    <script id="bnloc-jsonld" type="application/ld+json">${JSON.stringify(
          meta.schemas.length === 1 ? meta.schemas[0] : meta.schemas
        ).replace(/<\/script/gi, '<\\/script')}</script>`
      : '';

  const injectedHead = [
    `    <title>${escapeHtml(meta.title)}</title>`,
    `    <meta name="description" content="${escapeHtml(meta.description)}" />`,
    `    <meta name="robots" content="${escapeHtml(meta.robots)}" />`,
    `    <link rel="canonical" href="${escapeHtml(meta.canonicalUrl)}" />`,
    hreflangTags,
    gscMeta,
    `    <meta property="og:type" content="${escapeHtml(meta.ogType)}" />`,
    `    <meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `    <meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `    <meta property="og:url" content="${escapeHtml(meta.canonicalUrl)}" />`,
    `    <meta property="og:image" content="${escapeHtml(meta.ogImage)}" />`,
    `    <meta property="og:site_name" content="${escapeHtml(meta.siteName)}" />`,
    `    <meta property="og:locale" content="${escapeHtml(meta.ogLocale)}" />`,
    ogAlternateTags,
    `    <meta name="twitter:card" content="summary_large_image" />`,
    `    <meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    `    <meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    `    <meta name="twitter:image" content="${escapeHtml(meta.ogImage)}" />`,
    jsonLdScript,
    ga4Scripts,
  ]
    .filter(Boolean)
    .join('\n');

  let html = templateHtml.replace(
    /<html[^>]*>/i,
    `<html lang="${escapeHtml(route.lang)}" dir="${dir}">`
  );

  // Strip static baseline SEO tags from index.html to avoid duplicates
  html = html
    .replace(/<title>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta\s+name=["']description["'][\s\S]*?\/>/gi, '')
    .replace(/<meta\s+name=["']robots["'][\s\S]*?\/>/gi, '')
    .replace(/<link\s+rel=["']canonical["'][\s\S]*?\/>/gi, '')
    .replace(/<link\s+rel=["']alternate["'][^>]*hreflang=[\s\S]*?\/>/gi, '')
    .replace(/<meta\s+property=["']og:[^"']+["'][\s\S]*?\/>/gi, '')
    .replace(/<meta\s+name=["']twitter:[^"']+["'][\s\S]*?\/>/gi, '')
    .replace(/<script\s+id=["']bnloc-jsonld["'][\s\S]*?<\/script>/gi, '');

  html = html.replace('</head>', `${injectedHead}\n  </head>`);

  if (route.indexable && !notFound) {
    const vehicleLinksHtml = vehicles
      .map(
        (v) =>
          `<li><a href="${escapeHtml(
            buildLocalizedPath(`/cars/${encodeURIComponent(v.slug)}`, route.lang)
          )}">${escapeHtml(v.name)} (${v.year}) - ${v.daily_price} MAD/j</a></li>`
      )
      .join('');

    const noscriptBlock = `    <noscript>
      <main>
        <h1>${escapeHtml(meta.h1)}</h1>
        <p>${escapeHtml(meta.summaryText)}</p>
        <p>${escapeHtml(settings.agency_name)} — ${escapeHtml(settings.address)}, ${escapeHtml(settings.city)} | ${escapeHtml(settings.phone)} | ${escapeHtml(settings.email)}</p>
        <nav>
          <ul>
            <li><a href="${escapeHtml(buildLocalizedPath('/', route.lang))}">Accueil</a></li>
            <li><a href="${escapeHtml(buildLocalizedPath('/car-rental-marrakech', route.lang))}">Car rental Marrakech</a></li>
            <li><a href="${escapeHtml(buildLocalizedPath('/automatic-car-rental-marrakech', route.lang))}">Automatic car rental Marrakech</a></li>
            <li><a href="${escapeHtml(buildLocalizedPath('/fleet', route.lang))}">Our fleet</a></li>
            <li><a href="${escapeHtml(buildLocalizedPath('/contact', route.lang))}">Contact us</a></li>
            ${vehicleLinksHtml}
          </ul>
        </nav>
      </main>
    </noscript>`;

    html = html.replace('<div id="root"></div>', `<div id="root"></div>\n${noscriptBlock}`);
  }

  return { html, route, notFound };
}
