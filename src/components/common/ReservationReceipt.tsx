import type { Currency, Language, Reservation, WebsiteSettings } from '../../types/rental';
import { calculateRentalDays, formatCurrency } from '../../lib/rentalLogic';
import {
  PUBLIC_COPY,
  translateLocation,
  translateTransmission,
} from '../../i18n/publicCopy';
import { renderBrandGold } from './BrandGoldText';

export interface ReservationReceiptProps {
  reservation: Reservation;
  fallbackClientName?: string;
  fallbackVehicleName?: string;
  fallbackPickupTime?: string;
  fallbackReturnTime?: string;
  settings?: Partial<WebsiteSettings>;
  currency?: Currency;
  lang?: Language;
}

function pdfSafeText(input: string): string {
  return input
    .replace(/[\u00A0\u202F]/g, ' ')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/→/g, '->');
}

function translateInsuranceLabel(name: string | undefined, lang: Language): string {
  if (!name) return PUBLIC_COPY[lang].receipt.insurance;
  if (lang === 'fr') return name;
  const lower = name.toLowerCase();
  if (lower.includes('premium') || lower.includes('full')) {
    return lang === 'en' ? 'Premium Insurance (Full Protection)' : 'التأمين المميز (حماية شاملة)';
  }
  if (lower.includes('cdw') || lower.includes('pro') || lower.includes('standard')) {
    return lang === 'en' ? 'Standard Insurance (CDW)' : 'التأمين القياسي (CDW)';
  }
  if (lower.includes('basique') || lower.includes('basic') || lower.includes('normale')) {
    return lang === 'en' ? 'Basic Insurance (Included)' : 'التأمين الأساسي (مشمول)';
  }
  return name;
}

export function formatReceiptDate(iso: string): string {
  if (!iso) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatReceiptWhatsapp(settings?: Partial<WebsiteSettings>): string {
  const raw = (settings?.whatsapp || settings?.phone || '').trim();
  if (!raw) return '+212 777882400';
  if (raw.startsWith('+')) return raw;
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.startsWith('212') && digits.length === 12) {
    return `+212 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9, 12)}`;
  }
  return `+${digits}`;
}

export function buildPlainTextReceipt({
  reservation,
  fallbackClientName,
  fallbackVehicleName,
  fallbackPickupTime,
  fallbackReturnTime,
  settings,
  currency = 'MAD',
  lang = 'fr',
}: ReservationReceiptProps): string {
  const rCopy = PUBLIC_COPY[lang].receipt;
  const rates = {
    EUR: settings?.rate_eur ?? 0.09,
    USD: settings?.rate_usd ?? 0.095,
    GBP: settings?.rate_gbp ?? 0.085,
  };
  const fmt = (amount: number) => pdfSafeText(formatCurrency(amount, currency, rates, lang));
  const client = reservation.customer_name || fallbackClientName || 'Client';
  const vehicle = reservation.vehicle_name || fallbackVehicleName || 'Vehicle';
  const pickupDate = formatReceiptDate(reservation.pickup_date);
  const returnDate = formatReceiptDate(reservation.return_date);
  const pickupTime = reservation.pickup_time || fallbackPickupTime || '10:00';
  const returnTime = reservation.return_time || fallbackReturnTime || '10:00';
  const daysCount =
    reservation.days_count ||
    calculateRentalDays(reservation.pickup_date, reservation.return_date, pickupTime, returnTime) ||
    1;
  const bCopy = PUBLIC_COPY[lang].booking;
  const durationDisplay = `${daysCount} ${daysCount > 1 ? bCopy.dayPlural : bCopy.daySingular}`;
  const pickupDisplay = translateLocation(reservation.pickup_location || 'Agence BN.LOC', lang);
  const returnDisplay = reservation.return_location
    ? translateLocation(reservation.return_location, lang)
    : pickupDisplay;
  const locationDisplay =
    returnDisplay !== pickupDisplay ? `${pickupDisplay} -> ${returnDisplay}` : pickupDisplay;
  const whatsapp = formatReceiptWhatsapp(settings);

  const priceLines: string[] = [`${rCopy.rental}          ${fmt(reservation.base_price)}`];
  if ((reservation.discount_amount || 0) > 0) {
    priceLines.push(
      `${rCopy.discount} (-${reservation.discount_percent || 0}%)   -${fmt(reservation.discount_amount || 0)}`
    );
  }
  if ((reservation.insurance_price || 0) > 0) {
    const insText = translateInsuranceLabel(reservation.insurance_name, lang);
    if ((reservation.insurance_discount_amount || 0) > 0) {
      priceLines.push(
        `${insText} (-${reservation.insurance_discount_percent}%)         ${fmt(reservation.insurance_price)}`
      );
    } else {
      priceLines.push(
        `${insText}         ${fmt(reservation.insurance_price)}`
      );
    }
  }
  if ((reservation.extras_price || 0) > 0) {
    priceLines.push(`${rCopy.options}           ${fmt(reservation.extras_price)}`);
  }
  if ((reservation.delivery_fee || 0) > 0) {
    priceLines.push(`${rCopy.delivery}         ${fmt(reservation.delivery_fee || 0)}`);
  }

  return [
    '=========================',
    '        BN.LOC',
    `  ${rCopy.subtitle}`,
    '=========================',
    `${rCopy.reservation} ${reservation.reference}`,
    `${rCopy.client} ${client}`,
    `${rCopy.vehicle} ${vehicle}`,
    ...(reservation.transmission
      ? [`${rCopy.transmission} ${translateTransmission(reservation.transmission, lang)}`]
      : []),
    `${rCopy.departure} ${pickupDate} ${pickupTime}`,
    `${rCopy.returnLabel} ${returnDate} ${returnTime}`,
    `${rCopy.duration} ${durationDisplay}`,
    `${rCopy.location} ${locationDisplay}`,
    '-------------------------',
    ...priceLines,
    '-------------------------',
    `${rCopy.total}             ${fmt(reservation.total_price)}`,
    '-------------------------',
    `${rCopy.whatsapp} ${whatsapp}`,
    rCopy.thanks,
    'www.bnloc.com',
    '=========================',
  ].join('\n');
}

