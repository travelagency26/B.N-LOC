import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
} from 'react';

export interface GoldGalaxyLogoProps {
  /** Logo image URL (placeholder prop for any navbar logo image) */
  logoSrc: string;
  alt?: string;
  href?: string;
  ariaLabel?: string;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  className?: string;
  imgClassName?: string;
  width?: number;
  height?: number;
}

interface BurstStar {
  kind: 'burst';
  angle: number;
  maxDist: number;
  size: number;
  rotation: number;
  spin: number;
  delay: number;
  life: number;
  color: string;
}

interface GalaxyParticle {
  kind: 'galaxy';
  startAngle: number;
  angularSpeed: number;
  radiusStart: number;
  radiusEnd: number;
  squashY: number;
  size: number;
  delay: number;
  life: number;
  color: string;
  alphaMax: number;
}

interface TwinkleStar {
  kind: 'twinkle';
  xOffset: number;
  yOffset: number;
  size: number;
  freq: number;
  phase: number;
  delay: number;
  life: number;
  color: string;
}

type Particle = BurstStar | GalaxyParticle | TwinkleStar;

const GOLD_PALETTE = ['#FFD700', '#F4C430', '#E5A93B', '#B8860B', '#FFF2B2'] as const;
const TOTAL_DURATION_MS = 1750;

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  rotation: number,
  color: string,
  alpha: number
) {
  if (alpha <= 0.01 || outerR <= 0.2) return;
  const innerR = outerR * 0.34;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / 4;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.shadowColor = '#FFD700';
  ctx.shadowBlur = outerR * 1.8;
  ctx.fill();
  ctx.restore();
}

function createParticles(): Particle[] {
  const list: Particle[] = [];

  // 1. Outward radiating gold star burst
  for (let i = 0; i < 18; i++) {
    const baseAngle = (i / 18) * Math.PI * 2;
    list.push({
      kind: 'burst',
      angle: baseAngle + (Math.random() - 0.5) * 0.34,
      maxDist: 34 + Math.random() * 44,
      size: 2.2 + Math.random() * 3.1,
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 3.2,
      delay: Math.random() * 110,
      life: 780 + Math.random() * 520,
      color: GOLD_PALETTE[i % GOLD_PALETTE.length],
    });
  }

  // 2. Swirling gold & amber galaxy spiral particles
  for (let i = 0; i < 24; i++) {
    const arm = i % 2;
    list.push({
      kind: 'galaxy',
      startAngle: arm * Math.PI + (i / 24) * Math.PI * 2 + (Math.random() - 0.5) * 0.4,
      angularSpeed: 2.3 + Math.random() * 1.4,
      radiusStart: 18 + Math.random() * 16,
      radiusEnd: 48 + Math.random() * 32,
      squashY: 0.52 + Math.random() * 0.14,
      size: 1.1 + Math.random() * 1.7,
      delay: 70 + Math.random() * 240,
      life: 1150 + Math.random() * 420,
      color: i % 3 === 0 ? '#FFD700' : i % 3 === 1 ? '#E09F3E' : '#B8860B',
      alphaMax: 0.42 + Math.random() * 0.35,
    });
  }

  // 3. Random twinkling sparkle flares around the emblem
  for (let i = 0; i < 10; i++) {
    const angle = Math.random() * Math.PI * 2;
    const rx = 24 + Math.random() * 48;
    const ry = 14 + Math.random() * 24;
    list.push({
      kind: 'twinkle',
      xOffset: Math.cos(angle) * rx,
      yOffset: Math.sin(angle) * ry,
      size: 2.4 + Math.random() * 2.8,
      freq: 0.011 + Math.random() * 0.008,
      phase: Math.random() * Math.PI * 2,
      delay: 140 + Math.random() * 480,
      life: 900 + Math.random() * 450,
      color: i % 2 === 0 ? '#FFF6CC' : '#FFD700',
    });
  }

  return list;
}

