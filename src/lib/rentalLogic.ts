import type { Currency, DeliveryLocationItem, ReservationStatus } from '../types/rental';

export interface ExtraCalculationInput {
  id: number;
  code: string;
  name: string;
  price: number;
  pricing_type: 'per_day' | 'flat';
}

export interface PriceBreakdownResult {
  days: number;
  dailyRate: number;
  basePrice: number;
  discountPercent: number;
  discountAmount: number;
  discountedBasePrice: number;
  insuranceDailyPrice: number;
  insuranceOriginalPrice: number;
  insuranceDiscountPercent: number;
  insuranceDiscountAmount: number;
  insurancePrice: number;
  extrasItems: Array<ExtraCalculationInput & { line_total: number }>;
  extrasPrice: number;
  deliveryFee: number;
  totalPrice: number;
}

export interface CurrencyRates {
  EUR: number;
  USD: number;
  GBP: number;
}

export const DEFAULT_CURRENCY_RATES: CurrencyRates = {
  EUR: 0.09,
  USD: 0.095,
  GBP: 0.085,
};

/**
 * Parse a YYYY-MM-DD date string safely in UTC to avoid DST shifts.
 */
export function parseIsoDateUTC(dateStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return null;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

/**
 * Parse a 24-hour HH:MM time string (00:00–23:59).
 */
export function parseTime24(timeStr: string): { hours: number; minutes: number } | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec((timeStr || '').trim());
  if (!match) return null;
  return { hours: Number(match[1]), minutes: Number(match[2]) };
}

export function isValidTime24(timeStr: string): boolean {
  return parseTime24(timeStr) !== null;
}

export function toDateTimeUTC(dateStr: string, timeStr: string): number | null {
  const dt = parseIsoDateUTC(dateStr);
  const tm = parseTime24(timeStr);
  if (!dt || !tm) return null;
  return dt.getTime() + (tm.hours * 60 + tm.minutes) * 60000;
}

/**
 * Returns true iff pickup and return date+time are valid and return is strictly after pickup.
 */
export function isReturnDateTimeValid(
  pickupDate: string,
  pickupTime: string,
  returnDate: string,
  returnTime: string
): boolean {
  const startMs = toDateTimeUTC(pickupDate, pickupTime);
  const endMs = toDateTimeUTC(returnDate, returnTime);
  if (startMs === null || endMs === null) return false;
  return endMs > startMs;
}

/**
 * Calculate billable rental days between pickup and return dates (and optional 24h times).
 * Returns null if dates/times are invalid or return is before pickup (or <= pickup when times are given).
 * When times are provided, calculates exact 24-hour billing periods rounded up (minimum 1 day).
 */
export function calculateRentalDays(
  pickupDate: string,
  returnDate: string,
  pickupTime?: string,
  returnTime?: string
): number | null {
  const start = parseIsoDateUTC(pickupDate);
  const end = parseIsoDateUTC(returnDate);
  if (!start || !end) return null;

  if (pickupTime !== undefined || returnTime !== undefined) {
    const pTime = parseTime24(pickupTime ?? '10:00');
    const rTime = parseTime24(returnTime ?? '10:00');
    if (!pTime || !rTime) return null;
    const pickupMs = start.getTime() + (pTime.hours * 60 + pTime.minutes) * 60000;
    const returnMs = end.getTime() + (rTime.hours * 60 + rTime.minutes) * 60000;
    const diffMinutes = Math.round((returnMs - pickupMs) / 60000);
    if (diffMinutes <= 0) return null;
    return Math.max(1, Math.ceil(diffMinutes / 1440));
  }

  const diffMs = end.getTime() - start.getTime();
  if (diffMs < 0) return null;
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
  return Math.max(1, diffDays);
}

/**
 * Tiered duration discount applied to base rental rate:
 * - 30+ days: 20% off
 * - 14–29 days: 15% off
 * - 11–13 days: 10% off
 * - <11 days: 0%
 */
export function getDurationDiscountPercent(days: number): number {
  const safeDays = Math.max(0, Math.floor(Number(days) || 0));
  if (safeDays >= 30) return 20;
  if (safeDays >= 14) return 15;
  if (safeDays >= 11) return 10;
  return 0;
}