export async function downloadReservationReceiptPdf(props: ReservationReceiptProps): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const {
    reservation,
    fallbackClientName,
    fallbackVehicleName,
    fallbackPickupTime,
    fallbackReturnTime,
    settings,
    currency = 'MAD',
    lang = 'fr',
  } = props;

  // Built-in jsPDF Helvetica/Courier fonts only support Latin-1 glyphs, so fall back to FR for AR PDFs
  const pdfLang: Language = lang === 'en' ? 'en' : 'fr';
  const rCopy = PUBLIC_COPY[pdfLang].receipt;

  const rates = {
    EUR: settings?.rate_eur ?? 0.09,
    USD: settings?.rate_usd ?? 0.095,
    GBP: settings?.rate_gbp ?? 0.085,
  };
  const fmt = (amount: number) => pdfSafeText(formatCurrency(amount, currency, rates, pdfLang));

  const clientName = pdfSafeText(reservation.customer_name || fallbackClientName || 'Client');
  const vehicleName = pdfSafeText(reservation.vehicle_name || fallbackVehicleName || 'Vehicule');
  const pickupDate = formatReceiptDate(reservation.pickup_date);
  const returnDate = formatReceiptDate(reservation.return_date);
  const pickupTime = reservation.pickup_time || fallbackPickupTime || '10:00';
  const returnTime = reservation.return_time || fallbackReturnTime || '10:00';
  const pdfPickupText = translateLocation(reservation.pickup_location || 'Agence BN.LOC', pdfLang);
  const pdfReturnText = reservation.return_location
    ? translateLocation(reservation.return_location, pdfLang)
    : pdfPickupText;
  const locationText = pdfSafeText(
    pdfReturnText !== pdfPickupText ? `${pdfPickupText} -> ${pdfReturnText}` : pdfPickupText
  );
  const whatsappDisplay = pdfSafeText(formatReceiptWhatsapp(settings));

  const daysCount =
    reservation.days_count ||
    calculateRentalDays(reservation.pickup_date, reservation.return_date, pickupTime, returnTime) ||
    1;
  const pdfBookingCopy = PUBLIC_COPY[pdfLang].booking;
  const pdfDurationDisplay = `${daysCount} ${
    daysCount > 1 ? pdfBookingCopy.dayPlural : pdfBookingCopy.daySingular
  }`;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [115, 194],
  });

  const pageW = 115;
  const marginX = 11;
  const contentW = pageW - marginX * 2;
  const rightX = pageW - marginX;
  const centerX = pageW / 2;

  const drawDoubleRule = (y: number) => {
    doc.setDrawColor(10, 10, 10); // #0A0A0A
    doc.setLineWidth(0.55);
    doc.line(marginX, y, rightX, y);
    doc.setLineWidth(0.25);
    doc.line(marginX, y + 1.4, rightX, y + 1.4);
  };

  const drawDashedRule = (y: number) => {
    doc.setDrawColor(190, 200, 214);
    doc.setLineWidth(0.3);
    doc.setLineDashPattern([1.6, 1.4], 0);
    doc.line(marginX, y, rightX, y);
    doc.setLineDashPattern([], 0);
  };

  // Subtle outer frame for clean print/PDF look
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, 194, 'F');

  let y = 13;

  // Top Double Rule + Brand Header
  drawDoubleRule(y);
  y += 9.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(185, 147, 44); // #B9932C gold brand
  doc.text('BN.LOC', centerX, y, { align: 'center' });

  y += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(rCopy.subtitle.toUpperCase(), centerX, y, { align: 'center' });

  y += 4.5;
  drawDoubleRule(y);
  y += 9.5;

  // Metadata rows
  const detailRows: Array<{ label: string; value: string; mono?: boolean; bold?: boolean }> = [
    { label: rCopy.reservation, value: pdfSafeText(reservation.reference), mono: true, bold: true },
    { label: rCopy.client, value: clientName, bold: true },
    { label: rCopy.vehicle, value: vehicleName, bold: true },
    ...(reservation.transmission
      ? [
          {
            label: rCopy.transmission,
            value: pdfSafeText(translateTransmission(reservation.transmission, pdfLang)),
            bold: true,
          },
        ]
      : []),
    { label: rCopy.departure, value: `${pickupDate} ${pickupTime}`, mono: true, bold: true },
    { label: rCopy.returnLabel, value: `${returnDate} ${returnTime}`, mono: true, bold: true },
    { label: rCopy.duration, value: pdfSafeText(pdfDurationDisplay), bold: true },
    { label: rCopy.location, value: locationText },
  ];

  for (const row of detailRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text(row.label, marginX, y);

    doc.setFont(row.mono ? 'courier' : 'helvetica', row.bold ? 'bold' : 'normal');
    doc.setFontSize(row.mono ? 9.2 : 9.5);
    doc.setTextColor(10, 10, 10);

    const wrapped = doc.splitTextToSize(row.value, contentW * 0.62) as string[];
    doc.text(wrapped, rightX, y, { align: 'right' });
    y += Math.max(1, wrapped.length) * 4.8 + 2.4;
  }

  y += 1.5;
  drawDashedRule(y);
  y += 7;

  // Price breakdown rows
  const priceItems: Array<{ label: string; value: string }> = [
    { label: rCopy.rental, value: fmt(reservation.base_price) },
  ];
  if ((reservation.discount_amount || 0) > 0) {
    priceItems.push({
      label: `${rCopy.discount} (-${reservation.discount_percent || 0}%)`,
      value: `-${fmt(reservation.discount_amount || 0)}`,
    });
  }
  if ((reservation.insurance_price || 0) > 0) {
    const insLabel = pdfSafeText(translateInsuranceLabel(reservation.insurance_name, pdfLang));
    const labelWithDiscount =
      (reservation.insurance_discount_amount || 0) > 0
        ? `${insLabel} (-${reservation.insurance_discount_percent}%)`
        : insLabel;
    priceItems.push({
      label: labelWithDiscount,
      value: fmt(reservation.insurance_price),
    });
  }
  if ((reservation.extras_price || 0) > 0) {
    priceItems.push({ label: rCopy.options, value: fmt(reservation.extras_price) });
  }
  if ((reservation.delivery_fee || 0) > 0) {
    priceItems.push({ label: rCopy.delivery, value: fmt(reservation.delivery_fee || 0) });
  }

  for (const item of priceItems) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(item.label, marginX, y);

    doc.setFont('courier', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(10, 10, 10);
    doc.text(item.value, rightX, y, { align: 'right' });
    y += 6.5;
  }

  y += 1;
  drawDashedRule(y);
  y += 8;

  // TOTAL Row
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(10, 10, 10);
  doc.text(rCopy.total, marginX, y);

  doc.setFont('courier', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(4, 108, 78); // #046C4E emerald brand
  doc.text(fmt(reservation.total_price), rightX, y, { align: 'right' });

  y += 5;
  drawDashedRule(y);
  y += 8.5;

  // Footer
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`${rCopy.whatsapp} ${whatsappDisplay}`, centerX, y, { align: 'center' });

  y += 5.5;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9.5);
  doc.setTextColor(10, 10, 10);
  doc.text(rCopy.thanks, centerX, y, { align: 'center' });

  y += 5.5;
  doc.setFont('courier', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(185, 147, 44);
  doc.text('www.bnloc.com', centerX, y, { align: 'center' });

  y += 5.5;
  drawDoubleRule(y);

  const safeRef = (reservation.reference || 'BNLOC').replace(/[^A-Za-z0-9_-]/g, '');
  const prefix = pdfLang === 'en' ? 'Receipt' : 'Recu';
  doc.save(`${prefix}-${safeRef}.pdf`);
}

