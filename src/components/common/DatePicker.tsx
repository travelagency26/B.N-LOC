import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { Language } from '../../types/rental';
import {
  isDateOccupied,
  parseIsoDateUTC,
  todayISO,
  type BookedDateRange,
} from '../../lib/rentalLogic';
import { PUBLIC_COPY } from '../../i18n/publicCopy';

export function formatDisplayDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!match) return iso || '—';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function getMonthKey(iso: string): string {
  const parsed = parseIsoDateUTC(iso);
  if (parsed) {
    return `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  return todayISO().slice(0, 7);
}

function buildMonthGrid(monthKey: string): Array<string | null> {
  const [y, m] = monthKey.split('-').map(Number);
  const firstDay = new Date(Date.UTC(y, m - 1, 1));
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const leadingEmpty = (firstDay.getUTCDay() + 6) % 7;
  const cells: Array<string | null> = Array.from({ length: leadingEmpty }, () => null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthHeading(monthKey: string, lang: Language): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 1));
  const locale = lang === 'en' ? 'en-US' : lang === 'ar' ? 'ar-MA' : 'fr-FR';
  return dt.toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export interface DatePickerProps {
  id: string;
  testId?: string;
  popupTestId?: string;
  label: string;
  value: string;
  onChange: (isoDate: string) => void;
  lang: Language;
  minDate?: string;
  rangeStart?: string;
  rangeEnd?: string;
  bookedRanges?: BookedDateRange[];
  open?: boolean;
  onOpenChange?: (nextOpen: boolean) => void;
  onUnavailableSelect?: (isoDate: string) => boolean | void;
  popupError?: string | null;
  placeholder?: string;
  error?: string | null;
  variant?: 'hero' | 'fleet' | 'booking';
  align?: 'start' | 'end' | 'responsive-return';
  showAvailabilityIndicators?: boolean;
}

export function DatePicker({
  id,
  testId,
  popupTestId,
  label,
  value,
  onChange,
  lang,
  minDate,
  rangeStart,
  rangeEnd,
  bookedRanges = [],
  open: openProp,
  onOpenChange,
  onUnavailableSelect,
  popupError = null,
  placeholder,
  error = null,
  variant = 'booking',
  align = 'start',
  showAvailabilityIndicators = false,
}: DatePickerProps) {
  const copy = PUBLIC_COPY[lang].calendar;
  const today = todayISO();
  const effectiveMinDate = minDate && minDate > today ? minDate : today;
  const minMonthKey = effectiveMinDate.slice(0, 7);

  const [internalOpen, setInternalOpen] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const isOpen = openProp !== undefined ? openProp : internalOpen;

  const setOpen = (next: boolean) => {
    if (!next) setLocalError(null);
    if (openProp === undefined) {
      setInternalOpen(next);
    }
    onOpenChange?.(next);
  };

  const [visibleMonth, setVisibleMonth] = useState<string>(() =>
    getMonthKey(value && value >= effectiveMinDate ? value : effectiveMinDate)
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !prevOpenRef.current) {
      const anchor = value && value >= effectiveMinDate ? value : effectiveMinDate;
      setVisibleMonth(getMonthKey(anchor));
      setLocalError(null);
    }
    prevOpenRef.current = isOpen;
  }, [isOpen, value, effectiveMinDate]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  const cells = useMemo(() => buildMonthGrid(visibleMonth), [visibleMonth]);
  const canGoPrev = visibleMonth > minMonthKey;
  const activeError = popupError || localError;

  const handleDayClick = (iso: string) => {
    if (iso < effectiveMinDate) return;
    if (isDateOccupied(iso, bookedRanges)) {
      setLocalError(copy.unavailableDayError);
      onUnavailableSelect?.(iso);
      return;
    }
    const result = onUnavailableSelect?.(iso);
    if (result === false) return;

    setLocalError(null);
    setOpen(false);
    onChange(iso);
  };

  const isHero = variant === 'hero';
  const isFleet = variant === 'fleet';

  const labelCls = isHero
    ? 'block text-[11px] leading-4 font-bold uppercase tracking-wider text-white/85 mb-1.5'
    : isFleet
      ? 'block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5'
      : 'block text-xs font-semibold text-slate-700 mb-1.5';

  const triggerSizeBgCls = isFleet
    ? 'bn-fleet-neu-control min-h-[42px] px-3 py-2 text-white'
    : isHero
      ? 'min-h-[44px] px-3 py-2 bg-[#161616]/85 backdrop-blur-[12px] text-white border'
      : 'min-h-[44px] px-3.5 py-2.5 bg-white text-[#0A0A0A] border';

  const triggerStateCls = isFleet
    ? ''
    : isOpen
      ? isHero
        ? 'border-[#D9B44A] ring-2 ring-[#D9B44A]/30'
        : 'border-[#B9932C] ring-2 ring-[#D9B44A]/25'
      : error
        ? 'border-rose-500 ring-2 ring-rose-500/15'
        : isHero
          ? 'border-white/15 focus:border-[#D9B44A] focus:ring-2 focus:ring-[#D9B44A]/30'
          : 'border-slate-200 focus:border-[#B9932C] focus:ring-2 focus:ring-[#D9B44A]/25';

  const alignClass =
    align === 'end'
      ? 'end-0'
      : align === 'responsive-return'
        ? 'start-0 sm:end-0 sm:start-auto lg:start-0 lg:end-auto'
        : 'start-0';

  return (
    <div ref={containerRef} className={`relative ${isOpen ? 'z-50' : ''}`}>
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      <button
        id={id}
        type="button"
        data-testid={testId || id}
        data-value={value}
        data-open={isOpen ? 'true' : 'false'}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-invalid={Boolean(error)}
        onClick={() => setOpen(!isOpen)}
        className={`w-full ${triggerSizeBgCls} text-sm rounded-xl flex items-center justify-between gap-2 focus:outline-none cursor-pointer transition-colors ${triggerStateCls}`}
      >
        <span
          dir={value ? 'ltr' : undefined}
          className={`tabular-nums truncate ${
            value
              ? isHero || isFleet
                ? 'text-white font-semibold'
                : 'text-[#0A0A0A] font-medium'
              : 'text-slate-400 font-normal'
          }`}
        >
          {value ? formatDisplayDate(value) : placeholder || copy.selectDate}
        </span>
        <CalendarIcon
          className={`w-4 h-4 shrink-0 ${isHero ? 'text-[#D9B44A]' : isFleet ? 'text-[#10b981]' : 'text-[#B9932C]'}`}
          strokeWidth={1.85}
          aria-hidden="true"
        />
      </button>
      {error && !isOpen && (
        <p role="alert" className="text-[11px] font-medium text-rose-600 mt-1">
          {error}
        </p>
      )}

      {isOpen && (
        <div
          role="dialog"
          aria-label={copy.title}
          data-testid={popupTestId || `${testId || id}-popup`}
          className={`absolute ${alignClass} top-full mt-1.5 z-50 w-[296px] sm:w-[310px] max-w-[calc(100vw-2rem)] rounded-2xl p-3.5 ${
            isHero || isFleet
              ? 'border backdrop-blur-[16px] bg-[#15161d]/98 border-white/15 text-white shadow-[0_18px_44px_rgba(0,0,0,0.65)]'
              : 'bn-dropdown-opaque-glass text-[#0A0A0A]'
          }`}
        >
          {/* Month Header */}
          <div
            className={`flex items-center justify-between gap-2 pb-2.5 mb-2 border-b ${
              isHero || isFleet ? 'border-white/10' : 'border-slate-100'
            }`}
          >
            <button
              type="button"
              aria-label={copy.prevMonth}
              disabled={!canGoPrev}
              onClick={() => canGoPrev && setVisibleMonth((m) => shiftMonthKey(m, -1))}
              className={`w-8 h-8 rounded-lg border disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer transition-colors ${
                isHero
                  ? 'border-white/15 bg-[#1D1D1D] hover:bg-white/10 text-[#D9B44A]'
                  : isFleet
                    ? 'border-white/15 bg-white/5 hover:bg-white/10 text-white'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-[#0A0A0A]'
              }`}
            >
              <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
            </button>

            <div
              className={`text-xs sm:text-sm font-bold capitalize ${
                isHero || isFleet ? 'text-white' : 'text-[#0A0A0A]'
              }`}
            >
              {formatMonthHeading(visibleMonth, lang)}
            </div>

            <button
              type="button"
              aria-label={copy.nextMonth}
              onClick={() => setVisibleMonth((m) => shiftMonthKey(m, 1))}
              className={`w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                isHero
                  ? 'border-white/15 bg-[#1D1D1D] hover:bg-white/10 text-[#D9B44A]'
                  : isFleet
                    ? 'border-white/15 bg-white/5 hover:bg-white/10 text-white'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-[#0A0A0A]'
              }`}
            >
              <ChevronRight className="w-4 h-4 rtl:rotate-180" />
            </button>
          </div>

          {/* Weekdays (LUN to DIM) */}
          <div className="grid grid-cols-7 gap-1 mb-1">
            {copy.weekdays.map((wd) => (
              <div
                key={wd}
                className="py-1 text-center text-[10px] font-bold uppercase tracking-wider text-slate-400"
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1">
            {cells.map((iso, idx) => {
              if (!iso) {
                return <div key={`empty-${idx}`} className="h-9" />;
              }

              const dayNum = Number(iso.slice(8, 10));
              const isPastOrBeforeMin = iso < effectiveMinDate;
              const isOccupied = !isPastOrBeforeMin && isDateOccupied(iso, bookedRanges);
              const isDisabled = isPastOrBeforeMin || isOccupied;

              const isExactValue = Boolean(value && iso === value);
              const isRangeEdge = Boolean(
                (rangeStart && iso === rangeStart) || (rangeEnd && iso === rangeEnd)
              );
              const isSelected = isExactValue || isRangeEdge;
              const isInRange = Boolean(
                rangeStart &&
                  rangeEnd &&
                  rangeEnd > rangeStart &&
                  iso > rangeStart &&
                  iso < rangeEnd
              );

              let btnClass = isHero
                ? 'bg-transparent text-slate-200 border-transparent hover:bg-[#D9B44A]/15 hover:text-[#D9B44A] hover:border-[#D9B44A]/35 cursor-pointer font-medium'
                : isFleet
                  ? 'bg-transparent text-slate-200 border-transparent hover:bg-white/10 hover:text-white cursor-pointer font-medium'
                  : 'bg-transparent text-[#0A0A0A] border-transparent hover:bg-[#FEF7E0] hover:text-[#B9932C] hover:border-[#D9B44A]/40 cursor-pointer font-medium';
              let stateLabel = copy.availableLegend;

              if (isPastOrBeforeMin) {
                stateLabel = copy.pastLegend;
                btnClass = isHero || isFleet
                  ? 'bg-transparent text-slate-600 border-transparent cursor-not-allowed'
                  : 'bg-transparent text-slate-300 border-transparent cursor-not-allowed';
              } else if (isOccupied) {
                stateLabel = copy.unavailableLegend;
                btnClass = isHero || isFleet
                  ? 'bg-rose-500/15 text-rose-400 border-rose-500/30 line-through cursor-not-allowed'
                  : 'bg-rose-50 text-rose-400 border-rose-200 line-through cursor-not-allowed';
              } else if (isSelected) {
                stateLabel = copy.selectedLegend;
                btnClass = isHero
                  ? 'bg-[#D9B44A] text-[#0A0A0A] border-[#D9B44A] font-bold shadow-xs cursor-pointer'
                  : isFleet
                    ? 'bg-[#046146] text-white border-[#046146] font-bold shadow-xs cursor-pointer'
                    : 'bg-[#D9B44A] text-[#0A0A0A] border-[#B9932C] font-bold shadow-xs cursor-pointer';
              } else if (isInRange) {
                stateLabel = copy.selectedLegend;
                btnClass = isHero
                  ? 'bg-[#D9B44A]/20 text-[#D9B44A] border-[#D9B44A]/40 font-semibold cursor-pointer'
                  : isFleet
                    ? 'bg-[#046146]/30 text-emerald-300 border-[#046146]/45 font-semibold cursor-pointer'
                    : 'bg-[#D9B44A]/20 text-[#9A7418] border-[#D9B44A]/45 font-semibold cursor-pointer';
              }

              return (
                <button
                  key={iso}
                  type="button"
                  data-testid={`cal-day-${iso}`}
                  data-state={
                    isPastOrBeforeMin
                      ? 'past'
                      : isOccupied
                        ? 'unavailable'
                        : isSelected || isInRange
                          ? 'selected'
                          : 'available'
                  }
                  disabled={isDisabled}
                  aria-disabled={isDisabled}
                  aria-label={`${iso} - ${stateLabel}`}
                  onClick={() => handleDayClick(iso)}
                  className={`h-9 rounded-lg border text-xs tabular-nums flex flex-col items-center justify-center transition-colors ${btnClass}`}
                >
                  <span>{dayNum}</span>
                  {showAvailabilityIndicators && !isPastOrBeforeMin && (
                    <span
                      aria-hidden="true"
                      className={`w-1 h-1 rounded-full mt-0.5 ${
                        isOccupied
                          ? 'bg-rose-400'
                          : isSelected
                            ? 'bg-white'
                            : 'bg-[#046C4E]'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Inline Error */}
          {activeError && (
            <div
              role="alert"
              className={`mt-2.5 p-2 rounded-lg text-[11px] flex items-start gap-1.5 border ${
                isHero
                  ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{activeError}</span>
            </div>
          )}

          {/* Legend */}
          {showAvailabilityIndicators && (
            <div
              className={`mt-2.5 pt-2 border-t flex items-center justify-between gap-2 text-[10px] ${
                isHero ? 'border-white/10 text-slate-400' : 'border-slate-100 text-slate-500'
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#046C4E]" />
                {copy.availableLegend}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-rose-400" />
                {copy.unavailableLegend}
              </span>
              <span className="inline-flex items-center gap-1">
                <span className={`w-2 h-2 rounded-full ${isFleet ? 'bg-[#046146]' : 'bg-[#D9B44A]'}`} />
                {copy.selectedLegend}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
