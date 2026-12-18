import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateLocationFees,
  calculateRentalDays,
  calculatePriceBreakdown,
  getDurationDiscountPercent,
  datesOverlap,
  isDateOccupied,
  hasRangeConflict,
  checkVehiclePeriodConflicts,
  generateReservationReference,
  isValidEmail,
  isValidPhone,
  isValidTime24,
  isReturnDateTimeValid,
  formatMAD,
} from './rentalLogic';
import type { DeliveryLocationItem } from '../types/rental';

test('calculateRentalDays handles normal ranges, same-day, and rejects invalid ranges', () => {
  assert.equal(calculateRentalDays('2026-11-21', '2026-11-26'), 5);
  assert.equal(calculateRentalDays('2026-11-21', '2026-11-21'), 1);
  assert.equal(calculateRentalDays('2026-11-26', '2026-11-21'), null);
  assert.equal(calculateRentalDays('2026-02-30', '2026-03-02'), null);
  assert.equal(calculateRentalDays('bad-date', '2026-11-25'), null);
});

test('calculateRentalDays and time helpers support 24-hour pickup/return times accurately', () => {
  assert.equal(isValidTime24('00:00'), true);
  assert.equal(isValidTime24('09:00'), true);
  assert.equal(isValidTime24('13:30'), true);
  assert.equal(isValidTime24('23:59'), true);
  assert.equal(isValidTime24('24:00'), false);
  assert.equal(isValidTime24('12:60'), false);
  assert.equal(isValidTime24('9:00'), false);

  // Exact 48 hours -> 2 days
  assert.equal(calculateRentalDays('2026-11-28', '2026-11-30', '10:00', '10:00'), 2);
  // 51h30 -> rounds up to 3 billable 24h days
  assert.equal(calculateRentalDays('2026-11-28', '2026-11-30', '10:00', '13:30'), 3);
  // 44 hours -> 2 days
  assert.equal(calculateRentalDays('2026-11-28', '2026-11-30', '14:00', '10:00'), 2);
  // Same-day 09:00 -> 18:00 -> 1 day
  assert.equal(calculateRentalDays('2026-11-28', '2026-11-28', '09:00', '18:00'), 1);
  // Return time earlier or equal on same day -> null
  assert.equal(calculateRentalDays('2026-11-28', '2026-11-28', '18:00', '09:00'), null);
  assert.equal(calculateRentalDays('2026-11-28', '2026-11-28', '10:00', '10:00'), null);
  assert.equal(isReturnDateTimeValid('2026-11-28', '18:00', '2026-11-28', '09:00'), false);
  assert.equal(isReturnDateTimeValid('2026-11-28', '09:00', '2026-11-28', '18:00'), true);
});

test('calculatePriceBreakdown totals base rate, daily insurance, per_day and flat extras accurately', () => {
  const result = calculatePriceBreakdown({
    dailyPrice: 420,
    days: 4,
    insuranceDailyPrice: 90,
    extras: [
      { id: 1, code: 'gps', name: 'GPS Maroc', price: 40, pricing_type: 'per_day' },
      { id: 2, code: 'airport', name: 'Livraison Aéroport', price: 150, pricing_type: 'flat' },
    ],
  });

  assert.equal(result.days, 4);
  assert.equal(result.basePrice, 1680);
  assert.equal(result.insurancePrice, 360);
  assert.equal(result.extrasItems[0].line_total, 160);
  assert.equal(result.extrasItems[1].line_total, 150);
  assert.equal(result.extrasPrice, 310);
  assert.equal(result.totalPrice, 2350);
});

test('datesOverlap detects partial, exact, and enclosing overlaps while permitting back-to-back handoffs', () => {
  assert.equal(datesOverlap('2026-12-01', '2026-12-05', '2026-12-03', '2026-12-08'), true);
  assert.equal(datesOverlap('2026-12-01', '2026-12-05', '2026-12-01', '2026-12-05'), true);
  assert.equal(datesOverlap('2026-12-01', '2026-12-10', '2026-12-04', '2026-12-06'), true);
  // Adjacent checkout/pickup on Dec 5 should not overlap
  assert.equal(datesOverlap('2026-12-01', '2026-12-05', '2026-12-05', '2026-12-09'), false);
  assert.equal(datesOverlap('2026-12-10', '2026-12-12', '2026-12-01', '2026-12-05'), false);
});