export function ReservationReceipt({
  reservation,
  fallbackClientName,
  fallbackVehicleName,
  fallbackPickupTime,
  fallbackReturnTime,
  settings,
  currency = 'MAD',
  lang = 'fr',
}: ReservationReceiptProps) {
  const rCopy = PUBLIC_COPY[lang].receipt;
  const rates = {
    EUR: settings?.rate_eur ?? 0.09,
    USD: settings?.rate_usd ?? 0.095,
    GBP: settings?.rate_gbp ?? 0.085,
  };
  const fmt = (amount: number) => formatCurrency(amount, currency, rates, lang);

  const clientName = reservation.customer_name || fallbackClientName || 'Client';
  const vehicleName = reservation.vehicle_name || fallbackVehicleName || 'Vehicle';
  const pickupDate = formatReceiptDate(reservation.pickup_date);
  const returnDate = formatReceiptDate(reservation.return_date);
  const pickupTime = reservation.pickup_time || fallbackPickupTime || '10:00';
  const returnTime = reservation.return_time || fallbackReturnTime || '10:00';
  const daysCount =
    reservation.days_count ||
    calculateRentalDays(reservation.pickup_date, reservation.return_date, pickupTime, returnTime) ||
    1;
  const bCopy = PUBLIC_COPY[lang].booking;
  const durationDisplay = `${daysCount} ${daysCount > 1 ? bCopy.dayPlural : bCopy.daySingular}`;
  const pickupDisplay = translateLocation(reservation.pickup_location || 'Agence BN.LOC', lang);
  const returnDisplay = reservation.return_location
    ? translateLocation(reservation.return_location, lang)
    : pickupDisplay;
  const locationDisplay =
    returnDisplay !== pickupDisplay ? `${pickupDisplay} → ${returnDisplay}` : pickupDisplay;
  const whatsappDisplay = formatReceiptWhatsapp(settings);

  return (
    <div
      id="printable-receipt"
      className="w-full max-w-[390px] mx-auto bg-[#f8f9fb] text-[#0A0A0A] px-6 py-6 rounded-xl border border-slate-200 shadow-xs"
    >
      {/* Top Double Divider + Brand Header */}
      <div className="border-t-4 border-b-4 border-double border-[#0A0A0A] py-3.5 text-center">
        <div dir="ltr" className="text-2xl font-extrabold tracking-[0.22em] text-[#B9932C]">
          BN.LOC
        </div>
        <div className="mt-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
          {rCopy.subtitle}
        </div>
      </div>

      {/* Reservation Details */}
      <div className="py-4 space-y-2.5 text-[13px]">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-slate-500 font-medium shrink-0">{rCopy.reservation}</span>
          <span dir="ltr" className="font-mono font-bold text-[#0A0A0A] tracking-wider text-end">
            {reservation.reference}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-slate-500 font-medium shrink-0">{rCopy.client}</span>
          <span className="font-semibold text-[#0A0A0A] text-end">{clientName}</span>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-slate-500 font-medium shrink-0">{rCopy.vehicle}</span>
          <span className="font-semibold text-[#0A0A0A] text-end">{vehicleName}</span>
        </div>
        {reservation.transmission && (
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-slate-500 font-medium shrink-0">{rCopy.transmission}</span>
            <span className="font-semibold text-[#0A0A0A] text-end">
              {translateTransmission(reservation.transmission, lang)}
            </span>
          </div>
        )}
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-slate-500 font-medium shrink-0">{rCopy.departure}</span>
          <span
            dir="ltr"
            className="font-mono text-[12.5px] font-semibold text-[#0A0A0A] tabular-nums text-end"
          >
            {pickupDate} {pickupTime}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-slate-500 font-medium shrink-0">{rCopy.returnLabel}</span>
          <span
            dir="ltr"
            className="font-mono text-[12.5px] font-semibold text-[#0A0A0A] tabular-nums text-end"
          >
            {returnDate} {returnTime}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-slate-500 font-medium shrink-0">{rCopy.duration}</span>
          <span className="font-semibold text-[#0A0A0A] tabular-nums text-end">
            {durationDisplay}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-slate-500 font-medium shrink-0">{rCopy.location}</span>
          <span className="font-medium text-[#0A0A0A] text-end leading-snug">
            {renderBrandGold(locationDisplay, 'BN.LOC', 'text-[#B9932C] font-bold')}
          </span>
        </div>
      </div>

      {/* Pricing Breakdown */}
      <div className="border-t border-dashed border-slate-300 py-3.5 space-y-2 text-[13px]">
        <div className="flex items-center justify-between gap-3">
          <span className="text-slate-600 font-medium">{rCopy.rental}</span>
          <span className="font-mono font-semibold text-[#0A0A0A] tabular-nums">
            {fmt(reservation.base_price)}
          </span>
        </div>

        {(reservation.discount_amount || 0) > 0 && (
          <div className="flex items-center justify-between gap-3 text-[#046C4E]">
            <span className="font-medium">
              {rCopy.discount} (-{reservation.discount_percent || 0}%)
            </span>
            <span className="font-mono font-semibold tabular-nums">
              -{fmt(reservation.discount_amount || 0)}
            </span>
          </div>
        )}

        {(reservation.insurance_price || 0) > 0 && (
          <>
            {(reservation.insurance_discount_amount || 0) > 0 ? (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-3 text-slate-600">
                  <span className="font-medium">
                    {translateInsuranceLabel(reservation.insurance_name, lang)}
                  </span>
                  <span className="font-mono line-through text-slate-400 tabular-nums text-xs">
                    {fmt(reservation.insurance_original_price || (reservation.insurance_price + (reservation.insurance_discount_amount || 0)))}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 text-[#046C4E]">
                  <span className="font-medium text-xs ps-2">
                    ↳ Remise assurance (-{reservation.insurance_discount_percent || 0}%)
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    {fmt(reservation.insurance_price)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-600 font-medium">
                  {translateInsuranceLabel(reservation.insurance_name, lang)}
                </span>
                <span className="font-mono font-semibold text-[#0A0A0A] tabular-nums">
                  {fmt(reservation.insurance_price)}
                </span>
              </div>
            )}
          </>
        )}

        {(reservation.extras_price || 0) > 0 && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-slate-600 font-medium">{rCopy.options}</span>
            <span className="font-mono font-semibold text-[#0A0A0A] tabular-nums">
              {fmt(reservation.extras_price)}
            </span>
          </div>
        )}

        {(reservation.delivery_fee || 0) > 0 && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-slate-600 font-medium">{rCopy.delivery}</span>
            <span className="font-mono font-semibold text-[#0A0A0A] tabular-nums">
              {fmt(reservation.delivery_fee || 0)}
            </span>
          </div>
        )}
      </div>

      {/* Total */}
      <div className="border-t border-b border-dashed border-slate-300 py-3.5 flex items-center justify-between gap-3">
        <span className="text-sm font-extrabold uppercase tracking-[0.14em] text-[#0A0A0A]">
          {rCopy.total}
        </span>
        <span className="font-mono text-lg font-extrabold text-[#046C4E] tabular-nums">
          {fmt(reservation.total_price)}
        </span>
      </div>

      {/* Footer Contact & Thank You */}
      <div className="pt-4 pb-3.5 text-center space-y-1.5 border-b-4 border-double border-[#0A0A0A]">
        <div className="text-xs font-medium text-slate-600">
          {rCopy.whatsapp}{' '}
          <span dir="ltr" className="inline-block font-mono font-semibold text-[#0A0A0A]">
            {whatsappDisplay}
          </span>
        </div>
        <div className="text-xs font-semibold text-[#0A0A0A] italic">{rCopy.thanks}</div>
        <div dir="ltr" className="font-mono text-[11px] font-semibold tracking-wider text-[#B9932C]">
          www.bnloc.com
        </div>
      </div>
    </div>
  );
}
