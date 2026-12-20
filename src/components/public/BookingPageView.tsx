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
  Copy,
  X,
  MapPin,
  Flag,
  Clock,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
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
import { scrollToTop } from '../../lib/lenis';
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
  const shouldReduceMotion = useReducedMotion();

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
  const [pickupDateError, setPickupDateError] = useState<string | null>(null);
  const [returnDateError, setReturnDateError] = useState<string | null>(null);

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
  const [fullNameError, setFullNameError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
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
  const [copiedRef, setCopiedRef] = useState(false);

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

  const computedDays = useMemo(
    () => calculateRentalDays(pickupDate, returnDate, pickupTime, returnTime),
    [pickupDate, returnDate, pickupTime, returnTime]
  );
  const hasSelectedDates = Boolean(pickupDate && returnDate && computedDays !== null);
  const days = computedDays ?? 1;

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
    setPickupDateError(null);
    setReturnDateError(null);
    setPickupLocError(null);
    setReturnLocError(null);
    setPickupHotelError(null);
    setReturnHotelError(null);
    setFullNameError(null);
    setPhoneError(null);

    let hasDateError = false;
    if (!pickupDate) {
      setPickupDateError(copy.errPickupDate);
      hasDateError = true;
    }
    if (!returnDate) {
      setReturnDateError(copy.errReturnDate);
      hasDateError = true;
    }
    if (!hasDateError && calculateRentalDays(pickupDate, returnDate) === null) {
      setReturnDateError(copy.errDates);
      setErrorMsg(copy.errDates);
      return;
    }
    if (!hasDateError && calculateRentalDays(pickupDate, returnDate, pickupTime, returnTime) === null) {
      setReturnDateError(copy.errDateTime);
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

    let hasClientError = false;
    if (!fullName.trim()) {
      setFullNameError(copy.errFullName);
      hasClientError = true;
    }
    if (!phone.trim()) {
      setPhoneError(copy.errPhone);
      hasClientError = true;
    }

    if (hasDateError || hasLocError || hasClientError) {
      if (hasDateError) {
        setErrorMsg(copy.errDates);
      } else if (hasClientError && !hasLocError) {
        setErrorMsg(copy.errNamePhone);
      }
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
      scrollToTop({ duration: 0.85 });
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
  const waDatesText =
    pickupDate && returnDate
      ? lang === 'en'
        ? ` from ${pickupDate} (${pickupTime}) to ${returnDate} (${returnTime})`
        : lang === 'ar'
          ? ` من ${pickupDate} (${pickupTime}) إلى ${returnDate} (${returnTime})`
          : ` du ${pickupDate} (${pickupTime}) au ${returnDate} (${returnTime})`
      : '';
  const waTotalText = hasSelectedDates
    ? lang === 'en'
      ? ` Estimated total: ${breakdown.totalPrice} MAD.`
      : lang === 'ar'
        ? ` المجموع التقديري: ${breakdown.totalPrice} درهم.`
        : ` Total estimé : ${breakdown.totalPrice} MAD.`
    : '';
  const waBookingMessage =
    lang === 'en'
      ? `Hello BN.LOC, I would like to book ${vehicle?.name || 'a car'} (${transLabel})${waDatesText}${waLocationsText ? ` - ${waLocationsText}` : ''}.${waTotalText}`
      : lang === 'ar'
        ? `مرحباً BN.LOC، أرغب في حجز ${vehicle?.name || 'سيارة'} (${transLabel})${waDatesText}${waLocationsText ? ` - ${waLocationsText}` : ''}.${waTotalText}`
        : `Bonjour BN.LOC, je souhaite réserver ${vehicle?.name || 'une voiture'} (${transLabel})${waDatesText}${waLocationsText ? ` - ${waLocationsText}` : ''}.${waTotalText}`;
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

    const confirmedDays =
      confirmed.days_count ||
      calculateRentalDays(
        confirmed.pickup_date,
        confirmed.return_date,
        confirmed.pickup_time || pickupTime,
        confirmed.return_time || returnTime
      ) ||
      breakdown.days;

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

    const handleCopyReference = async () => {
      const refText = confirmed.reference;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(refText);
        } else {
          const el = document.createElement('textarea');
          el.value = refText;
          el.setAttribute('readonly', '');
          el.style.position = 'fixed';
          el.style.opacity = '0';
          document.body.appendChild(el);
          el.select();
          document.execCommand('copy');
          document.body.removeChild(el);
        }
        setCopiedRef(true);
        setTimeout(() => setCopiedRef(false), 2000);
      } catch {
        // Clipboard may be unavailable in restricted contexts
      }
    };

    const copyRefLabel =
      lang === 'en'
        ? 'Copy booking reference'
        : lang === 'ar'
          ? 'نسخ مرجع الحجز'
          : 'Copier la référence';

    return (
      <div className="max-w-2xl mx-auto px-4 py-10 sm:py-14">
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="relative overflow-hidden bg-gradient-to-b from-[#16181D] via-[#121418] to-[#0D0F12] text-white rounded-3xl border border-white/12 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.45),0_8px_24px_-4px_rgba(4,108,78,0.18),inset_0_1px_0_rgba(255,255,255,0.08)] p-6 sm:p-8 space-y-6 no-print"
        >
          {/* Top subtle brand accent strip */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-[#046C4E] via-[#D9B44A] to-[#046C4E]"
          />

          <div className="text-center space-y-3 pt-1">
            <motion.div
              initial={shouldReduceMotion ? false : { scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 420, damping: 24, delay: 0.05 }}
              className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#046C4E]/30 to-[#046C4E]/10 border border-[#34D399]/30 shadow-[0_10px_28px_rgba(4,108,78,0.32),inset_0_1px_1px_rgba(255,255,255,0.14)] text-[#34D399] flex items-center justify-center mx-auto"
            >
              <CheckCircle2 className="w-8 h-8" strokeWidth={2.2} />
            </motion.div>

            <div className="space-y-1.5">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                {copy.confirmedTitle}
              </h1>
              <p className="text-sm text-zinc-400 max-w-md mx-auto leading-relaxed">
                {copy.confirmedSubtitle}
              </p>
            </div>

            <div
              dir="ltr"
              className="inline-flex items-center gap-2.5 ps-5 pe-2.5 py-2 rounded-xl bg-[#D9B44A]/10 border border-[#D9B44A]/40 text-[#E6C766] font-mono text-base sm:text-lg font-extrabold tracking-wider shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_4px_14px_rgba(217,180,74,0.12)]"
            >
              <span data-testid="confirmed-reference">{confirmed.reference}</span>
              <button
                type="button"
                onClick={handleCopyReference}
                data-testid="copy-reference-btn"
                aria-label={copiedRef ? copy.copied : copyRefLabel}
                title={copiedRef ? copy.copied : copyRefLabel}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-sans font-bold tracking-normal transition-all cursor-pointer ${
                  copiedRef
                    ? 'bg-[#046C4E]/30 border border-[#34D399]/45 text-[#34D399]'
                    : 'bg-white/10 hover:bg-white/18 border border-[#D9B44A]/35 text-[#E6C766] hover:text-white'
                }`}
              >
                {copiedRef ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{copy.copied}</span>
                  </>
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <div className="bg-[#1C1F26]/90 border border-white/10 rounded-2xl p-4 sm:p-6 space-y-3 text-sm text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
            <div className="flex justify-between gap-3">
              <span className="text-zinc-400">{copy.vehicleLabel}</span>
              <span className="font-bold text-white text-end">
                {confirmed.vehicle_name || vehicle.name}
              </span>
            </div>
            {confirmed.transmission && (
              <div className="flex justify-between items-center gap-3">
                <span className="text-zinc-400">{copy.transmissionLabel}</span>
                <span
                  data-testid="confirmed-transmission"
                  className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-zinc-700/65 border border-zinc-500/45 text-zinc-200"
                >
                  {translateTransmission(confirmed.transmission, lang)}
                </span>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <span className="text-zinc-400">{copy.datesLabel}</span>
              <span dir="ltr" className="font-mono text-xs sm:text-sm font-semibold text-white tabular-nums">
                {confirmed.pickup_date} ({confirmed.pickup_time || pickupTime}) →{' '}
                {confirmed.return_date} ({confirmed.return_time || returnTime})
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-zinc-400">{copy.rentalDuration}</span>
              <span
                data-testid="confirmed-days"
                className="font-bold text-white tabular-nums text-end"
              >
                {confirmedDays} {confirmedDays > 1 ? copy.dayPlural : copy.daySingular}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-zinc-400">{copy.pickupLabel}</span>
              <span className="font-semibold text-white text-end">
                {renderBrandGold(translateLocation(confirmed.pickup_location, lang), 'BN.LOC', 'text-[#E6C766] font-bold')}
              </span>
            </div>
            {confirmed.return_location && (
              <div className="flex justify-between gap-3">
                <span className="text-zinc-400">{copy.returnLabel}</span>
                <span className="font-semibold text-white text-end">
                  {renderBrandGold(translateLocation(confirmed.return_location, lang), 'BN.LOC', 'text-[#E6C766] font-bold')}
                </span>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <span className="text-zinc-400">{copy.insuranceLabel}</span>
              <span className="font-semibold text-white text-end">{confirmedInsuranceDisplay}</span>
            </div>

            <div className="pt-2.5 mt-1 border-t border-white/10 space-y-2">
              <div className="flex justify-between gap-3">
                <span className="text-zinc-400">{copy.pickupFeeLabel}</span>
                <span
                  className={`font-semibold tabular-nums ${
                    (confirmed.pickup_fee || 0) === 0 ? 'text-[#34D399]' : 'text-white'
                  }`}
                >
                  {(confirmed.pickup_fee || 0) === 0
                    ? `${copy.free} (${formatCurrency(0, currency, rates, lang)})`
                    : formatCurrency(confirmed.pickup_fee || 0, currency, rates, lang)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-zinc-400">{copy.returnFeeLabel}</span>
                <span
                  className={`font-semibold tabular-nums text-end ${
                    (confirmed.return_fee || 0) === 0 ? 'text-[#34D399]' : 'text-white'
                  }`}
                >
                  {(confirmed.return_fee || 0) === 0
                    ? `${copy.free} (${formatCurrency(0, currency, rates, lang)})`
                    : formatCurrency(confirmed.return_fee || 0, currency, rates, lang)}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="font-medium text-zinc-300">{copy.totalLocationChargesLabel}</span>
                <span
                  className={`font-bold tabular-nums ${
                    (confirmed.delivery_fee || 0) === 0 ? 'text-[#34D399]' : 'text-white'
                  }`}
                >
                  {(confirmed.delivery_fee || 0) === 0
                    ? `${copy.free} (${formatCurrency(0, currency, rates, lang)})`
                    : formatCurrency(confirmed.delivery_fee || 0, currency, rates, lang)}
                </span>
              </div>
              {(confirmed.discount_amount || 0) > 0 && (
                <div className="flex justify-between gap-3 text-[#34D399] font-semibold">
                  <span>
                    {copy.durationDiscount} ({confirmed.discount_percent || 0}%)
                  </span>
                  <span className="font-bold tabular-nums">
                    -{formatCurrency(confirmed.discount_amount || 0, currency, rates, lang)}
                  </span>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-white/10 flex justify-between items-center">
              <span className="font-bold text-base text-white">{copy.total}</span>
              <span className="font-extrabold text-xl sm:text-2xl text-[#34D399] tabular-nums">
                {formatCurrency(confirmed.total_price, currency, rates, lang)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <a
              href={`https://wa.me/${waClean}?text=${encodeURIComponent(waConfirmMessage)}`}
              target="_blank"
              rel="noreferrer"
              className="min-h-[48px] px-4 py-2.5 rounded-[0.875rem] bg-gradient-to-br from-[#05825E] to-[#03543D] hover:from-[#06946B] hover:to-[#046146] border border-[#34D399]/30 text-white text-sm font-bold shadow-[0_8px_22px_rgba(4,108,78,0.4),inset_0_1px_0_rgba(255,255,255,0.2)] hover:-translate-y-0.5 active:translate-y-0 inline-flex items-center justify-center gap-2 transition-all"
            >
              <MessageCircle className="w-4 h-4" />
              {copy.confirmWhatsapp}
            </a>
            <button
              type="button"
              onClick={() => setShowReceiptModal(true)}
              data-testid="open-receipt-btn"
              className="min-h-[48px] px-4 py-2.5 rounded-[0.875rem] bg-gradient-to-b from-[#232730] to-[#1A1D24] hover:from-[#2A2F3A] hover:to-[#1F232B] border border-white/14 hover:border-[#D9B44A]/45 text-white text-sm font-semibold shadow-[0_6px_16px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.1)] inline-flex items-center justify-center gap-2 cursor-pointer transition-all"
            >
              <Download className="w-4 h-4 text-[#E6C766]" />
              {copy.receiptPdfPrint}
            </button>
          </div>

          <button
            type="button"
            onClick={onBackToFleet}
            style={{ color: '#FAF6EE' }}
            className="w-full min-h-[42px] text-xs font-semibold text-[#FAF6EE] hover:text-[#34D399] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180 text-[#FAF6EE]" style={{ color: '#FAF6EE' }} />
            {renderBrandGold(
              copy.backToFleet,
              'BN.LOC',
              'text-[#E6C766] font-bold',
              'text-[#FAF6EE]',
              { color: '#FAF6EE' }
            )}
          </button>
        </motion.div>

        {/* Hidden print-only receipt when preview modal is closed */}
        {!showReceiptModal && (
          <div className="hidden print:block">
            <ReservationReceipt {...receiptProps} />
          </div>
        )}

        {/* Interactive Professional Receipt Modal */}
        {showReceiptModal && (
          <div
            className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[12px] flex items-center justify-center p-4 overflow-y-auto"
            onClick={() => setShowReceiptModal(false)}
          >
            <div
              className="relative overflow-hidden bg-white text-[#0A0A0A] rounded-3xl border border-slate-200/90 shadow-[0_24px_60px_-12px_rgba(15,23,42,0.22),0_6px_18px_-4px_rgba(4,108,78,0.08)] w-full max-w-md p-5 sm:p-6 space-y-4 my-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Top subtle brand accent strip */}
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#046C4E] via-[#D9B44A] to-[#046C4E] no-print"
              />

              <div className="flex items-center justify-between pt-0.5 no-print">
                <h2 className="text-xs sm:text-sm font-extrabold text-[#046C4E] uppercase tracking-[0.14em]">
                  {copy.receiptModalTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowReceiptModal(false)}
                  aria-label={copy.close}
                  className="w-9 h-9 rounded-xl bg-slate-100/80 hover:bg-slate-200/80 border border-slate-200/80 text-slate-500 hover:text-[#0A0A0A] flex items-center justify-center cursor-pointer transition-colors"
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
                  className="bn-primary-neu-btn min-h-[46px] px-3.5 py-2.5 rounded-[0.875rem] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>{copy.downloadPdf}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyReceipt}
                  className="bn-neu-action-btn min-h-[46px] px-3.5 py-2.5 text-[#0A0A0A] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedReceipt ? (
                    <>
                      <Check className="w-4 h-4 text-[#046C4E]" />
                      <span className="text-[#046C4E]">{copy.copied}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-[#B9932C]" />
                      <span>{copy.copyReceipt}</span>
                    </>
                  )}
                </button>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="w-full min-h-[40px] rounded-xl text-xs font-semibold text-slate-500 hover:text-[#046C4E] hover:bg-slate-100/80 inline-flex items-center justify-center gap-1.5 cursor-pointer no-print transition-colors"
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
        className="bn-booking-pure-white bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 sm:p-8 space-y-6"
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

        {/* Pick-up & Return Connected Journey Section */}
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

          const durationPrefix =
            lang === 'en' ? 'Duration:' : lang === 'ar' ? 'المدة:' : 'Durée :';
          const dayWord =
            lang === 'en'
              ? breakdown.days > 1
                ? 'Days'
                : 'Day'
              : lang === 'ar'
                ? breakdown.days > 1
                  ? copy.dayPlural
                  : copy.daySingular
                : breakdown.days > 1
                  ? 'Jours'
                  : 'Jour';
          const durationLabel = hasSelectedDates
            ? `${durationPrefix} ${breakdown.days} ${dayWord}`
            : `${durationPrefix} ${copy.selectDatesPrompt}`;

          const formattedPickupDate = pickupDate
            ? pickupDate.split('-').reverse().join('/')
            : '';
          const formattedReturnDate = returnDate
            ? returnDate.split('-').reverse().join('/')
            : '';

          return (
            <DynamicBookingCalendar
              vehicleId={vehicle.id}
              transmission={activeTransmission}
              pickupDate={pickupDate}
              returnDate={returnDate}
              lang={lang}
              minRentalDays={settings.min_rental_days}
              pickupError={pickupDateError}
              returnError={returnDateError}
              onChangeDates={(p, r) => {
                setPickupDate(p);
                setReturnDate(r);
                if (p) setPickupDateError(null);
                if (r) setReturnDateError(null);
              }}
              onAvailabilityChange={setAvailState}
              onTransmissionsUpdate={(opts) =>
                setLiveTransMap((prev) => ({ ...prev, [vehicle.id]: opts }))
              }
              layout="journey"
              pickupTime={pickupTime}
              returnTime={returnTime}
              onChangePickupTime={setPickupTime}
              onChangeReturnTime={setReturnTime}
              pickupTimeLabel={copy.pickupTime}
              returnTimeLabel={copy.returnTime}
              renderJourney={({
                pickupDateField,
                pickupTimeField,
                returnDateField,
                returnTimeField,
                alertsNode,
              }) => (
                <div className="space-y-3.5">
                  {/* Top Journey Header + Dynamic Rental Duration Pill */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                        {copy.journeyHeading}
                      </span>
                    </div>

                    <motion.div
                      key={hasSelectedDates ? breakdown.days : 'pending'}
                      initial={shouldReduceMotion ? false : { scale: 0.94, opacity: 0.7 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      data-testid="journey-rental-duration"
                      className="bn-journey-duration-pill inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold text-[#046C4E] tabular-nums"
                    >
                      <Clock className="w-3.5 h-3.5 text-[#B9932C] shrink-0" aria-hidden="true" />
                      <span>{durationLabel}</span>
                    </motion.div>
                  </div>

                  {/* Connected Pick-up & Return Cards + Desktop Vertical Journey Rail */}
                  <div className="flex items-stretch gap-3.5 sm:gap-4">
                    {/* Desktop Vertical Journey Connector Line */}
                    <div
                      aria-hidden="true"
                      className="hidden sm:flex flex-col items-center w-8 shrink-0 py-6"
                    >
                      <span className="bn-journey-node-start w-7 h-7 rounded-full flex items-center justify-center shrink-0">
                        <span className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-[#059669] to-[#046C4E] shadow-xs ring-1.5 ring-emerald-100/90" />
                      </span>
                      <div className="bn-journey-line flex-1 my-2" />
                      <span className="bn-journey-node-middle w-[18px] h-[18px] rounded-full flex items-center justify-center shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-gradient-to-br from-slate-400 to-slate-500 shadow-xs ring-1.5 ring-slate-100/90" />
                      </span>
                      <div className="bn-journey-line flex-1 my-2" />
                      <span className="bn-journey-node-end w-7 h-7 rounded-full flex items-center justify-center shrink-0">
                        <span className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-[#D9B44A] to-[#B9932C] shadow-xs ring-1.5 ring-amber-100/90" />
                      </span>
                    </div>

                    {/* Cards Stack */}
                    <div className="flex-1 min-w-0 space-y-3.5 sm:space-y-4">
                      {/* 1. PICK-UP CARD */}
                      <motion.div
                        whileHover={shouldReduceMotion ? undefined : { y: -1.5 }}
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        data-testid="journey-pickup-card"
                        className="bn-journey-card bn-journey-card--pickup"
                      >
                        <div className="bn-journey-card__header bn-journey-card__header--pickup px-4 sm:px-5 py-3 flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="bn-journey-icon-pod bn-journey-icon-pod--pickup w-9 h-9 rounded-xl flex items-center justify-center shrink-0">
                              <MapPin className="w-4 h-4 text-[#046C4E]" strokeWidth={2.2} aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#046C4E]">
                                {copy.pickupCardTitle}
                              </div>
                              {formattedPickupDate && (
                                <div
                                  dir="ltr"
                                  className="text-xs font-semibold text-slate-600 tabular-nums truncate"
                                >
                                  {formattedPickupDate} · {pickupTime || '10:00'}
                                </div>
                              )}
                            </div>
                          </div>

                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 tabular-nums ${
                              locationPricing.pickupFee === 0
                                ? 'bg-emerald-50 text-[#046C4E] border border-[#046C4E]/25'
                                : 'bg-[#FAF6EE] text-[#0A0A0A] border border-[#D9B44A]/45'
                            }`}
                          >
                            {locationPricing.pickupFee === 0
                              ? copy.freeDeliveryLabel
                              : formatCurrency(locationPricing.pickupFee, currency, rates, lang)}
                          </span>
                        </div>

                        <div className="p-4 sm:p-5 space-y-3.5">
                          <div className="bn-journey-field bn-journey-field--location">
                            <LocationDropdown
                              id="bk-pickup-location"
                              testId="bk-pickup-location"
                              label={copy.pickupPlace}
                              selectedId={pickupLocationId}
                              placeholder={copy.pickupPlaceholder}
                              error={pickupLocError}
                              variant="booking"
                              showPrices
                              lang={lang}
                              onSelect={(loc) => {
                                setPickupLocationId(loc.id);
                                setPickupLocError(null);
                                if (loc.id !== 'hotel') {
                                  setPickupHotelError(null);
                                }
                              }}
                              getFeeMeta={getFeeMeta}
                            />
                          </div>

                          <AnimatePresence initial={false}>
                            {pickupIsHotel && (
                              <motion.div
                                initial={shouldReduceMotion ? false : { opacity: 0, y: -4 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
                                transition={{ duration: 0.18 }}
                                className="bn-journey-field"
                              >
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
                              </motion.div>
                            )}
                          </AnimatePresence>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            <div className="bn-journey-field">{pickupDateField}</div>
                            <div className="bn-journey-field">{pickupTimeField}</div>
                          </div>
                        </div>
                      </motion.div>

                      {/* Mobile Compact Connector Between Stacked Cards */}
                      <div
                        aria-hidden="true"
                        className="sm:hidden flex items-center justify-center -my-1"
                      >
                        <div className="flex flex-col items-center">
                          <span className="w-[2px] h-3 bg-gradient-to-b from-[#046C4E]/50 to-[#D9B44A]/80" />
                          <span className="w-2 h-2 rounded-full bg-[#D9B44A] ring-2 ring-[#D9B44A]/25" />
                          <span className="w-[2px] h-3 bg-gradient-to-b from-[#D9B44A]/80 to-[#B9932C]/50" />
                        </div>
                      </div>

                      {/* 2. RETURN CARD */}
                      <motion.div
                        whileHover={shouldReduceMotion ? undefined : { y: -1.5 }}
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                        data-testid="journey-return-card"
                        className="bn-journey-card bn-journey-card--return"
                      >
                        <div className="bn-journey-card__header bn-journey-card__header--return px-4 sm:px-5 py-3 flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="bn-journey-icon-pod bn-journey-icon-pod--return w-9 h-9 rounded-xl flex items-center justify-center shrink-0">
                              <Flag className="w-4 h-4 text-[#B9932C]" strokeWidth={2.2} aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0A0A0A]">
                                {copy.returnCardTitle}
                              </div>
                              {formattedReturnDate && (
                                <div
                                  dir="ltr"
                                  className="text-xs font-semibold text-slate-600 tabular-nums truncate"
                                >
                                  {formattedReturnDate} · {returnTime || '10:00'}
                                </div>
                              )}
                            </div>
                          </div>

                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 tabular-nums ${
                              locationPricing.effectiveReturnFee === 0
                                ? 'bg-emerald-50 text-[#046C4E] border border-[#046C4E]/25'
                                : 'bg-[#FAF6EE] text-[#0A0A0A] border border-[#D9B44A]/45'
                            }`}
                          >
                            {locationPricing.effectiveReturnFee === 0
                              ? copy.freeDeliveryLabel
                              : formatCurrency(
                                  locationPricing.effectiveReturnFee,
                                  currency,
                                  rates,
                                  lang
                                )}
                          </span>
                        </div>

                        <div className="p-4 sm:p-5 space-y-3.5">
                          <div className="bn-journey-field bn-journey-field--location">
                            <LocationDropdown
                              id="bk-return-location"
                              testId="bk-return-location"
                              label={copy.returnPlace}
                              selectedId={returnLocationId}
                              placeholder={copy.returnPlaceholder}
                              error={returnLocError}
                              variant="booking"
                              showPrices
                              lang={lang}
                              onSelect={(loc) => {
                                setReturnLocationId(loc.id);
                                setReturnLocError(null);
                                if (loc.id !== 'hotel') {
                                  setReturnHotelError(null);
                                }
                              }}
                              getFeeMeta={getFeeMeta}
                            />
                          </div>

                          <AnimatePresence initial={false}>
                            {returnIsHotel && (
                              <motion.div
                                initial={shouldReduceMotion ? false : { opacity: 0, y: -4 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
                                transition={{ duration: 0.18 }}
                                className="bn-journey-field"
                              >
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
                              </motion.div>
                            )}
                          </AnimatePresence>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            <div className="bn-journey-field">{returnDateField}</div>
                            <div className="bn-journey-field">{returnTimeField}</div>
                          </div>
                        </div>
                      </motion.div>
                    </div>
                  </div>

                  {alertsNode}
                </div>
              )}
            />
          );
        })()}

        {/* Selected Vehicle + Transmission Selector + Change Vehicle Inline Picker */}
        <div className="space-y-3">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {copy.selectedVehicle}
          </h2>

          <motion.div
            key={vehicle.id}
            initial={shouldReduceMotion ? false : { opacity: 0.7, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="bn-veh-neu-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 p-3.5 sm:p-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-3.5 min-w-0 flex-1">
              <SafeImage
                src={activeVehicleImage}
                alt={buildVehicleImageAlt(vehicle, lang)}
                loading="lazy"
                width={80}
                height={56}
                className="w-full h-36 sm:w-20 sm:h-14 rounded-xl object-cover border border-white/80 shadow-[3px_4px_10px_rgba(15,23,42,0.12),-2px_-2px_6px_rgba(255,255,255,0.95)] shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="font-bold text-base text-[#0A0A0A] leading-snug break-words">
                  {vehicle.name.toLowerCase().startsWith(vehicle.brand.toLowerCase())
                    ? vehicle.name
                    : `${vehicle.brand} ${vehicle.name}`}
                </div>
                <div className="text-xs text-slate-500 mt-0.5 leading-snug break-words">
                  {vehicle.model} · {vehicle.year}
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-2.5">
                  <span
                    className={`relative inline-flex items-center px-3 py-1 rounded-full text-[11px] font-semibold tracking-wide ${getCategoryBadgeStyle(vehicle.category).overlay}`}
                  >
                    <span>{translateCategory(vehicle.category, lang)}</span>
                  </span>
                  {availableTransmissions.length > 0 && (
                    <span className="relative inline-flex items-center px-3 py-1 rounded-full text-[11px] font-bold tracking-wide bn-badge-opaque-glass bn-badge-opaque-glass--grey">
                      <span>{translateTransmission(activeTransmission, lang)}</span>
                    </span>
                  )}
                  {!availState.checking && (
                    <span
                      className={`relative inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold tracking-wide bn-badge-opaque-glass ${
                        availState.available &&
                        vehicle.status !== 'maintenance' &&
                        availableTransmissions.length > 0
                          ? 'bn-badge-opaque-glass--emerald'
                          : 'bn-badge-opaque-glass--rose'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          availState.available &&
                          vehicle.status !== 'maintenance' &&
                          availableTransmissions.length > 0
                            ? 'bg-[#046C4E] shadow-[0_0_6px_rgba(4,108,78,0.45)]'
                            : 'bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.45)]'
                        }`}
                      />
                      <span>
                        {availState.available &&
                        vehicle.status !== 'maintenance' &&
                        availableTransmissions.length > 0
                          ? availLabel
                          : unavailLabel}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-200/70 sm:border-t-0 sm:pt-0 flex items-baseline justify-between gap-2 sm:block sm:text-end shrink-0">
              <span className="text-xs font-medium text-slate-500 sm:hidden">
                {copy.pricePerDay}
              </span>
              <motion.div
                key={activeDailyPrice}
                initial={shouldReduceMotion ? false : { scale: 0.94, opacity: 0.7 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                data-testid="booking-vehicle-daily-price"
                className="font-extrabold text-[#046C4E] text-base sm:text-lg whitespace-nowrap tabular-nums"
              >
                {formatCurrency(activeDailyPrice, currency, rates, lang)}
              </motion.div>
            </div>
          </motion.div>

          {/* Transmission Selector — Neumorphism UI with selection animation */}
          {availableTransmissions.length > 0 ? (
            <div className="space-y-2 pt-1">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {copy.selectTransmission}
              </h2>
              <div
                role="radiogroup"
                aria-label={copy.transmissionLabel}
                className={`grid gap-2.5 ${
                  availableTransmissions.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {availableTransmissions.map((opt) => {
                  const isSelected = opt.transmission === activeTransmission;
                  return (
                    <motion.button
                      key={opt.transmission}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      data-testid={`transmission-option-${opt.transmission}`}
                      onClick={() => setSelectedTransmission(opt.transmission)}
                      whileTap={
                        shouldReduceMotion
                          ? undefined
                          : {
                              scale: 0.985,
                              transition: { duration: 0.12 },
                            }
                      }
                      className={`bn-trans-neu-card min-h-[48px] px-3.5 py-2 text-start cursor-pointer flex items-center justify-between gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#046C4E]/50 ${
                        isSelected
                          ? 'bn-trans-neu-card--selected text-white'
                          : 'text-[#0A0A0A]'
                      }`}
                    >
                      {/* Crisp active outline anchored cleanly to the selected card */}
                      <AnimatePresence>
                        {isSelected && (
                          <motion.span
                            key={`trans-outline-${opt.transmission}`}
                            initial={shouldReduceMotion ? false : { opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={shouldReduceMotion ? undefined : { opacity: 0 }}
                            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                            aria-hidden="true"
                            className="pointer-events-none absolute -inset-[1.5px] rounded-[0.9375rem] border-2 border-[#046C4E]"
                          />
                        )}
                      </AnimatePresence>

                      {/* Clipped internal sheen sweep on newly selected card */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-[0.875rem] overflow-hidden"
                      >
                        <AnimatePresence>
                          {isSelected && !shouldReduceMotion && (
                            <motion.span
                              key={`trans-sheen-${opt.transmission}`}
                              initial={{ x: '-120%', opacity: 0.95 }}
                              animate={{ x: '130%', opacity: 0 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.56, ease: [0.16, 1, 0.3, 1] }}
                              className="bn-trans-sheen absolute inset-y-0 -left-1/3 w-2/3 pointer-events-none"
                            />
                          )}
                        </AnimatePresence>
                      </span>

                      <div className="relative z-[1] min-w-0 flex-1">
                        <div className="text-[13px] font-bold leading-snug break-words">
                          {translateTransmission(opt.transmission, lang)}
                        </div>
                        <div className="mt-0.5 flex items-baseline gap-1 leading-tight tabular-nums">
                          <span
                            className={`text-xs sm:text-[13px] font-extrabold ${
                              isSelected ? 'text-[#F2D57E]' : 'text-[#046C4E]'
                            }`}
                          >
                            {formatCurrency(opt.daily_price, currency, rates, lang)}
                          </span>
                          <span
                            className={`text-[11px] font-medium ${
                              isSelected ? 'text-white/80' : 'text-slate-500'
                            }`}
                          >
                            {copy.perDayShort}
                          </span>
                        </div>
                      </div>

                      <span className="relative z-[1] inline-flex items-center justify-center shrink-0">
                        <AnimatePresence>
                          {isSelected && !shouldReduceMotion && (
                            <motion.span
                              key={`trans-ripple-${opt.transmission}`}
                              aria-hidden="true"
                              initial={{ scale: 0.85, opacity: 0.7 }}
                              animate={{ scale: 1.95, opacity: 0 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
                              className="absolute inset-0 rounded-full border-2 border-[#D9B44A] pointer-events-none"
                            />
                          )}
                        </AnimatePresence>
                        <span
                          className={`w-[18px] h-[18px] rounded-full flex items-center justify-center transition-all duration-200 ${
                            isSelected
                              ? 'bn-trans-neu-check text-[#0A0A0A]'
                              : 'bn-ins-neu-radio'
                          }`}
                        >
                          <AnimatePresence>
                            {isSelected && (
                              <motion.span
                                initial={shouldReduceMotion ? false : { scale: 0, rotate: -35 }}
                                animate={{ scale: 1, rotate: 0 }}
                                exit={shouldReduceMotion ? undefined : { scale: 0 }}
                                transition={
                                  shouldReduceMotion
                                    ? { duration: 0 }
                                    : { type: 'spring', stiffness: 520, damping: 24 }
                                }
                                className="inline-flex items-center justify-center"
                              >
                                <Check className="w-2.5 h-2.5" />
                              </motion.span>
                            )}
                          </AnimatePresence>
                        </span>
                      </span>
                    </motion.button>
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

          <motion.button
            type="button"
            onClick={() => setShowPicker((v) => !v)}
            whileHover={shouldReduceMotion ? undefined : { y: -1 }}
            whileTap={shouldReduceMotion ? undefined : { scale: 0.99 }}
            className={`bn-neu-action-btn w-full min-h-[42px] px-4 py-2 text-xs font-semibold text-[#0A0A0A] inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              showPicker ? 'bn-neu-action-btn--open' : ''
            }`}
          >
            <span>{copy.changeVehicle}</span>
            <motion.span
              animate={{ rotate: showPicker ? 180 : 0 }}
              transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.2 }}
              className="inline-flex items-center"
            >
              <ChevronDown className="w-4 h-4 text-slate-500" />
            </motion.span>
          </motion.button>

          <AnimatePresence initial={false}>
            {showPicker && (
              <motion.div
                initial={shouldReduceMotion ? false : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 pb-1 px-0.5 max-h-72 overflow-y-auto pe-1"
              >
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
                    <motion.button
                      key={v.id}
                      type="button"
                      disabled={vUnavailable}
                      whileHover={vUnavailable || shouldReduceMotion ? undefined : { y: -1.5 }}
                      whileTap={vUnavailable || shouldReduceMotion ? undefined : { scale: 0.985 }}
                      onClick={() => {
                        setSelectedVehicleId(v.id);
                        const firstTrans = vAvailTrans[0]?.transmission || v.transmission;
                        setSelectedTransmission(firstTrans);
                        setShowPicker(false);
                      }}
                      className={`flex items-center gap-3 p-2.5 text-start ${
                        vUnavailable
                          ? 'rounded-xl border border-slate-200 bg-slate-100/70 opacity-50 cursor-not-allowed'
                          : isSelected
                            ? 'bn-picker-neu-card bn-picker-neu-card--selected cursor-pointer'
                            : 'bn-picker-neu-card cursor-pointer'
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
                        <div className="font-semibold text-xs text-[#0A0A0A] leading-snug break-words">{v.name}</div>
                        <div className="text-[11px] font-semibold tabular-nums">
                          {vAvailTrans.length > 1
                            ? vAvailTrans.map((t, idx) => (
                                <span key={t.transmission}>
                                  {idx > 0 && <span className="text-slate-400"> · </span>}
                                  <span className="text-slate-500 font-medium">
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
                            vUnavailable ? 'text-rose-600' : 'text-emerald-600'
                          }`}
                        >
                          {vUnavailable ? unavailLabel : availLabel}
                        </div>
                      </div>
                      {isSelected && !vUnavailable && (
                        <motion.span
                          initial={shouldReduceMotion ? false : { scale: 0 }}
                          animate={{ scale: 1 }}
                          transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                          className="w-5 h-5 rounded-full bg-[#046C4E] text-white flex items-center justify-center shrink-0 shadow-xs"
                        >
                          <Check className="w-3 h-3" />
                        </motion.span>
                      )}
                    </motion.button>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Availability Conflict Notice */}
          {!availState.checking && !availState.available && availableTransmissions.length > 0 && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>
                {availState.reason === 'maintenance_overlap'
                  ? copy.maintenanceConflict
                  : copy.transmissionConflict || copy.reservationConflict}
              </span>
            </div>
          )}
        </div>

        {/* Customer Information */}
        <section
          aria-labelledby="bk-client-info-heading"
          className="pt-4 mt-2 border-t border-slate-200/80"
        >
          <div className="bn-client-info-panel p-5 sm:p-6 space-y-5">
            <div className="pb-3.5 border-b border-slate-200/75">
              <h2
                id="bk-client-info-heading"
                className="text-base sm:text-lg font-extrabold text-[#0A0A0A] tracking-tight"
              >
                {copy.clientInfo}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                {copy.clientInfoSubtitle}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
              <div>
                <label
                  htmlFor="bk-name"
                  className="flex items-baseline justify-between gap-2 text-[13px] sm:text-sm font-semibold text-[#0F172A] mb-2"
                >
                  <span>
                    {copy.fullName}
                    <span className="text-rose-600 font-bold ms-1" aria-hidden="true">*</span>
                  </span>
                </label>
                <input
                  id="bk-name"
                  type="text"
                  required
                  aria-invalid={Boolean(fullNameError)}
                  value={fullName}
                  onChange={(e) => {
                    const next = e.target.value;
                    setFullName(next);
                    if (next.trim()) setFullNameError(null);
                  }}
                  placeholder={copy.fullNamePlaceholder}
                  className={`bn-client-input w-full min-h-[52px] px-4 py-3 text-[15px] text-[#0A0A0A] placeholder:text-slate-500/85 rounded-xl ${
                    fullNameError ? 'bn-client-input--error' : ''
                  }`}
                />
                {fullNameError && (
                  <p role="alert" data-testid="bk-name-error" className="mt-1.5 text-xs font-medium text-rose-600">
                    {fullNameError}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="bk-phone"
                  className="flex items-baseline justify-between gap-2 text-[13px] sm:text-sm font-semibold text-[#0F172A] mb-2"
                >
                  <span>
                    {copy.phone}
                    <span className="text-rose-600 font-bold ms-1" aria-hidden="true">*</span>
                  </span>
                </label>
                <input
                  id="bk-phone"
                  type="tel"
                  dir="ltr"
                  required
                  aria-invalid={Boolean(phoneError)}
                  value={phone}
                  onChange={(e) => {
                    const next = e.target.value;
                    setPhone(next);
                    if (next.trim()) setPhoneError(null);
                  }}
                  placeholder="+212 6 61 00 00 00"
                  className={`bn-client-input w-full min-h-[52px] px-4 py-3 text-[15px] text-[#0A0A0A] placeholder:text-slate-500/85 rounded-xl tabular-nums ${
                    phoneError ? 'bn-client-input--error' : ''
                  }`}
                />
                {phoneError && (
                  <p role="alert" data-testid="bk-phone-error" className="mt-1.5 text-xs font-medium text-rose-600">
                    {phoneError}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="bk-email"
                  className="flex items-baseline justify-between gap-2 text-[13px] sm:text-sm font-semibold text-[#0F172A] mb-2"
                >
                  <span>{copy.email}</span>
                  <span className="text-xs font-medium text-slate-500">{copy.optional}</span>
                </label>
                <input
                  id="bk-email"
                  type="email"
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@email.com"
                  className="bn-client-input w-full min-h-[52px] px-4 py-3 text-[15px] text-[#0A0A0A] placeholder:text-slate-500/85 rounded-xl"
                />
              </div>

              <div>
                <label
                  htmlFor="bk-flight"
                  className="flex items-baseline justify-between gap-2 text-[13px] sm:text-sm font-semibold text-[#0F172A] mb-2"
                >
                  <span>{copy.flightNumber}</span>
                  <span className="text-xs font-medium text-slate-500">{copy.optional}</span>
                </label>
                <input
                  id="bk-flight"
                  type="text"
                  dir="ltr"
                  value={flightNumber}
                  onChange={(e) => setFlightNumber(e.target.value)}
                  placeholder="AT1234"
                  className="bn-client-input w-full min-h-[52px] px-4 py-3 text-[15px] text-[#0A0A0A] placeholder:text-slate-500/85 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="bk-msg"
                className="flex items-baseline justify-between gap-2 text-[13px] sm:text-sm font-semibold text-[#0F172A] mb-2"
              >
                <span>{copy.message}</span>
                <span className="text-xs font-medium text-slate-500">{copy.optional}</span>
              </label>
              <textarea
                id="bk-msg"
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={copy.messagePlaceholder}
                className="bn-client-input w-full min-h-[104px] px-4 py-3 text-[15px] text-[#0A0A0A] placeholder:text-slate-500/85 rounded-xl leading-relaxed"
              />
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-slate-200/70 text-xs sm:text-[13px] font-medium text-slate-600">
              <span className="text-rose-600 font-extrabold text-sm leading-none" aria-hidden="true">*</span>
              <span>{copy.requiredNote}</span>
            </div>
          </div>
        </section>

        {/* 3-Card Insurance Coverage (Neumorphism UI + Selection Animation) */}
        <div className="space-y-3 pt-3 border-t border-slate-100">
          <div>
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {copy.insuranceHeading}
            </h2>
            <p className="text-xs text-slate-500 mt-1">{copy.insuranceSubtitle}</p>
          </div>

          <div
            role="radiogroup"
            aria-label={copy.insuranceHeading}
            className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3"
          >
            {insuranceOptions.map((ins, index) => {
              const active = selectedInsurance?.id === ins.id;
              const isPopular = index === 1;
              const subtitle = getInsuranceSubtitle(ins, lang);
              const bullets = getInsuranceBullets(ins, lang);

              return (
                <motion.button
                  key={ins.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setInsuranceId(ins.id)}
                  whileTap={
                    shouldReduceMotion
                      ? undefined
                      : {
                          scale: 0.99,
                          transition: { duration: 0.12 },
                        }
                  }
                  className={`bn-ins-neu-card relative text-start p-4 cursor-pointer flex flex-col gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C69D2B]/60 ${
                    active ? 'bn-ins-neu-card--selected' : ''
                  }`}
                >
                  {/* Crisp active gold ring anchored cleanly to the selected card */}
                  <AnimatePresence>
                    {active && (
                      <motion.span
                        key={`ins-outline-${ins.id}`}
                        initial={shouldReduceMotion ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={shouldReduceMotion ? undefined : { opacity: 0 }}
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        aria-hidden="true"
                        className="pointer-events-none absolute -inset-[1.5px] rounded-[1.125rem] border-2 border-[#C69D2B]"
                      />
                    )}
                  </AnimatePresence>

                  {/* Clipped internal sheen layer so POPULAR badge above remains unclipped */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-[1.05rem] overflow-hidden"
                  >
                    <AnimatePresence>
                      {active && !shouldReduceMotion && (
                        <motion.span
                          key={`sheen-${ins.id}`}
                          initial={{ x: '-120%', opacity: 0.9 }}
                          animate={{ x: '130%', opacity: 0 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                          className="bn-ins-sheen absolute inset-y-0 -left-1/3 w-2/3 pointer-events-none"
                        />
                      )}
                    </AnimatePresence>
                  </span>

                  {isPopular && (
                    <span className="bn-ins-popular-badge absolute -top-2.5 left-1/2 -translate-x-1/2 z-10 px-2.5 py-0.5 rounded-full bg-[#D9B44A] text-[#0A0A0A] text-[10px] font-bold uppercase tracking-wider whitespace-nowrap">
                      {copy.popular}
                    </span>
                  )}

                  <div className="relative z-[1] flex items-center justify-between">
                    <span className="relative inline-flex items-center justify-center">
                      <AnimatePresence>
                        {active && !shouldReduceMotion && (
                          <motion.span
                            key={`ripple-${ins.id}`}
                            aria-hidden="true"
                            initial={{ scale: 0.85, opacity: 0.65 }}
                            animate={{ scale: 1.95, opacity: 0 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
                            className="absolute inset-0 rounded-full border-2 border-[#C69D2B] pointer-events-none"
                          />
                        )}
                      </AnimatePresence>
                      <span
                        className={`bn-ins-neu-radio w-5 h-5 rounded-full flex items-center justify-center ${
                          active ? 'bn-ins-neu-radio--selected' : ''
                        }`}
                      >
                        <AnimatePresence>
                          {active && (
                            <motion.span
                              initial={shouldReduceMotion ? false : { scale: 0, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              exit={shouldReduceMotion ? undefined : { scale: 0, opacity: 0 }}
                              transition={
                                shouldReduceMotion
                                  ? { duration: 0 }
                                  : { type: 'spring', stiffness: 520, damping: 24 }
                              }
                              className="w-2 h-2 rounded-full bg-white shadow-xs"
                            />
                          )}
                        </AnimatePresence>
                      </span>
                    </span>

                    <motion.span
                      animate={
                        shouldReduceMotion
                          ? undefined
                          : active
                            ? { scale: [1, 1.14, 1], rotate: [0, -6, 0] }
                            : { scale: 1, rotate: 0 }
                      }
                      transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
                      className={`bn-ins-neu-shield w-8 h-8 rounded-[10px] flex items-center justify-center ${
                        active ? 'bn-ins-neu-shield--selected' : ''
                      }`}
                    >
                      <Shield
                        strokeWidth={2}
                        className={`relative z-[1] w-4 h-4 transition-colors duration-200 ${
                          active
                            ? 'text-[#046C4E] fill-[#046C4E]/22'
                            : 'text-[#046C4E]/85 fill-[#046C4E]/12'
                        }`}
                      />
                    </motion.span>
                  </div>

                  <div className="relative z-[1]">
                    <div className="font-bold text-sm text-[#0A0A0A] leading-snug">
                      {getInsName(ins)}
                    </div>
                    <div className="mt-1 tabular-nums">
                      {ins.daily_price === 0 ? (
                        <span className="text-sm font-extrabold text-[#046C4E]">{copy.free}</span>
                      ) : (
                        <span className="text-sm font-extrabold text-[#0A0A0A]">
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

                  <ul
                    className={`relative z-[1] space-y-1.5 pt-2 border-t text-[11px] text-slate-600 transition-colors duration-200 ${
                      active ? 'border-[#C69D2B]/20' : 'border-slate-200/70'
                    }`}
                  >
                    {bullets.map((b, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <Check
                          className={`w-3.5 h-3.5 shrink-0 mt-0.5 transition-colors duration-200 ${
                            active ? 'text-[#B9932C]' : 'text-emerald-600'
                          }`}
                        />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </motion.button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed pt-0.5">
            {copy.insuranceNote}
          </p>
        </div>

        {/* Price Summary Panel */}
        <div className="bg-[#F3F5F9] border border-slate-200/90 rounded-2xl p-4 sm:p-6 space-y-3 text-sm shadow-[0_10px_28px_rgba(15,23,42,0.06)] text-slate-700">
          <div className="flex justify-between gap-3 text-slate-500">
            <span>{copy.pickupLabel}</span>
            <span
              dir={pickupDate ? 'ltr' : undefined}
              data-testid="summary-pickup-datetime"
              className={`tabular-nums ${
                pickupDate ? 'font-semibold text-[#0A0A0A]' : 'font-normal text-slate-400'
              }`}
            >
              {pickupDate ? `${pickupDate.split('-').reverse().join('/')} · ${pickupTime}` : copy.selectDatesPrompt}
            </span>
          </div>
          <div className="flex justify-between gap-3 text-slate-500">
            <span>{copy.returnLabel}</span>
            <span
              dir={returnDate ? 'ltr' : undefined}
              data-testid="summary-return-datetime"
              className={`tabular-nums ${
                returnDate ? 'font-semibold text-[#0A0A0A]' : 'font-normal text-slate-400'
              }`}
            >
              {returnDate ? `${returnDate.split('-').reverse().join('/')} · ${returnTime}` : copy.selectDatesPrompt}
            </span>
          </div>
          <div className="flex justify-between text-slate-500">
            <span>{copy.rentalDuration}</span>
            <span className="font-semibold text-[#0A0A0A] tabular-nums">
              {hasSelectedDates
                ? `${breakdown.days} ${breakdown.days > 1 ? copy.dayPlural : copy.daySingular}`
                : '—'}
            </span>
          </div>
          <div className="flex justify-between text-slate-500">
            <span>{copy.dailyRate}</span>
            <span className="font-semibold text-[#0A0A0A] tabular-nums">
              {hasSelectedDates ? (
                <>
                  <bdi>{formatCurrency(breakdown.dailyRate, currency, rates, lang)}</bdi> ×{' '}
                  <bdi>{breakdown.days}</bdi>
                </>
              ) : (
                <>
                  <bdi>{formatCurrency(breakdown.dailyRate, currency, rates, lang)}</bdi>{' '}
                  <span className="text-xs font-normal text-slate-400">{copy.perDay}</span>
                </>
              )}
            </span>
          </div>
          {hasSelectedDates && breakdown.discountAmount > 0 && (
            <div className="flex justify-between text-[#046C4E] font-semibold">
              <span>
                {copy.durationDiscount} (-{breakdown.discountPercent}%)
              </span>
              <span data-testid="booking-discount-amount" className="tabular-nums">
                -{formatCurrency(breakdown.discountAmount, currency, rates, lang)}
              </span>
            </div>
          )}
          <div className="flex justify-between items-baseline text-slate-500">
            <span>
              {copy.insurancePrefix} · {getInsName(selectedInsurance)}
              {hasSelectedDates && breakdown.insuranceDiscountPercent > 0 && (selectedInsurance?.daily_price || 0) > 0 && (
                <span className="ms-1.5 text-xs font-semibold text-[#046C4E]">
                  (-{breakdown.insuranceDiscountPercent}%)
                </span>
              )}
            </span>
            <div className="text-end">
              {!hasSelectedDates ? (
                <span
                  className={`font-semibold tabular-nums ${
                    (selectedInsurance?.daily_price || 0) === 0 ? 'text-[#046C4E]' : 'text-[#0A0A0A]'
                  }`}
                >
                  {(selectedInsurance?.daily_price || 0) === 0
                    ? copy.free
                    : `${formatCurrency(selectedInsurance?.daily_price || 0, currency, rates, lang)} ${copy.perDay}`}
                </span>
              ) : breakdown.insuranceDiscountAmount > 0 && (selectedInsurance?.daily_price || 0) > 0 ? (
                <div className="space-y-0.5">
                  <div className="text-xs line-through text-slate-400 font-normal tabular-nums">
                    {formatCurrency(breakdown.insuranceOriginalPrice, currency, rates, lang)}
                  </div>
                  <div className="font-semibold text-[#0A0A0A] tabular-nums">
                    {formatCurrency(breakdown.insurancePrice, currency, rates, lang)}
                  </div>
                </div>
              ) : (
                <span
                  className={`font-semibold tabular-nums ${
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
            <div className="flex justify-between items-start gap-3 text-slate-500">
              <span className="min-w-0">
                {copy.pickupFeeLabel}{' '}
                {pickupLocationName && (
                  <span className="text-xs text-slate-500">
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

            <div className="flex justify-between items-start gap-3 text-slate-500">
              <span className="min-w-0">
                {copy.returnFeeLabel}{' '}
                {returnLocationName && (
                  <span className="text-xs text-slate-500">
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
              <span className="font-semibold text-slate-700">{copy.totalLocationChargesLabel}</span>
              <span
                data-testid="booking-location-total"
                className={`font-semibold tabular-nums whitespace-nowrap ${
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
              className={`font-extrabold text-xl tabular-nums ${
                hasSelectedDates ? 'text-[#046C4E]' : 'text-slate-400'
              }`}
            >
              {hasSelectedDates
                ? formatCurrency(breakdown.totalPrice, currency, rates, lang)
                : '—'}
            </span>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Primary CTA + WhatsApp Button */}
        <div className="space-y-2.5">
          <button
            type="submit"
            disabled={
              submitting ||
              !availState.available ||
              vehicle.status === 'maintenance' ||
              availableTransmissions.length === 0
            }
            className="bn-primary-neu-btn w-full min-h-[50px] px-6 py-3 rounded-xl disabled:opacity-50 text-white text-sm sm:text-base font-bold cursor-pointer"
          >
            {submitting ? copy.submitting : copy.bookThisCar}
          </button>

          <a
            href={waHref}
            target="_blank"
            rel="noreferrer"
            className="bn-whatsapp-neu-btn w-full min-h-[46px] px-6 py-2.5 rounded-xl text-[#0A0A0A] text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            <MessageCircle className="w-4 h-4 text-[#25D366]" />
            <span>WhatsApp</span>
          </a>
        </div>
      </form>
    </div>
  );
}