export function getInsuranceDurationDiscountPercent(
  days: number,
  insuranceCode?: string,
  insuranceName?: string,
  insuranceDailyPrice?: number
): number {
  const safeDays = Math.max(0, Math.floor(Number(days) || 0));
  const code = (insuranceCode || '').toLowerCase();
  const name = (insuranceName || '').toLowerCase();

  // Basic Insurance remains FREE with no discount (0%)
  if (
    insuranceDailyPrice === 0 ||
    code.includes('basic') ||
    name.includes('basique') ||
    name.includes('normale')
  ) {
    return 0;
  }

  // CDW / Full Protection duration tiers:
  if (safeDays >= 30) return 25;
  if (safeDays >= 21) return 20;
  if (safeDays >= 15) return 15;
  if (safeDays >= 11) return 10;
  return 0;
}

/**
 * Calculate full rental price breakdown in MAD.
 */
export function calculatePriceBreakdown(params: {
  dailyPrice: number;
  days: number;
  discountPercent?: number;
  insuranceDailyPrice?: number;
  insuranceCode?: string;
  insuranceName?: string;
  insuranceDiscountPercent?: number;
  extras?: ExtraCalculationInput[];
  deliveryFee?: number;
}): PriceBreakdownResult {
  const safeDays = Math.max(1, Math.floor(params.days));
  const dailyRate = Math.max(0, Number(params.dailyPrice) || 0);
  const basePrice = Math.round(dailyRate * safeDays);
  const rawInsDaily = Math.max(0, Number(params.insuranceDailyPrice) || 0);
  const insCode = (params.insuranceCode || '').toLowerCase();
  const insName = (params.insuranceName || '').toLowerCase();
  const isBasicInsurance =
    rawInsDaily === 0 ||
    insCode.includes('basic') ||
    insName.includes('basique') ||
    insName.includes('normale') ||
    insName.includes('incluse');

  let discountPercent = 0;
  let discountAmount = 0;
  let discountedBasePrice = basePrice;

  let insuranceDailyPrice = 0;
  let insuranceOriginalPrice = 0;
  let insuranceDiscountPercent = 0;
  let insuranceDiscountAmount = 0;
  let insurancePrice = 0;

  if (isBasicInsurance) {
    // For Basic Insurance: NO DISCOUNT EVER. Always FREE. No discount, no discount label, no discount calculation.
    discountPercent = 0;
    discountAmount = 0;
    discountedBasePrice = basePrice;
    insuranceDailyPrice = 0;
    insuranceOriginalPrice = 0;
    insuranceDiscountPercent = 0;
    insuranceDiscountAmount = 0;
    insurancePrice = 0;
  } else {
    // Duration-based discounts apply ONLY to CDW and Full Protection
    const rawDiscount =
      params.discountPercent !== undefined
        ? Number(params.discountPercent)
        : getDurationDiscountPercent(safeDays);
    discountPercent = Math.min(100, Math.max(0, Number.isFinite(rawDiscount) ? rawDiscount : 0));
    discountAmount = Math.round((basePrice * discountPercent) / 100);
    discountedBasePrice = Math.max(0, basePrice - discountAmount);

    insuranceDailyPrice = rawInsDaily;
    insuranceOriginalPrice = Math.round(insuranceDailyPrice * safeDays);
    const insDiscountPct =
      params.insuranceDiscountPercent !== undefined
        ? Number(params.insuranceDiscountPercent)
        : getInsuranceDurationDiscountPercent(
            safeDays,
            params.insuranceCode,
            params.insuranceName,
            insuranceDailyPrice
          );
    insuranceDiscountPercent = Math.min(100, Math.max(0, Number.isFinite(insDiscountPct) ? insDiscountPct : 0));
    insuranceDiscountAmount = Math.round((insuranceOriginalPrice * insuranceDiscountPercent) / 100);
    insurancePrice = Math.max(0, insuranceOriginalPrice - insuranceDiscountAmount);
  }

  const extrasItems = (params.extras || []).map((item) => {
    const unit = Math.max(0, Number(item.price) || 0);
    const line_total =
      item.pricing_type === 'per_day' ? Math.round(unit * safeDays) : Math.round(unit);
    return {
      ...item,
      price: unit,
      line_total,
    };
  });

  const extrasPrice = extrasItems.reduce((sum, item) => sum + item.line_total, 0);
  const deliveryFee = Math.max(0, Math.round(Number(params.deliveryFee) || 0));
  const totalPrice = discountedBasePrice + insurancePrice + extrasPrice + deliveryFee;

  return {
    days: safeDays,
    dailyRate,
    basePrice,
    discountPercent,
    discountAmount,
    discountedBasePrice,
    insuranceDailyPrice,
    insuranceOriginalPrice,
    insuranceDiscountPercent,
    insuranceDiscountAmount,
    insurancePrice,
    extrasItems,
    extrasPrice,
    deliveryFee,
    totalPrice,
  };
}