test('checkVehiclePeriodConflicts keeps vehicles available even when already booked while still checking maintenance and strict mode', () => {
  const reservations = [
    {
      id: 1,
      pickup_date: '2026-12-01',
      return_date: '2026-12-05',
      status: 'confirmed' as const,
      reference: 'BNL-2026-100001',
    },
    {
      id: 2,
      pickup_date: '2026-12-01',
      return_date: '2026-12-05',
      status: 'ongoing' as const,
      reference: 'BNL-2026-100002',
    },
  ];
  const maintenanceSchedules = [
    {
      id: 1,
      start_date: '2026-12-18',
      end_date: '2026-12-20',
      status: 'scheduled' as const,
      title: 'Révision 30 000 km',
    },
  ];

  // Default behavior: overlapping active reservations still keep car available
  const overlapRes = checkVehiclePeriodConflicts({
    pickupDate: '2026-12-02',
    returnDate: '2026-12-04',
    reservations,
    maintenanceSchedules,
  });
  assert.equal(overlapRes.available, true);
  assert.equal(overlapRes.reason, null);

  // Strict opt-in mode still detects reservation overlap
  const strictOverlap = checkVehiclePeriodConflicts({
    pickupDate: '2026-12-04',
    returnDate: '2026-12-07',
    reservations,
    maintenanceSchedules,
    allowOverlappingReservations: false,
  });
  assert.equal(strictOverlap.available, false);
  assert.equal(strictOverlap.reason, 'reservation_overlap');
  assert.equal(strictOverlap.conflictingReference, 'BNL-2026-100001');

  // Invalid date range still fails
  const invalidRange = checkVehiclePeriodConflicts({
    pickupDate: '2026-12-10',
    returnDate: '2026-12-05',
    reservations,
    maintenanceSchedules,
  });
  assert.equal(invalidRange.available, false);
  assert.equal(invalidRange.reason, 'invalid_dates');

  // Active maintenance window still blocks booking
  const onMaint = checkVehiclePeriodConflicts({
    pickupDate: '2026-12-17',
    returnDate: '2026-12-19',
    reservations,
    maintenanceSchedules,
  });
  assert.equal(onMaint.available, false);
  assert.equal(onMaint.reason, 'maintenance_overlap');
});

test('validators and reference formatter behave deterministically', () => {
  assert.equal(
    generateReservationReference(new Date('2026-11-20T00:00:00Z'), '482910'),
    'BNL-2026-482910'
  );
  assert.equal(isValidEmail('client@bnloc.ma'), true);
  assert.equal(isValidEmail('not-an-email'), false);
  assert.equal(isValidPhone('+212 6 61 23 45 67'), true);
  assert.equal(isValidPhone('123'), false);
  assert.match(formatMAD(1650, 'fr'), /1.*650 MAD/);
  assert.match(formatMAD(1650, 'en'), /1,650 MAD/);
  assert.match(formatMAD(1650, 'ar'), /درهم/);
});

test('deliveryFee and multi-currency conversion calculate accurately', async () => {
  const { formatCurrency } = await import('./rentalLogic');
  const res = calculatePriceBreakdown({
    dailyPrice: 1400,
    days: 2,
    insuranceDailyPrice: 150,
    deliveryFee: 150,
  });
  assert.equal(res.basePrice, 2800);
  assert.equal(res.insurancePrice, 300);
  assert.equal(res.deliveryFee, 150);
  assert.equal(res.totalPrice, 3250);

  assert.equal(formatCurrency(1000, 'EUR', { EUR: 0.093, USD: 0.1, GBP: 0.079 }, 'fr'), '93 €');
  assert.equal(formatCurrency(1000, 'USD', { EUR: 0.093, USD: 0.1, GBP: 0.079 }, 'en'), '$100');
  assert.equal(formatCurrency(1000, 'GBP', { EUR: 0.093, USD: 0.1, GBP: 0.079 }, 'en'), '£79');
});

