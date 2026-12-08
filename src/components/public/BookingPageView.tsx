import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Shield,
  AlertCircle,
  MessageCircle,
  Printer,
  Download,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Copy,
  X,
} from 'lucide-react';
import type {
  Currency,
  InsuranceOption,
  Language,
  Reservation,
  TransmissionType,
  Vehicle,
  VehicleTransmissionOption,
  WebsiteSettings,
} from '../../types/rental';
import {
  calculateLocationFees,
  calculatePriceBreakdown,
  calculateRentalDays,
  formatCurrency,
  type CurrencyRates,
} from '../../lib/rentalLogic';
import { apiFetch, ApiError } from '../../lib/api';
import { renderBrandGold } from '../common/BrandGoldText';
import {
  PUBLIC_COPY,
  getCategoryBadgeStyle,
  getInsuranceBullets,
  getInsuranceSubtitle,
  translateCategory,
  translateLocation,
  translateShortTransmission,
  translateTransmission,
} from '../../i18n/publicCopy';
import { SafeImage } from '../common/SafeImage';
import { buildVehicleImageAlt } from '../../seo/seoConfig';
import {
  ReservationReceipt,
  buildPlainTextReceipt,
  downloadReservationReceiptPdf,
} from '../common/ReservationReceipt';
import { DynamicBookingCalendar } from './DynamicBookingCalendar';
import { LocationDropdown } from './LocationDropdown';
import { HotelSearchField } from '../common/HotelSearchField';
import { LOCATIONS, matchLocationIdOrEmpty, type LocationId, type LocationOption } from '../../data/locations';

interface BookingPageViewProps {
  vehicles: Vehicle[];
  initialVehicleId: number | null;
  initialTransmission?: TransmissionType | null;
  insuranceOptions: InsuranceOption[];
  settings: WebsiteSettings;
  lang: Language;
  currency: Currency;
  rates: CurrencyRates;
  initialPickupDate: string;
  initialReturnDate: string;
  initialLocation: string;
  initialReturnLocation?: string;
  initialHotelAddress?: string;
  initialReturnHotelAddress?: string;
  onBackToFleet: () => void;
  onBookingCreated: () => void;
}

