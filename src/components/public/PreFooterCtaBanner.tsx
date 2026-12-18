import { MotionConfig, motion, useReducedMotion } from 'motion/react';
import { ArrowRight } from 'lucide-react';

interface PreFooterCtaBannerProps {
  titlePrefix: string;
  brandName?: string;
  subtitle?: string;
  bookLabel: string;
  fleetLabel: string;
  onStartBooking: () => void;
  onBrowseFleet: () => void;
  sectionClassName?: string;
}

export function PreFooterCtaBanner({
  titlePrefix,
  brandName,
  subtitle,
  bookLabel,
  fleetLabel,
  onStartBooking,
  onBrowseFleet,
  sectionClassName = 'pb-14 pt-2',
}: PreFooterCtaBannerProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());

  return (
    <MotionConfig reducedMotion="user">
      <section className={sectionClassName}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.22 }}
            transition={{ type: 'spring', stiffness: 120, damping: 22, mass: 0.9 }}
            className="bn-cta-panel rounded-3xl px-6 py-10 sm:px-10 sm:py-14 text-center flex flex-col items-center"
          >
            {/* Single masked 1px glass edge highlight (no double border) */}
            <div aria-hidden="true" className="bn-cta-panel-edge" />
            {/* Internal top specular sheen */}
            <div aria-hidden="true" className="bn-cta-panel-sheen" />
            {/* Restrained ambient champagne-gold & emerald atmospheric glow */}
            <div aria-hidden="true" className="bn-cta-panel-glow" />

            <div className="relative z-10 flex flex-col items-center max-w-2xl mx-auto">
              <div className="flex items-center justify-center gap-3 mb-4" aria-hidden="true">
                <span className="h-[1.5px] w-12 bg-gradient-to-r from-transparent to-[#D9B44A]" />
                <span className="w-2 h-2 rotate-45 bg-[#D9B44A]" />
                <span className="h-[1.5px] w-12 bg-gradient-to-l from-transparent to-[#D9B44A]" />
              </div>

              <h2 className="text-2xl sm:text-3xl lg:text-[34px] font-extrabold tracking-tight text-white [text-wrap:balance] leading-tight">
                {titlePrefix}
                {brandName ? (
                  <>
                    {' '}
                    <span dir="ltr" className="inline-block text-[#D9B44A]">
                      {brandName}
                    </span>
                  </>
                ) : null}
              </h2>

              {subtitle ? (
                <p className="text-sm sm:text-base text-slate-300 max-w-xl mx-auto mt-3.5 leading-relaxed">
                  {subtitle}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-center gap-3.5 mt-7">
                <motion.button
                  type="button"
                  onClick={onStartBooking}
                  whileHover={prefersReducedMotion ? undefined : { y: -2, scale: 1.015 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.985, y: 0 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 26 }}
                  className="bn-how-cta bn-how-cta--black-edge group relative min-h-[52px] inline-flex items-center justify-center gap-3.5 px-7 py-3 rounded-2xl text-white text-sm sm:text-[15px] font-bold tracking-[0.01em] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#D9B44A] focus-visible:outline-offset-4"
                >
                  <span aria-hidden="true" className="bn-how-cta-sweep" />
                  <span className="relative z-10">{bookLabel}</span>
                  <span
                    aria-hidden="true"
                    className="bn-how-cta-arrow-badge relative z-10 w-7 h-7 rounded-lg flex items-center justify-center overflow-hidden"
                  >
                    <ArrowRight className="bn-how-cta-arrow w-4 h-4 rtl:rotate-180" />
                  </span>
                </motion.button>

                <motion.button
                  type="button"
                  onClick={onBrowseFleet}
                  whileHover={prefersReducedMotion ? undefined : { y: -2, scale: 1.01 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.985, y: 0 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 26 }}
                  className="bn-cta-secondary min-h-[52px] inline-flex items-center justify-center gap-2 px-7 py-3 rounded-2xl text-white text-sm sm:text-[15px] font-semibold tracking-[0.01em] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#D9B44A] focus-visible:outline-offset-4"
                >
                  <span>{fleetLabel}</span>
                </motion.button>
              </div>
            </div>
          </motion.div>
        </div>
      </section>
    </MotionConfig>
  );
}