test('calculateLocationFees calculates pickup and return delivery fees separately (Marrakech FREE, Casablanca 700 DH, Agadir 600 DH)', () => {
  const locations: DeliveryLocationItem[] = [
    { id: 'loc-rak', name: 'Aéroport Marrakech Menara', type: 'Aéroport', fee: 0, active: true },
    { id: 'loc-hotel', name: 'Hôtel / Riad (Marrakech)', type: 'Hôtel', fee: 0, active: true },
    { id: 'loc-train', name: 'Gare de Marrakech', type: 'Gare', fee: 0, active: true },
    { id: 'loc-agency', name: 'Agence BN.LOC', type: 'Agence', fee: 0, active: true },
    { id: 'loc-cmn', name: 'Aéroport Mohammed V (Casablanca)', type: 'Aéroport', fee: 700, active: true },
    { id: 'loc-aga', name: 'Aéroport Agadir Al Massira', type: 'Aéroport', fee: 600, active: true },
  ];

  // 1. Marrakech – FREE DELIVERY (0 DH) for all combinations
  const rAirportSame = calculateLocationFees(
    'Aéroport Marrakech Menara',
    'Aéroport Marrakech Menara',
    locations
  );
  assert.equal(rAirportSame.pickupFee, 0);
  assert.equal(rAirportSame.effectiveReturnFee, 0);
  assert.equal(rAirportSame.totalLocationFee, 0);

  const rHotelSame = calculateLocationFees(
    'Hôtel / Riad : La Mamounia',
    'Hôtel / Riad : Royal Mansour',
    locations
  );
  assert.equal(rHotelSame.pickupFee, 0);
  assert.equal(rHotelSame.effectiveReturnFee, 0);
  assert.equal(rHotelSame.totalLocationFee, 0);

  const rHotelToTrain = calculateLocationFees(
    'Hôtel / Riad : La Mamounia',
    'Gare de Marrakech',
    locations
  );
  assert.equal(rHotelToTrain.pickupFee, 0);
  assert.equal(rHotelToTrain.effectiveReturnFee, 0);
  assert.equal(rHotelToTrain.totalLocationFee, 0);

  // 2. Casablanca Airport: 700 DH pickup, 700 DH return (1,400 DH total)
  const rCasaSame = calculateLocationFees(
    'Aéroport Mohammed V (Casablanca)',
    'Aéroport Mohammed V (Casablanca)',
    locations
  );
  assert.equal(rCasaSame.pickupFee, 700);
  assert.equal(rCasaSame.effectiveReturnFee, 700);
  assert.equal(rCasaSame.totalLocationFee, 1400);

  // 3. Agadir Airport: 600 DH pickup, 600 DH return (1,200 DH total)
  const rAgadirSame = calculateLocationFees(
    'Aéroport Agadir Al Massira',
    'Aéroport Agadir Al Massira',
    locations
  );
  assert.equal(rAgadirSame.pickupFee, 600);
  assert.equal(rAgadirSame.effectiveReturnFee, 600);
  assert.equal(rAgadirSame.totalLocationFee, 1200);

  // 4. Different pickup & return locations: add both applicable fees
  const rMarrakechToCasa = calculateLocationFees(
    'Aéroport Marrakech Menara',
    'Aéroport Mohammed V (Casablanca)',
    locations
  );
  assert.equal(rMarrakechToCasa.pickupFee, 0);
  assert.equal(rMarrakechToCasa.effectiveReturnFee, 700);
  assert.equal(rMarrakechToCasa.totalLocationFee, 700);

  const rCasaToMarrakech = calculateLocationFees(
    'Aéroport Mohammed V (Casablanca)',
    'Hôtel / Riad : La Mamounia',
    locations
  );
  assert.equal(rCasaToMarrakech.pickupFee, 700);
  assert.equal(rCasaToMarrakech.effectiveReturnFee, 0);
  assert.equal(rCasaToMarrakech.totalLocationFee, 700);

  const rMarrakechToAgadir = calculateLocationFees(
    'Gare de Marrakech',
    'Aéroport Agadir Al Massira',
    locations
  );
  assert.equal(rMarrakechToAgadir.pickupFee, 0);
  assert.equal(rMarrakechToAgadir.effectiveReturnFee, 600);
  assert.equal(rMarrakechToAgadir.totalLocationFee, 600);

  const rCasaToAgadir = calculateLocationFees(
    'Aéroport Mohammed V (Casablanca)',
    'Aéroport Agadir Al Massira',
    locations
  );
  assert.equal(rCasaToAgadir.pickupFee, 700);
  assert.equal(rCasaToAgadir.effectiveReturnFee, 600);
  assert.equal(rCasaToAgadir.totalLocationFee, 1300);

  // 5. Fallback defaults without configured locations match the exact same rules
  assert.equal(
    calculateLocationFees('Aéroport Mohammed V (Casablanca)', 'Aéroport Mohammed V (Casablanca)', [])
      .totalLocationFee,
    1400
  );
  assert.equal(
    calculateLocationFees('Aéroport Agadir Al Massira', 'Aéroport Agadir Al Massira', [])
      .totalLocationFee,
    1200
  );
  assert.equal(
    calculateLocationFees('Hôtel / Riad : La Mamounia', 'Gare de Marrakech', []).totalLocationFee,
    0
  );

  // 6. Custom admin-edited fee propagates immediately to both pickup & return
  const editedLocations = locations.map((l) =>
    l.id === 'loc-cmn' ? { ...l, fee: 750 } : l
  );
  assert.equal(
    calculateLocationFees(
      'Aéroport Mohammed V (Casablanca)',
      'Aéroport Mohammed V (Casablanca)',
      editedLocations
    ).totalLocationFee,
    1500
  );
});

