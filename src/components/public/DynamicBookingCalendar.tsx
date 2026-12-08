import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Clock,
} from 'lucide-react';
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
  layout?: 'grid-with-times' | 'stacked' | 'hero';
}

const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

function formatMinutesToTime24(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

interface TimePickerFieldProps {
  id: string;
  testId: string;
  label: string;
  value: string;
  onChange: (nextTime: string) => void;
  minMinutesExclusive?: number | null;
  hoursLabel: string;
  minutesLabel: string;
  confirmLabel: string;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}

function TimePickerField({
  id,
  testId,
  label,
  value,
  onChange,
  minMinutesExclusive = null,
  hoursLabel,
  minutesLabel,
  confirmLabel,
  open,
  onToggle,
  onClose,
}: TimePickerFieldProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hoursListRef = useRef<HTMLDivElement | null>(null);
  const minutesListRef = useRef<HTMLDivElement | null>(null);

  const parsed = parseTime24(value) || { hours: 10, minutes: 0 };
  const selectedHour = String(parsed.hours).padStart(2, '0');
  const selectedMinute = String(parsed.minutes).padStart(2, '0');

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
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
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const hBtn = hoursListRef.current?.querySelector<HTMLElement>('[data-selected="true"]');
    const mBtn = minutesListRef.current?.querySelector<HTMLElement>('[data-selected="true"]');
    hBtn?.scrollIntoView({ block: 'center' });
    mBtn?.scrollIntoView({ block: 'center' });
  }, [open]);

  const isSlotDisabled = (h: number, m: number): boolean => {
    if (minMinutesExclusive === null || minMinutesExclusive === undefined) return false;
    return h * 60 + m <= minMinutesExclusive;
  };

  const isHourDisabled = (h: number): boolean => {
    if (minMinutesExclusive === null || minMinutesExclusive === undefined) return false;
    // Hour is disabled if even hh:59 is <= minMinutesExclusive
    return h * 60 + 59 <= minMinutesExclusive;
  };

  const handleSelectHour = (hourStr: string) => {
    const h = Number(hourStr);
    if (isHourDisabled(h)) return;
    let nextM = parsed.minutes;
    if (isSlotDisabled(h, nextM)) {
      const firstValidMinute = MINUTES_60.findIndex((_, idx) => !isSlotDisabled(h, idx));
      nextM = firstValidMinute >= 0 ? firstValidMinute : 0;
    }
    onChange(`${hourStr}:${String(nextM).padStart(2, '0')}`);
  };

  const handleSelectMinute = (minStr: string) => {
    const m = Number(minStr);
    if (isSlotDisabled(parsed.hours, m)) return;
    onChange(`${selectedHour}:${minStr}`);
  };

  return (
    <div ref={containerRef} className={`relative ${open ? 'z-50' : ''}`}>
      <label htmlFor={id} className="block text-xs font-semibold text-slate-700 mb-1.5">
        {label}
      </label>
      <button
        id={id}
        type="button"
        data-testid={testId}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={onToggle}
        className={`w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border rounded-xl text-[#0A0A0A] flex items-center justify-between gap-2 focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20 cursor-pointer transition-colors ${
          open ? 'border-[#046C4E] ring-2 ring-[#046C4E]/20' : 'border-slate-200'
        }`}
      >
        <span dir="ltr" className="tabular-nums font-normal text-[#0A0A0A]">
          {selectedHour}:{selectedMinute}
        </span>
        <Clock className="w-4 h-4 text-[#046C4E] shrink-0" strokeWidth={1.75} aria-hidden="true" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={label}
          data-testid={`${testId}-popup`}
          className="absolute start-0 top-full mt-1.5 z-50 w-[240px] max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-2xl shadow-[0_12px_32px_rgba(10,10,10,0.16)] p-3 text-[#0A0A0A]"
        >
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
            <span dir="ltr" className="text-sm font-bold text-[#0A0A0A] tabular-nums">
              {selectedHour}:{selectedMinute}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded-lg bg-[#046C4E] hover:bg-[#03543D] text-white text-[11px] font-bold cursor-pointer transition-colors"
            >
              {confirmLabel}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2" dir="ltr">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 text-center pb-1">
                {hoursLabel}
              </div>
              <div
                ref={hoursListRef}
                className="max-h-44 overflow-y-auto space-y-0.5 pe-0.5"
              >
                {HOURS_24.map((hStr) => {
                  const h = Number(hStr);
                  const disabled = isHourDisabled(h);
                  const active = hStr === selectedHour;
                  return (
                    <button
                      key={hStr}
                      type="button"
                      data-testid={`${testId}-hour-${hStr}`}
                      data-selected={active ? 'true' : 'false'}
                      disabled={disabled}
                      onClick={() => handleSelectHour(hStr)}
                      className={`w-full py-1.5 rounded-lg text-xs tabular-nums transition-colors ${
                        disabled
                          ? 'text-slate-300 cursor-not-allowed'
                          : active
                            ? 'bg-[#046C4E] text-white font-bold cursor-pointer'
                            : 'bg-slate-50 text-[#0A0A0A] hover:bg-emerald-50 hover:text-[#046C4E] font-medium cursor-pointer'
                      }`}
                    >
                      {hStr}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 text-center pb-1">
                {minutesLabel}
              </div>
              <div
                ref={minutesListRef}
                className="max-h-44 overflow-y-auto space-y-0.5 pe-0.5"
              >
                {MINUTES_60.map((mStr) => {
                  const m = Number(mStr);
                  const disabled = isSlotDisabled(parsed.hours, m);
                  const active = mStr === selectedMinute;
                  return (
                    <button
                      key={mStr}
                      type="button"
                      data-testid={`${testId}-minute-${mStr}`}
                      data-selected={active ? 'true' : 'false'}
                      disabled={disabled}
                      onClick={() => handleSelectMinute(mStr)}
                      className={`w-full py-1.5 rounded-lg text-xs tabular-nums transition-colors ${
                        disabled
                          ? 'text-slate-300 cursor-not-allowed'
                          : active
                            ? 'bg-[#046C4E] text-white font-bold cursor-pointer'
                            : 'bg-slate-50 text-[#0A0A0A] hover:bg-emerald-50 hover:text-[#046C4E] font-medium cursor-pointer'
                      }`}
                    >
                      {mStr}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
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
  layout = 'stacked',
}: DynamicBookingCalendarProps) {
  const copy = PUBLIC_COPY[lang].calendar;
  const bookingCopy = PUBLIC_COPY[lang].booking;
  const isHero = layout === 'hero';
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
    layout === 'grid-with-times' &&
    Boolean(pickupDate && returnDate && pickupTime && returnTime) &&
    !isReturnDateTimeValid(pickupDate, pickupTime, returnDate, returnTime);

  const sameDayMinReturnMinutes = useMemo(() => {
    if (!pickupDate || !returnDate || pickupDate !== returnDate) return null;
    const pTm = parseTime24(pickupTime);
    return pTm ? pTm.hours * 60 + pTm.minutes : null;
  }, [pickupDate, returnDate, pickupTime]);

  const ensureValidReturnTimeForSameDay = (pDate: string, rDate: string, pTime: string, rTime: string) => {
    if (layout !== 'grid-with-times' || pDate !== rDate) return;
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
      const nextReturn = !returnDate || iso > returnDate ? addDaysISO(iso, 1) : returnDate;
      onChangeDates(iso, nextReturn);
      return;
    }
    const minEnd = addDaysISO(iso, Math.max(1, minRentalDays));
    let nextReturn = returnDate;
    if (!nextReturn || nextReturn < iso || (minRentalDays > 1 && calculateRentalDays(iso, nextReturn)! < minRentalDays)) {
      nextReturn = minEnd;
    } else if (nextReturn === iso && minRentalDays >= 1) {
      nextReturn = minEnd;
    }
    if (hasRangeConflict(iso, nextReturn, bookedRanges)) {
      nextReturn = minEnd;
    }
    onChangeDates(iso, nextReturn);
    ensureValidReturnTimeForSameDay(iso, nextReturn, pickupTime, returnTime);
  };

  const validateReturnSelection = (iso: string): boolean => {
    if (pickupDate && iso < pickupDate) {
      setReturnPopupError(bookingCopy.errDates);
      return false;
    }
    if (!isHero) {
      const effectivePickup = pickupDate || iso;
      const chosenDays = calculateRentalDays(effectivePickup, iso);
      if (chosenDays === null) {
        setReturnPopupError(bookingCopy.errDates);
        return false;
      }
      if (chosenDays < minRentalDays) {
        setReturnPopupError(copy.minDaysError(minRentalDays));
        return false;
      }
      if (pickupDate && hasRangeConflict(pickupDate, iso, bookedRanges)) {
        setReturnPopupError(copy.conflictSpanError);
        return false;
      }
    }
    setReturnPopupError(null);
    return true;
  };

  const handleReturnChange = (iso: string) => {
    const effectivePickup = pickupDate || iso;
    setReturnPopupError(null);
    onChangeDates(effectivePickup, iso);
    if (!isHero) {
      ensureValidReturnTimeForSameDay(effectivePickup, iso, pickupTime, returnTime);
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

  const showIndicators = layout === 'grid-with-times';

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
      variant={isHero ? 'hero' : 'booking'}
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
      variant={isHero ? 'hero' : 'booking'}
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
            onChange={handlePickupTimeSelect}
            hoursLabel={bookingCopy.hoursLabel}
            minutesLabel={bookingCopy.minutesLabel}
            confirmLabel={bookingCopy.confirmTimeLabel}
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
            onChange={handleReturnTimeSelect}
            minMinutesExclusive={sameDayMinReturnMinutes}
            hoursLabel={bookingCopy.hoursLabel}
            minutesLabel={bookingCopy.minutesLabel}
            confirmLabel={bookingCopy.confirmTimeLabel}
            open={openField === 'returnTime'}
            onToggle={() => setOpenField((f) => (f === 'returnTime' ? null : 'returnTime'))}
            onClose={() => setOpenField(null)}
          />
        </div>

        {isDateTimeInvalid && (
          <div
            role="alert"
            data-testid="calendar-datetime-alert"
            className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <span>{bookingCopy.errDateTime}</span>
          </div>
        )}

        {isConflicting && (
          <div
            role="alert"
            data-testid="calendar-conflict-alert"
            className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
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
          className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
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