export interface LocationFeeCalculation {
  pickupLocation: string;
  returnLocation: string;
  pickupLocationId: string | null;
  returnLocationId: string | null;
  pickupFee: number;
  returnFee: number;
  isSameLocation: boolean;
  effectiveReturnFee: number;
  totalLocationFee: number;
}

export interface LocationFeeOptions {
  airportEnabled?: boolean;
  airportFallbackFee?: number;
  hotelEnabled?: boolean;
  hotelFallbackFee?: number;
}

function normalizeLocationKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function isHotelLocationName(location: string, item?: DeliveryLocationItem | null): boolean {
  if (item?.type === 'Hôtel') return true;
  return /h[oô]tel|riad/i.test(location);
}

/**
 * Extract the hotel/riad detail portion from strings like "Hôtel / Riad : La Mamounia".
 * Returns empty string if no specific hotel name was entered.
 */
export function extractHotelSubName(location: string): string {
  const match = /^(?:h[oô]tel\s*\/\s*riad(?:\s*\([^)]*\))?)\s*:\s*(.+)$/i.exec(location.trim());
  if (!match) return '';
  const detail = match[1].trim();
  if (/^\(?\s*(?:livraison|delivery)\s*\)?$/i.test(detail)) return '';
  return normalizeLocationKey(detail);
}

/**
 * Match a raw pickup/return string against configured admin delivery_locations.
 */
export function findDeliveryLocation(
  location: string,
  deliveryLocations: DeliveryLocationItem[] = []
): DeliveryLocationItem | null {
  const trimmed = (location || '').trim();
  if (!trimmed) return null;
  const norm = normalizeLocationKey(trimmed);

  // 1. Exact ID or normalized name match
  for (const item of deliveryLocations) {
    if (item.id === trimmed || normalizeLocationKey(item.name) === norm) {
      return item;
    }
  }

  // 2. Hotel / Riad prefix match (e.g. "Hôtel / Riad : La Mamounia" or "Marrakech Hotel / Riad")
  if (/hotel|riad/.test(norm)) {
    const hotelItem = deliveryLocations.find(
      (item) => item.type === 'Hôtel' || /hotel|riad/.test(normalizeLocationKey(item.name))
    );
    if (hotelItem) return hotelItem;
  }

  // 3. Semantic / translated alias matches for standard Moroccan locations
  const aliases: Array<{ test: RegExp; matchItem: (n: string, item: DeliveryLocationItem) => boolean }> = [
    {
      test: /\b(?:b\.?n\.?\s*loc|agence|agency)\b/,
      matchItem: (n, item) => item.type === 'Agence' || /\b(?:b\.?n\.?\s*loc|agence|agency)\b/.test(n),
    },
    {
      test: /\b(?:gare|train\s*station)\b/,
      matchItem: (n, item) => item.type === 'Gare' || /\b(?:gare|train\s*station)\b/.test(n),
    },
    {
      test: /\b(?:casablanca|mohammed\s*v)\b/,
      matchItem: (n) => /\b(?:casablanca|mohammed\s*v)\b/.test(n),
    },
    {
      test: /\b(?:agadir|al\s*massira)\b/,
      matchItem: (n) => /\b(?:agadir|al\s*massira)\b/.test(n),
    },
    {
      test: /\b(?:marrakech|menara)\b.*(?:aeroport|airport)|(?:aeroport|airport).*\b(?:marrakech|menara)\b/,
      matchItem: (n, item) =>
        (item.type === 'Aéroport' || /aeroport|airport/.test(n)) && /\b(?:marrakech|menara)\b/.test(n),
    },
  ];

  for (const alias of aliases) {
    if (alias.test.test(norm)) {
      const found = deliveryLocations.find((item) =>
        alias.matchItem(normalizeLocationKey(item.name), item)
      );
      if (found) return found;
    }
  }

  // 4. Fallback substring match (longest name first)
  const sorted = [...deliveryLocations].sort((a, b) => b.name.length - a.name.length);
  for (const item of sorted) {
    const itemNorm = normalizeLocationKey(item.name);
    if (itemNorm && (norm.includes(itemNorm) || itemNorm.includes(norm))) {
      return item;
    }
  }

  return null;
}

