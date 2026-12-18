export interface BadgeTraceGeometry {
  viewBox: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rx: number;
  ry: number;
}

/**
 * Computes SVG overlay geometry so the border trace aligns with the pill's
 * 1px CSS border and caps corner radius at half the badge height.
 */
export function computeBadgeTraceGeometry(
  badgeWidth: number,
  badgeHeight: number,
  cssBorderRadiusPx: number,
  bleedPx = 12
): BadgeTraceGeometry | null {
  if (badgeWidth <= 0 || badgeHeight <= 0) return null;

  const rectWidth = Math.max(0, badgeWidth - 1);
  const rectHeight = Math.max(0, badgeHeight - 1);
  const safeRadius = Number.isFinite(cssBorderRadiusPx) && cssBorderRadiusPx > 0 ? cssBorderRadiusPx : 0;
  const rx = Math.min(safeRadius, rectHeight / 2);

  return {
    viewBox: `0 0 ${badgeWidth + bleedPx * 2} ${badgeHeight + bleedPx * 2}`,
    x: bleedPx + 0.5,
    y: bleedPx + 0.5,
    width: rectWidth,
    height: rectHeight,
    rx,
    ry: rx,
  };
}
