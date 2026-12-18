import { useEffect } from 'react';
import type { Vehicle, WebsiteSettings } from '../../types/rental';
import {
  CANONICAL_ORIGIN,
  buildSeoMetadata,
  type FaqSchemaItem,
  type ParsedRoute,
} from '../../seo/seoConfig';

interface SeoHeadManagerProps {
  route: ParsedRoute;
  settings?: Partial<WebsiteSettings> | null;
  vehicles?: Vehicle[];
  vehicle?: Vehicle | null;
  faqs?: FaqSchemaItem[];
  notFound?: boolean;
}

function upsertMetaTag(attrName: 'name' | 'property', attrValue: string, content: string) {
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string) {
  let el = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function SeoHeadManager({
  route,
  settings,
  vehicles = [],
  vehicle = null,
  faqs,
  notFound = false,
}: SeoHeadManagerProps) {
  useEffect(() => {
    const hostname = window.location.hostname.toLowerCase();
    const origin =
      hostname === 'bnloc.com' || hostname === 'www.bnloc.com'
        ? CANONICAL_ORIGIN
        : window.location.origin;

    const meta = buildSeoMetadata({
      origin,
      route,
      settings,
      vehicles,
      vehicle,
      faqs,
      notFound,
    });

    document.documentElement.lang = route.lang;
    document.documentElement.dir = route.lang === 'ar' ? 'rtl' : 'ltr';
    document.title = meta.title;

    upsertMetaTag('name', 'description', meta.description);
    upsertMetaTag('name', 'robots', meta.robots);
    upsertCanonical(meta.canonicalUrl);

    // Replace hreflang links cleanly
    document.head
      .querySelectorAll('link[rel="alternate"][hreflang]')
      .forEach((node) => node.remove());
    for (const alt of meta.hreflangs) {
      const link = document.createElement('link');
      link.setAttribute('rel', 'alternate');
      link.setAttribute('hreflang', alt.hreflang);
      link.setAttribute('href', alt.href);
      document.head.appendChild(link);
    }

    // OpenGraph & Twitter Cards
    upsertMetaTag('property', 'og:type', meta.ogType);
    upsertMetaTag('property', 'og:title', meta.title);
    upsertMetaTag('property', 'og:description', meta.description);
    upsertMetaTag('property', 'og:url', meta.canonicalUrl);
    upsertMetaTag('property', 'og:image', meta.ogImage);
    upsertMetaTag('property', 'og:site_name', meta.siteName);
    upsertMetaTag('property', 'og:locale', meta.ogLocale);

    document.head
      .querySelectorAll('meta[property="og:locale:alternate"]')
      .forEach((node) => node.remove());
    for (const altLocale of meta.ogAlternateLocales) {
      const altMeta = document.createElement('meta');
      altMeta.setAttribute('property', 'og:locale:alternate');
      altMeta.setAttribute('content', altLocale);
      document.head.appendChild(altMeta);
    }

    upsertMetaTag('name', 'twitter:card', 'summary_large_image');
    upsertMetaTag('name', 'twitter:title', meta.title);
    upsertMetaTag('name', 'twitter:description', meta.description);
    upsertMetaTag('name', 'twitter:image', meta.ogImage);

    // Google Search Console verification tag (if configured via Vite env)
    const gscToken = (import.meta.env.VITE_GOOGLE_SITE_VERIFICATION as string | undefined)?.trim();
    if (gscToken) {
      upsertMetaTag('name', 'google-site-verification', gscToken);
    }

    // Structured Data JSON-LD
    let ldScript = document.getElementById('bnloc-jsonld') as HTMLScriptElement | null;
    if (meta.schemas.length > 0) {
      if (!ldScript) {
        ldScript = document.createElement('script');
        ldScript.id = 'bnloc-jsonld';
        ldScript.type = 'application/ld+json';
        document.head.appendChild(ldScript);
      }
      ldScript.textContent = JSON.stringify(
        meta.schemas.length === 1 ? meta.schemas[0] : meta.schemas
      );
    } else if (ldScript) {
      ldScript.remove();
    }

    // Optional Google Analytics 4 SPA page_view tracking (only when valid ID is set)
    const ga4Id = (import.meta.env.VITE_GA4_MEASUREMENT_ID as string | undefined)?.trim();
    if (
      ga4Id &&
      /^G-[A-Z0-9]+$/i.test(ga4Id) &&
      route.kind !== 'admin' &&
      route.kind !== 'login'
    ) {
      const w = window as unknown as {
        dataLayer?: unknown[];
        gtag?: (...args: unknown[]) => void;
      };
      if (!document.getElementById('bnloc-ga4-src')) {
        const s = document.createElement('script');
        s.id = 'bnloc-ga4-src';
        s.async = true;
        s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}`;
        document.head.appendChild(s);
        w.dataLayer = w.dataLayer || [];
        w.gtag = function gtag(...args: unknown[]) {
          w.dataLayer!.push(args);
        };
        w.gtag('js', new Date());
      }
      if (typeof w.gtag === 'function') {
        w.gtag('config', ga4Id, { page_path: route.canonicalPath });
      }
    }
  }, [route, settings, vehicles, vehicle]);

  return null;
}
