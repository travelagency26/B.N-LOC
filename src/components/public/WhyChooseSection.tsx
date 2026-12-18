import type { CSSProperties } from 'react';
import { MotionConfig, motion } from 'motion/react';
import type { LucideIcon } from 'lucide-react';
import { renderBrandGold } from '../common/BrandGoldText';

export interface WhyChooseCardItem {
  title: string;
  desc: string;
  icon: LucideIcon;
}

interface WhyChooseSectionProps {
  title: string;
  subtitle?: string;
  brandName: string;
  cards: WhyChooseCardItem[];
  columns?: 3 | 4;
  showStepNumbers?: boolean;
  sectionClassName?: string;
}

export function WhyChooseSection({
  title,
  subtitle,
  brandName,
  cards,
  columns = 3,
  showStepNumbers = false,
  sectionClassName = 'border-y border-white/10 py-12 sm:py-16',
}: WhyChooseSectionProps) {
  const gridColsClass =
    columns === 4
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-5';

  return (
    <MotionConfig reducedMotion="user">
      <section className={`bn-why-section text-white ${sectionClassName}`}>
        {/* Restrained ambient lighting behind the cards so the 87–90% smoky glass refracts softly without becoming transparent */}
        <div aria-hidden="true" className="bn-why-ambient-orb bn-why-ambient-orb--gold" />
        <div aria-hidden="true" className="bn-why-ambient-orb bn-why-ambient-orb--center" />
        <div aria-hidden="true" className="bn-why-ambient-orb bn-why-ambient-orb--slate" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="text-center max-w-2xl mx-auto mb-8 sm:mb-10"
          >
            <div className="flex items-center justify-center gap-3 mb-3" aria-hidden="true">
              <span className="h-[1.5px] w-12 bg-gradient-to-r from-transparent to-[#D9B44A]" />
              <span className="w-2 h-2 rotate-45 bg-[#D9B44A]" />
              <span className="h-[1.5px] w-12 bg-gradient-to-l from-transparent to-[#D9B44A]" />
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              {renderBrandGold(title, brandName, 'text-[#D9B44A]')}
            </h2>
            {subtitle && (
              <p className="text-sm sm:text-base text-slate-300 mt-2">{subtitle}</p>
            )}
          </motion.div>

          <div className={`grid ${gridColsClass}`}>
            {cards.map((c, idx) => {
              const Icon = c.icon;
              const stepNum = `0${idx + 1}`;
              const styleVars = {
                '--bn-why-delay': `${-(idx * 1.15)}s`,
                '--bn-why-edge-delay': `${-(idx * 1.65)}s`,
              } as CSSProperties;

              return (
                <motion.div
                  key={c.title}
                  initial={{ opacity: 0, y: 22 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.14 }}
                  transition={{
                    duration: 0.52,
                    delay: idx * 0.075,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="h-full"
                >
                  <div className="bn-why-float" style={styleVars}>
                    <div className="bn-why-smoky-card group/card rounded-2xl p-4 sm:p-6 flex flex-col gap-2.5 sm:gap-3 text-start">
                      <div aria-hidden="true" className="bn-why-edge-glow" />
                      <div aria-hidden="true" className="bn-why-smoky-sheen" />

                      <div
                        className={`relative z-10 flex items-center gap-3 ${
                          showStepNumbers ? 'justify-between' : 'sm:block'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="bn-why-icon-pod w-11 h-11 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl flex items-center justify-center shrink-0">
                            <Icon className="bn-why-icon-svg w-6 h-6 sm:w-7 sm:h-7 stroke-[1.75]" />
                          </div>
                          {!showStepNumbers && (
                            <h3 className="sm:hidden font-bold text-[15px] text-white leading-snug">
                              {c.title}
                            </h3>
                          )}
                        </div>
                        {showStepNumbers && (
                          <span className="font-mono text-xs font-extrabold tracking-widest text-[#D9B44A]/85 tabular-nums">
                            {stepNum}
                          </span>
                        )}
                      </div>

                      <h3
                        className={`${
                          showStepNumbers ? 'block' : 'hidden sm:block'
                        } relative z-10 font-bold text-base text-white`}
                      >
                        {c.title}
                      </h3>
                      <p className="relative z-10 text-[13px] sm:text-sm text-slate-300 leading-relaxed">
                        {c.desc}
                      </p>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>
    </MotionConfig>
  );
}
