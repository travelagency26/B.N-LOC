import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Clock,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { Language, TransmissionType, VehicleTransmissionOption } from '../../types/rental';
import { apiFetch } from '../../lib/api';
import {
  addDaysISO,
  calculateRentalDays,
  hasRangeConflict,
  isReturnDateTimeValid,
  parseTime24,
  todayISO,
  type BookedDateRange,
} from '../../lib/rentalLogic';
import { PUBLIC_COPY } from '../../i18n/publicCopy';
import { DatePicker } from '../common/DatePicker';

interface AvailabilityApiResponse {
  vehicle_id: number;
  transmission?: TransmissionType;
  daily_price?: number;
  min_rental_days?: number;
  available: boolean;
  reason: string | null;
  booked_ranges: BookedDateRange[];
  transmissions?: VehicleTransmissionOption[];
}

interface DynamicBookingCalendarProps {
  vehicleId?: number;
  transmission?: TransmissionType;
  pickupDate: string;
  returnDate: string;
  lang: Language;
  minRentalDays?: number;
  onChangeDates: (pickup: string, ret: string) => void;
  onAvailabilityChange?: (state: {
    checking: boolean;
    available: boolean;
    reason: string | null;
  }) => void;
  onTransmissionsUpdate?: (transmissions: VehicleTransmissionOption[]) => void;
  /** Optional time fields rendered alongside pickup & return dates in a 2x2 grid */
  pickupTime?: string;
  returnTime?: string;
  onChangePickupTime?: (time: string) => void;
  onChangeReturnTime?: (time: string) => void;
  pickupTimeLabel?: string;
  returnTimeLabel?: string;
  pickupLabel?: string;
  returnLabel?: string;
  pickupInputId?: string;
  returnInputId?: string;
  pickupTestId?: string;
  returnTestId?: string;
  pickupError?: string | null;
  returnError?: string | null;
  layout?: 'grid-with-times' | 'stacked' | 'hero' | 'journey';
  datePickerVariant?: 'booking' | 'hero' | 'fleet';
  renderJourney?: (fields: {
    pickupDateField: ReactNode;
    pickupTimeField: ReactNode;
    returnDateField: ReactNode;
    returnTimeField: ReactNode;
    alertsNode: ReactNode;
  }) => ReactNode;
}

const TIME_SLOTS_24H: string[] = Array.from({ length: 48 }, (_, idx) => {
  const hours = Math.floor(idx / 2);
  const minutes = (idx % 2) * 30;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
});