function getLocationFeeValue(
  location: string,
  matched: DeliveryLocationItem | null,
  options?: LocationFeeOptions
): number {
  if (matched) {
    if (matched.type === 'Aéroport' && options?.airportEnabled === false) return 0;
    if (matched.type === 'Hôtel' && options?.hotelEnabled === false) return 0;
    const raw = Number(matched.fee);
    if (Number.isFinite(raw) && raw >= 0) {
      return Math.round(raw);
    }
  }

  const norm = normalizeLocationKey(location || '');
  if (!norm || /\b(?:b\.?n\.?\s*loc|agence|agency)\b/.test(norm)) return 0;
  if (/hotel|riad/.test(norm)) {
    if (options?.hotelEnabled === false) return 0;
    return Math.max(0, Math.round(Number(options?.hotelFallbackFee ?? 0) || 0));
  }
  if (/\b(?:gare|train\s*station)\b/.test(norm)) return 0;
  if (/\b(?:casablanca|mohammed\s*v)\b/.test(norm)) return 700;
  if (/\b(?:agadir|al\s*massira)\b/.test(norm)) return 600;
  if (/\b(?:marrakech|menara)\b/.test(norm) && /aeroport|airport/.test(norm)) return 0;
  if (/aeroport|airport/.test(norm)) {
    if (options?.airportEnabled === false) return 0;
    return Math.max(0, Math.round(Number(options?.airportFallbackFee ?? 0) || 0));
  }
  return 0;
}

/**
 * BN.LOC Pickup & Return Location Pricing Rules (shared by frontend & backend):
 * - Delivery fees are calculated separately for pickup and return locations.
 * - Marrakech locations (Airport, Hotel/Riad, Train Station, Agency) are FREE (0 DH).
 * - Casablanca Airport: 700 DH for pickup, 700 DH for return (1,400 DH both).
 * - Agadir Airport: 600 DH for pickup, 600 DH for return (1,200 DH both).
 * - Total delivery fee is always pickupFee + returnFee.
 */
export function calculateLocationFees(
  pickupLocation: string,
  returnLocation: string,
  deliveryLocations: DeliveryLocationItem[] = [],
  options?: LocationFeeOptions
): LocationFeeCalculation {
  const safePickup = (pickupLocation || '').trim();
  const safeReturn = (returnLocation || '').trim();

  const pickupMatch = findDeliveryLocation(safePickup, deliveryLocations);
  const returnMatch = findDeliveryLocation(safeReturn, deliveryLocations);

  const pickupFee = getLocationFeeValue(safePickup, pickupMatch, options);
  const returnFee = getLocationFeeValue(safeReturn, returnMatch, options);

  let isSameLocation = false;
  if (pickupMatch && returnMatch && pickupMatch.id === returnMatch.id) {
    if (isHotelLocationName(safePickup, pickupMatch)) {
      const pHotel = extractHotelSubName(safePickup);
      const rHotel = extractHotelSubName(safeReturn);
      isSameLocation = !pHotel || !rHotel || pHotel === rHotel;
    } else {
      isSameLocation = true;
    }
  } else if (!pickupMatch && !returnMatch) {
    const pNorm = normalizeLocationKey(safePickup);
    const rNorm = normalizeLocationKey(safeReturn);
    isSameLocation = Boolean(pNorm) && pNorm === rNorm;
  }

  const effectiveReturnFee = returnFee;
  const totalLocationFee = pickupFee + returnFee;

  return {
    pickupLocation: safePickup,
    returnLocation: safeReturn,
    pickupLocationId: pickupMatch?.id ?? null,
    returnLocationId: returnMatch?.id ?? null,
    pickupFee,
    returnFee,
    isSameLocation,
    effectiveReturnFee,
    totalLocationFee,
  };
}

