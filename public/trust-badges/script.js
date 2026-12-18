(function () {
  const badges = Array.from(document.querySelectorAll('.trust-badge'));
  if (badges.length === 0) return;

  // Must match the 12px outer bleed around the badge border-box in style.css.
  const BLEED_PX = 12;

  function syncBadgeGeometry(badge) {
    const svg = badge.querySelector('.badge-trace');
    if (!svg) return;

    const rects = svg.querySelectorAll('rect');
    if (rects.length === 0) return;

    const width = badge.offsetWidth;
    const height = badge.offsetHeight;
    if (width === 0 || height === 0) return;

    // Map 1 SVG unit to 1 CSS px so the rect sits squarely on the 1px CSS border.
    const rectX = BLEED_PX + 0.5;
    const rectY = BLEED_PX + 0.5;
    const rectWidth = Math.max(0, width - 1);
    const rectHeight = Math.max(0, height - 1);

    svg.setAttribute('viewBox', `0 0 ${width + BLEED_PX * 2} ${height + BLEED_PX * 2}`);

    // Match the pill's CSS radius, capped at half the height for clean rounded ends.
    const cssRadius = parseFloat(getComputedStyle(badge).borderTopLeftRadius) || 0;
    const rx = Math.min(cssRadius, rectHeight / 2);

    rects.forEach((rect) => {
      rect.setAttribute('x', String(rectX));
      rect.setAttribute('y', String(rectY));
      rect.setAttribute('width', String(rectWidth));
      rect.setAttribute('height', String(rectHeight));
      rect.setAttribute('rx', String(rx));
      rect.setAttribute('ry', String(rx));
    });
  }

  // Keep SVG rect geometry and rx synced when badges wrap or clamp() resizes text.
  if (typeof ResizeObserver === 'function') {
    const resizeObserver = new ResizeObserver((entries) => {
      entries.forEach((entry) => syncBadgeGeometry(entry.target));
    });
    badges.forEach((badge) => {
      syncBadgeGeometry(badge);
      resizeObserver.observe(badge);
    });
  } else {
    badges.forEach(syncBadgeGeometry);
  }

  // Respect prefers-reduced-motion: skip scroll-triggered trace animations completely.
  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReducedMotion) return;

  // Play once on scroll-into-view only on devices without hover capability.
  const supportsHover =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover)').matches;

  if (supportsHover || typeof IntersectionObserver !== 'function') return;

  let staggerStep = 0;

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;

        const badge = entry.target;
        observer.unobserve(badge);

        const delay = staggerStep * 250;
        staggerStep += 1;

        window.setTimeout(() => {
          badge.classList.add('is-live');
        }, delay);
      });
    },
    { threshold: 0.6 }
  );

  badges.forEach((badge) => observer.observe(badge));
})();
