import { useEffect, useMemo, useState } from 'react';
import { Cog, Fuel, Users, Snowflake, Star } from 'lucide-react';
import type {
  Currency,
  Language,
  TransmissionType,
  Vehicle,
  VehicleTransmissionOption,
} from '../../types/rental';
import { formatCurrency, type CurrencyRates } from '../../lib/rentalLogic';
import {
  getCategoryBadgeStyle,
  resolveVehicleFuelType,
  translateCategory,
  translateFuel,
  translateShortTransmission,
} from '../../i18n/publicCopy';
import { SafeImage } from '../common/SafeImage';
import { buildVehicleImageAlt } from '../../seo/seoConfig';

interface VehicleCardProps {
  vehicle: Vehicle;
  lang: Language;
  currency: Currency;
  rates: CurrencyRates;
  onViewDetails: (vehicle: Vehicle, transmission?: TransmissionType) => void;
  onReserve: (vehicle: Vehicle, transmission?: TransmissionType) => void;
  showFeaturedBadge?: boolean;
}

export function VehicleCard({
  vehicle,
  lang,
  currency,
  rates,
  onViewDetails,
  onReserve,
  showFeaturedBadge = false,
}: VehicleCardProps) {
  const enabledTrans = useMemo<VehicleTransmissionOption[]>(() => {
    if (vehicle.transmissions && vehicle.transmissions.length > 0) {
      const enabled = vehicle.transmissions.filter((t) => t.enabled);
      if (enabled.length > 0) return enabled;
    }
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
  }, [vehicle]);

  const availableTrans = useMemo(
    () =>
      enabledTrans.filter(
        (t) => t.status !== 'maintenance' && t.is_available_for_dates !== false
      ),
    [enabledTrans]
  );

  const selectableTrans = availableTrans.length > 0 ? availableTrans : enabledTrans;

  const [selectedTrans, setSelectedTrans] = useState<TransmissionType>(
    selectableTrans[0]?.transmission || vehicle.transmission
  );

  useEffect(() => {
    if (!selectableTrans.some((t) => t.transmission === selectedTrans)) {
      setSelectedTrans(selectableTrans[0]?.transmission || vehicle.transmission);
    }
  }, [selectableTrans, selectedTrans, vehicle.transmission]);

  const activeOpt =
    selectableTrans.find((t) => t.transmission === selectedTrans) || selectableTrans[0];
  const activeTrans = activeOpt?.transmission || vehicle.transmission;
  const activePrice = activeOpt?.daily_price ?? vehicle.daily_price;
  const cardImage = activeOpt?.images?.[0] || vehicle.images[0];

  const isUnavailable =
    vehicle.status === 'maintenance' ||
    vehicle.is_available_for_dates === false ||
    availableTrans.length === 0;

  const dayUnit = lang === 'en' ? '/ day' : lang === 'ar' ? '/ يوم' : '/ jour';
  const detailsLabel =
    lang === 'en' ? 'View details' : lang === 'ar' ? 'التفاصيل' : 'Voir les détails';
  const reserveLabel =
    lang === 'en' ? 'Book now' : lang === 'ar' ? 'احجز الآن' : 'Réserver';
  const unavailLabel =
    lang === 'en' ? 'Not Available' : lang === 'ar' ? 'غير متوفرة' : 'Indisponible';
  const featuredTitle =
    lang === 'en' ? 'Featured' : lang === 'ar' ? 'مميزة' : 'En vedette';
  const acYes = lang === 'en' ? 'Yes' : lang === 'ar' ? 'نعم' : 'Oui';
  const acNo = lang === 'en' ? 'No' : lang === 'ar' ? 'لا' : 'Non';
  const shortTrans = translateShortTransmission(activeTrans, lang);
  const fuelLabel = translateFuel(resolveVehicleFuelType(vehicle, activeTrans), lang);
  const categoryLabel = translateCategory(vehicle.category, lang);

  return (
    <article
      data-testid={`vehicle-card-${vehicle.id}`}
      data-available={isUnavailable ? 'false' : 'true'}
      className="group bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-xs hover:-translate-y-1 hover:shadow-lg transition-all duration-200 flex flex-col"
    >
      {/* Photo Area — opens View Details (full-screen zoom is inside View Details) */}
      <button
        type="button"
        onClick={() => onViewDetails(vehicle, activeTrans)}
        className="relative aspect-[16/10] w-full bg-slate-100 overflow-hidden text-start cursor-pointer block"
      >
        <SafeImage
          src={cardImage}
          alt={buildVehicleImageAlt(vehicle, lang)}
          loading="lazy"
          decoding="async"
          width={640}
          height={400}
          className={`w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 ${
            isUnavailable ? 'opacity-65' : ''
          }`}
        />

        {/* Category Badge */}
        <span
          className={`absolute top-3 start-3 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wide ${getCategoryBadgeStyle(vehicle.category).overlay}`}
        >
          <span>{categoryLabel}</span>
        </span>

        {/* Featured Frosted Glass Star Badge */}
        {showFeaturedBadge && vehicle.featured && (
          <span
            title={featuredTitle}
            className="bn-star-frosted-glass absolute top-3 end-3 w-7 h-7 rounded-full flex items-center justify-center"
          >
            <Star className="w-3.5 h-3.5 fill-current drop-shadow-[0_1px_1px_rgba(0,0,0,0.1)]" />
          </span>
        )}

        {/* Unavailable indicator if dates conflict */}
        {isUnavailable && (
          <span
            data-testid={`vehicle-status-${vehicle.id}`}
            className="absolute bottom-2.5 start-3 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-600/90 text-white text-[11px] font-semibold backdrop-blur-[12px]"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-rose-200" />
            {unavailLabel}
          </span>
        )}
      </button>

      {/* Card Content */}
      <div className="bg-[#FAFAFA] p-4 flex-1 flex flex-col justify-between gap-3.5">
        {/* Title + Emerald Price */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-bold text-[#0A0A0A] text-[15px] leading-snug break-words">
              {vehicle.name}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 leading-snug break-words">
              {vehicle.brand} {vehicle.model} · {vehicle.year}
            </p>
          </div>
          <div className="text-end shrink-0">
            <div
              data-testid={`vehicle-price-${vehicle.id}`}
              className="font-extrabold text-[#046C4E] text-base leading-tight tabular-nums whitespace-nowrap"
            >
              {formatCurrency(activePrice, currency, rates, lang)}
            </div>
            <div className="text-[11px] text-slate-400 font-medium">{dayUnit}</div>
          </div>
        </div>

        {/* Inline Transmission Switcher when multiple transmissions are enabled */}
        {enabledTrans.length > 1 && (
          <div
            role="group"
            aria-label={lang === 'en' ? 'Transmission' : lang === 'ar' ? 'ناقل الحركة' : 'Transmission'}
            className="bn-trans-neumorph-track grid grid-cols-2 gap-1.5 rounded-xl p-1"
          >
            {enabledTrans.map((opt) => {
              const isSelected = opt.transmission === activeTrans;
              const optUnavailable =
                opt.status === 'maintenance' || opt.is_available_for_dates === false;
              return (
                <button
                  key={opt.transmission}
                  type="button"
                  disabled={optUnavailable}
                  onClick={() => setSelectedTrans(opt.transmission)}
                  data-testid={`card-trans-${vehicle.id}-${opt.transmission}`}
                  className={`px-2 py-1.5 rounded-lg text-[11px] flex items-center justify-center gap-1 ${
                    optUnavailable
                      ? 'text-slate-400 opacity-55 cursor-not-allowed'
                      : isSelected
                        ? 'bn-trans-neumorph-btn--active font-bold cursor-pointer'
                        : 'bn-trans-neumorph-btn font-semibold cursor-pointer'
                  }`}
                >
                  <span className="truncate">{translateShortTransmission(opt.transmission, lang)}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* 4 Spec Mini-Columns — #F1F5F9 Glassmorphism Panel */}
        <div className="bn-spec-glass-wrap">
          <div aria-hidden="true" className="bn-spec-glass-backdrop" />
          <div className="grid grid-cols-4 gap-1 bn-spec-glass-card py-2.5 px-2 text-center text-[#1E293B]">
            <div className="relative z-10 flex flex-col items-center gap-0.5">
              <Cog className="w-3.5 h-3.5 text-[#B9932C]" />
              <span className="bn-spec-glass-label text-[11px] font-semibold text-[#1E293B] truncate max-w-full">
                {shortTrans}
              </span>
            </div>
            <div className="relative z-10 flex flex-col items-center gap-0.5">
              <Fuel className="w-3.5 h-3.5 text-[#B9932C]" />
              <span className="bn-spec-glass-label text-[11px] font-semibold text-[#1E293B] truncate max-w-full">
                {fuelLabel}
              </span>
            </div>
            <div className="relative z-10 flex flex-col items-center gap-0.5">
              <Users className="w-3.5 h-3.5 text-[#B9932C]" />
              <span className="bn-spec-glass-label text-[11px] font-semibold text-[#1E293B] tabular-nums">
                {vehicle.seats}
              </span>
            </div>
            <div className="relative z-10 flex flex-col items-center gap-0.5">
              <Snowflake className="w-3.5 h-3.5 text-[#B9932C]" />
              <span className="bn-spec-glass-label text-[11px] font-semibold text-[#1E293B]">
                {vehicle.air_conditioning ? acYes : acNo}
              </span>
            </div>
          </div>
        </div>

        {/* Bottom Action Buttons */}
        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => onViewDetails(vehicle, activeTrans)}
            className="bn-btn-neumorph min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer"
          >
            {detailsLabel}
          </button>
          <button
            type="button"
            disabled={isUnavailable}
            onClick={() => onReserve(vehicle, activeTrans)}
            className="bn-btn-neumorph-emerald min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold cursor-pointer"
          >
            {isUnavailable ? unavailLabel : reserveLabel}
          </button>
        </div>
      </div>
    </article>
  );
}
