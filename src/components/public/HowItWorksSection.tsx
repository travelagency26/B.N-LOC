import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import {
  MotionConfig,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import { ArrowRight } from 'lucide-react';
import type { Language } from '../../types/rental';

export interface HowItWorksStepItem {
  num: string;
  title: string;
  desc: string;
}

interface HowItWorksSectionProps {
  title: string;
  titleNode?: ReactNode;
  subtitle: string;
  steps: HowItWorksStepItem[];
  startBookingLabel: string;
  lang: Language;
  onStartBooking: () => void;
  topSlot?: ReactNode;
  headingAs?: 'h1' | 'h2';
  triggerOnMount?: boolean;
  sectionClassName?: string;
}

function CalendarStepIcon({
  active,
  hovered,
  reducedMotion,
}: {
  active: boolean;
  hovered: boolean;
  reducedMotion: boolean;
}) {
  const dateCells = [
    { x: 11, y: 18, selected: false },
    { x: 17.5, y: 18, selected: false },
    { x: 24, y: 18, selected: true },
    { x: 11, y: 23.5, selected: true },
    { x: 17.5, y: 23.5, selected: true },
    { x: 24, y: 23.5, selected: false },
  ];

  return (
    <div className="relative w-full h-full flex items-center justify-center">
      {/* Subtle golden highlight sweep */}
      {!reducedMotion && (
        <motion.div
          aria-hidden="true"
          initial={{ x: '-130%', opacity: 0 }}
          animate={
            hovered
              ? { x: ['-130%', '140%'], opacity: [0, 0.85, 0] }
              : active
                ? { x: ['-130%', '140%'], opacity: [0, 0.75, 0] }
                : { x: '-130%', opacity: 0 }
          }
          transition={{
            duration: 0.95,
            delay: hovered ? 0 : 0.9,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="absolute inset-y-0 w-10 pointer-events-none bg-gradient-to-r from-transparent via-[#E7CA6A]/35 to-transparent -skew-x-12"
        />
      )}

      <motion.svg
        viewBox="0 0 40 36"
        fill="none"
        className="w-9 h-9 relative z-10"
        initial={reducedMotion ? false : { scale: 0.74, opacity: 0 }}
        animate={active || reducedMotion ? { scale: 1, opacity: 1 } : { scale: 0.74, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 150, damping: 18, delay: 0.34 }}
      >
        {/* Calendar body */}
        <rect
          x="6.5"
          y="7"
          width="27"
          height="24"
          rx="4.5"
          stroke="#E2BF55"
          strokeWidth="1.65"
          fill="rgba(217, 180, 74, 0.06)"
        />
        {/* Header bar line */}
        <line
          x1="7"
          y1="13.5"
          x2="33"
          y2="13.5"
          stroke="rgba(255, 255, 255, 0.25)"
          strokeWidth="1.35"
        />
        {/* Top ring pins */}
        <line
          x1="14"
          y1="4.2"
          x2="14"
          y2="9"
          stroke="#F8FAFC"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <line
          x1="26"
          y1="4.2"
          x2="26"
          y2="9"
          stroke="#F8FAFC"
          strokeWidth="1.75"
          strokeLinecap="round"
        />

        {/* Sequentially appearing date squares */}
        {dateCells.map((cell, i) => (
          <motion.rect
            key={`${cell.x}-${cell.y}`}
            x={cell.x}
            y={cell.y}
            width="4.5"
            height="3.8"
            rx="1"
            fill={cell.selected ? '#D9B44A' : 'rgba(226, 232, 240, 0.42)'}
            initial={reducedMotion ? false : { scale: 0.35, opacity: 0 }}
            animate={
              active || reducedMotion ? { scale: 1, opacity: 1 } : { scale: 0.35, opacity: 0 }
            }
            transition={{
              duration: 0.28,
              delay: reducedMotion ? 0 : 0.5 + i * 0.055,
              ease: [0.16, 1, 0.3, 1],
            }}
            style={{ transformOrigin: `${cell.x + 2.25}px ${cell.y + 1.9}px` }}
          />
        ))}
      </motion.svg>
    </div>
  );
}

function VehicleStepIcon({
  active,
  hovered,
  isRtl,
  reducedMotion,
}: {
  active: boolean;
  hovered: boolean;
  isRtl: boolean;
  reducedMotion: boolean;
}) {
  const slideOffset = isRtl ? 20 : -20;
  const wheelSpin = isRtl ? -360 : 360;

  return (
    <div className="relative w-full h-full flex items-center justify-center">
      {/* Brief golden light reflection across the icon */}
      {!reducedMotion && (
        <motion.div
          aria-hidden="true"
          initial={{ x: '-130%', opacity: 0 }}
          animate={
            hovered
              ? { x: ['-130%', '140%'], opacity: [0, 0.85, 0] }
              : active
                ? { x: ['-130%', '140%'], opacity: [0, 0.78, 0] }
                : { x: '-130%', opacity: 0 }
          }
          transition={{
            duration: 0.95,
            delay: hovered ? 0 : 1.08,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="absolute inset-y-0 w-10 pointer-events-none bg-gradient-to-r from-transparent via-[#E7CA6A]/35 to-transparent -skew-x-12"
        />
      )}

      <motion.svg
        viewBox="0 0 48 32"
        fill="none"
        className={`w-11 h-8 relative z-10 ${isRtl ? '-scale-x-100' : ''}`}
        initial={reducedMotion ? false : { x: slideOffset, opacity: 0 }}
        animate={
          active || reducedMotion ? { x: 0, opacity: 1 } : { x: slideOffset, opacity: 0 }
        }
        transition={{
          duration: 0.72,
          delay: reducedMotion ? 0 : 0.56,
          ease: [0.16, 1, 0.3, 1],
        }}
      >
        {/* Subtle ground shadow line */}
        <line
          x1="7"
          y1="27.2"
          x2="41"
          y2="27.2"
          stroke="rgba(217, 180, 74, 0.25)"
          strokeWidth="1.2"
          strokeLinecap="round"
        />

        {/* Sleek luxury vehicle silhouette */}
        <path
          d="M7.5 21.5H5.8C4.8 21.5 4.2 20.8 4.2 19.8V16.8C4.2 15.6 5 14.7 6.2 14.4L10.8 13.3L15.8 8.3C16.7 7.4 17.9 6.9 19.2 6.9H29.4C31 6.9 32.5 7.6 33.6 8.8L37.4 13L41.8 14.1C43.1 14.4 44 15.6 44 16.9V19.8C44 20.8 43.3 21.5 42.3 21.5H39.8"
          stroke="#E2BF55"
          strokeWidth="1.65"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="rgba(217, 180, 74, 0.06)"
        />
        {/* Chassis lower sill */}
        <line
          x1="18.2"
          y1="21.5"
          x2="30.2"
          y2="21.5"
          stroke="#E2BF55"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
        {/* Cabin glass line */}
        <path
          d="M15.4 13.2L18.4 9.7H29.2L32.6 13.2H15.4Z"
          stroke="rgba(248, 250, 252, 0.68)"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        {/* Headlight accent */}
        <line
          x1="39.8"
          y1="16.5"
          x2="42.4"
          y2="16.8"
          stroke="#FDE68A"
          strokeWidth="1.5"
          strokeLinecap="round"
        />

        {/* Front Wheel with rotation */}
        <motion.g
          initial={reducedMotion ? false : { rotate: 0 }}
          animate={active && !reducedMotion ? { rotate: wheelSpin } : { rotate: 0 }}
          transition={{
            duration: 0.72,
            delay: 0.56,
            ease: [0.16, 1, 0.3, 1],
          }}
          style={{ transformOrigin: '35px 22px' }}
        >
          <circle cx="35" cy="22" r="4.3" stroke="#F8FAFC" strokeWidth="1.6" fill="#0B0C0F" />
          <circle cx="35" cy="22" r="1.4" fill="#D9B44A" />
          <line x1="35" y1="18.2" x2="35" y2="25.8" stroke="rgba(217, 180, 74, 0.6)" strokeWidth="0.9" />
          <line x1="31.2" y1="22" x2="38.8" y2="22" stroke="rgba(217, 180, 74, 0.6)" strokeWidth="0.9" />
        </motion.g>

        {/* Rear Wheel with rotation */}
        <motion.g
          initial={reducedMotion ? false : { rotate: 0 }}
          animate={active && !reducedMotion ? { rotate: wheelSpin } : { rotate: 0 }}
          transition={{
            duration: 0.72,
            delay: 0.56,
            ease: [0.16, 1, 0.3, 1],
          }}
          style={{ transformOrigin: '13.2px 22px' }}
        >
          <circle cx="13.2" cy="22" r="4.3" stroke="#F8FAFC" strokeWidth="1.6" fill="#0B0C0F" />
          <circle cx="13.2" cy="22" r="1.4" fill="#D9B44A" />
          <line x1="13.2" y1="18.2" x2="13.2" y2="25.8" stroke="rgba(217, 180, 74, 0.6)" strokeWidth="0.9" />
          <line x1="9.4" y1="22" x2="17" y2="22" stroke="rgba(217, 180, 74, 0.6)" strokeWidth="0.9" />
        </motion.g>
      </motion.svg>
    </div>
  );
}

function ConfirmationStepIcon({
  active,
  hovered,
  reducedMotion,
}: {
  active: boolean;
  hovered: boolean;
  reducedMotion: boolean;
}) {
  return (
    <div className="relative w-full h-full flex items-center justify-center">
      {/* Subtle green success glow on completion (pure opacity + scale, no animated blur) */}
      <motion.div
        aria-hidden="true"
        initial={reducedMotion ? false : { opacity: 0, scale: 0.78 }}
        animate={
          active || reducedMotion
            ? { opacity: hovered ? 0.95 : 0.72, scale: hovered ? 1.06 : 1 }
            : { opacity: 0, scale: 0.78 }
        }
        transition={{
          duration: 0.55,
          delay: hovered ? 0 : reducedMotion ? 0 : 1.38,
          ease: [0.16, 1, 0.3, 1],
        }}
        className="absolute inset-0 rounded-full pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(16, 185, 129, 0.3) 0%, rgba(4, 108, 78, 0.14) 55%, transparent 78%)',
        }}
      />

      <motion.svg
        viewBox="0 0 40 40"
        fill="none"
        className="w-9 h-9 relative z-10"
        initial={reducedMotion ? false : { scale: 1 }}
        animate={
          active && !reducedMotion
            ? { scale: [1, 1.1, 1] }
            : { scale: 1 }
        }
        transition={{
          duration: 0.48,
          delay: 1.4,
          ease: [0.22, 1, 0.36, 1],
        }}
      >
        {/* Outer seal circle drawn progressively */}
        <motion.circle
          cx="20"
          cy="20"
          r="13.5"
          stroke="rgba(52, 211, 153, 0.78)"
          strokeWidth="1.65"
          fill="rgba(16, 185, 129, 0.08)"
          initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
          animate={
            active || reducedMotion
              ? { pathLength: 1, opacity: 1 }
              : { pathLength: 0, opacity: 0 }
          }
          transition={{
            pathLength: { duration: 0.5, delay: reducedMotion ? 0 : 0.88, ease: [0.22, 1, 0.36, 1] },
            opacity: { duration: 0.2, delay: reducedMotion ? 0 : 0.88 },
          }}
        />

        {/* Inner subtle gold ring accent */}
        <circle
          cx="20"
          cy="20"
          r="10.4"
          stroke="rgba(217, 180, 74, 0.28)"
          strokeWidth="0.9"
          strokeDasharray="2 2.5"
        />

        {/* SVG stroke checkmark */}
        <motion.path
          d="M13.8 20.3L18.1 24.6L26.6 15.8"
          stroke="#6EE7B7"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
          animate={
            active || reducedMotion
              ? { pathLength: 1, opacity: 1 }
              : { pathLength: 0, opacity: 0 }
          }
          transition={{
            pathLength: { duration: 0.42, delay: reducedMotion ? 0 : 1.1, ease: [0.22, 1, 0.36, 1] },
            opacity: { duration: 0.15, delay: reducedMotion ? 0 : 1.1 },
          }}
        />
      </motion.svg>
    </div>
  );
}

function HowStepCard({
  step,
  index,
  active,
  isDesktopInteractive,
  isRtl,
  reducedMotion,
}: {
  step: HowItWorksStepItem;
  index: number;
  active: boolean;
  isDesktopInteractive: boolean;
  isRtl: boolean;
  reducedMotion: boolean;
}) {
  const [hovered, setHovered] = useState(false);

  // Smooth spring-damped 3D tilt (zero React state updates on mousemove)
  const normX = useMotionValue(0);
  const normY = useMotionValue(0);
  const rotateYRaw = useTransform(normX, [-0.5, 0.5], [-4.5, 4.5]);
  const rotateXRaw = useTransform(normY, [-0.5, 0.5], [4.5, -4.5]);
  const rotateX = useSpring(rotateXRaw, { stiffness: 210, damping: 24, mass: 0.6 });
  const rotateY = useSpring(rotateYRaw, { stiffness: 210, damping: 24, mass: 0.6 });

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!isDesktopInteractive || reducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    normX.set((e.clientX - rect.left) / rect.width - 0.5);
    normY.set((e.clientY - rect.top) / rect.height - 0.5);
  };

  const handleMouseLeave = () => {
    setHovered(false);
    normX.set(0);
    normY.set(0);
  };

  const stepDisplayNum = step.num.length === 1 ? `0${step.num}` : step.num;
  const cardDelay = reducedMotion ? 0 : 0.25 + index * 0.28;
  const styleVars = {
    '--bn-how-delay': `${-(index * 1.8)}s`,
    '--bn-how-edge-delay': `${-(index * 2.4)}s`,
  } as CSSProperties;

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 24 }}
      animate={active || reducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 24 }}
      transition={{
        type: 'spring',
        stiffness: 115,
        damping: 20,
        mass: 0.9,
        delay: cardDelay,
      }}
      className="relative flex flex-col items-center h-full"
    >
      {/* Timeline Step Orb synchronized with the horizontal line */}
      <motion.div
        initial={reducedMotion ? false : { scale: 0.7, opacity: 0 }}
        animate={active || reducedMotion ? { scale: 1, opacity: 1 } : { scale: 0.7, opacity: 0 }}
        transition={{
          type: 'spring',
          stiffness: 165,
          damping: 18,
          delay: cardDelay + 0.04,
        }}
        className="bn-how-step-orb relative z-20 w-12 h-12 rounded-full font-extrabold text-sm tracking-wider flex items-center justify-center tabular-nums mb-4"
      >
        {stepDisplayNum}
      </motion.div>

      {/* Subtle vertical mobile connector between steps */}
      {index < 2 && (
        <div
          aria-hidden="true"
          className="md:hidden absolute -bottom-5 left-1/2 -translate-x-1/2 w-[1.5px] h-5 bg-gradient-to-b from-[#D9B44A]/50 to-transparent pointer-events-none"
        />
      )}

      {/* Subtle desktop floating container */}
      <div className="bn-how-float w-full flex-1" style={styleVars}>
        <div style={isDesktopInteractive && !reducedMotion ? { perspective: 950 } : undefined} className="h-full">
          <motion.div
            onMouseMove={handleMouseMove}
            onMouseEnter={() => isDesktopInteractive && setHovered(true)}
            onMouseLeave={handleMouseLeave}
            style={
              isDesktopInteractive && !reducedMotion
                ? { rotateX, rotateY, transformStyle: 'preserve-3d' }
                : undefined
            }
            className="bn-how-card rounded-2xl p-5 sm:p-6 flex flex-col items-center text-center"
          >
            <div aria-hidden="true" className="bn-how-edge-glow" />
            <div aria-hidden="true" className="bn-how-sheen" />

            {/* Dedicated Animated Icon Stage */}
            <div className="bn-how-icon-stage relative z-10 w-16 h-16 rounded-2xl flex items-center justify-center mb-4">
              {index === 0 && (
                <CalendarStepIcon
                  active={active}
                  hovered={hovered}
                  reducedMotion={Boolean(reducedMotion)}
                />
              )}
              {index === 1 && (
                <VehicleStepIcon
                  active={active}
                  hovered={hovered}
                  isRtl={isRtl}
                  reducedMotion={Boolean(reducedMotion)}
                />
              )}
              {index >= 2 && (
                <ConfirmationStepIcon
                  active={active}
                  hovered={hovered}
                  reducedMotion={Boolean(reducedMotion)}
                />
              )}
            </div>

            <h3 className="relative z-10 font-bold text-base sm:text-lg text-white leading-snug">
              {step.title}
            </h3>
            <p className="relative z-10 text-[13px] sm:text-sm text-slate-300 leading-relaxed mt-2 max-w-xs">
              {step.desc}
            </p>
          </motion.div>
        </div>
      </div>
    </motion.div>
  );
}