function formatMinutesToTime24(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

interface FloatingRect {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: 'top' | 'bottom';
}

interface TimePickerFieldProps {
  id: string;
  testId: string;
  label: string;
  value: string;
  lang: Language;
  onChange: (nextTime: string) => void;
  minMinutesExclusive?: number | null;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}

function TimePickerField({
  id,
  testId,
  label,
  value,
  lang,
  onChange,
  minMinutesExclusive = null,
  open,
  onToggle,
  onClose,
}: TimePickerFieldProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const listboxRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();
  const shouldReduceMotion = useReducedMotion();

  const parsed = parseTime24(value) || { hours: 10, minutes: 0 };
  const selectedHour = String(parsed.hours).padStart(2, '0');
  const selectedMinute = String(parsed.minutes).padStart(2, '0');
  const normalizedValue = `${selectedHour}:${selectedMinute}`;

  const [menuRect, setMenuRect] = useState<FloatingRect | null>(null);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(0);

  const availableOptions = useMemo(() => {
    const base = new Set<string>(TIME_SLOTS_24H);
    base.add(normalizedValue);
    return Array.from(base)
      .sort((a, b) => a.localeCompare(b))
      .filter((slot) => {
        if (minMinutesExclusive === null || minMinutesExclusive === undefined) return true;
        const [h, m] = slot.split(':').map(Number);
        return h * 60 + m > minMinutesExclusive;
      });
  }, [normalizedValue, minMinutesExclusive]);

  const computeMenuPosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    if (!triggerEl || typeof window === 'undefined') return;
    const rect = triggerEl.getBoundingClientRect();
    const gap = 6;
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const spaceBelow = viewportH - rect.bottom - gap - 12;
    const spaceAbove = rect.top - gap - 12;
    const openUpward = spaceBelow < 140 && spaceAbove > spaceBelow;

    const clampedWidth = Math.min(Math.max(rect.width, 160), viewportW - 24);
    const clampedLeft = Math.max(12, Math.min(rect.left, viewportW - clampedWidth - 12));

    if (openUpward) {
      setMenuRect({
        bottom: viewportH - rect.top + gap,
        left: clampedLeft,
        width: clampedWidth,
        maxHeight: Math.min(224, Math.max(152, spaceAbove)),
        placement: 'top',
      });
    } else {
      setMenuRect({
        top: rect.bottom + gap,
        left: clampedLeft,
        width: clampedWidth,
        maxHeight: Math.min(224, Math.max(152, spaceBelow)),
        placement: 'bottom',
      });
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    computeMenuPosition();

    const selectedIdx = Math.max(0, availableOptions.indexOf(normalizedValue));
    setHighlightedIndex(selectedIdx);

    const raf = requestAnimationFrame(() => {
      const listEl = listboxRef.current;
      if (!listEl) return;
      const activeBtn = listEl.querySelector<HTMLElement>('[data-selected="true"]');
      if (activeBtn) {
        activeBtn.scrollIntoView({ block: 'center', behavior: 'auto' });
      }
    });

    const handleScroll = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      computeMenuPosition();
    };
    const handleResize = () => computeMenuPosition();
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open, availableOptions, normalizedValue, computeMenuPosition, onClose]);

  const handleSelectOption = (slot: string) => {
    onChange(slot);
    onClose();
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (availableOptions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        onToggle();
      } else {
        setHighlightedIndex((prev) => (prev + 1) % availableOptions.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        onToggle();
      } else {
        setHighlightedIndex((prev) => (prev <= 0 ? availableOptions.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (open) {
        e.preventDefault();
        const chosen = availableOptions[highlightedIndex];
        if (chosen) {
          handleSelectOption(chosen);
        }
      }
    } else if (e.key === 'Tab' && open) {
      onClose();
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor={id}
        className="block text-xs font-semibold text-slate-700 mb-1.5"
      >
        {label}
      </label>

      <button
        ref={triggerRef}
        id={id}
        data-testid={testId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={open ? `${listboxId}-opt-${highlightedIndex}` : undefined}
        onClick={onToggle}
        onKeyDown={handleTriggerKeyDown}
        className={`w-full min-h-[48px] px-3.5 py-2.5 text-sm border rounded-xl bg-white text-[#0A0A0A] text-start flex items-center justify-between gap-2.5 focus:outline-none cursor-pointer transition-all duration-150 ${
          open
            ? 'border-[#B9932C] ring-2 ring-[#D9B44A]/25 shadow-[0_6px_18px_-4px_rgba(185,147,44,0.16)]'
            : 'border-slate-200 hover:border-[#B9932C]/55 focus:border-[#B9932C] focus:ring-2 focus:ring-[#D9B44A]/25'
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <Clock
            className="w-4 h-4 text-[#B9932C] shrink-0"
            strokeWidth={2.1}
            aria-hidden="true"
          />
          <span
            dir="ltr"
            className="font-semibold text-[#0A0A0A] tabular-nums tracking-tight"
          >
            {normalizedValue}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180 text-[#B9932C]' : 'text-slate-400'
          }`}
          aria-hidden="true"
        />
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && menuRect && (
              <motion.div
                ref={menuRef}
                dir={lang === 'ar' ? 'rtl' : 'ltr'}
                initial={
                  shouldReduceMotion
                    ? { opacity: 1 }
                    : {
                        opacity: 0,
                        y: menuRect.placement === 'top' ? 6 : -6,
                        scale: 0.98,
                      }
                }
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        y: menuRect.placement === 'top' ? 6 : -6,
                        scale: 0.98,
                      }
                }
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                style={{
                  position: 'fixed',
                  top: menuRect.top,
                  bottom: menuRect.bottom,
                  left: menuRect.left,
                  width: menuRect.width,
                  zIndex: 35,
                  transformOrigin:
                    menuRect.placement === 'top' ? 'bottom center' : 'top center',
                }}
                className="rounded-xl bg-[#FFFFFF] border border-slate-200 shadow-[0_10px_28px_-6px_rgba(15,23,42,0.12),0_4px_12px_-2px_rgba(15,23,42,0.06)] overflow-hidden"
              >
                <div
                  ref={listboxRef}
                  id={listboxId}
                  role="listbox"
                  aria-labelledby={id}
                  data-testid={`${testId}-popup`}
                  style={{ maxHeight: menuRect.maxHeight }}
                  className="bn-time-dropdown-scroll overflow-y-auto overscroll-contain p-1.5 space-y-0.5 bg-[#FFFFFF]"
                >
                  {availableOptions.map((slot, idx) => {
                    const isSelected = slot === normalizedValue;
                    const isHighlighted = idx === highlightedIndex;
                    return (
                      <button
                        key={slot}
                        id={`${listboxId}-opt-${idx}`}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        data-selected={isSelected ? 'true' : 'false'}
                        data-testid={`${testId}-option-${slot}`}
                        onMouseEnter={() => setHighlightedIndex(idx)}
                        onClick={() => handleSelectOption(slot)}
                        className={`w-full min-h-[38px] px-3 py-1.5 rounded-lg flex items-center justify-between gap-2.5 text-sm tabular-nums transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9B44A]/45 ${
                          isSelected
                            ? 'bg-[#D9B44A] text-[#0A0A0A] font-semibold'
                            : isHighlighted
                              ? 'bg-[#FEF7E0] text-[#9A7418] font-medium'
                              : 'bg-[#FFFFFF] text-[#0A0A0A] font-medium hover:bg-[#FEF7E0] hover:text-[#9A7418]'
                        }`}
                      >
                        <span dir="ltr">{slot}</span>
                        {isSelected && (
                          <Check
                            className="w-4 h-4 text-[#0A0A0A] shrink-0"
                            strokeWidth={2.5}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}

export function DynamicBookingCalendar({
  vehicleId,
  transmission,
  pickupDate,
  returnDate,
  lang,
  minRentalDays: propMinRentalDays = 1,
  onChangeDates,
  onAvailabilityChange,
  onTransmissionsUpdate,
  pickupTime = '10:00',
  returnTime = '10:00',
  onChangePickupTime,
  onChangeReturnTime,
  pickupTimeLabel,
  returnTimeLabel,
  pickupLabel,
  returnLabel,
  pickupInputId = 'bk-pickup-date',
  returnInputId = 'bk-return-date',
  pickupTestId = 'pickup-date-trigger',
  returnTestId = 'return-date-trigger',
  pickupError = null,
  returnError = null,
  layout = 'stacked',
  datePickerVariant,
  renderJourney,
}: DynamicBookingCalendarProps) {
  const copy = PUBLIC_COPY[lang].calendar;
  const bookingCopy = PUBLIC_COPY[lang].booking;
  const isHero = layout === 'hero';
  const resolvedVariant = datePickerVariant ?? (isHero ? 'hero' : 'booking');
  const today = todayISO();

  const [openField, setOpenField] = useState<'pickup' | 'return' | 'pickupTime' | 'returnTime' | null>(null);
  const [bookedRanges, setBookedRanges] = useState<BookedDateRange[]>([]);
  const [minRentalDays, setMinRentalDays] = useState<number>(propMinRentalDays);
  const [loading, setLoading] = useState<boolean>(true);
  const [serverConflict, setServerConflict] = useState<{
    available: boolean;
    reason: string | null;
  }>({ available: true, reason: null });
  const [returnPopupError, setReturnPopupError] = useState<string | null>(null);

  useEffect(() => {
    setMinRentalDays(propMinRentalDays);
  }, [propMinRentalDays]);

  useEffect(() => {
    setOpenField(null);
    setReturnPopupError(null);
  }, [vehicleId, transmission]);

  useEffect(() => {
    if (!vehicleId) {
      setBookedRanges([]);
      setServerConflict({ available: true, reason: null });
      setLoading(false);
      onAvailabilityChange?.({ checking: false, available: true, reason: null });
      return;
    }
    let cancelled = false;
    setLoading(true);
    onAvailabilityChange?.({ checking: true, available: true, reason: null });

    const params = new URLSearchParams();
    if (pickupDate && returnDate) {
      params.set('pickup_date', pickupDate);
      params.set('return_date', returnDate);
    }
    if (transmission) {
      params.set('transmission', transmission);
    }
    const qs = params.toString() ? `?${params.toString()}` : '';

    apiFetch<AvailabilityApiResponse>(`/api/public/vehicles/${vehicleId}/availability${qs}`)
      .then((res) => {
        if (cancelled) return;
        setBookedRanges(Array.isArray(res.booked_ranges) ? res.booked_ranges : []);
        if (typeof res.min_rental_days === 'number' && res.min_rental_days >= 1) {
          setMinRentalDays(res.min_rental_days);
        }
        if (Array.isArray(res.transmissions)) {
          onTransmissionsUpdate?.(res.transmissions);
        }
        const avail = {
          available: res.available !== false,
          reason: res.reason || null,
        };
        setServerConflict(avail);
        onAvailabilityChange?.({ checking: false, ...avail });
      })
      .catch(() => {
        if (cancelled) return;
        setServerConflict({ available: true, reason: null });
        onAvailabilityChange?.({ checking: false, available: true, reason: null });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [vehicleId, transmission, pickupDate, returnDate]);

  const clientHasConflict = useMemo(() => {
    if (!pickupDate || !returnDate) return false;
    return hasRangeConflict(pickupDate, returnDate, bookedRanges);
  }, [pickupDate, returnDate, bookedRanges]);

  const isConflicting = !loading && (!serverConflict.available || clientHasConflict);

  const isDateTimeInvalid =
    (layout === 'grid-with-times' || layout === 'journey') &&
    Boolean(pickupDate && returnDate && pickupTime && returnTime) &&
    !isReturnDateTimeValid(pickupDate, pickupTime, returnDate, returnTime);

  const sameDayMinReturnMinutes = useMemo(() => {
    if (!pickupDate || !returnDate || pickupDate !== returnDate) return null;
    const pTm = parseTime24(pickupTime);
    return pTm ? pTm.hours * 60 + pTm.minutes : null;
  }, [pickupDate, returnDate, pickupTime]);

  const ensureValidReturnTimeForSameDay = (pDate: string, rDate: string, pTime: string, rTime: string) => {
    if ((layout !== 'grid-with-times' && layout !== 'journey') || pDate !== rDate) return;
    if (isReturnDateTimeValid(pDate, pTime, rDate, rTime)) return;
    const pTm = parseTime24(pTime);
    if (!pTm) return;
    const pMinutes = pTm.hours * 60 + pTm.minutes;
    if (pMinutes >= 23 * 60 + 59) {
      onChangeDates(pDate, addDaysISO(pDate, 1));
      return;
    }
    const nextReturnMinutes = Math.min(23 * 60 + 59, pMinutes + 120);
    onChangeReturnTime?.(formatMinutesToTime24(nextReturnMinutes));
  };

  const handlePickupChange = (iso: string) => {
    setReturnPopupError(null);
    if (isHero) {
      const keepReturn = Boolean(returnDate && returnDate >= iso);
      const nextReturn = keepReturn ? returnDate : '';
      onChangeDates(iso, nextReturn);
      if (!nextReturn) {
        setOpenField('return');
      }
      return;
    }
    // Keep user's chosen return date only if it remains valid for the new pickup date; never auto-fill
    const keepReturn = Boolean(
      returnDate &&
        returnDate >= iso &&
        (calculateRentalDays(iso, returnDate) ?? 0) >= minRentalDays &&
        !hasRangeConflict(iso, returnDate, bookedRanges)
    );
    const nextReturn = keepReturn ? returnDate : '';
    onChangeDates(iso, nextReturn);
    if (nextReturn) {
      ensureValidReturnTimeForSameDay(iso, nextReturn, pickupTime, returnTime);
    } else {
      setOpenField('return');
    }
  };

  const validateReturnSelection = (iso: string): boolean => {
    if (pickupDate && iso < pickupDate) {
      setReturnPopupError(bookingCopy.errDates);
      return false;
    }
    if (!isHero && pickupDate) {
      const chosenDays = calculateRentalDays(pickupDate, iso);
      if (chosenDays === null) {
        setReturnPopupError(bookingCopy.errDates);
        return false;
      }
      if (chosenDays < minRentalDays) {
        setReturnPopupError(copy.minDaysError(minRentalDays));
        return false;
      }
      if (hasRangeConflict(pickupDate, iso, bookedRanges)) {
        setReturnPopupError(copy.conflictSpanError);
        return false;
      }
    }
    setReturnPopupError(null);
    return true;
  };

  const handleReturnChange = (iso: string) => {
    setReturnPopupError(null);
    onChangeDates(pickupDate, iso);
    if (pickupDate && !isHero) {
      ensureValidReturnTimeForSameDay(pickupDate, iso, pickupTime, returnTime);
    } else if (!pickupDate) {
      setOpenField('pickup');
    }
  };

  const handlePickupTimeSelect = (nextTime: string) => {
    onChangePickupTime?.(nextTime);
    if (pickupDate && returnDate && pickupDate === returnDate) {
      if (!isReturnDateTimeValid(pickupDate, nextTime, returnDate, returnTime)) {
        const pTm = parseTime24(nextTime);
        if (pTm) {
          const pMinutes = pTm.hours * 60 + pTm.minutes;
          if (pMinutes >= 23 * 60 + 59) {
            onChangeDates(pickupDate, addDaysISO(pickupDate, 1));
          } else {
            onChangeReturnTime?.(formatMinutesToTime24(Math.min(23 * 60 + 59, pMinutes + 120)));
          }
        }
      }
    }
  };

  const handleReturnTimeSelect = (nextTime: string) => {
    if (pickupDate && returnDate && pickupDate === returnDate) {
      if (!isReturnDateTimeValid(pickupDate, pickupTime, returnDate, nextTime)) {
        return;
      }
    }
    onChangeReturnTime?.(nextTime);
  };

  const returnMinDate = pickupDate && pickupDate > today ? pickupDate : today;

  const showIndicators = layout === 'grid-with-times' || layout === 'journey';

  const pickupFieldNode = (
    <DatePicker
      id={pickupInputId}
      testId={pickupTestId}
      popupTestId={isHero ? 'hero-date-picker-popup-pickup' : 'date-picker-popup-pickup'}
      label={pickupLabel || bookingCopy.pickupDate}
      value={pickupDate}
      onChange={handlePickupChange}
      lang={lang}
      minDate={today}
      rangeStart={pickupDate}
      rangeEnd={returnDate}
      bookedRanges={bookedRanges}
      open={openField === 'pickup'}
      onOpenChange={(next) => {
        setReturnPopupError(null);
        setOpenField(next ? 'pickup' : null);
      }}
      error={pickupError}
      variant={resolvedVariant}
      align="start"
      showAvailabilityIndicators={showIndicators}
    />
  );

  const returnFieldNode = (
    <DatePicker
      id={returnInputId}
      testId={returnTestId}
      popupTestId={isHero ? 'hero-date-picker-popup-return' : 'date-picker-popup-return'}
      label={returnLabel || bookingCopy.returnDate}
      value={returnDate}
      onChange={handleReturnChange}
      onUnavailableSelect={validateReturnSelection}
      popupError={returnPopupError}
      error={returnError}
      lang={lang}
      minDate={returnMinDate}
      rangeStart={pickupDate}
      rangeEnd={returnDate}
      bookedRanges={bookedRanges}
      open={openField === 'return'}
      onOpenChange={(next) => {
        setReturnPopupError(null);
        setOpenField(next ? 'return' : null);
      }}
      variant={resolvedVariant}
      align={isHero ? 'responsive-return' : 'start'}
      showAvailabilityIndicators={showIndicators}
    />
  );

  if (isHero) {
    return (
      <div
        className="grid grid-cols-1 md:grid-cols-2 gap-3 md:col-span-2 lg:col-span-2"
        data-testid="hero-date-calendar"
      >
        {pickupFieldNode}
        {returnFieldNode}
      </div>
    );
  }

  if (layout === 'journey' && renderJourney) {
    const pickupTimeFieldNode = (
      <TimePickerField
        id="bk-pickup-time"
        testId="pickup-time-trigger"
        label={pickupTimeLabel || bookingCopy.pickupTime}
        value={pickupTime || '10:00'}
        lang={lang}
        onChange={handlePickupTimeSelect}
        open={openField === 'pickupTime'}
        onToggle={() => setOpenField((f) => (f === 'pickupTime' ? null : 'pickupTime'))}
        onClose={() => setOpenField(null)}
      />
    );

    const returnTimeFieldNode = (
      <TimePickerField
        id="bk-return-time"
        testId="return-time-trigger"
        label={returnTimeLabel || bookingCopy.returnTime}
        value={returnTime || '10:00'}
        lang={lang}
        onChange={handleReturnTimeSelect}
        minMinutesExclusive={sameDayMinReturnMinutes}
        open={openField === 'returnTime'}
        onToggle={() => setOpenField((f) => (f === 'returnTime' ? null : 'returnTime'))}
        onClose={() => setOpenField(null)}
      />
    );

    const alertsNode = (
      <>
        {isDateTimeInvalid && (
          <div
            role="alert"
            data-testid="calendar-datetime-alert"
            className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
            <span>{bookingCopy.errDateTime}</span>
          </div>
        )}

        {isConflicting && (
          <div
            role="alert"
            data-testid="calendar-conflict-alert"
            className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
            <span>
              {serverConflict.reason === 'maintenance_overlap'
                ? bookingCopy.maintenanceConflict
                : bookingCopy.reservationConflict}
            </span>
          </div>
        )}
      </>
    );

    return (
      <div className="space-y-3" data-testid="dynamic-booking-calendar">
        {renderJourney({
          pickupDateField: pickupFieldNode,
          pickupTimeField: pickupTimeFieldNode,
          returnDateField: returnFieldNode,
          returnTimeField: returnTimeFieldNode,
          alertsNode,
        })}
      </div>
    );
  }

  if (layout === 'grid-with-times') {
    return (
      <div className="space-y-3" data-testid="dynamic-booking-calendar">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {pickupFieldNode}
          <TimePickerField
            id="bk-pickup-time"
            testId="pickup-time-trigger"
            label={pickupTimeLabel || bookingCopy.pickupTime}
            value={pickupTime || '10:00'}
            lang={lang}
            onChange={handlePickupTimeSelect}
            open={openField === 'pickupTime'}
            onToggle={() => setOpenField((f) => (f === 'pickupTime' ? null : 'pickupTime'))}
            onClose={() => setOpenField(null)}
          />
          {returnFieldNode}
          <TimePickerField
            id="bk-return-time"
            testId="return-time-trigger"
            label={returnTimeLabel || bookingCopy.returnTime}
            value={returnTime || '10:00'}
            lang={lang}
            onChange={handleReturnTimeSelect}
            minMinutesExclusive={sameDayMinReturnMinutes}
            open={openField === 'returnTime'}
            onToggle={() => setOpenField((f) => (f === 'returnTime' ? null : 'returnTime'))}
            onClose={() => setOpenField(null)}
          />
        </div>

        {isDateTimeInvalid && (
          <div
            role="alert"
            data-testid="calendar-datetime-alert"
            className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
            <span>{bookingCopy.errDateTime}</span>
          </div>
        )}

        {isConflicting && (
          <div
            role="alert"
            data-testid="calendar-conflict-alert"
            className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
            <span>
              {serverConflict.reason === 'maintenance_overlap'
                ? bookingCopy.maintenanceConflict
                : bookingCopy.reservationConflict}
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3.5" data-testid="dynamic-booking-calendar">
      {pickupFieldNode}
      {returnFieldNode}

      {isConflicting && (
        <div
          role="alert"
          data-testid="calendar-conflict-alert"
          className={`p-3 rounded-xl text-xs flex items-start gap-2 border ${
            resolvedVariant === 'fleet'
              ? 'bg-rose-500/15 border-rose-500/35 text-rose-200'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          <AlertCircle
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              resolvedVariant === 'fleet' ? 'text-rose-400' : 'text-rose-500'
            }`}
          />
          <span>
            {serverConflict.reason === 'maintenance_overlap'
              ? bookingCopy.maintenanceConflict
              : bookingCopy.reservationConflict}
          </span>
        </div>
      )}
    </div>
  );
}