test('getDurationDiscountPercent and calculatePriceBreakdown apply tiered long-rental discounts', () => {
  assert.equal(getDurationDiscountPercent(3), 0);
  assert.equal(getDurationDiscountPercent(7), 0);
  assert.equal(getDurationDiscountPercent(10), 0);
  assert.equal(getDurationDiscountPercent(11), 10);
  assert.equal(getDurationDiscountPercent(14), 15);
  assert.equal(getDurationDiscountPercent(30), 20);

  const sevenDays = calculatePriceBreakdown({
    dailyPrice: 400,
    days: 7,
    insuranceDailyPrice: 100,
    insuranceCode: 'standard',
  });
  assert.equal(sevenDays.basePrice, 2800);
  assert.equal(sevenDays.discountPercent, 0);
  assert.equal(sevenDays.discountAmount, 0);
  assert.equal(sevenDays.discountedBasePrice, 2800);
  assert.equal(sevenDays.insurancePrice, 700);
  assert.equal(sevenDays.totalPrice, 3500);

  const elevenDays = calculatePriceBreakdown({
    dailyPrice: 400,
    days: 11,
    insuranceDailyPrice: 100,
    insuranceCode: 'standard',
  });
  assert.equal(elevenDays.basePrice, 4400);
  assert.equal(elevenDays.discountPercent, 10);
  assert.equal(elevenDays.discountAmount, 440);
  assert.equal(elevenDays.discountedBasePrice, 3960);
  assert.equal(elevenDays.insuranceDiscountPercent, 10);
  assert.equal(elevenDays.insurancePrice, 990);
  assert.equal(elevenDays.totalPrice, 4950);

  const thirtyDaysWithCdw = calculatePriceBreakdown({
    dailyPrice: 500,
    days: 30,
    insuranceDailyPrice: 150,
    insuranceCode: 'standard',
  });
  assert.equal(thirtyDaysWithCdw.discountPercent, 20);
  assert.equal(thirtyDaysWithCdw.discountAmount, 3000);
  assert.equal(thirtyDaysWithCdw.discountedBasePrice, 12000);
  assert.equal(thirtyDaysWithCdw.insuranceDiscountPercent, 25);
  assert.equal(thirtyDaysWithCdw.insurancePrice, 3375); // 150*30 = 4500 - 25% = 3375
  assert.equal(thirtyDaysWithCdw.totalPrice, 15375);

  // Thirty days with Basic Insurance has NO DISCOUNT EVER
  const thirtyDaysBasic = calculatePriceBreakdown({
    dailyPrice: 500,
    days: 30,
    insuranceDailyPrice: 0,
    insuranceCode: 'basic',
  });
  assert.equal(thirtyDaysBasic.discountPercent, 0);
  assert.equal(thirtyDaysBasic.discountAmount, 0);
  assert.equal(thirtyDaysBasic.discountedBasePrice, 15000);
  assert.equal(thirtyDaysBasic.insurancePrice, 0);
  assert.equal(thirtyDaysBasic.totalPrice, 15000);
});

