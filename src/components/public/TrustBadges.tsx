import { useEffect, useRef } from 'react';
import { computeBadgeTraceGeometry } from '../../lib/trustBadgeGeometry';

interface TrustBadgesProps {
  items: string[];
}

const BLEED_PX = 12;

export function TrustBadges({ items }: TrustBadgesProps) {
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const listEl = listRef.current;
    if (!listEl) return;

    const badges = Array.from(listEl.querySelectorAll<HTMLLIElement>('.hero-trust-badge'));
    if (badges.length === 0) return;

    const syncBadgeGeometry = (badge: HTMLLIElement) => {
      const svg = badge.querySelector<SVGSVGElement>('.badge-trace');
      if (!svg) return;

      const rects = svg.querySelectorAll<SVGRectElement>('rect');
      if (rects.length === 0) return;

      const cssRadius = parseFloat(getComputedStyle(badge).borderTopLeftRadius) || 0;
      const geom = computeBadgeTraceGeometry(
        badge.offsetWidth,
        badge.offsetHeight,
        cssRadius,
        BLEED_PX
      );
      if (!geom) return;

      svg.setAttribute('viewBox', geom.viewBox);
      rects.forEach((rect) => {
        rect.setAttribute('x', String(geom.x));
        rect.setAttribute('y', String(geom.y));
        rect.setAttribute('width', String(geom.width));
        rect.setAttribute('height', String(geom.height));
        rect.setAttribute('rx', String(geom.rx));
        rect.setAttribute('ry', String(geom.ry));
      });
    };

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver((entries) => {
        entries.forEach((entry) => syncBadgeGeometry(entry.target as HTMLLIElement));
      });
      badges.forEach((badge) => {
        syncBadgeGeometry(badge);
        resizeObserver!.observe(badge);
      });
    } else {
      badges.forEach(syncBadgeGeometry);
    }

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const supportsHover =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover)').matches;

    let intersectionObserver: IntersectionObserver | null = null;
    const timers: number[] = [];

    if (!prefersReducedMotion && !supportsHover && typeof IntersectionObserver === 'function') {
      let staggerStep = 0;

      intersectionObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            const badge = entry.target as HTMLLIElement;
            intersectionObserver?.unobserve(badge);

            const delay = staggerStep * 250;
            staggerStep += 1;

            const timerId = window.setTimeout(() => {
              badge.classList.add('is-live');
            }, delay);
            timers.push(timerId);
          });
        },
        { threshold: 0.6 }
      );

      badges.forEach((badge) => intersectionObserver!.observe(badge));
    }

    return () => {
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [items]);

  return (
    <ul
      ref={listRef}
      data-testid="hero-trust-badges"
      className="hero-trust-badges relative z-20 mt-6"
    >
      {items.map((item, idx) => (
        <li key={`${idx}-${item}`} className="hero-trust-badge">
          <svg
            className="hero-trust-badge__icon"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M3.2 8.4L6.4 11.6L12.8 4.8"
              stroke="#f5d27a"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>{item}</span>
          <svg className="badge-trace" aria-hidden="true">
            <rect className="badge-trace__glow" pathLength={100} strokeLinecap="round" />
            <rect className="badge-trace__line" pathLength={100} strokeLinecap="round" />
          </svg>
        </li>
      ))}
    </ul>
  );
}