export function GoldGalaxyLogo({
  logoSrc,
  alt = 'BN.LOC – Location de Voitures',
  href,
  ariaLabel,
  onClick,
  className = '',
  imgClassName = 'h-8 sm:h-9 w-auto object-contain select-none',
  width = 120,
  height = 36,
}: GoldGalaxyLogoProps) {
  const [animRunId, setAnimRunId] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const endTimerRef = useRef<number | null>(null);

  const cleanupAnimation = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (endTimerRef.current !== null) {
      window.clearTimeout(endTimerRef.current);
      endTimerRef.current = null;
    }
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, []);

  useEffect(() => cleanupAnimation, [cleanupAnimation]);

  const runParticles = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(rect.width || 220, 180);
    const cssH = Math.max(rect.height || 130, 110);

    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = cssW / 2;
    const cy = cssH / 2;
    const particles = createParticles();
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      ctx.clearRect(0, 0, cssW, cssH);

      let hasAlive = false;

      for (const p of particles) {
        const localTime = elapsed - p.delay;
        if (localTime < 0) {
          hasAlive = true;
          continue;
        }
        const t = localTime / p.life;
        if (t >= 1) continue;
        hasAlive = true;

        if (p.kind === 'burst') {
          const eased = easeOutCubic(t);
          const dist = eased * p.maxDist;
          const x = cx + Math.cos(p.angle) * dist;
          const y = cy + Math.sin(p.angle) * dist * 0.72;
          const alpha = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
          const scale = 0.75 + 0.45 * (1 - t);
          drawFourPointStar(
            ctx,
            x,
            y,
            p.size * scale,
            p.rotation + p.spin * t,
            p.color,
            Math.max(0, alpha)
          );
        } else if (p.kind === 'galaxy') {
          const eased = easeOutCubic(t);
          const angle = p.startAngle + p.angularSpeed * t;
          const r = p.radiusStart + (p.radiusEnd - p.radiusStart) * eased;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r * p.squashY;
          const alpha =
            t < 0.25
              ? (t / 0.25) * p.alphaMax
              : (1 - (t - 0.25) / 0.75) * p.alphaMax;

          ctx.save();
          ctx.globalAlpha = Math.max(0, alpha);
          ctx.fillStyle = p.color;
          ctx.shadowColor = '#FFD700';
          ctx.shadowBlur = 5;
          ctx.beginPath();
          ctx.arc(x, y, p.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          const flicker = 0.35 + 0.65 * Math.abs(Math.sin(localTime * p.freq + p.phase));
          const envelope = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
          const alpha = Math.max(0, flicker * envelope);
          drawFourPointStar(
            ctx,
            cx + p.xOffset,
            cy + p.yOffset,
            p.size * (0.65 + 0.45 * flicker),
            Math.PI / 4,
            p.color,
            alpha
          );
        }
      }

      if (hasAlive && elapsed < TOTAL_DURATION_MS) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        ctx.clearRect(0, 0, cssW, cssH);
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(step);
  }, []);

  const triggerAnimation = useCallback(() => {
    cleanupAnimation();
    setIsAnimating(false);

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    requestAnimationFrame(() => {
      setAnimRunId((n) => n + 1);
      setIsAnimating(true);

      if (!prefersReducedMotion) {
        runParticles();
      }

      endTimerRef.current = window.setTimeout(() => {
        cleanupAnimation();
        setIsAnimating(false);
      }, TOTAL_DURATION_MS);
    });
  }, [cleanupAnimation, runParticles]);

  const handleClick = (event: MouseEvent<HTMLElement>) => {
    triggerAnimation();
    // Never block navigation: invoke caller navigation/link immediately
    onClick?.(event);
  };

  const innerContent = (
    <span className="bn-galaxy-logo-stage">
      {/* Soft radial galaxy glow behind the logo */}
      <span
        key={`glow-${animRunId}`}
        aria-hidden="true"
        className={`bn-galaxy-glow ${isAnimating ? 'bn-galaxy-glow--active' : ''}`}
      />

      {/* Lightweight GPU canvas overlay for star burst, spiral galaxy & twinkles */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="bn-galaxy-canvas"
      />

      {/* Emblem box with scale pulse & diagonal gold shimmer sweep */}
      <span
        key={`frame-${animRunId}`}
        className={`bn-galaxy-frame bg-black rounded-lg px-2 py-1 border border-[#D9B44A]/30 ${
          isAnimating ? 'bn-galaxy-frame--active' : ''
        }`}
      >
        <img
          id="navbar-logo-img"
          src={logoSrc}
          alt={alt}
          loading="eager"
          decoding="async"
          width={width}
          height={height}
          className={imgClassName}
        />
        <span
          aria-hidden="true"
          className={`bn-galaxy-shimmer ${isAnimating ? 'bn-galaxy-shimmer--active' : ''}`}
        />
      </span>
    </span>
  );

  const sharedClasses =
    `relative inline-flex items-center gap-2 shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9B44A]/60 rounded-xl select-none ${className}`.trim();

  if (href) {
    return (
      <a
        href={href}
        onClick={handleClick}
        aria-label={ariaLabel || alt}
        className={sharedClasses}
      >
        {innerContent}
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={ariaLabel || alt}
      className={sharedClasses}
    >
      {innerContent}
    </button>
  );
}