test('isDateOccupied and hasRangeConflict accurately reflect booked ranges and handoff days', () => {
  const ranges = [
    { start_date: '2026-12-05', end_date: '2026-12-08', type: 'reservation' },
    { start_date: '2026-12-15', end_date: '2026-12-15', type: 'maintenance' },
  ];
  assert.equal(isDateOccupied('2026-12-04', ranges), false);
  assert.equal(isDateOccupied('2026-12-05', ranges), true);
  assert.equal(isDateOccupied('2026-12-07', ranges), true);
  assert.equal(isDateOccupied('2026-12-08', ranges), false);
  assert.equal(isDateOccupied('2026-12-15', ranges), true);

  assert.equal(hasRangeConflict('2026-12-01', '2026-12-05', ranges), false);
  assert.equal(hasRangeConflict('2026-12-08', '2026-12-10', ranges), false);
  assert.equal(hasRangeConflict('2026-12-04', '2026-12-09', ranges), true);
  assert.equal(hasRangeConflict('2026-12-14', '2026-12-16', ranges), true);
});

test('calculatePriceBreakdown calculates insurance duration-based discounts correctly across all tiers', () => {
  // 1–10 days: 0% discount
  const r1 = calculatePriceBreakdown({ dailyPrice: 400, days: 5, insuranceDailyPrice: 150, insuranceCode: 'standard' });
  assert.equal(r1.insuranceDiscountPercent, 0);

  // 11–14 days: 10% discount
  const r2 = calculatePriceBreakdown({ dailyPrice: 400, days: 12, insuranceDailyPrice: 150, insuranceCode: 'standard' });
  assert.equal(r2.insuranceDiscountPercent, 10);

  // 15–20 days: 15% discount
  const r3 = calculatePriceBreakdown({ dailyPrice: 400, days: 18, insuranceDailyPrice: 150, insuranceCode: 'standard' });
  assert.equal(r3.insuranceDiscountPercent, 15);

  // 21–29 days: 20% discount
  const r4 = calculatePriceBreakdown({ dailyPrice: 400, days: 25, insuranceDailyPrice: 300, insuranceCode: 'premium' });
  assert.equal(r4.insuranceDiscountPercent, 20);

  // 30 days or more: 25% discount
  const r5 = calculatePriceBreakdown({ dailyPrice: 400, days: 30, insuranceDailyPrice: 300, insuranceCode: 'premium' });
  assert.equal(r5.insuranceDiscountPercent, 25);

  // Basic Insurance remains strictly FREE (0%) regardless of duration with no discount calculations
  const rBasic = calculatePriceBreakdown({ dailyPrice: 400, days: 30, insuranceDailyPrice: 0, insuranceCode: 'basic' });
  assert.equal(rBasic.insuranceDailyPrice, 0);
  assert.equal(rBasic.insuranceOriginalPrice, 0);
  assert.equal(rBasic.insuranceDiscountPercent, 0);
  assert.equal(rBasic.insuranceDiscountAmount, 0);
  assert.equal(rBasic.insurancePrice, 0);

  // Even if a discount percent is explicitly provided, Basic Insurance never receives any discount
  const rBasicForced = calculatePriceBreakdown({ dailyPrice: 400, days: 30, insuranceDailyPrice: 0, insuranceCode: 'basic', insuranceDiscountPercent: 25 });
  assert.equal(rBasicForced.insuranceDailyPrice, 0);
  assert.equal(rBasicForced.insuranceOriginalPrice, 0);
  assert.equal(rBasicForced.insuranceDiscountPercent, 0);
  assert.equal(rBasicForced.insuranceDiscountAmount, 0);
  assert.equal(rBasicForced.insurancePrice, 0);

  // Both car discount and insurance duration discount are calculated independently
  // e.g. 14 days: Car gets 15% discount (14-29 days), CDW gets 10% discount (11-14 days)
  const r14 = calculatePriceBreakdown({ dailyPrice: 500, days: 14, insuranceDailyPrice: 150, insuranceCode: 'standard' });
  assert.equal(r14.basePrice, 7000);
  assert.equal(r14.discountPercent, 15);
  assert.equal(r14.discountAmount, 1050);
  assert.equal(r14.discountedBasePrice, 5950);
  assert.equal(r14.insuranceOriginalPrice, 2100);
  assert.equal(r14.insuranceDiscountPercent, 10);
  assert.equal(r14.insuranceDiscountAmount, 210);
  assert.equal(r14.insurancePrice, 1890);
  assert.equal(r14.totalPrice, 5950 + 1890);
});

