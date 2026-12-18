import { type CSSProperties, useEffect, useMemo, useState } from 'react';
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
  X,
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
  resolveVehicleFuelType,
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
import { useMobileGallerySwipe } from '../../lib/useMobileGallerySwipe';
import { useGalleryZoom } from '../../lib/useGalleryZoom';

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

  const {
    zoomTargetRef,
    isZoomed,
    resetZoom,
    didGestureRef,
  } = useGalleryZoom({
    onSingleTapMobile: () => setLightboxOpen(true),
  });

  const { containerRef: galleryMainRef, didSwipeRef } = useMobileGallerySwipe({
    active: !isZoomed,
    onSwipeLeft:
      images.length > 1 ? () => setImgIndex((i) => (i + 1) % images.length) : undefined,
    onSwipeRight:
      images.length > 1
        ? () => setImgIndex((i) => (i - 1 + images.length) % images.length)
        : undefined,
  });

  useEffect(() => {
    resetZoom();
  }, [imgIndex, vehicle.id, activeTrans, resetZoom]);

  useEffect(() => {
    if (!isZoomed) return;
    const handleOutsideTap = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (galleryMainRef.current && target && !galleryMainRef.current.contains(target)) {
        resetZoom();
      }
    };
    document.addEventListener('pointerdown', handleOutsideTap, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutsideTap, true);
    };
  }, [isZoomed, galleryMainRef, resetZoom]);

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
  const dateRangeSuffix =
    pickupDate && returnDate ? ` (${pickupDate} → ${returnDate})` : '';
  const waText =
    lang === 'en'
      ? `Hello BN.LOC, I would like to book ${vehicle.name} (${transDisplay})${dateRangeSuffix}.`
      : lang === 'ar'
        ? `مرحباً BN.LOC، أرغب في حجز سيارة ${vehicle.name} (${transDisplay})${pickupDate && returnDate ? ` من ${pickupDate} إلى ${returnDate}` : ''}.`
        : `Bonjour BN.LOC, je souhaite réserver ${vehicle.name} (${transDisplay})${dateRangeSuffix}.`;
  const waHref = `https://wa.me/${waClean}?text=${encodeURIComponent(waText)}`;

  const specs = [
    {
      label: copy.specLabels.transmission,
      value: transDisplay,
      icon: Cog,
    },
    {
      label: copy.specLabels.fuel,
      value: translateFuel(resolveVehicleFuelType(vehicle, activeTrans), lang),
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
            <div dir="ltr" className="bn-gallery-stage-row">
              {images.length > 1 && (
                <button
                  type="button"
                  aria-label={prevPhotoLabel}
                  disabled={isZoomed}
                  onClick={() => {
                    if (isZoomed) return;
                    setImgIndex((i) => (i - 1 + images.length) % images.length);
                  }}
                  className="bn-gallery-mobile-arrow bn-gallery-mobile-arrow--prev"
                >
                  <span aria-hidden="true" className="bn-gallery-mobile-arrow-circle">
                    <ChevronLeft className="relative z-10 w-3 h-3" />
                  </span>
                </button>
              )}
              <div
                ref={galleryMainRef}
                className={`bn-gallery-main group relative aspect-[16/10] rounded-2xl overflow-hidden bg-slate-100 border border-white/80 shadow-[0_10px_30px_rgba(15,23,42,0.08)] ${
                  isZoomed ? 'bn-gallery-zoom--active' : ''
                }`}
              >
              <div
                ref={zoomTargetRef}
                role="button"
                tabIndex={0}
                aria-label={fullscreenLabel}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setLightboxOpen(true);
                  }
                }}
                onClick={() => {
                  if (window.matchMedia('(max-width: 768px)').matches) return;
                  if (didSwipeRef.current || didGestureRef.current) {
                    didSwipeRef.current = false;
                    didGestureRef.current = false;
                    return;
                  }
                  setLightboxOpen(true);
                }}
                className={`bn-gallery-zoom-target w-full h-full block ${
                  isZoomed ? 'bn-gallery-zoom--active cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
                }`}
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
                  className="bn-gallery-zoom-img w-full h-full object-cover select-none"
                />
              </div>
              {isZoomed && (
                <button
                  type="button"
                  aria-label={
                    lang === 'en'
                      ? 'Reset zoom'
                      : lang === 'ar'
                        ? 'إعادة ضبط التكبير'
                        : 'Réinitialiser le zoom'
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    resetZoom();
                  }}
                  className="bn-gallery-arrow-glass absolute top-3 start-3 z-20 w-10 h-10 sm:w-8 sm:h-8 rounded-full flex items-center justify-center cursor-pointer active:scale-95"
                >
                  <X className="relative z-10 w-4 h-4 sm:w-3.5 sm:h-3.5" />
                </button>
              )}
              <button
                type="button"
                aria-label={fullscreenLabel}
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxOpen(true);
                }}
                className="bn-gallery-arrow-glass absolute top-3 end-3 z-10 w-10 h-10 sm:w-8 sm:h-8 rounded-full flex items-center justify-center cursor-pointer active:scale-95"
              >
                <Maximize2 className="relative z-10 w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label={prevPhotoLabel}
                    onClick={() => {
                      if (isZoomed) return;
                      setImgIndex((i) => (i - 1 + images.length) % images.length);
                    }}
                    className="bn-gallery-arrow bn-gallery-arrow-glass absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center cursor-pointer active:scale-95"
                  >
                    <ChevronLeft className="relative z-10 w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={nextPhotoLabel}
                    onClick={() => {
                      if (isZoomed) return;
                      setImgIndex((i) => (i + 1) % images.length);
                    }}
                    className="bn-gallery-arrow bn-gallery-arrow-glass absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center cursor-pointer active:scale-95"
                  >
                    <ChevronRight className="relative z-10 w-4 h-4" />
                  </button>
                  <span
                    dir="ltr"
                    className="bn-gallery-counter absolute bottom-3 end-3 px-2.5 py-1 rounded-full bg-black/60 border border-white/15 text-white text-xs font-semibold tabular-nums backdrop-blur-[12px]"
                  >
                    {imgIndex + 1} / {images.length}
                  </span>
                  <div
                    dir="ltr"
                    role="tablist"
                    aria-label={vehicle.name}
                    className="bn-gallery-dots"
                  >
                    {images.map((_, idx) => {
                      const isActive = imgIndex === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          aria-label={`${vehicle.name} ${idx + 1} / ${images.length}`}
                          onClick={() => {
                            if (didSwipeRef.current) {
                              didSwipeRef.current = false;
                              return;
                            }
                            setImgIndex(idx);
                          }}
                          className={`bn-gallery-dot${isActive ? ' bn-gallery-dot--active' : ''}`}
                        />
                      );
                    })}
                  </div>
                </>
              )}
              </div>
              {images.length > 1 && (
                <button
                  type="button"
                  aria-label={nextPhotoLabel}
                  disabled={isZoomed}
                  onClick={() => {
                    if (isZoomed) return;
                    setImgIndex((i) => (i + 1) % images.length);
                  }}
                  className="bn-gallery-mobile-arrow bn-gallery-mobile-arrow--next"
                >
                  <span aria-hidden="true" className="bn-gallery-mobile-arrow-circle">
                    <ChevronRight className="relative z-10 w-3 h-3" />
                  </span>
                </button>
              )}
            </div>

            {images.length > 1 && (
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {images.map((src, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setImgIndex(idx)}
                    className={`w-20 h-14 rounded-xl overflow-hidden border-2 shrink-0 cursor-pointer transition-all bg-slate-100 ${
                      imgIndex === idx
                        ? 'border-[#046C4E] shadow-xs'
                        : 'border-white/80 opacity-75 hover:opacity-100 hover:border-slate-300'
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
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`relative inline-block px-3 py-1 rounded-full text-xs font-semibold tracking-wide ${getCategoryBadgeStyle(vehicle.category).overlay}`}
              >
                <span>{translateCategory(vehicle.category, lang)}</span>
              </span>
              {!availState.checking && (
                <span
                  data-testid="detail-availability-badge"
                  className={`relative inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold tracking-wide bn-badge-opaque-glass ${
                    isUnavailable
                      ? 'bn-badge-opaque-glass--rose'
                      : 'bn-badge-opaque-glass--emerald'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isUnavailable
                        ? 'bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.45)]'
                        : 'bg-[#046C4E] shadow-[0_0_6px_rgba(4,108,78,0.45)]'
                    }`}
                  />
                  <span>{isUnavailable ? unavailLabel : availLabel}</span>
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

          {/* 6-box Specifications — Modern Frosted Glass UI + Gold Icons + Animated Borders */}
          <div className="bn-spec-glass-wrap">
            <div aria-hidden="true" className="bn-spec-glass-backdrop" />
            <div className="bn-spec-glass-card bn-detail-spec-card p-4 sm:p-5 relative z-10">
              <h2 className="text-base font-bold text-[#0A0A0A] mb-3.5 sm:mb-4">{copy.specsTitle}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
                {specs.map((sp, idx) => {
                  const Icon = sp.icon;
                  const edgeStyle = {
                    '--bn-spec-edge-delay': `${-(idx * 1.35)}s`,
                  } as CSSProperties;
                  return (
                    <div
                      key={sp.label}
                      style={edgeStyle}
                      className="bn-spec-item rounded-2xl p-3.5 sm:p-4 flex items-center gap-3 sm:gap-3.5"
                    >
                      <div aria-hidden="true" className="bn-spec-item-edge" />
                      <div className="bn-spec-icon-pod w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" strokeWidth={1.85} />
                      </div>
                      <div className="relative z-10 flex-1 min-w-0">
                        <div className="text-[11px] sm:text-[10px] font-semibold uppercase tracking-wide sm:tracking-wider text-slate-500 leading-tight break-words">
                          {sp.label}
                        </div>
                        <div className="bn-spec-glass-label text-sm font-bold leading-snug break-words mt-0.5 tabular-nums">
                          {sp.value}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* About — Translucent Smoky Glass */}
          <div className="bn-about-smoky-card rounded-2xl p-5 sm:p-6 space-y-2.5">
            <div aria-hidden="true" className="bn-why-edge-glow" />
            <div aria-hidden="true" className="bn-about-light-sheen" />

            <h2 className="relative z-10 text-base font-bold text-white tracking-tight">
              {copy.aboutTitle}
            </h2>

            <p className="relative z-10 text-sm text-slate-100/90 leading-relaxed">
              {description}
            </p>
          </div>

          {/* Assurance Box — Liquid Glass */}
          <div className="bn-assurance-glass p-5 flex items-start gap-3.5 relative">
            <div aria-hidden="true" className="bn-assurance-glass-caustic" />
            <div className="bn-assurance-icon-pod w-11 h-11 rounded-2xl flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 drop-shadow-[0_1px_1px_rgba(4,108,78,0.2)]" />
            </div>
            <div className="relative z-10 min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-[#0A0A0A] text-sm tracking-tight">{copy.insuranceTitle}</h3>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white/70 text-[#046C4E] border border-[#046C4E]/25 shadow-xs backdrop-blur-md">
                  <Check className="w-2.5 h-2.5 stroke-[2.5]" />
                  <span>{lang === 'en' ? 'Included' : lang === 'ar' ? 'مشمول' : 'Inclus'}</span>
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed">
                {lang === 'fr'
                  ? vehicle.insurance_info || copy.insuranceFallback
                  : copy.insuranceFallback}
              </p>
            </div>
          </div>
        </div>

        {/* Right Column: Sticky Booking Sidebar Card — Dark Glass Modern UI */}
        <div className="lg:col-span-5 lg:sticky lg:top-24">
          <div className="bn-fleet-filter-panel rounded-3xl p-6 space-y-5">
            <div className="flex items-baseline justify-between border-b border-white/10 pb-4">
              <span className="text-sm font-medium text-slate-400">{copy.pricePerDay}</span>
              <div className="text-end">
                <span
                  data-testid="detail-daily-price"
                  className="text-2xl sm:text-3xl font-extrabold text-[#10b981] tabular-nums"
                >
                  {formatCurrency(activeDailyPrice, currency, rates, lang)}
                </span>
                <span className="text-xs text-slate-400 ms-1">{copy.perDay}</span>
              </div>
            </div>

            {/* Transmission Selector (only show available & enabled transmissions) */}
            {availableTrans.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {copy.transmissionLabel}
                </div>
                <div
                  className={`grid gap-2.5 ${
                    availableTrans.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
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
                        className={`bn-fleet-neu-control p-3.5 sm:p-3 rounded-xl text-start cursor-pointer flex items-center justify-between gap-2.5 ${
                          isSelected
                            ? 'bn-fleet-neu-control--selected text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold leading-snug break-words text-white">
                            {translateTransmission(opt.transmission, lang)}
                          </div>
                          <div className="mt-1 leading-tight tabular-nums">
                            <span className="block text-xs font-extrabold text-[#10b981]">
                              {formatCurrency(opt.daily_price, currency, rates, lang)}
                            </span>
                            <span className="block text-[11px] font-medium text-slate-400 mt-0.5">
                              {copy.perDay}
                            </span>
                          </div>
                        </div>
                        {isSelected && (
                          <span className="w-5 h-5 rounded-full bg-[#046C4E] border border-[#34d399]/50 text-white flex items-center justify-center shrink-0">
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
              datePickerVariant="fleet"
            />

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={availState.checking || isUnavailable}
                onClick={() => onBookNow(vehicle, pickupDate, returnDate, activeTrans)}
                className="bn-btn-neumorph-emerald w-full min-h-[48px] px-5 py-3 rounded-xl text-sm font-bold cursor-pointer"
              >
                {isUnavailable ? unavailLabel : copy.bookThisCar}
              </button>

              <a
                href={waHref}
                target="_blank"
                rel="noreferrer"
                className="bn-fleet-neu-control w-full min-h-[46px] px-5 py-2.5 rounded-xl text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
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
          onIndexChange={setImgIndex}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
}