export function HowItWorksSection({
  title,
  titleNode,
  subtitle,
  steps,
  startBookingLabel,
  lang,
  onStartBooking,
  topSlot,
  headingAs = 'h2',
  triggerOnMount = false,
  sectionClassName = 'py-14 sm:py-16',
}: HowItWorksSectionProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const isInView = useInView(sectionRef, { once: true, amount: 0.15 });
  const prefersReducedMotion = Boolean(useReducedMotion());
  const isRtl = lang === 'ar';

  const [isDesktopInteractive, setIsDesktopInteractive] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 768px) and (hover: hover) and (pointer: fine)');
    const update = () => setIsDesktopInteractive(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const active = triggerOnMount || isInView || prefersReducedMotion;
  const HeadingTag = headingAs === 'h1' ? 'h1' : 'h2';
  const headingSizeClass = headingAs === 'h1' ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl';

  return (
    <MotionConfig reducedMotion="user">
      <section ref={sectionRef} className={`bn-how-section text-white ${sectionClassName}`}>
        {/* Static atmospheric radial accents behind smoky cards */}
        <div aria-hidden="true" className="bn-how-ambient-orb bn-how-ambient-orb--gold" />
        <div aria-hidden="true" className="bn-how-ambient-orb bn-how-ambient-orb--emerald" />

        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          {topSlot}

          {/* 1. Section Entrance (Title + Subtitle with staggered spring) */}
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 22 }}
            animate={active ? { opacity: 1, y: 0 } : { opacity: 0, y: 22 }}
            transition={{ type: 'spring', stiffness: 120, damping: 20, mass: 0.9 }}
            className="max-w-2xl mx-auto"
          >
            <div className="flex items-center justify-center gap-3 mb-3" aria-hidden="true">
              <span className="h-[1.5px] w-12 bg-gradient-to-r from-transparent to-[#D9B44A]" />
              <span className="w-2 h-2 rotate-45 bg-[#D9B44A]" />
              <span className="h-[1.5px] w-12 bg-gradient-to-l from-transparent to-[#D9B44A]" />
            </div>
            <HeadingTag className={`${headingSizeClass} font-extrabold tracking-tight text-white`}>
              {titleNode ?? title}
            </HeadingTag>
          </motion.div>

          <motion.p
            initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
            animate={active ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
            transition={{
              type: 'spring',
              stiffness: 120,
              damping: 20,
              mass: 0.9,
              delay: prefersReducedMotion ? 0 : 0.14,
            }}
            className="text-sm sm:text-base text-slate-300 mt-2.5 max-w-xl mx-auto"
          >
            {subtitle}
          </motion.p>

          {/* 2. Connecting Timeline + 3-Step Cards */}
          <div className="relative grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-7 mt-10 sm:mt-12">
            {/* Desktop Horizontal Golden Connecting Timeline */}
            <div
              aria-hidden="true"
              className="hidden md:block absolute top-6 left-[16.67%] right-[16.67%] h-[2px] z-10 pointer-events-none"
            >
              {/* Subtle base track */}
              <div className="absolute inset-0 rounded-full bg-white/10" />

              {/* Progressive golden draw from Step 1 -> Step 3 (RTL-aware) */}
              <motion.div
                initial={prefersReducedMotion ? false : { scaleX: 0 }}
                animate={active ? { scaleX: 1 } : { scaleX: 0 }}
                transition={{
                  duration: 1.1,
                  delay: prefersReducedMotion ? 0 : 0.28,
                  ease: [0.22, 1, 0.36, 1],
                }}
                style={{ transformOrigin: isRtl ? 'right center' : 'left center' }}
                className="absolute inset-0 rounded-full bg-gradient-to-r from-[#D9B44A]/85 via-[#FDE68A]/90 to-[#34D399]/80"
              />

              {/* Subtle glowing particles travelling along the line on desktop */}
              {isDesktopInteractive && !prefersReducedMotion && active && (
                <>
                  <motion.div
                    initial={{ x: '0%', opacity: 0 }}
                    animate={{
                      x: isRtl ? ['0%', '-100%'] : ['0%', '100%'],
                      opacity: [0, 1, 1, 0],
                    }}
                    transition={{
                      duration: 3.2,
                      delay: 1.45,
                      repeat: Infinity,
                      repeatDelay: 1.4,
                      ease: 'easeInOut',
                    }}
                    className="absolute inset-0 flex items-center"
                    style={{ justifyContent: isRtl ? 'flex-end' : 'flex-start' }}
                  >
                    <span
                      className="block w-2 h-2 rounded-full bg-[#FEF08A]"
                      style={{ boxShadow: '0 0 10px 2px rgba(217, 180, 74, 0.85)' }}
                    />
                  </motion.div>

                  <motion.div
                    initial={{ x: '0%', opacity: 0 }}
                    animate={{
                      x: isRtl ? ['0%', '-100%'] : ['0%', '100%'],
                      opacity: [0, 0.9, 0.9, 0],
                    }}
                    transition={{
                      duration: 3.2,
                      delay: 3.7,
                      repeat: Infinity,
                      repeatDelay: 1.4,
                      ease: 'easeInOut',
                    }}
                    className="absolute inset-0 flex items-center"
                    style={{ justifyContent: isRtl ? 'flex-end' : 'flex-start' }}
                  >
                    <span
                      className="block w-1.5 h-1.5 rounded-full bg-[#6EE7B7]"
                      style={{ boxShadow: '0 0 8px 2px rgba(16, 185, 129, 0.7)' }}
                    />
                  </motion.div>
                </>
              )}
            </div>

            {steps.map((step, idx) => (
              <HowStepCard
                key={step.num}
                step={step}
                index={idx}
                active={active}
                isDesktopInteractive={isDesktopInteractive}
                isRtl={isRtl}
                reducedMotion={prefersReducedMotion}
              />
            ))}
          </div>

          {/* CTA Button */}
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
            animate={active ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }}
            transition={{
              type: 'spring',
              stiffness: 120,
              damping: 20,
              delay: prefersReducedMotion ? 0 : 1.08,
            }}
            className="mt-10 flex justify-center"
          >
            <motion.button
              type="button"
              onClick={onStartBooking}
              whileHover={prefersReducedMotion ? undefined : { y: -2, scale: 1.015 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.985, y: 0 }}
              transition={{ type: 'spring', stiffness: 360, damping: 26 }}
              className="bn-how-cta group relative min-h-[52px] inline-flex items-center justify-center gap-3.5 px-7 py-3 rounded-2xl text-white text-sm sm:text-[15px] font-bold tracking-[0.01em] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#D9B44A] focus-visible:outline-offset-4"
            >
              {/* Subtle top sheen & animated champagne-gold light sweep */}
              <span aria-hidden="true" className="bn-how-cta-sweep" />

              <span className="relative z-10">{startBookingLabel}</span>

              <span
                aria-hidden="true"
                className="bn-how-cta-arrow-badge relative z-10 w-7 h-7 rounded-lg flex items-center justify-center overflow-hidden"
              >
                <ArrowRight className="bn-how-cta-arrow w-4 h-4 rtl:rotate-180" />
              </span>
            </motion.button>
          </motion.div>
        </div>
      </section>
    </MotionConfig>
  );
}
