import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Cog,
  Fuel,
  Users,
  DoorOpen,
  Snowflake,
  Calendar,
  ShieldCheck,
  MessageCircle,
  Maximize2,
  Check,
} from 'lucide-react';
import type {
  Currency,
  Language,
  TransmissionType,
  Vehicle,
  VehicleTransmissionOption,
  WebsiteSettings,
} from '../../types/rental';
import { formatCurrency, type CurrencyRates } from '../../lib/rentalLogic';
import {
  PUBLIC_COPY,
  getCategoryBadgeStyle,
  translateCategory,
  translateFuel,
  translateTransmission,
} from '../../i18n/publicCopy';
import { SafeImage } from '../common/SafeImage';
import { ImageLightbox } from '../common/ImageLightbox';
import { renderBrandGold } from '../common/BrandGoldText';
import { DynamicBookingCalendar } from './DynamicBookingCalendar';
import { BreadcrumbNav } from './BreadcrumbNav';
import { buildVehicleImageAlt, type BreadcrumbItem } from '../../seo/seoConfig';

interface VehicleDetailViewProps {
  vehicle: Vehicle;
  initialTransmission?: TransmissionType | null;
  lang: Language;
  currency: Currency;
  rates: CurrencyRates;
  settings: WebsiteSettings;
  pickupDate: string;
  returnDate: string;
  onChangeDates: (pickup: string, ret: string) => void;
  onBack: () => void;
  breadcrumbs?: BreadcrumbItem[];
  onNavigatePath?: (path: string) => void;
  onBookNow: (
    vehicle: Vehicle,
    pickup: string,
    ret: string,
    transmission?: TransmissionType
  ) => void;
}