export function BookingPageView({
  vehicles,
  initialVehicleId,
  initialTransmission,
  insuranceOptions,
  settings,
  lang,
  currency,
  rates,
  initialPickupDate,
  initialReturnDate,
  initialLocation,
  initialReturnLocation = '',
  initialHotelAddress = '',
  initialReturnHotelAddress = '',
  onBackToFleet,
  onBookingCreated,
}: BookingPageViewProps) {
  const copy = PUBLIC_COPY[lang].booking;

  const availLabel =
    lang === 'en' ? 'Available' : lang === 'ar' ? 'متوفرة' : 'Disponible';
  const unavailLabel =
    lang === 'en' ? 'Not Available' : lang === 'ar' ? 'غير متوفرة' : 'Indisponible';

  const defaultVehicle =
    vehicles.find((v) => v.id === initialVehicleId) ||
    vehicles.find((v) => v.status !== 'maintenance' && v.is_available_for_dates !== false) ||
    vehicles[0];

  const [selectedVehicleId, setSelectedVehicleId] = useState<number>(defaultVehicle?.id || 0);
  const [pickerVehicles, setPickerVehicles] = useState<Vehicle[]>(vehicles);
  const [liveTransMap, setLiveTransMap] = useState<Record<number, VehicleTransmissionOption[]>>({});
  const [selectedTransmission, setSelectedTransmission] = useState<TransmissionType>(
    initialTransmission || defaultVehicle?.transmission || 'Manuelle'
  );
  const [showPicker, setShowPicker] = useState(false);

  const [pickupDate, setPickupDate] = useState(initialPickupDate);
  const [returnDate, setReturnDate] = useState(initialReturnDate);
  const [pickupTime, setPickupTime] = useState('10:00');
  const [returnTime, setReturnTime] = useState('10:00');

  const initialPickupId = matchLocationIdOrEmpty(initialLocation);
  const initialReturnId = matchLocationIdOrEmpty(initialReturnLocation || '');

  const [pickupLocationId, setPickupLocationId] = useState<LocationId | ''>(initialPickupId);
  const [returnLocationId, setReturnLocationId] = useState<LocationId | ''>(initialReturnId);
  const [hotelAddress, setHotelAddress] = useState(initialHotelAddress);
  const [returnHotelAddress, setReturnHotelAddress] = useState(initialReturnHotelAddress);
  const [pickupLocError, setPickupLocError] = useState<string | null>(null);
  const [returnLocError, setReturnLocError] = useState<string | null>(null);
  const [pickupHotelError, setPickupHotelError] = useState<string | null>(null);
  const [returnHotelError, setReturnHotelError] = useState<string | null>(null);

  const selectedPickupLoc = useMemo(
    () => LOCATIONS.find((l) => l.id === pickupLocationId) || null,
    [pickupLocationId]
  );
  const selectedReturnLoc = useMemo(
    () => LOCATIONS.find((l) => l.id === returnLocationId) || null,
    [returnLocationId]
  );
  const pickupLocationName = selectedPickupLoc?.name || '';
  const returnLocationName = selectedReturnLoc?.name || '';

  // Customer info
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [flightNumber, setFlightNumber] = useState('');
  const [message, setMessage] = useState('');

  // Insurance selection
  const [insuranceId, setInsuranceId] = useState<number>(insuranceOptions[0]?.id || 0);

  // Availability + submission
  const [availState, setAvailState] = useState<{
    checking: boolean;
    available: boolean;
    reason: string | null;
  }>({ checking: false, available: true, reason: null });
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<Reservation | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [copiedReceipt, setCopiedReceipt] = useState(false);

  const appliedInitialRef = useRef<string>('');
  useEffect(() => {
    if (!initialVehicleId || !vehicles.some((v) => v.id === initialVehicleId)) return;
    const key = `${initialVehicleId}:${initialTransmission || ''}`;
    if (appliedInitialRef.current === key) return;
    appliedInitialRef.current = key;
    setSelectedVehicleId(initialVehicleId);
    if (initialTransmission) {
      setSelectedTransmission(initialTransmission);
    }
  }, [initialVehicleId, initialTransmission, vehicles]);

  useEffect(() => {
    if (!insuranceId && insuranceOptions[0]) {
      setInsuranceId(insuranceOptions[0].id);
    }
  }, [insuranceOptions, insuranceId]);

  useEffect(() => {
    setPickerVehicles(vehicles);
  }, [vehicles]);

  useEffect(() => {
    if (!pickupDate || !returnDate) return;
    let cancelled = false;
    apiFetch<{ vehicles: Vehicle[] }>(
      `/api/public/vehicles?pickup_date=${encodeURIComponent(pickupDate)}&return_date=${encodeURIComponent(
        returnDate
      )}`
    )
      .then((res) => {
        if (!cancelled && Array.isArray(res.vehicles)) {
          setPickerVehicles(res.vehicles);
          setLiveTransMap((prev) => {
            const next = { ...prev };
            for (const v of res.vehicles) {
              if (v.transmissions) {
                next[v.id] = v.transmissions;
              }
            }
            return next;
          });
        }
      })
      .catch(() => {
        // Keep existing vehicle list if refresh fails
      });
    return () => {
      cancelled = true;
    };
  }, [pickupDate, returnDate]);

  const vehicle =
    pickerVehicles.find((v) => v.id === selectedVehicleId) ||
    vehicles.find((v) => v.id === selectedVehicleId) ||
    pickerVehicles[0] ||
    vehicles[0];

  const enabledTransmissions = useMemo<VehicleTransmissionOption[]>(() => {
    if (!vehicle) return [];
    const raw = liveTransMap[vehicle.id] || vehicle.transmissions || [];
    const enabled = raw.filter((t) => t.enabled);
    if (enabled.length > 0) return enabled;
    return [
      {
        transmission: vehicle.transmission,
        enabled: true,
        daily_price: vehicle.daily_price,
        status: vehicle.status,
        images: [],
        is_available_for_dates: vehicle.is_available_for_dates,
      },
    ];
  }, [vehicle, liveTransMap]);

  const availableTransmissions = useMemo(
    () =>
      enabledTransmissions.filter(
        (t) => t.status !== 'maintenance' && t.is_available_for_dates !== false
      ),
    [enabledTransmissions]
  );

  const selectableTransmissions =
    availableTransmissions.length > 0 ? availableTransmissions : enabledTransmissions;

  useEffect(() => {
    if (!vehicle) return;
    setSelectedTransmission((prev) => {
      if (selectableTransmissions.some((t) => t.transmission === prev)) {
        return prev;
      }
      return selectableTransmissions[0]?.transmission || vehicle.transmission;
    });
  }, [vehicle, selectableTransmissions]);

  const activeTransOpt =
    selectableTransmissions.find((t) => t.transmission === selectedTransmission) ||
    selectableTransmissions[0];
  const activeTransmission = activeTransOpt?.transmission || vehicle?.transmission || 'Manuelle';
  const activeDailyPrice = activeTransOpt?.daily_price ?? vehicle?.daily_price ?? 0;
  const activeVehicleImage = activeTransOpt?.images?.[0] || vehicle?.images?.[0];

  useEffect(() => {
    if (!vehicle || !pickupDate || !returnDate) return;
    let cancelled = false;
    setAvailState((s) => ({ ...s, checking: true }));
    apiFetch<{
      available: boolean;
      reason: string | null;
      transmissions?: VehicleTransmissionOption[];
    }>(
      `/api/public/vehicles/${vehicle.id}/availability?pickup_date=${encodeURIComponent(
        pickupDate
      )}&return_date=${encodeURIComponent(returnDate)}&transmission=${encodeURIComponent(
        activeTransmission
      )}`
    )
      .then((res) => {
        if (!cancelled) {
          setAvailState({ checking: false, available: res.available, reason: res.reason });
          if (Array.isArray(res.transmissions)) {
            setLiveTransMap((prev) => ({ ...prev, [vehicle.id]: res.transmissions! }));
          }
        }
      })
      .catch(() => {
        if (!cancelled) setAvailState({ checking: false, available: true, reason: null });
      });
    return () => {
      cancelled = true;
    };
  }, [vehicle?.id, pickupDate, returnDate, activeTransmission]);

  const days = useMemo(() => {
    const d = calculateRentalDays(pickupDate, returnDate, pickupTime, returnTime);
    return d ?? 1;
  }, [pickupDate, returnDate, pickupTime, returnTime]);

  const selectedInsurance = useMemo(
    () => insuranceOptions.find((i) => i.id === insuranceId) || insuranceOptions[0],
    [insuranceOptions, insuranceId]
  );

  const getInsName = (ins: InsuranceOption | undefined) => {
    if (!ins) {
      return lang === 'en'
        ? 'Basic Insurance (Included)'
        : lang === 'ar'
          ? 'التأمين الأساسي (مشمول)'
          : 'Assurance Basique (Incluse)';
    }
    if (lang === 'en') return ins.name_en || ins.name_fr;
    if (lang === 'ar') return ins.name_ar || ins.name_fr;
    return ins.name_fr;
  };

  const pickupIsHotel = selectedPickupLoc?.type === 'hotel';
  const returnIsHotel = selectedReturnLoc?.type === 'hotel';

  const resolvedPickupLocation = pickupIsHotel
    ? hotelAddress.trim()
      ? `Hôtel / Riad : ${hotelAddress.trim()}`
      : pickupLocationName
    : pickupLocationName;

  const resolvedReturnLocation = returnIsHotel
    ? returnHotelAddress.trim()
      ? `Hôtel / Riad : ${returnHotelAddress.trim()}`
      : returnLocationName
    : returnLocationName;

  const locationPricing = useMemo(
    () =>
      calculateLocationFees(
        resolvedPickupLocation,
        resolvedReturnLocation,
        settings.delivery_locations || [],
        {
          airportEnabled: settings.airport_delivery_enabled,
          airportFallbackFee: settings.airport_delivery_fee,
          hotelEnabled: settings.hotel_delivery_enabled,
          hotelFallbackFee: settings.hotel_delivery_fee,
        }
      ),
    [
      resolvedPickupLocation,
      resolvedReturnLocation,
      settings.delivery_locations,
      settings.airport_delivery_enabled,
      settings.airport_delivery_fee,
      settings.hotel_delivery_enabled,
      settings.hotel_delivery_fee,
    ]
  );

  const breakdown = useMemo(
    () =>
      calculatePriceBreakdown({
        dailyPrice: activeDailyPrice,
        days,
        insuranceDailyPrice: selectedInsurance?.daily_price || 0,
        insuranceCode: selectedInsurance?.code,
        insuranceName: selectedInsurance?.name_fr,
        deliveryFee: locationPricing.totalLocationFee,
      }),
    [
      activeDailyPrice,
      days,
      selectedInsurance?.daily_price,
      selectedInsurance?.code,
      selectedInsurance?.name_fr,
      locationPricing.totalLocationFee,
    ]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicle) return;
    setErrorMsg(null);
    setPickupLocError(null);
    setReturnLocError(null);
    setPickupHotelError(null);
    setReturnHotelError(null);

    if (calculateRentalDays(pickupDate, returnDate) === null) {
      setErrorMsg(copy.errDates);
      return;
    }

    if (calculateRentalDays(pickupDate, returnDate, pickupTime, returnTime) === null) {
      setErrorMsg(copy.errDateTime);
      return;
    }

    if (availableTransmissions.length === 0) {
      setErrorMsg(copy.noTransmissionAvailable);
      return;
    }

    if (!availState.available) {
      setErrorMsg(copy.transmissionConflict || copy.reservationConflict);
      return;
    }

    let hasLocError = false;
    if (!selectedPickupLoc) {
      setPickupLocError(copy.errPickupLocation);
      hasLocError = true;
    }
    if (!selectedReturnLoc) {
      setReturnLocError(copy.errReturnLocation);
      hasLocError = true;
    }
    if (pickupIsHotel && !hotelAddress.trim()) {
      setPickupHotelError(copy.errHotel);
      hasLocError = true;
    }
    if (returnIsHotel && !returnHotelAddress.trim()) {
      setReturnHotelError(copy.errReturnHotel);
      hasLocError = true;
    }
    if (hasLocError) {
      return;
    }

    if (!fullName.trim() || !phone.trim()) {
      setErrorMsg(copy.errNamePhone);
      return;
    }

    const deliveryType: 'agency' | 'airport' | 'hotel' =
      selectedPickupLoc?.type === 'airport' || selectedReturnLoc?.type === 'airport'
        ? 'airport'
        : pickupIsHotel || returnIsHotel
          ? 'hotel'
          : 'agency';

    setSubmitting(true);
    try {
      const payload = {
        vehicle_id: vehicle.id,
        transmission: activeTransmission,
        pickup_date: pickupDate,
        return_date: returnDate,
        pickup_time: pickupTime,
        return_time: returnTime,
        pickup_location: resolvedPickupLocation,
        return_location: resolvedReturnLocation,
        delivery_type: deliveryType,
        full_name: fullName.trim(),
        phone: phone.trim(),
        email: email.trim(),
        flight_number: flightNumber.trim(),
        notes: message.trim(),
        insurance_option_id: selectedInsurance?.id || null,
      };
      const data = await apiFetch<{ reservation: Reservation }>('/api/public/reservations', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setConfirmed(data.reservation);
      onBookingCreated();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : copy.errGeneric);
    } finally {
      setSubmitting(false);
    }
  };

  const transLabel = translateTransmission(activeTransmission, lang);
  const waClean = settings.whatsapp.replace(/[^\d]/g, '');
  const waLocationsText =
    resolvedReturnLocation !== resolvedPickupLocation
      ? `${translateLocation(resolvedPickupLocation, lang)} → ${translateLocation(resolvedReturnLocation, lang)}`
      : translateLocation(resolvedPickupLocation, lang);
  const waBookingMessage =
    lang === 'en'
      ? `Hello BN.LOC, I would like to book ${vehicle?.name || 'a car'} (${transLabel}) from ${pickupDate} (${pickupTime}) to ${returnDate} (${returnTime}) - ${waLocationsText}. Estimated total: ${breakdown.totalPrice} MAD.`
      : lang === 'ar'
        ? `مرحباً BN.LOC، أرغب في حجز ${vehicle?.name || 'سيارة'} (${transLabel}) من ${pickupDate} (${pickupTime}) إلى ${returnDate} (${returnTime}) - ${waLocationsText}. المجموع التقديري: ${breakdown.totalPrice} درهم.`
        : `Bonjour BN.LOC, je souhaite réserver ${vehicle?.name || 'une voiture'} (${transLabel}) du ${pickupDate} (${pickupTime}) au ${returnDate} (${returnTime}) - ${waLocationsText}. Total estimé : ${breakdown.totalPrice} MAD.`;
  const waHref = `https://wa.me/${waClean}?text=${encodeURIComponent(waBookingMessage)}`;

  if (!vehicle) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center text-slate-500">
        {copy.noVehicles}
      </div>
    );
  }

  // Confirmed booking screen
  if (confirmed) {
    const receiptProps = {
      reservation: confirmed,
      fallbackClientName: fullName.trim() || 'Client',
      fallbackVehicleName: vehicle.name,
      fallbackPickupTime: pickupTime,
      fallbackReturnTime: returnTime,
      settings,
      currency,
      lang,
    };

    const confirmedInsuranceOption = insuranceOptions.find(
      (opt) => opt.id === confirmed.insurance_option_id || opt.name_fr === confirmed.insurance_name
    );
    const confirmedInsuranceDisplay = confirmedInsuranceOption
      ? getInsName(confirmedInsuranceOption)
      : confirmed.insurance_name;

    const confirmedTransText = confirmed.transmission
      ? translateTransmission(confirmed.transmission, lang)
      : '';
    const waConfirmMessage =
      lang === 'en'
        ? `Hello BN.LOC, I just submitted reservation ${confirmed.reference} for ${confirmed.vehicle_name || vehicle.name}${confirmedTransText ? ` (${confirmedTransText})` : ''} (${confirmed.pickup_date} → ${confirmed.return_date}).`
        : lang === 'ar'
          ? `مرحباً BN.LOC، لقد أرسلت للتو طلب الحجز رقم ${confirmed.reference} لسيارة ${confirmed.vehicle_name || vehicle.name}${confirmedTransText ? ` (${confirmedTransText})` : ''} (${confirmed.pickup_date} → ${confirmed.return_date}).`
          : `Bonjour BN.LOC, je viens de soumettre la réservation ${confirmed.reference} pour ${confirmed.vehicle_name || vehicle.name}${confirmedTransText ? ` (${confirmedTransText})` : ''} (${confirmed.pickup_date} → ${confirmed.return_date}).`;

    const handleCopyReceipt = async () => {
      try {
        await navigator.clipboard.writeText(buildPlainTextReceipt(receiptProps));
        setCopiedReceipt(true);
        setTimeout(() => setCopiedReceipt(false), 2200);
      } catch {
        // Clipboard may be unavailable in restricted contexts
      }
    };

    return (
      <div className="max-w-2xl mx-auto px-4 py-10 sm:py-14">
        <div className="bg-[#141414] rounded-2xl border border-[#262626] shadow-xl p-6 sm:p-8 space-y-6 no-print">
          <div className="text-center space-y-3">
            <div className="w-16 h-16 rounded-full bg-[#046C4E]/20 border border-[#046C4E]/40 text-[#34D399] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <h1 className="text-2xl font-extrabold text-white">{copy.confirmedTitle}</h1>
            <p className="text-sm text-slate-400 max-w-md mx-auto">{copy.confirmedSubtitle}</p>
            <div
              dir="ltr"
              className="inline-block px-5 py-2.5 rounded-xl bg-[#1C1C1C] border border-[#D9B44A]/40 text-[#D9B44A] font-mono text-lg font-bold tracking-wider"
            >
              {confirmed.reference}
            </div>
          </div>

          <div className="bg-[#1C1C1C] border border-[#2C2C2C] rounded-xl p-4 sm:p-5 space-y-2.5 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">{copy.vehicleLabel}</span>
              <span className="font-bold text-white text-end">
                {confirmed.vehicle_name || vehicle.name}
              </span>
            </div>
            {confirmed.transmission && (
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">{copy.transmissionLabel}</span>
                <span
                  data-testid="confirmed-transmission"
                  className="font-bold text-[#34D399] text-end"
                >
                  {translateTransmission(confirmed.transmission, lang)}
                </span>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">{copy.datesLabel}</span>
              <span dir="ltr" className="font-mono font-semibold text-white">
                {confirmed.pickup_date} ({confirmed.pickup_time || pickupTime}) →{' '}
                {confirmed.return_date} ({confirmed.return_time || returnTime})
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">{copy.pickupLabel}</span>
              <span className="font-medium text-white text-end">
                {renderBrandGold(translateLocation(confirmed.pickup_location, lang), 'BN.LOC', 'text-[#D9B44A] font-bold')}
              </span>
            </div>
            {confirmed.return_location && (
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">{copy.returnLabel}</span>
                <span className="font-medium text-white text-end">
                  {renderBrandGold(translateLocation(confirmed.return_location, lang), 'BN.LOC', 'text-[#D9B44A] font-bold')}
                </span>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">{copy.insuranceLabel}</span>
              <span className="font-medium text-white text-end">{confirmedInsuranceDisplay}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">{copy.pickupFeeLabel}</span>
              <span className="font-semibold text-white tabular-nums">
                {(confirmed.pickup_fee || 0) === 0
                  ? `${copy.free} (${formatCurrency(0, currency, rates, lang)})`
                  : formatCurrency(confirmed.pickup_fee || 0, currency, rates, lang)}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">{copy.returnFeeLabel}</span>
              <span className="font-semibold text-white tabular-nums text-end">
                {(confirmed.return_fee || 0) === 0
                  ? `${copy.free} (${formatCurrency(0, currency, rates, lang)})`
                  : formatCurrency(confirmed.return_fee || 0, currency, rates, lang)}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-400">{copy.totalLocationChargesLabel}</span>
              <span className="font-bold text-white tabular-nums">
                {(confirmed.delivery_fee || 0) === 0
                  ? `${copy.free} (${formatCurrency(0, currency, rates, lang)})`
                  : formatCurrency(confirmed.delivery_fee || 0, currency, rates, lang)}
              </span>
            </div>
            {(confirmed.discount_amount || 0) > 0 && (
              <div className="flex justify-between gap-3 text-[#34D399]">
                <span>
                  {copy.durationDiscount} ({confirmed.discount_percent || 0}%)
                </span>
                <span className="font-bold tabular-nums">
                  -{formatCurrency(confirmed.discount_amount || 0, currency, rates, lang)}
                </span>
              </div>
            )}
            <div className="pt-2.5 border-t border-[#2A2A2A] flex justify-between items-center">
              <span className="font-bold text-white">{copy.total}</span>
              <span className="font-extrabold text-xl text-[#34D399] tabular-nums">
                {formatCurrency(confirmed.total_price, currency, rates, lang)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <a
              href={`https://wa.me/${waClean}?text=${encodeURIComponent(waConfirmMessage)}`}
              target="_blank"
              rel="noreferrer"
              className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#046C4E] hover:bg-[#05825E] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              {copy.confirmWhatsapp}
            </a>
            <button
              type="button"
              onClick={() => setShowReceiptModal(true)}
              data-testid="open-receipt-btn"
              className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#1F1F1F] border border-[#323232] hover:bg-[#2A2A2A] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Download className="w-4 h-4 text-[#D9B44A]" />
              {copy.receiptPdfPrint}
            </button>
          </div>

          <button
            type="button"
            onClick={onBackToFleet}
            className="w-full min-h-[42px] text-xs font-semibold text-slate-400 hover:text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
            {renderBrandGold(copy.backToFleet, 'BN.LOC', 'text-[#D9B44A] font-bold')}
          </button>
        </div>

        {/* Hidden print-only receipt when preview modal is closed */}
        {!showReceiptModal && (
          <div className="hidden print:block">
            <ReservationReceipt {...receiptProps} />
          </div>
        )}

        {/* Interactive Professional Receipt Modal */}
        {showReceiptModal && (
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
            onClick={() => setShowReceiptModal(false)}
          >
            <div
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-4 sm:p-5 space-y-4 my-auto text-[#0A0A0A]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between no-print">
                <h2 className="text-sm font-extrabold text-[#046C4E] uppercase tracking-wider">
                  {copy.receiptModalTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowReceiptModal(false)}
                  aria-label={copy.close}
                  className="w-9 h-9 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-[#0A0A0A] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-xl overflow-hidden text-[#0A0A0A]">
                <ReservationReceipt {...receiptProps} />
              </div>

              <div className="grid grid-cols-2 gap-2.5 no-print">
                <button
                  type="button"
                  onClick={() => downloadReservationReceiptPdf(receiptProps)}
                  data-testid="download-receipt-pdf-btn"
                  className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>{copy.downloadPdf}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyReceipt}
                  className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0A0A0A] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  {copiedReceipt ? (
                    <>
                      <Check className="w-4 h-4 text-[#046C4E]" />
                      <span className="text-[#046C4E]">{copy.copied}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-slate-500" />
                      <span>{copy.copyReceipt}</span>
                    </>
                  )}
                </button>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="w-full min-h-[38px] text-xs font-semibold text-slate-500 hover:text-[#046C4E] inline-flex items-center justify-center gap-1.5 cursor-pointer no-print transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{copy.printDirectly}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      {/* Centered Heading */}
      <div className="text-center mb-7">
        <h1 className="text-3xl sm:text-4xl font-extrabold text-[#0A0A0A] tracking-tight">
          {copy.title}
        </h1>
        <p className="text-sm sm:text-base text-slate-500 mt-2">{copy.subtitle}</p>
      </div>

      {/* Main Single-Card Form */}
      <form
        onSubmit={handleSubmit}
        noValidate
        data-testid="booking-form"
        className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 sm:p-8 space-y-6"
      >
        {/* Top Price Row */}
        <div className="flex items-baseline justify-between border-b border-slate-100 pb-4">
          <span className="text-sm font-medium text-slate-500">{copy.pricePerDay}</span>
          <div>
            <span
              data-testid="booking-top-daily-price"
              className="text-2xl sm:text-3xl font-extrabold text-[#046C4E] tabular-nums"
            >
              {formatCurrency(activeDailyPrice, currency, rates, lang)}
            </span>
            <span className="text-xs text-slate-400 ms-1">{copy.perDay}</span>
          </div>
        </div>

        {/* Date & Time 2x2 Grid with Compact Light Availability Picker */}
        <DynamicBookingCalendar
          vehicleId={vehicle.id}
          transmission={activeTransmission}
          pickupDate={pickupDate}
          returnDate={returnDate}
          lang={lang}
          minRentalDays={settings.min_rental_days}
          onChangeDates={(p, r) => {
            setPickupDate(p);
            setReturnDate(r);
          }}
          onAvailabilityChange={setAvailState}
          onTransmissionsUpdate={(opts) =>
            setLiveTransMap((prev) => ({ ...prev, [vehicle.id]: opts }))
          }
          layout="grid-with-times"
          pickupTime={pickupTime}
          returnTime={returnTime}
          onChangePickupTime={setPickupTime}
          onChangeReturnTime={setReturnTime}
          pickupTimeLabel={copy.pickupTime}
          returnTimeLabel={copy.returnTime}
        />

        {/* Pickup & Return Locations (Two Independent Selectors) */}
        {(() => {
          const getFeeMeta = (loc: LocationOption) => {
            const fee = calculateLocationFees(
              loc.name,
              loc.name,
              settings.delivery_locations || [],
              {
                airportEnabled: settings.airport_delivery_enabled,
                airportFallbackFee: settings.airport_delivery_fee,
                hotelEnabled: settings.hotel_delivery_enabled,
                hotelFallbackFee: settings.hotel_delivery_fee,
              }
            ).pickupFee;
            return {
              isFree: fee === 0,
              label: fee === 0 ? copy.free : formatCurrency(fee, currency, rates, lang),
            };
          };

          return (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              {/* Pickup location column */}
              <div className="space-y-3">
                <div>
                  <LocationDropdown
                    id="bk-pickup-location"
                    testId="bk-pickup-location"
                    label={copy.pickupPlace}
                    selectedId={pickupLocationId}
                    placeholder={copy.pickupPlaceholder}
                    error={pickupLocError}
                    variant="booking"
                    showPrices
                    onSelect={(loc) => {
                      setPickupLocationId(loc.id);
                      setPickupLocError(null);
                      if (loc.id !== 'hotel') {
                        setPickupHotelError(null);
                      }
                    }}
                    getFeeMeta={getFeeMeta}
                  />
                  <div className="mt-1.5 flex items-center justify-between text-xs px-1">
                    <span className="text-slate-500">{copy.pickupFeeLabel}</span>
                    <span
                      data-testid="pickup-selector-fee"
                      className={`font-bold tabular-nums ${
                        locationPricing.pickupFee === 0 ? 'text-[#046C4E]' : 'text-[#0A0A0A]'
                      }`}
                    >
                      {locationPricing.pickupFee === 0
                        ? `${copy.free} (${formatCurrency(0, currency, rates, lang)})`
                        : formatCurrency(locationPricing.pickupFee, currency, rates, lang)}
                    </span>
                  </div>
                </div>

                {pickupIsHotel && (
                  <HotelSearchField
                    id="bk-hotel"
                    testId="bk-hotel"
                    label={copy.hotelLabel}
                    placeholder={copy.hotelPlaceholder}
                    value={hotelAddress}
                    onChange={(next) => {
                      setHotelAddress(next);
                      if (next.trim()) setPickupHotelError(null);
                    }}
                    error={pickupHotelError}
                  />
                )}
              </div>

              {/* Return location column */}
              <div className="space-y-3">
                <div>
                  <LocationDropdown
                    id="bk-return-location"
                    testId="bk-return-location"
                    label={copy.returnPlace}
                    selectedId={returnLocationId}
                    placeholder={copy.returnPlaceholder}
                    error={returnLocError}
                    variant="booking"
                    showPrices
                    onSelect={(loc) => {
                      setReturnLocationId(loc.id);
                      setReturnLocError(null);
                      if (loc.id !== 'hotel') {
                        setReturnHotelError(null);
                      }
                    }}
                    getFeeMeta={getFeeMeta}
                  />
                  <div className="mt-1.5 flex items-center justify-between text-xs px-1">
                    <span className="text-slate-500">{copy.returnFeeLabel}</span>
                    <span
                      data-testid="return-selector-fee"
                      className={`font-bold tabular-nums ${
                        locationPricing.effectiveReturnFee === 0 ? 'text-[#046C4E]' : 'text-[#0A0A0A]'
                      }`}
                    >
                      {locationPricing.effectiveReturnFee === 0
                        ? `${copy.free} (${formatCurrency(0, currency, rates, lang)})`
                        : formatCurrency(locationPricing.effectiveReturnFee, currency, rates, lang)}
                    </span>
                  </div>
                </div>

                {returnIsHotel && (
                  <HotelSearchField
                    id="bk-return-hotel"
                    testId="bk-return-hotel"
                    label={copy.returnHotelLabel}
                    placeholder={copy.hotelPlaceholder}
                    value={returnHotelAddress}
                    onChange={(next) => {
                      setReturnHotelAddress(next);
                      if (next.trim()) setReturnHotelError(null);
                    }}
                    error={returnHotelError}
                  />
                )}
              </div>
            </div>
          );
        })()}

        {/* Selected Vehicle + Transmission Selector + Change Vehicle Inline Picker */}
        <div className="space-y-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {copy.selectedVehicle}
          </div>

          <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="flex items-center gap-3.5 min-w-0">
              <SafeImage
                src={activeVehicleImage}
                alt={buildVehicleImageAlt(vehicle, lang)}
                loading="lazy"
                width={80}
                height={56}
                className="w-20 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
              />
              <div className="min-w-0">
                <div className="font-bold text-sm sm:text-base text-[#0A0A0A] truncate">
                  {vehicle.name.toLowerCase().startsWith(vehicle.brand.toLowerCase())
                    ? vehicle.name
                    : `${vehicle.brand} ${vehicle.name}`}
                </div>
                <div className="text-xs text-slate-500 truncate">
                  {vehicle.model} · {vehicle.year}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-semibold ${getCategoryBadgeStyle(vehicle.category).pill}`}
                  >
                    {translateCategory(vehicle.category, lang)}
                  </span>
                  {availableTransmissions.length > 0 && (
                    <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-50 border border-[#046C4E]/30 text-[#046C4E] text-[10px] font-bold">
                      {translateTransmission(activeTransmission, lang)}
                    </span>
                  )}
                  {!availState.checking && (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        availState.available &&
                        vehicle.status !== 'maintenance' &&
                        availableTransmissions.length > 0
                          ? 'bg-emerald-50 text-[#046C4E] border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          availState.available &&
                          vehicle.status !== 'maintenance' &&
                          availableTransmissions.length > 0
                            ? 'bg-[#046C4E]'
                            : 'bg-rose-500'
                        }`}
                      />
                      {availState.available &&
                      vehicle.status !== 'maintenance' &&
                      availableTransmissions.length > 0
                        ? availLabel
                        : unavailLabel}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div
              data-testid="booking-vehicle-daily-price"
              className="font-extrabold text-[#046C4E] text-sm sm:text-base whitespace-nowrap tabular-nums"
            >
              {formatCurrency(activeDailyPrice, currency, rates, lang)}
            </div>
          </div>

          {/* Transmission Selector — Only display available & enabled options */}
          {availableTransmissions.length > 0 ? (
            <div className="space-y-2 pt-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {copy.selectTransmission}
              </div>
              <div
                role="radiogroup"
                aria-label={copy.transmissionLabel}
                className={`grid gap-2.5 ${
                  availableTransmissions.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {availableTransmissions.map((opt) => {
                  const isSelected = opt.transmission === activeTransmission;
                  return (
                    <button
                      key={opt.transmission}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      data-testid={`transmission-option-${opt.transmission}`}
                      onClick={() => setSelectedTransmission(opt.transmission)}
                      className={`min-h-[54px] px-4 py-2.5 rounded-xl border-2 text-start transition-all cursor-pointer flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'border-[#046C4E] bg-[#046C4E] text-white shadow-xs'
                          : 'border-slate-200 bg-white hover:border-slate-300 text-[#0A0A0A]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold truncate">
                          {translateTransmission(opt.transmission, lang)}
                        </div>
                        <div
                          className={`text-[11px] font-bold tabular-nums mt-0.5 ${
                            isSelected ? 'text-[#F2D57E]' : 'text-[#046C4E]'
                          }`}
                        >
                          {formatCurrency(opt.daily_price, currency, rates, lang)} {copy.perDayShort}
                        </div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                          isSelected
                            ? 'bg-[#D9B44A] text-[#0A0A0A] border-[#D9B44A]'
                            : 'border-slate-300'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{copy.noTransmissionAvailable}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowPicker((v) => !v)}
            className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-[#FAF6EE] text-[#0A0A0A] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <span>{copy.changeVehicle}</span>
            {showPicker ? <ChevronUp className="w-4 h-4 text-[#B9932C]" /> : <ChevronDown className="w-4 h-4 text-[#B9932C]" />}
          </button>

          {showPicker && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 max-h-72 overflow-y-auto pe-1">
              {pickerVehicles.map((v) => {
                const isSelected = v.id === vehicle.id;
                const vAvailTrans = (v.transmissions || []).filter(
                  (t) => t.enabled && t.status !== 'maintenance' && t.is_available_for_dates !== false
                );
                const vUnavailable =
                  v.status === 'maintenance' ||
                  v.is_available_for_dates === false ||
                  (v.transmissions && v.transmissions.length > 0 && vAvailTrans.length === 0);
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={vUnavailable}
                    onClick={() => {
                      setSelectedVehicleId(v.id);
                      const firstTrans = vAvailTrans[0]?.transmission || v.transmission;
                      setSelectedTransmission(firstTrans);
                      setShowPicker(false);
                    }}
                    className={`flex items-center gap-3 p-2.5 rounded-xl border-2 text-start transition-all ${
                      vUnavailable
                        ? 'border-slate-200 bg-slate-50 opacity-50 cursor-not-allowed'
                        : isSelected
                          ? 'border-[#046C4E] bg-[#046C4E]/5 cursor-pointer'
                          : 'border-slate-200 hover:border-slate-300 bg-white cursor-pointer'
                    }`}
                  >
                    <SafeImage
                      src={v.images[0]}
                      alt={buildVehicleImageAlt(v, lang)}
                      loading="lazy"
                      width={64}
                      height={44}
                      className="w-16 h-11 rounded-lg object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-xs text-[#0A0A0A] truncate">{v.name}</div>
                      <div className="text-[11px] font-bold tabular-nums">
                        {vAvailTrans.length > 1
                          ? vAvailTrans.map((t, idx) => (
                              <span key={t.transmission}>
                                {idx > 0 && <span className="text-slate-400"> · </span>}
                                <span className="text-slate-600 font-semibold">
                                  {translateShortTransmission(t.transmission, lang)}{' '}
                                </span>
                                <span className="text-[#046C4E]">
                                  {formatCurrency(t.daily_price, currency, rates, lang)}
                                </span>
                              </span>
                            ))
                          : (
                              <span className="text-[#046C4E]">
                                {formatCurrency(
                                  vAvailTrans[0]?.daily_price ?? v.daily_price,
                                  currency,
                                  rates,
                                  lang
                                )}{' '}
                                {copy.perDayShort}
                              </span>
                            )}
                      </div>
                      <div
                        className={`text-[10px] font-semibold mt-0.5 ${
                          vUnavailable ? 'text-rose-600' : 'text-[#046C4E]'
                        }`}
                      >
                        {vUnavailable ? unavailLabel : availLabel}
                      </div>
                    </div>
                    {isSelected && !vUnavailable && (
                      <span className="w-5 h-5 rounded-full bg-[#046C4E] text-white flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Availability Conflict Notice */}
          {!availState.checking && !availState.available && availableTransmissions.length > 0 && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>
                {availState.reason === 'maintenance_overlap'
                  ? copy.maintenanceConflict
                  : copy.transmissionConflict || copy.reservationConflict}
              </span>
            </div>
          )}
        </div>

        {/* Client Info */}
        <div className="space-y-4 pt-3 border-t border-slate-100">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {copy.clientInfo}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="bk-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                {copy.fullName} <span className="text-rose-500">*</span>
              </label>
              <input
                id="bk-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={copy.fullNamePlaceholder}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white text-[#0A0A0A] placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
              />
            </div>

            <div>
              <label htmlFor="bk-phone" className="block text-xs font-semibold text-slate-700 mb-1.5">
                {copy.phone} <span className="text-rose-500">*</span>
              </label>
              <input
                id="bk-phone"
                type="tel"
                dir="ltr"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+212 6 61 00 00 00"
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white text-[#0A0A0A] placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
              />
            </div>

            <div>
              <label htmlFor="bk-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                {copy.email} <span className="text-slate-400 font-normal">{copy.optional}</span>
              </label>
              <input
                id="bk-email"
                type="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@email.com"
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white text-[#0A0A0A] placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
              />
            </div>

            <div>
              <label htmlFor="bk-flight" className="block text-xs font-semibold text-slate-700 mb-1.5">
                {copy.flightNumber} <span className="text-slate-400 font-normal">{copy.optional}</span>
              </label>
              <input
                id="bk-flight"
                type="text"
                dir="ltr"
                value={flightNumber}
                onChange={(e) => setFlightNumber(e.target.value)}
                placeholder="AT1234"
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white text-[#0A0A0A] placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="bk-msg" className="block text-xs font-semibold text-slate-700 mb-1.5">
              {copy.message} <span className="text-slate-400 font-normal">{copy.optional}</span>
            </label>
            <textarea
              id="bk-msg"
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={copy.messagePlaceholder}
              className="w-full px-3.5 py-2.5 text-sm bg-white text-[#0A0A0A] placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
            />
            <div className="text-[11px] text-slate-400 mt-1">
              <span className="text-rose-500">*</span> {copy.requiredNote}
            </div>
          </div>
        </div>

        {/* 3-Card Insurance Coverage */}
        <div className="space-y-3 pt-3 border-t border-slate-100">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {copy.insuranceHeading}
            </div>
            <p className="text-xs text-slate-500 mt-1">{copy.insuranceSubtitle}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            {insuranceOptions.map((ins, index) => {
              const active = selectedInsurance?.id === ins.id;
              const isPopular = index === 1;
              const subtitle = getInsuranceSubtitle(ins, lang);
              const bullets = getInsuranceBullets(ins, lang);

              return (
                <button
                  key={ins.id}
                  type="button"
                  onClick={() => setInsuranceId(ins.id)}
                  className={`relative text-start p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col gap-2.5 ${
                    active
                      ? 'border-[#C69D2B] bg-[#FAF6EE]/80 shadow-xs'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  {isPopular && (
                    <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-[#D9B44A] text-[#0A0A0A] text-[10px] font-bold uppercase tracking-wider whitespace-nowrap">
                      {copy.popular}
                    </span>
                  )}

                  <div className="flex items-center justify-between">
                    <span
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                        active ? 'border-[#C69D2B] bg-[#D9B44A]' : 'border-slate-300'
                      }`}
                    >
                      {active && <span className="w-2 h-2 rounded-full bg-white" />}
                    </span>
                    <Shield
                      className={`w-4 h-4 ${active ? 'text-[#B9932C]' : 'text-slate-400'}`}
                    />
                  </div>

                  <div>
                    <div className="font-bold text-sm text-[#0A0A0A] leading-snug">
                      {getInsName(ins)}
                    </div>
                    <div className="mt-1">
                      {ins.daily_price === 0 ? (
                        <span className="text-sm font-extrabold text-[#046C4E]">{copy.free}</span>
                      ) : (
                        <span className="text-sm font-extrabold text-[#0A0A0A] tabular-nums">
                          {formatCurrency(ins.daily_price, currency, rates, lang)}
                          <span className="text-[11px] font-normal text-slate-400">
                            {' '}
                            {copy.perDay}
                          </span>
                        </span>
                      )}
                    </div>
                    {subtitle && (
                      <p className="mt-1 text-[11px] font-medium text-slate-500 leading-snug">
                        {subtitle}
                      </p>
                    )}
                  </div>

                  <ul className="space-y-1.5 pt-1.5 border-t border-slate-100 text-[11px] text-slate-600">
                    {bullets.map((b, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <Check
                          className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                            active ? 'text-[#B9932C]' : 'text-emerald-600'
                          }`}
                        />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed pt-0.5">
            {copy.insuranceNote}
          </p>
        </div>

        {/* Light Summary Panel */}
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2.5 text-sm">
          <div className="flex justify-between gap-3 text-slate-600">
            <span>{copy.pickupLabel}</span>
            <span dir="ltr" data-testid="summary-pickup-datetime" className="font-semibold text-[#0A0A0A] tabular-nums">
              {pickupDate.split('-').reverse().join('/')} · {pickupTime}
            </span>
          </div>
          <div className="flex justify-between gap-3 text-slate-600">
            <span>{copy.returnLabel}</span>
            <span dir="ltr" data-testid="summary-return-datetime" className="font-semibold text-[#0A0A0A] tabular-nums">
              {returnDate.split('-').reverse().join('/')} · {returnTime}
            </span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>{copy.rentalDuration}</span>
            <span className="font-semibold text-[#0A0A0A] tabular-nums">
              {breakdown.days} {breakdown.days > 1 ? copy.dayPlural : copy.daySingular}
            </span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>{copy.dailyRate}</span>
            <span className="font-semibold text-[#0A0A0A] tabular-nums">
              <bdi>{formatCurrency(breakdown.dailyRate, currency, rates, lang)}</bdi> ×{' '}
              <bdi>{breakdown.days}</bdi>
            </span>
          </div>
          {breakdown.discountAmount > 0 && (
            <div className="flex justify-between text-[#046C4E] font-semibold">
              <span>
                {copy.durationDiscount} (-{breakdown.discountPercent}%)
              </span>
              <span data-testid="booking-discount-amount" className="tabular-nums">
                -{formatCurrency(breakdown.discountAmount, currency, rates, lang)}
              </span>
            </div>
          )}
          <div className="flex justify-between items-baseline text-slate-600">
            <span>
              {copy.insurancePrefix} · {getInsName(selectedInsurance)}
              {breakdown.insuranceDiscountPercent > 0 && (selectedInsurance?.daily_price || 0) > 0 && (
                <span className="ms-1.5 text-xs font-bold text-[#046C4E]">
                  (-{breakdown.insuranceDiscountPercent}%)
                </span>
              )}
            </span>
            <div className="text-end">
              {breakdown.insuranceDiscountAmount > 0 && (selectedInsurance?.daily_price || 0) > 0 ? (
                <div className="space-y-0.5">
                  <div className="text-xs line-through text-slate-400 font-normal tabular-nums">
                    {formatCurrency(breakdown.insuranceOriginalPrice, currency, rates, lang)}
                  </div>
                  <div className="font-bold text-[#0A0A0A] tabular-nums">
                    {formatCurrency(breakdown.insurancePrice, currency, rates, lang)}
                  </div>
                </div>
              ) : (
                <span
                  className={`font-bold tabular-nums ${
                    breakdown.insurancePrice === 0 ? 'text-[#046C4E]' : 'text-[#0A0A0A]'
                  }`}
                >
                  {breakdown.insurancePrice === 0
                    ? copy.free
                    : formatCurrency(breakdown.insurancePrice, currency, rates, lang)}
                </span>
              )}
            </div>
          </div>
          {/* Location Fees Breakdown */}
          <div className="pt-2.5 mt-1 border-t border-slate-200 space-y-2">
            <div className="flex justify-between items-start gap-3 text-slate-600">
              <span className="min-w-0">
                {copy.pickupFeeLabel}{' '}
                {pickupLocationName && (
                  <span className="text-xs text-slate-400">
                    ({renderBrandGold(translateLocation(pickupLocationName, lang), 'BN.LOC', 'text-[#B9932C] font-bold')})
                  </span>
                )}
              </span>
              <span
                data-testid="booking-pickup-fee"
                className={`font-semibold tabular-nums whitespace-nowrap ${
                  locationPricing.pickupFee === 0 ? 'text-[#046C4E]' : 'text-[#0A0A0A]'
                }`}
              >
                {locationPricing.pickupFee === 0
                  ? copy.free
                  : formatCurrency(locationPricing.pickupFee, currency, rates, lang)}
              </span>
            </div>

            <div className="flex justify-between items-start gap-3 text-slate-600">
              <span className="min-w-0">
                {copy.returnFeeLabel}{' '}
                {returnLocationName && (
                  <span className="text-xs text-slate-400">
                    ({renderBrandGold(translateLocation(returnLocationName, lang), 'BN.LOC', 'text-[#B9932C] font-bold')})
                  </span>
                )}
              </span>
              <span
                data-testid="booking-return-fee"
                className={`font-semibold tabular-nums whitespace-nowrap ${
                  locationPricing.effectiveReturnFee === 0 ? 'text-[#046C4E]' : 'text-[#0A0A0A]'
                }`}
              >
                {locationPricing.effectiveReturnFee === 0
                  ? copy.free
                  : formatCurrency(locationPricing.effectiveReturnFee, currency, rates, lang)}
              </span>
            </div>

            <div className="flex justify-between items-center gap-3 text-[#0A0A0A] pt-1">
              <span className="font-semibold">{copy.totalLocationChargesLabel}</span>
              <span
                data-testid="booking-location-total"
                className={`font-bold tabular-nums whitespace-nowrap ${
                  locationPricing.totalLocationFee === 0 ? 'text-[#046C4E]' : 'text-[#0A0A0A]'
                }`}
              >
                {locationPricing.totalLocationFee === 0
                  ? `${copy.free} (${formatCurrency(0, currency, rates, lang)})`
                  : formatCurrency(locationPricing.totalLocationFee, currency, rates, lang)}
              </span>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
            <span className="font-bold text-base text-[#0A0A0A]">{copy.total}</span>
            <span
              data-testid="booking-total-price"
              className="font-extrabold text-xl text-[#046C4E] tabular-nums"
            >
              {formatCurrency(breakdown.totalPrice, currency, rates, lang)}
            </span>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Primary Emerald CTA + WhatsApp Button */}
        <div className="space-y-2.5">
          <button
            type="submit"
            disabled={
              submitting ||
              !availState.available ||
              vehicle.status === 'maintenance' ||
              availableTransmissions.length === 0
            }
            className="w-full min-h-[50px] px-6 py-3 rounded-xl bg-[#046C4E] hover:bg-[#03543D] disabled:opacity-50 text-white text-sm sm:text-base font-bold transition-colors cursor-pointer shadow-xs"
          >
            {submitting ? copy.submitting : copy.bookThisCar}
          </button>

          <a
            href={waHref}
            target="_blank"
            rel="noreferrer"
            className="w-full min-h-[46px] px-6 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0A0A0A] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <MessageCircle className="w-4 h-4 text-[#25D366]" />
            <span>WhatsApp</span>
          </a>
        </div>
      </form>
    </div>
  );
}