/**
 * Standard half-open interval overlap check for rentals:
 * [startA, endA) overlaps [startB, endB) iff startA < endB && endA > startB.
 * Adjacent rentals (e.g. returns on May 5 and next picks up on May 5) do NOT conflict.
 * Same-day single-day bookings normalize end = start + 1 day.
 */
export function datesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  const sA = parseIsoDateUTC(startA);
  const eA = parseIsoDateUTC(endA);
  const sB = parseIsoDateUTC(startB);
  const eB = parseIsoDateUTC(endB);
  if (!sA || !eA || !sB || !eB) return false;

  const normEndA = eA.getTime() <= sA.getTime() ? sA.getTime() + 86400000 : eA.getTime();
  const normEndB = eB.getTime() <= sB.getTime() ? sB.getTime() + 86400000 : eB.getTime();

  return sA.getTime() < normEndB && normEndA > sB.getTime();
}

export interface BookedDateRange {
  start_date: string;
  end_date: string;
  type?: string;
}

/**
 * Determine if a single calendar date (YYYY-MM-DD) is occupied by any booked/blocked range.
 * Uses half-open [start, end) semantics matching datesOverlap so return handoff days remain bookable.
 */
export function isDateOccupied(
  dateIso: string,
  bookedRanges: BookedDateRange[]
): boolean {
  const target = parseIsoDateUTC(dateIso);
  if (!target) return false;
  const tMs = target.getTime();
  for (const r of bookedRanges) {
    const s = parseIsoDateUTC(r.start_date);
    const e = parseIsoDateUTC(r.end_date);
    if (!s || !e) continue;
    const endExcl = e.getTime() <= s.getTime() ? s.getTime() + 86400000 : e.getTime();
    if (tMs >= s.getTime() && tMs < endExcl) {
      return true;
    }
  }
  return false;
}

/**
 * Determine if [pickupDate, returnDate) overlaps any booked/maintenance range.
 */
export function hasRangeConflict(
  pickupDate: string,
  returnDate: string,
  bookedRanges: BookedDateRange[]
): boolean {
  if (calculateRentalDays(pickupDate, returnDate) === null) return true;
  return bookedRanges.some((r) => datesOverlap(pickupDate, returnDate, r.start_date, r.end_date));
}

export interface ConflictCheckInput {
  pickupDate: string;
  returnDate: string;
  totalQuantity?: number;
  reservations: Array<{
    id: number;
    pickup_date: string;
    return_date: string;
    status: ReservationStatus;
    reference?: string;
  }>;
  maintenanceSchedules: Array<{
    id: number;
    start_date: string;
    end_date: string;
    status: 'scheduled' | 'in_progress' | 'completed';
    title?: string;
  }>;
  excludeReservationId?: number;
  allowOverlappingReservations?: boolean;
}

export interface ConflictCheckResult {
  available: boolean;
  reason: 'reservation_overlap' | 'maintenance_overlap' | 'invalid_dates' | null;
  conflictingReference?: string;
}

export const BLOCKING_RESERVATION_STATUSES: Set<ReservationStatus> = new Set([
  'pending',
  'confirmed',
  'ongoing',
]);