export function VehicleDetailView({
  vehicle,
  initialTransmission,
  lang,
  currency,
  rates,
  settings,
  pickupDate,
  returnDate,
  onChangeDates,
  onBack,
  breadcrumbs,
  onNavigatePath,
  onBookNow,
}: VehicleDetailViewProps) {
  const [imgIndex, setImgIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [liveTransmissions, setLiveTransmissions] = useState<VehicleTransmissionOption[]>(
    vehicle.transmissions || []
  );

  useEffect(() => {
    setLiveTransmissions(vehicle.transmissions || []);
  }, [vehicle]);

  const enabledTrans = useMemo<VehicleTransmissionOption[]>(() => {
    const source =
      liveTransmissions.length > 0 ? liveTransmissions : vehicle.transmissions || [];
    const enabled = source.filter((t) => t.enabled);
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
  }, [liveTransmissions, vehicle]);

  const availableTrans = useMemo(
    () =>
      enabledTrans.filter(
        (t) => t.status !== 'maintenance' && t.is_available_for_dates !== false
      ),
    [enabledTrans]
  );

  const selectableTrans = availableTrans.length > 0 ? availableTrans : enabledTrans;

  const [selectedTrans, setSelectedTrans] = useState<TransmissionType>(() => {
    if (
      initialTransmission &&
      selectableTrans.some((t) => t.transmission === initialTransmission)
    ) {
      return initialTransmission;
    }
    return selectableTrans[0]?.transmission || vehicle.transmission;
  });

  useEffect(() => {
    if (
      initialTransmission &&
      selectableTrans.some((t) => t.transmission === initialTransmission)
    ) {
      setSelectedTrans(initialTransmission);
    } else {
      setSelectedTrans(selectableTrans[0]?.transmission || vehicle.transmission);
    }
    // Only reset to initialTransmission when switching to a different vehicle or initialTransmission prop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle.id, initialTransmission]);

  useEffect(() => {
    setSelectedTrans((prev) => {
      if (selectableTrans.some((t) => t.transmission === prev)) {
        return prev;
      }
      return selectableTrans[0]?.transmission || vehicle.transmission;
    });
  }, [selectableTrans, vehicle.transmission]);

  const activeOpt =
    selectableTrans.find((t) => t.transmission === selectedTrans) || selectableTrans[0];
  const activeTrans = activeOpt?.transmission || vehicle.transmission;
  const activeDailyPrice = activeOpt?.daily_price ?? vehicle.daily_price;

  useEffect(() => {
    setImgIndex(0);
  }, [vehicle.id, activeTrans]);

  const [availState, setAvailState] = useState<{
    checking: boolean;
    available: boolean;
    reason: string | null;
  }>({
    checking: false,
    available:
      vehicle.status !== 'maintenance' &&
      availableTrans.length > 0 &&
      vehicle.is_available_for_dates !== false,
    reason: vehicle.conflict_reason ?? null,
  });

  const images = useMemo(() => {
    const merged: string[] = [];
    for (const img of [...(activeOpt?.images || []), ...vehicle.images]) {
      if (img && !merged.includes(img)) merged.push(img);
    }
    return merged.length > 0 ? merged : [''];
  }, [activeOpt?.images, vehicle.images]);

  const copy = PUBLIC_COPY[lang].detail;
  const availLabel =
    lang === 'en' ? 'Available' : lang === 'ar' ? 'متوفرة' : 'Disponible';
  const unavailLabel =
    lang === 'en' ? 'Not Available' : lang === 'ar' ? 'غير متوفرة' : 'Indisponible';
  const isUnavailable =
    vehicle.status === 'maintenance' ||
    availableTrans.length === 0 ||
    (!availState.checking && !availState.available);

  const description =
    lang === 'en'
      ? vehicle.description_en || vehicle.description_fr
      : lang === 'ar'
        ? vehicle.description_ar || vehicle.description_fr
        : vehicle.description_fr;

  const transDisplay = translateTransmission(activeTrans, lang);
  const waClean = settings.whatsapp.replace(/[^\d]/g, '');
  const waText =
    lang === 'en'
      ? `Hello BN.LOC, I would like to book ${vehicle.name} (${transDisplay}) (${pickupDate} → ${returnDate}).`
      : lang === 'ar'
        ? `مرحباً BN.LOC، أرغب في حجز سيارة ${vehicle.name} (${transDisplay}) من ${pickupDate} إلى ${returnDate}.`
        : `Bonjour BN.LOC, je souhaite réserver ${vehicle.name} (${transDisplay}) (${pickupDate} → ${returnDate}).`;
  const waHref = `https://wa.me/${waClean}?text=${encodeURIComponent(waText)}`;

  const specs = [
    {
      label: copy.specLabels.transmission,
      value: transDisplay,
      icon: Cog,
    },
    {
      label: copy.specLabels.fuel,
      value: translateFuel(vehicle.fuel_type, lang),
      icon: Fuel,
    },
    {
      label: copy.specLabels.seats,
      value: `${vehicle.seats}`,
      icon: Users,
    },
    {
      label: copy.specLabels.doors,
      value: `${vehicle.doors || 4}`,
      icon: DoorOpen,
    },
    {
      label: copy.specLabels.ac,
      value: vehicle.air_conditioning ? copy.yes : copy.no,
      icon: Snowflake,
    },
    {
      label: copy.specLabels.year,
      value: `${vehicle.year}`,
      icon: Calendar,
    },
  ];

  const prevPhotoLabel =
    lang === 'en' ? 'Previous photo' : lang === 'ar' ? 'الصورة السابقة' : 'Photo précédente';
  const nextPhotoLabel =
    lang === 'en' ? 'Next photo' : lang === 'ar' ? 'الصورة التالية' : 'Photo suivante';
  const fullscreenLabel =
    lang === 'en'
      ? `View ${vehicle.name} full screen`
      : lang === 'ar'
        ? `عرض ${vehicle.name} بملء الشاشة`
        : `Voir ${vehicle.name} en plein écran`;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-[#046C4E] cursor-pointer min-h-[40px] transition-colors"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          <span>{renderBrandGold(copy.backToFleet, 'BN.LOC', 'text-[#B9932C] font-bold')}</span>
        </button>
        {breadcrumbs && onNavigatePath && (
          <BreadcrumbNav items={breadcrumbs} onNavigatePath={onNavigatePath} />
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Gallery + Specs + About + Insurance */}
        <div className="lg:col-span-7 space-y-6">
          {/* Gallery */}
          <div className="space-y-3">
            <div className="group relative aspect-[16/10] rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
              <button
                type="button"
                aria-label={fullscreenLabel}
                onClick={() => setLightboxOpen(true)}
                className="w-full h-full block cursor-zoom-in"
              >
                <SafeImage
                  key={images[imgIndex]}
                  src={images[imgIndex]}
                  alt={buildVehicleImageAlt(vehicle, lang, imgIndex)}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  width={800}
                  height={500}
                  className="w-full h-full object-cover"
                />
                <span
                  aria-hidden="true"
                  className="absolute top-3 end-3 w-9 h-9 rounded-full bg-black/60 group-hover:bg-black/80 border border-white/15 text-white flex items-center justify-center backdrop-blur-xs shadow-sm transition-colors"
                >
                  <Maximize2 className="w-4 h-4" />
                </span>
              </button>
              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label={prevPhotoLabel}
                    onClick={() => setImgIndex((i) => (i - 1 + images.length) % images.length)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-[#0A0A0A] flex items-center justify-center shadow-md cursor-pointer transition-colors"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    aria-label={nextPhotoLabel}
                    onClick={() => setImgIndex((i) => (i + 1) % images.length)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-[#0A0A0A] flex items-center justify-center shadow-md cursor-pointer transition-colors"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                  <span
                    dir="ltr"
                    className="absolute bottom-3 end-3 px-2.5 py-1 rounded-full bg-black/75 text-white text-xs font-semibold tabular-nums"
                  >
                    {imgIndex + 1} / {images.length}
                  </span>
                </>
              )}
            </div>

            {images.length > 1 && (
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {images.map((src, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setImgIndex(idx)}
                    className={`w-20 h-14 rounded-xl overflow-hidden border-2 shrink-0 cursor-pointer transition-all ${
                      imgIndex === idx ? 'border-[#046C4E] shadow-xs' : 'border-slate-200 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <SafeImage
                      src={src}
                      alt={buildVehicleImageAlt(vehicle, lang, idx)}
                      loading="lazy"
                      width={80}
                      height={56}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Title & Category */}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-block px-3 py-1 rounded-full border text-xs font-semibold ${getCategoryBadgeStyle(vehicle.category).pill}`}
              >
                {translateCategory(vehicle.category, lang)}
              </span>
              {!availState.checking && (
                <span
                  data-testid="detail-availability-badge"
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                    isUnavailable
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-emerald-50 text-[#046C4E] border-emerald-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isUnavailable ? 'bg-rose-500' : 'bg-[#046C4E]'
                    }`}
                  />
                  {isUnavailable ? unavailLabel : availLabel}
                </span>
              )}
            </div>
            <h1 className="mt-2.5 text-2xl sm:text-3xl font-extrabold text-[#0A0A0A] tracking-tight">
              {vehicle.name}
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {vehicle.brand} {vehicle.model} · {vehicle.year}
            </p>
          </div>

          {/* 6-box Specifications */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5">
            <h2 className="text-base font-bold text-[#0A0A0A] mb-4">{copy.specsTitle}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {specs.map((sp) => {
                const Icon = sp.icon;
                return (
                  <div
                    key={sp.label}
                    className="bg-slate-100 border border-slate-200/80 rounded-2xl p-4 flex items-center gap-3.5"
                  >
                    <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#046C4E] shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        {sp.label}
                      </div>
                      <div className="text-xs sm:text-sm font-bold text-[#0A0A0A] truncate">
                        {sp.value}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* About */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-2">
            <h2 className="text-base font-bold text-[#0A0A0A]">{copy.aboutTitle}</h2>
            <p className="text-sm text-slate-600 leading-relaxed">{description}</p>
          </div>

          {/* Emerald Assurance Box */}
          <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-5 flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#046C4E]/10 text-[#046C4E] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-[#0A0A0A] text-sm">{copy.insuranceTitle}</h3>
              <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                {lang === 'fr'
                  ? vehicle.insurance_info || copy.insuranceFallback
                  : copy.insuranceFallback}
              </p>
            </div>
          </div>
        </div>

        {/* Right Column: Sticky Booking Sidebar Card */}
        <div className="lg:col-span-5 lg:sticky lg:top-24">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 space-y-5">
            <div className="flex items-baseline justify-between border-b border-slate-100 pb-4">
              <span className="text-sm font-medium text-slate-500">{copy.pricePerDay}</span>
              <div className="text-end">
                <span
                  data-testid="detail-daily-price"
                  className="text-2xl sm:text-3xl font-extrabold text-[#046C4E] tabular-nums"
                >
                  {formatCurrency(activeDailyPrice, currency, rates, lang)}
                </span>
                <span className="text-xs text-slate-400 ms-1">{copy.perDay}</span>
              </div>
            </div>

            {/* Transmission Selector (only show available & enabled transmissions) */}
            {availableTrans.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {copy.transmissionLabel}
                </div>
                <div
                  className={`grid gap-2.5 ${
                    availableTrans.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  {availableTrans.map((opt) => {
                    const isSelected = opt.transmission === activeTrans;
                    return (
                      <button
                        key={opt.transmission}
                        type="button"
                        data-testid={`detail-trans-${opt.transmission}`}
                        onClick={() => setSelectedTrans(opt.transmission)}
                        className={`p-3 rounded-xl border-2 text-start transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'border-[#046C4E] bg-[#046C4E]/5 text-[#0A0A0A] shadow-xs'
                            : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold truncate">
                            {translateTransmission(opt.transmission, lang)}
                          </div>
                          <div className="text-[11px] font-bold text-[#046C4E] tabular-nums mt-0.5">
                            {formatCurrency(opt.daily_price, currency, rates, lang)} {copy.perDay}
                          </div>
                        </div>
                        {isSelected && (
                          <span className="w-5 h-5 rounded-full bg-[#046C4E] text-white flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <DynamicBookingCalendar
              vehicleId={vehicle.id}
              transmission={activeTrans}
              pickupDate={pickupDate}
              returnDate={returnDate}
              lang={lang}
              minRentalDays={settings.min_rental_days}
              onChangeDates={onChangeDates}
              onAvailabilityChange={setAvailState}
              onTransmissionsUpdate={setLiveTransmissions}
              layout="stacked"
            />

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={availState.checking || isUnavailable}
                onClick={() => onBookNow(vehicle, pickupDate, returnDate, activeTrans)}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#046C4E] hover:bg-[#03543D] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold transition-colors cursor-pointer shadow-xs"
              >
                {isUnavailable ? unavailLabel : copy.bookThisCar}
              </button>

              <a
                href={waHref}
                target="_blank"
                rel="noreferrer"
                className="w-full min-h-[46px] px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0A0A0A] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <MessageCircle className="w-4 h-4 text-[#25D366]" />
                <span>WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      </div>
      {lightboxOpen && (
        <ImageLightbox
          images={images}
          initialIndex={imgIndex}
          title={vehicle.name}
          subtitle={`${vehicle.brand} ${vehicle.model} · ${vehicle.year} · ${transDisplay}`}
          priceLabel={`${formatCurrency(activeDailyPrice, currency, rates, lang)} ${copy.perDay}`}
          lang={lang}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
}