function normalizeHalfOpenRangeMs(
  startIso: string,
  endIso: string
): { startMs: number; endMs: number } | null {
  const s = parseIsoDateUTC(startIso);
  const e = parseIsoDateUTC(endIso);
  if (!s || !e) return null;
  const startMs = s.getTime();
  const endMs = e.getTime() <= startMs ? startMs + 86400000 : e.getTime();
  return { startMs, endMs };
}

function msToIsoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Calculate the peak number of simultaneously active blocking reservations
 * during the half-open interval [pickupDate, returnDate).
 * Cancelled and completed reservations are never counted.
 */
export function calculatePeakConcurrentReservations(
  pickupDate: string,
  returnDate: string,
  reservations: Array<{
    id: number;
    pickup_date: string;
    return_date: string;
    status: ReservationStatus;
  }>,
  excludeReservationId?: number
): number {
  const target = normalizeHalfOpenRangeMs(pickupDate, returnDate);
  if (!target) return 0;

  const events: Array<{ time: number; delta: number }> = [];
  for (const res of reservations) {
    if (excludeReservationId && res.id === excludeReservationId) continue;
    if (!BLOCKING_RESERVATION_STATUSES.has(res.status)) continue;
    const r = normalizeHalfOpenRangeMs(res.pickup_date, res.return_date);
    if (!r) continue;
    if (r.startMs < target.endMs && r.endMs > target.startMs) {
      const clippedStart = Math.max(r.startMs, target.startMs);
      const clippedEnd = Math.min(r.endMs, target.endMs);
      if (clippedStart < clippedEnd) {
        events.push({ time: clippedStart, delta: 1 });
        events.push({ time: clippedEnd, delta: -1 });
      }
    }
  }

  if (events.length === 0) return 0;

  // Sort ascending by time; process -1 (returns) before +1 (pickups) at equal timestamps
  events.sort((a, b) => (a.time !== b.time ? a.time - b.time : a.delta - b.delta));

  let active = 0;
  let peak = 0;
  for (const ev of events) {
    active += ev.delta;
    if (active > peak) peak = active;
  }
  return peak;
}

/**
 * Compute date ranges where all physical vehicles of a model are fully occupied
 * (concurrent blocking reservations >= totalQuantity) or blocked by maintenance.
 * Returns only public-safe ranges without exposing inventory counts.
 */
export function getFullyBookedRanges(params: {
  totalQuantity: number;
  reservations: Array<{
    id: number;
    pickup_date: string;
    return_date: string;
    status: ReservationStatus;
  }>;
  maintenanceSchedules: Array<{
    id: number;
    start_date: string;
    end_date: string;
    status: 'scheduled' | 'in_progress' | 'completed';
  }>;
}): BookedDateRange[] {
  const ranges: BookedDateRange[] = [];
  const qty = Math.max(0, Math.floor(Number(params.totalQuantity) || 0));

  for (const m of params.maintenanceSchedules) {
    if (m.status === 'completed') continue;
    ranges.push({
      start_date: m.start_date,
      end_date: m.end_date,
      type: 'maintenance',
    });
  }

  if (qty >= 1) {
    const events: Array<{ time: number; delta: number }> = [];
    for (const res of params.reservations) {
      if (!BLOCKING_RESERVATION_STATUSES.has(res.status)) continue;
      const r = normalizeHalfOpenRangeMs(res.pickup_date, res.return_date);
      if (!r) continue;
      events.push({ time: r.startMs, delta: 1 });
      events.push({ time: r.endMs, delta: -1 });
    }

    events.sort((a, b) => (a.time !== b.time ? a.time - b.time : a.delta - b.delta));

    let active = 0;
    let fullStartMs: number | null = null;
    for (let i = 0; i < events.length; ) {
      const currentTime = events[i].time;
      while (i < events.length && events[i].time === currentTime) {
        active += events[i].delta;
        i++;
      }
      if (active >= qty && fullStartMs === null) {
        fullStartMs = currentTime;
      } else if (active < qty && fullStartMs !== null) {
        if (currentTime > fullStartMs) {
          ranges.push({
            start_date: msToIsoDate(fullStartMs),
            end_date: msToIsoDate(currentTime),
            type: 'reservation',
          });
        }
        fullStartMs = null;
      }
    }
  }

  ranges.sort((a, b) => a.start_date.localeCompare(b.start_date));
  return ranges;
}

/**
 * Determine whether a vehicle model has at least 1 unit available for [pickupDate, returnDate].
 */
export function checkVehiclePeriodConflicts(
  input: ConflictCheckInput
): ConflictCheckResult {
  const days = calculateRentalDays(input.pickupDate, input.returnDate);
  if (days === null) {
    return { available: false, reason: 'invalid_dates' };
  }

  for (const m of input.maintenanceSchedules) {
    if (m.status === 'completed') continue;
    if (datesOverlap(input.pickupDate, input.returnDate, m.start_date, m.end_date)) {
      return {
        available: false,
        reason: 'maintenance_overlap',
        conflictingReference: m.title,
      };
    }
  }

  const totalQty = Math.max(0, Math.floor(Number(input.totalQuantity ?? 1)));
  if (totalQty <= 0) {
    return { available: false, reason: 'reservation_overlap' };
  }

  const allowOverlaps = input.allowOverlappingReservations === true;
  if (!allowOverlaps) {
    const peakConcurrent = calculatePeakConcurrentReservations(
      input.pickupDate,
      input.returnDate,
      input.reservations,
      input.excludeReservationId
    );
    if (peakConcurrent >= totalQty) {
      const overlappingRes = input.reservations.find(
        (res) =>
          (!input.excludeReservationId || res.id !== input.excludeReservationId) &&
          BLOCKING_RESERVATION_STATUSES.has(res.status) &&
          datesOverlap(input.pickupDate, input.returnDate, res.pickup_date, res.return_date)
      );
      return {
        available: false,
        reason: 'reservation_overlap',
        conflictingReference: overlappingRes?.reference,
      };
    }
  }

  return { available: true, reason: null };
}

/**
 * Generate a clean, unique-looking human-readable reservation reference.
 * Format: BNL-YYYY-XXXXXX
 */
export function generateReservationReference(
  date: Date = new Date(),
  randomHex?: string
): string {
  const year = date.getUTCFullYear();
  const suffix =
    randomHex ||
    Math.floor(100000 + Math.random() * 900000)
      .toString()
      .slice(0, 6);
  return `BNL-${year}-${suffix.toUpperCase()}`;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function isValidPhone(phone: string): boolean {
  const cleaned = phone.replace(/[\s\-().]/g, '');
  return /^\+?\d{8,15}$/.test(cleaned);
}

export function formatMAD(amount: number, lang: 'fr' | 'en' | 'ar' = 'fr'): string {
  const rounded = Math.round(Number(amount) || 0);
  const formatted = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fr-FR').format(
    rounded
  );
  if (lang === 'ar') {
    return `${formatted} درهم`;
  }
  return `${formatted} MAD`;
}

/**
 * Convert and format a base MAD amount into the user's selected currency.
 */
export function formatCurrency(
  amountMad: number,
  currency: Currency = 'MAD',
  rates: CurrencyRates = DEFAULT_CURRENCY_RATES,
  lang: 'fr' | 'en' | 'ar' = 'fr'
): string {
  const base = Number(amountMad) || 0;
  if (currency === 'MAD') {
    return formatMAD(base, lang);
  }
  const rate =
    currency === 'EUR'
      ? rates.EUR || DEFAULT_CURRENCY_RATES.EUR
      : currency === 'USD'
        ? rates.USD || DEFAULT_CURRENCY_RATES.USD
        : rates.GBP || DEFAULT_CURRENCY_RATES.GBP;
  const converted = Math.round(base * rate);
  const formatted = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fr-FR').format(
    converted
  );
  if (currency === 'EUR') return `${formatted} €`;
  if (currency === 'USD') return `$${formatted}`;
  return `£${formatted}`;
}

export function addDaysISO(baseDateStr: string, daysToAdd: number): string {
  const dt = parseIsoDateUTC(baseDateStr) || new Date();
  const copy = new Date(dt.getTime() + daysToAdd * 86400000);
  return copy.toISOString().slice(0, 10);
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}
