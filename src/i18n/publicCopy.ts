import type { InsuranceOption, Language } from '../types/rental';

export function translateCategory(category: string, lang: Language): string {
  if (lang === 'fr') return category;
  const map: Record<string, { en: string; ar: string }> = {
    'Économique': { en: 'Economy', ar: 'اقتصادية' },
    'Economique': { en: 'Economy', ar: 'اقتصادية' },
    'Compacte': { en: 'Compact', ar: 'مدمجة' },
    'SUV': { en: 'SUV', ar: 'دفع رباعي' },
    'Premium': { en: 'Premium', ar: 'بريميوم' },
    'Luxe': { en: 'Luxury', ar: 'فاخرة' },
    'Familiale': { en: 'Family', ar: 'عائلية' },
    'Berline': { en: 'Sedan', ar: 'سيدان' },
  };
  return map[category]?.[lang] || category;
}

export function getCategoryBadgeStyle(category: string): {
  pill: string;
  overlay: string;
} {
  switch (category) {
    case 'Économique':
    case 'Economique':
      return {
        pill: 'bg-emerald-50/90 border-emerald-200 text-emerald-800',
        overlay: 'bn-badge-opaque-glass bn-badge-opaque-glass--emerald',
      };
    case 'Compacte':
      return {
        pill: 'bg-sky-50/90 border-sky-200 text-sky-800',
        overlay: 'bn-badge-opaque-glass bn-badge-opaque-glass--sky',
      };
    case 'SUV':
      return {
        pill: 'bg-amber-50/90 border-amber-200 text-amber-800',
        overlay: 'bn-badge-opaque-glass bn-badge-opaque-glass--amber',
      };
    case 'Premium':
    case 'Luxe':
      return {
        pill: 'bg-purple-50/90 border-purple-200 text-purple-800',
        overlay: 'bn-badge-opaque-glass bn-badge-opaque-glass--purple',
      };
    default:
      return {
        pill: 'bg-slate-50/90 border-slate-200 text-slate-700',
        overlay: 'bn-badge-opaque-glass',
      };
  }
}

export function translateTransmission(transmission: string, lang: Language): string {
  if (lang === 'fr') return transmission;
  if (transmission === 'Automatique') return lang === 'en' ? 'Automatic' : 'أوتوماتيك';
  if (transmission === 'Manuelle') return lang === 'en' ? 'Manual' : 'يدوي';
  return transmission;
}

export function translateShortTransmission(transmission: string, lang: Language): string {
  if (transmission === 'Automatique') {
    return lang === 'ar' ? 'أوتو' : 'Auto';
  }
  if (transmission === 'Manuelle') {
    return lang === 'en' ? 'Manual' : lang === 'ar' ? 'يدوي' : 'Manuelle';
  }
  return transmission;
}

export function translateFuel(fuel: string, lang: Language): string {
  if (lang === 'fr') return fuel;
  const map: Record<string, { en: string; ar: string }> = {
    Diesel: { en: 'Diesel', ar: 'ديزل' },
    Essence: { en: 'Petrol', ar: 'بنزين' },
    Hybride: { en: 'Hybrid', ar: 'هجين' },
    'Électrique': { en: 'Electric', ar: 'كهربائي' },
  };
  return map[fuel]?.[lang] || fuel;
}

export function isTransmissionMappedFuelModel(vehicle: {
  name?: string;
  brand?: string;
  model?: string;
  slug?: string;
}): boolean {
  const raw = `${vehicle.name || ''} ${vehicle.brand || ''} ${vehicle.model || ''} ${vehicle.slug || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return (
    /\bclio\s*5\b/.test(raw) ||
    /\bkardian\b/.test(raw) ||
    /\bduster\b/.test(raw) ||
    /\bsandero\b/.test(raw)
  );
}

export function resolveVehicleFuelType(
  vehicle: {
    name?: string;
    brand?: string;
    model?: string;
    slug?: string;
    fuel_type?: string;
    transmission?: string;
  },
  transmission?: string
): 'Diesel' | 'Essence' | 'Hybride' | 'Électrique' {
  const activeTrans = transmission || vehicle.transmission || 'Manuelle';
  if (isTransmissionMappedFuelModel(vehicle)) {
    return activeTrans === 'Automatique' ? 'Essence' : 'Diesel';
  }
  const rawFuel = String(vehicle.fuel_type || 'Diesel').trim();
  if (
    rawFuel === 'Essence' ||
    rawFuel === 'Diesel' ||
    rawFuel === 'Hybride' ||
    rawFuel === 'Électrique'
  ) {
    return rawFuel;
  }
  return activeTrans === 'Automatique' ? 'Essence' : 'Diesel';
}

const LOCATION_EXACT_MAP: Record<string, { fr: string; en: string; ar: string }> = {
  'agence b.n loc': {
    fr: 'Agence BN.LOC',
    en: 'BN.LOC Agency',
    ar: 'وكالة BN.LOC',
  },
  'b.n loc agency': {
    fr: 'Agence BN.LOC',
    en: 'BN.LOC Agency',
    ar: 'وكالة BN.LOC',
  },
  'agence bn.loc': {
    fr: 'Agence BN.LOC',
    en: 'BN.LOC Agency',
    ar: 'وكالة BN.LOC',
  },
  'agency bn.loc': {
    fr: 'Agence BN.LOC',
    en: 'BN.LOC Agency',
    ar: 'وكالة BN.LOC',
  },
  'bn.loc agency': {
    fr: 'Agence BN.LOC',
    en: 'BN.LOC Agency',
    ar: 'وكالة BN.LOC',
  },
  'aéroport mohammed v': {
    fr: 'Aéroport Mohammed V',
    en: 'Mohammed V Airport',
    ar: 'مطار محمد الخامس',
  },
  'aeroport mohammed v': {
    fr: 'Aéroport Mohammed V',
    en: 'Mohammed V Airport',
    ar: 'مطار محمد الخامس',
  },
  'mohammed v airport': {
    fr: 'Aéroport Mohammed V',
    en: 'Mohammed V Airport',
    ar: 'مطار محمد الخامس',
  },
  'aéroport marrakech menara': {
    fr: 'Aéroport Marrakech Menara',
    en: 'Marrakech Menara Airport',
    ar: 'مطار مراكش المنارة',
  },
  'aéroport marrakech-ménara': {
    fr: 'Aéroport Marrakech Menara',
    en: 'Marrakech Menara Airport',
    ar: 'مطار مراكش المنارة',
  },
  'marrakech menara airport': {
    fr: 'Aéroport Marrakech Menara',
    en: 'Marrakech Menara Airport',
    ar: 'مطار مراكش المنارة',
  },
  'aéroport agadir al massira': {
    fr: 'Aéroport Agadir Al Massira',
    en: 'Agadir Al Massira Airport',
    ar: 'مطار أكادير المسيرة',
  },
  'agadir al massira airport': {
    fr: 'Aéroport Agadir Al Massira',
    en: 'Agadir Al Massira Airport',
    ar: 'مطار أكادير المسيرة',
  },
  'aéroport oujda angads': {
    fr: 'Aéroport Oujda Angads',
    en: 'Oujda Angads Airport',
    ar: 'مطار وجدة أنجاد',
  },
  'aéroport essaouira mogador': {
    fr: 'Aéroport Essaouira Mogador',
    en: 'Essaouira Mogador Airport',
    ar: 'مطار الصويرة موكادور',
  },
  'aéroport nador al aroui': {
    fr: 'Aéroport Nador Al Aroui',
    en: 'Nador Al Aroui Airport',
    ar: 'مطار الناظور العروي',
  },
  'hôtel / riad': {
    fr: 'Hôtel / Riad',
    en: 'Hotel / Riad',
    ar: 'الفندق / الرياض',
  },
  'hotel / riad': {
    fr: 'Hôtel / Riad',
    en: 'Hotel / Riad',
    ar: 'الفندق / الرياض',
  },
  'hotel/riad': {
    fr: 'Hôtel / Riad',
    en: 'Hotel / Riad',
    ar: 'الفندق / الرياض',
  },
  'hôtel/riad': {
    fr: 'Hôtel / Riad',
    en: 'Hotel / Riad',
    ar: 'الفندق / الرياض',
  },
  'gare de marrakech': {
    fr: 'Gare de Marrakech',
    en: 'Marrakech Train Station',
    ar: 'محطة القطار مراكش',
  },
  'marrakech train station': {
    fr: 'Gare de Marrakech',
    en: 'Marrakech Train Station',
    ar: 'محطة القطار مراكش',
  },
  'centre-ville': {
    fr: 'Centre-ville',
    en: 'City Center',
    ar: 'وسط المدينة',
  },
  'centre ville': {
    fr: 'Centre-ville',
    en: 'City Center',
    ar: 'وسط المدينة',
  },
  'city center': {
    fr: 'Centre-ville',
    en: 'City Center',
    ar: 'وسط المدينة',
  },
};

const CITY_WORD_MAP: Array<{ pattern: RegExp; en: string; ar: string }> = [
  { pattern: /\bCasablanca\b/gi, en: 'Casablanca', ar: 'الدار البيضاء' },
  { pattern: /\bMarrakech\b/gi, en: 'Marrakech', ar: 'مراكش' },
  { pattern: /\bM[eé]nara\b/gi, en: 'Menara', ar: 'المنارة' },
  { pattern: /\bAgadir\b/gi, en: 'Agadir', ar: 'أكادير' },
  { pattern: /\bAl\s+Massira\b/gi, en: 'Al Massira', ar: 'المسيرة' },
  { pattern: /\bRabat\b/gi, en: 'Rabat', ar: 'الرباط' },
  { pattern: /\bSal[eé]\b/gi, en: 'Sale', ar: 'سلا' },
  { pattern: /\bTanger\b/gi, en: 'Tangier', ar: 'طنجة' },
  { pattern: /\bTangier\b/gi, en: 'Tangier', ar: 'طنجة' },
  { pattern: /\bF[eè]s\b/gi, en: 'Fes', ar: 'فاس' },
  { pattern: /\bOujda\b/gi, en: 'Oujda', ar: 'وجدة' },
  { pattern: /\bAngads\b/gi, en: 'Angads', ar: 'أنجاد' },
  { pattern: /\bEssaouira\b/gi, en: 'Essaouira', ar: 'الصويرة' },
  { pattern: /\bMogador\b/gi, en: 'Mogador', ar: 'موكادور' },
  { pattern: /\bMekn[eè]s\b/gi, en: 'Meknes', ar: 'مكناس' },
  { pattern: /\bNador\b/gi, en: 'Nador', ar: 'الناظور' },
  { pattern: /\bT[eé]touan\b/gi, en: 'Tetouan', ar: 'تطوان' },
  { pattern: /\bOuarzazate\b/gi, en: 'Ouarzazate', ar: 'ورزازات' },
  { pattern: /\bDakhla\b/gi, en: 'Dakhla', ar: 'الداخلة' },
  { pattern: /\bLa[aâ]youne\b/gi, en: 'Laayoune', ar: 'العيون' },
  { pattern: /\bMohammed\s+V\b/gi, en: 'Mohammed V', ar: 'محمد الخامس' },
  { pattern: /\bCentre[-\s]ville\b/gi, en: 'City Center', ar: 'وسط المدينة' },
];

function translatePlaceWords(text: string, lang: Language): string {
  if (lang === 'fr') return text;
  let out = text;
  for (const entry of CITY_WORD_MAP) {
    out = out.replace(entry.pattern, lang === 'en' ? entry.en : entry.ar);
  }
  return out;
}

function translateLocationCore(core: string, lang: Language): string {
  const trimmed = core.trim();
  if (!trimmed) return core;

  const exact = LOCATION_EXACT_MAP[trimmed.toLowerCase()];
  if (exact) return exact[lang];

  // "Hôtel / Riad : <address>"
  const hotelPrefixMatch = /^(?:h[oô]tel\s*\/\s*riad)\s*:\s*(.+)$/i.exec(trimmed);
  if (hotelPrefixMatch) {
    const prefix = lang === 'en' ? 'Hotel / Riad' : lang === 'ar' ? 'الفندق / الرياض' : 'Hôtel / Riad';
    return `${prefix} : ${hotelPrefixMatch[1]}`;
  }

  // French "Aéroport [de/d'] <Name>"
  const frAirportMatch = /^a[eé]roport(?:\s+(?:de\s+|d'))?\s+(.+)$/i.exec(trimmed);
  if (frAirportMatch) {
    const rest = frAirportMatch[1].trim();
    if (lang === 'fr') return trimmed;
    if (lang === 'en') return `${translatePlaceWords(rest, 'en')} Airport`;
    return `مطار ${translatePlaceWords(rest, 'ar')}`;
  }

  // English "<Name> Airport"
  const enAirportMatch = /^(.+?)\s+airport$/i.exec(trimmed);
  if (enAirportMatch) {
    const rest = enAirportMatch[1].trim();
    if (lang === 'en') return trimmed;
    if (lang === 'fr') return `Aéroport ${rest}`;
    return `مطار ${translatePlaceWords(rest, 'ar')}`;
  }

  // French "Agence [de/d'] <Name>"
  const frAgencyMatch = /^agence(?:\s+(?:de\s+|d'))?\s+(.+)$/i.exec(trimmed);
  if (frAgencyMatch) {
    const rest = frAgencyMatch[1].trim();
    if (lang === 'fr') return trimmed;
    if (lang === 'en') return `${translatePlaceWords(rest, 'en')} Agency`;
    return `وكالة ${translatePlaceWords(rest, 'ar')}`;
  }

  // English "<Name> Agency"
  const enAgencyMatch = /^(.+?)\s+agency$/i.exec(trimmed);
  if (enAgencyMatch) {
    const rest = enAgencyMatch[1].trim();
    if (lang === 'en') return trimmed;
    if (lang === 'fr') return `Agence ${rest}`;
    return `وكالة ${translatePlaceWords(rest, 'ar')}`;
  }

  // French "Gare [de/d'] <Name>"
  const frStationMatch = /^gare(?:\s+(?:de\s+|d'))?\s+(.+)$/i.exec(trimmed);
  if (frStationMatch) {
    const rest = frStationMatch[1].trim();
    if (lang === 'fr') return trimmed;
    if (lang === 'en') return `${translatePlaceWords(rest, 'en')} Train Station`;
    return `محطة القطار ${translatePlaceWords(rest, 'ar')}`;
  }

  // French "Livraison <Name>"
  const frDeliveryMatch = /^livraison(?:\s+(?:de\s+|à\s+))?\s+(.+)$/i.exec(trimmed);
  if (frDeliveryMatch) {
    const rest = frDeliveryMatch[1].trim();
    if (lang === 'fr') return trimmed;
    if (lang === 'en') return `Delivery ${translatePlaceWords(rest, 'en')}`;
    return `توصيل ${translatePlaceWords(rest, 'ar')}`;
  }

  // Standalone keywords
  if (/^a[eé]roport$/i.test(trimmed) || /^airport$/i.test(trimmed)) {
    return lang === 'en' ? 'Airport' : lang === 'ar' ? 'المطار' : 'Aéroport';
  }
  if (/^agence$/i.test(trimmed) || /^agency$/i.test(trimmed)) {
    return lang === 'en' ? 'Agency' : lang === 'ar' ? 'الوكالة' : 'Agence';
  }
  if (/^h[oô]tel$/i.test(trimmed)) {
    return lang === 'en' ? 'Hotel' : lang === 'ar' ? 'الفندق' : 'Hôtel';
  }
  if (/^riad$/i.test(trimmed)) {
    return lang === 'en' ? 'Riad' : lang === 'ar' ? 'الرياض' : 'Riad';
  }

  return translatePlaceWords(trimmed, lang);
}

/**
 * Translates an airport or delivery location label while preserving any
 * parenthetical `(text)` segments completely untouched.
 */
export function translateLocation(location: string, lang: Language): string {
  if (!location) return location;

  // Separate leading and trailing parenthetical groups so word-order flips
  // (e.g. "Aéroport Mohammed V (Casablanca)" -> "Mohammed V Airport (Casablanca)")
  // keep every `(text)` block verbatim and in its original position.
  const leadingMatch = /^(\s*(?:\([^)]*\)\s*)+)/.exec(location);
  const leading = leadingMatch ? leadingMatch[1] : '';
  const withoutLeading = location.slice(leading.length);

  if (!withoutLeading.trim()) {
    return location;
  }

  const trailingMatch = /(\s*(?:\([^)]*\)\s*)+)$/.exec(withoutLeading);
  const trailing = trailingMatch ? trailingMatch[1] : '';
  const core = trailing ? withoutLeading.slice(0, withoutLeading.length - trailing.length) : withoutLeading;

  // If the core itself still contains inline parentheses, translate only the non-parenthetical parts
  let translatedCore: string;
  if (/\([^)]*\)/.test(core)) {
    translatedCore = core
      .split(/(\([^)]*\))/)
      .map((part) => {
        if (!part || (part.startsWith('(') && part.endsWith(')'))) return part;
        const leadWs = /^\s*/.exec(part)?.[0] || '';
        const trailWs = /\s*$/.exec(part)?.[0] || '';
        const inner = part.trim();
        return inner ? `${leadWs}${translateLocationCore(inner, lang)}${trailWs}` : part;
      })
      .join('');
  } else {
    translatedCore = translateLocationCore(core, lang);
  }

  return `${leading}${translatedCore}${trailing}`;
}

export function translateOpeningHours(hours: string | undefined, lang: Language): string {
  const val = hours || '24h/24 et 7j/7';
  if (lang === 'fr') return val;
  if (/24h\/24/i.test(val)) {
    return lang === 'en' ? '24/7 (Open Daily)' : '24 ساعة / 7 أيام';
  }
  return val;
}

export function getInsuranceSubtitle(ins: InsuranceOption, lang: Language): string {
  if (lang === 'en') {
    if (ins.description_en) return ins.description_en;
    if (ins.daily_price === 0) return 'Essential coverage included with every rental.';
    if (ins.daily_price <= 200) return 'Enhanced Protection for confident driving.';
    return 'Maximum Protection to travel with confidence.';
  }
  if (lang === 'ar') {
    if (ins.description_ar) return ins.description_ar;
    if (ins.daily_price === 0) return 'تغطية أساسية مشمولة مع كل حجز.';
    if (ins.daily_price <= 200) return 'حماية معززة لقيادة بكل ثقة.';
    return 'أقصى درجات الحماية لتسافر بكل ثقة.';
  }
  if (ins.description_fr) return ins.description_fr;
  if (ins.daily_price === 0) return 'Couverture essentielle incluse avec chaque location.';
  if (ins.daily_price <= 200) return 'Protection renforcée pour conduire en toute confiance.';
  return 'Protection maximale pour voyager en toute confiance.';
}

export function getInsuranceBullets(ins: InsuranceOption, lang: Language): string[] {
  if (lang === 'en') {
    if (ins.daily_price === 0) {
      return [
        'Complimentary Basic Coverage.',
        'Third-party liability protection.',
        'Essential coverage according to the insurance policy.',
      ];
    }
    if (ins.daily_price <= 200) {
      return [
        'Additional vehicle damage protection.',
        "Reduces the customer's financial responsibility by 50%.",
        'Enhanced Protection.',
      ];
    }
    return [
      'Highest available level of protection.',
      'Zero franchise for eligible covered damages.',
      'Additional protection against theft, glass and tyres, where covered.',
      'Maximum Protection.',
    ];
  }
  if (lang === 'ar') {
    if (ins.daily_price === 0) {
      return [
        'تغطية أساسية مجانية.',
        'حماية المسؤولية المدنية تجاه الغير.',
        'تغطية أساسية وفق شروط بوليصة التأمين.',
      ];
    }
    if (ins.daily_price <= 200) {
      return [
        'حماية إضافية ضد الأضرار التي تلحق بالسيارة.',
        'يقلل المسؤولية المالية للزبون بنسبة 50%.',
        'حماية معززة.',
      ];
    }
    return [
      'أعلى مستوى حماية متاح.',
      'بدون مبلغ تحمل للأضرار المشمولة والمؤهلة.',
      'حماية إضافية ضد السرقة والزجاج والإطارات، ضمن حدود التغطية.',
      'أقصى درجات الحماية.',
    ];
  }
  if (ins.coverage_details) {
    return ins.coverage_details.split('|').filter(Boolean);
  }
  if (ins.daily_price === 0) {
    return [
      'Couverture basique offerte.',
      'Protection responsabilité civile aux tiers.',
      'Couverture essentielle selon les termes du contrat d’assurance.',
    ];
  }
  if (ins.daily_price <= 200) {
    return [
      'Protection complémentaire contre les dommages au véhicule.',
      'Réduit la responsabilité financière du client de 50 %.',
      'Protection renforcée.',
    ];
  }
  return [
    'Niveau de protection le plus élevé disponible.',
    'Franchise nulle pour les dommages éligibles couverts.',
    'Protection complémentaire contre le vol, le bris de glace et les pneus, selon couverture.',
    'Protection maximale.',
  ];
}

export interface PublicCopy {
  nav: {
    home: string;
    fleet: string;
    about: string;
    services: string;
    how: string;
    contact: string;
    bookCar: string;
    mobileHome: string;
    mobileFleet: string;
    mobileBook: string;
    mobileContact: string;
    languageLabel: string;
    currencyLabel: string;
  };
  hero: {
    eyebrow: string;
    badge: string;
    titlePrefix: string;
    line1: string;
    line2: string;
    subtitle: string;
    pickupDate: string;
    returnDate: string;
    pickupLocation: string;
    returnLocation: string;
    pickupLocationPlaceholder: string;
    returnLocationPlaceholder: string;
    errPickupLocation: string;
    errReturnLocation: string;
    pickupHotelLabel: string;
    returnHotelLabel: string;
    hotelNamePlaceholder: string;
    checkAvailability: string;
    trustItems: string[];
  };
  home: {
    fleetTitle: string;
    fleetSubtitle: string;
    viewAll: string;
    whyTitle: string;
    whySubtitle: string;
    whyCards: Array<{ title: string; desc: string }>;
    howTitle: string;
    howSubtitle: string;
    howSteps: Array<{ num: string; title: string; desc: string }>;
    startBooking: string;
    faqTitle: string;
    faqSubtitle: string;
    faqs: Array<{ q: string; a: string }>;
    ctaTitlePrefix: string;
    ctaSubtitle: string;
    ctaBook: string;
    ctaFleet: string;
  };
  fleet: {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    searchLabel: string;
    searchInputPlaceholder: string;
    filtersBtn: string;
    category: string;
    allCategories: string;
    transmission: string;
    allTransmissions: string;
    fuel: string;
    allFuels: string;
    sortBy: string;
    orderDefault: string;
    priceAsc: string;
    priceDesc: string;
    pickupDate: string;
    returnDate: string;
    applyDates: string;
    clearFilters: string;
    foundCount: (count: number) => string;
    emptyState: string;
  };
  howPage: {
    title: string;
    subtitle: string;
    topSteps: Array<{ n: string; t: string; d: string }>;
    processTitle: string;
    processCards: Array<{ title: string; desc: string }>;
    includedTitle: string;
    includedCards: Array<{ title: string; desc: string }>;
    readyTitle: string;
    ourFleet: string;
    startBooking: string;
  };
  contact: {
    title: string;
    subtitle: string;
    detailsHeading: string;
    whatsappLabel: string;
    emailLabel: string;
    addressLabel: string;
    hoursLabel: string;
    formHeading: string;
    sentTitle: string;
    sentDesc: string;
    sendAnother: string;
    nameLabel: string;
    optional: string;
    whatsappInputLabel: string;
    messageLabel: string;
    sending: string;
    sendBtn: string;
    locationHeading: string;
    agencyPrefix: string;
    viewOnMaps: string;
  };
  footer: {
    description: string;
    quickLinks: string;
    servicesHeading: string;
    services: string[];
    contactHeading: string;
    rights: string;
  };
  detail: {
    backToFleet: string;
    specsTitle: string;
    aboutTitle: string;
    insuranceTitle: string;
    insuranceFallback: string;
    pricePerDay: string;
    perDay: string;
    pickupDate: string;
    returnDate: string;
    bookThisCar: string;
    yes: string;
    no: string;
    transmissionLabel: string;
    specLabels: {
      transmission: string;
      fuel: string;
      seats: string;
      doors: string;
      ac: string;
      year: string;
    };
  };
  booking: {
    noVehicles: string;
    title: string;
    subtitle: string;
    pricePerDay: string;
    perDay: string;
    pickupDate: string;
    pickupTime: string;
    returnDate: string;
    returnTime: string;
    choosePickupTime: string;
    chooseReturnTime: string;
    otherTime: string;
    pickupPlace: string;
    returnPlace: string;
    journeyHeading: string;
    pickupCardTitle: string;
    returnCardTitle: string;
    rentalDaySingular: string;
    rentalDayPlural: string;
    freeDeliveryLabel: string;
    pickupPlaceholder: string;
    returnPlaceholder: string;
    errPickupLocation: string;
    errReturnLocation: string;
    agency: string;
    airport: string;
    hotelRiad: string;
    airportLabel: string;
    returnAirportLabel: string;
    hotelLabel: string;
    returnHotelLabel: string;
    hotelPlaceholder: string;
    selectedVehicle: string;
    changeVehicle: string;
    transmissionLabel: string;
    selectTransmission: string;
    transmissionConflict: string;
    noTransmissionAvailable: string;
    perDayShort: string;
    maintenanceConflict: string;
    reservationConflict: string;
    clientInfo: string;
    clientInfoSubtitle: string;
    fullName: string;
    fullNamePlaceholder: string;
    phone: string;
    email: string;
    optional: string;
    flightNumber: string;
    message: string;
    messagePlaceholder: string;
    requiredNote: string;
    insuranceHeading: string;
    insuranceSubtitle: string;
    insuranceNote: string;
    popular: string;
    free: string;
    rentalDuration: string;
    daySingular: string;
    dayPlural: string;
    dailyRate: string;
    insurancePrefix: string;
    deliveryFeePrefix: string;
    pickupFeeLabel: string;
    returnFeeLabel: string;
    sameLocationNote: string;
    totalLocationChargesLabel: string;
    marrakechGroupLabel: string;
    otherCitiesGroupLabel: string;
    total: string;
    submitting: string;
    bookThisCar: string;
    confirmedTitle: string;
    confirmedSubtitle: string;
    vehicleLabel: string;
    datesLabel: string;
    pickupLabel: string;
    returnLabel: string;
    insuranceLabel: string;
    deliveryFeeLabel: string;
    durationDiscount: string;
    confirmWhatsapp: string;
    receiptPdfPrint: string;
    backToFleet: string;
    receiptModalTitle: string;
    downloadPdf: string;
    copyReceipt: string;
    copied: string;
    printDirectly: string;
    close: string;
    errDates: string;
    errPickupDate: string;
    errReturnDate: string;
    selectDatesPrompt: string;
    errDateTime: string;
    hoursLabel: string;
    minutesLabel: string;
    confirmTimeLabel: string;
    errNamePhone: string;
    errFullName: string;
    errPhone: string;
    errHotel: string;
    errReturnHotel: string;
    errGeneric: string;
  };
  calendar: {
    title: string;
    subtitle: string;
    selectDate: string;
    selectPickupPrompt: string;
    selectReturnPrompt: string;
    selectedRangeLabel: string;
    availableLegend: string;
    unavailableLegend: string;
    selectedLegend: string;
    pastLegend: string;
    prevMonth: string;
    nextMonth: string;
    clearDates: string;
    loading: string;
    conflictSpanError: string;
    minDaysError: (min: number) => string;
    unavailableDayError: string;
    estimatedRental: string;
    discountBadge: (pct: number) => string;
    discountSavings: (pct: number, amount: string) => string;
    weekdays: string[];
  };
  receipt: {
    subtitle: string;
    reservation: string;
    client: string;
    vehicle: string;
    transmission: string;
    departure: string;
    returnLabel: string;
    duration: string;
    location: string;
    rental: string;
    discount: string;
    insurance: string;
    options: string;
    delivery: string;
    total: string;
    whatsapp: string;
    thanks: string;
  };
}

export const PUBLIC_COPY: Record<Language, PublicCopy> = {
  fr: {
    nav: {
      home: 'Accueil',
      fleet: 'Notre Flotte',
      about: 'À propos',
      services: 'Services',
      how: 'Comment ça marche',
      contact: 'Contact',
      bookCar: 'Réserver une Voiture',
      mobileHome: 'Accueil',
      mobileFleet: 'Flotte',
      mobileBook: 'Réserver',
      mobileContact: 'Contact',
      languageLabel: 'Langue',
      currencyLabel: 'Devise',
    },
    hero: {
      eyebrow: 'ÉCONOMISEZ 20% EN RÉSERVANT EN LIGNE',
      badge: '★ ÉCONOMISEZ 20 % EN RÉSERVANT EN LIGNE',
      titlePrefix: 'Location de Voiture à Marrakech et au Maroc avec',
      line1: 'Location de voiture à Marrakech',
      line2: 'et au Maroc avec BN.LOC',
      subtitle: 'Voyagez en toute liberté, profitez du confort et découvrez le Maroc.',
      pickupDate: 'Date de départ',
      returnDate: 'Date de retour',
      pickupLocation: 'Lieu de départ',
      returnLocation: 'Lieu de retour',
      pickupLocationPlaceholder: 'Sélectionnez le lieu de départ',
      returnLocationPlaceholder: 'Sélectionnez le lieu de retour',
      errPickupLocation: 'Veuillez sélectionner un lieu de départ.',
      errReturnLocation: 'Veuillez sélectionner un lieu de retour.',
      pickupHotelLabel: 'Hôtel / Riad (départ)',
      returnHotelLabel: 'Hôtel / Riad (retour)',
      hotelNamePlaceholder: 'Ex: La Mamounia, Marrakech',
      checkAvailability: 'Vérifier la disponibilité',
      trustItems: ['Livraison gratuite à Marrakech', 'Prix transparents', '24/7 Assistance WhatsApp'],
    },
    home: {
      fleetTitle: 'Notre Flotte',
      fleetSubtitle:
        'Des véhicules récents, entretenus et préparés avec soin pour tous vos déplacements au Maroc.',
      viewAll: 'Voir tout',
      whyTitle: 'Pourquoi choisir BN.LOC',
      whySubtitle: 'Une expérience de location simple, rapide et fiable partout au Maroc.',
      whyCards: [
        {
          title: 'Livraison Aéroport',
          desc: 'Accueil personnalisé à votre arrivée dans tous les grands aéroports du Maroc, de jour comme de nuit.',
        },
        {
          title: 'Livraison Hôtel & Riad',
          desc: 'Nous livrons et récupérons votre véhicule directement à votre hôtel, riad ou résidence privée.',
        },
        {
          title: 'Prix Compétitifs',
          desc: 'Des tarifs justes en dirhams marocains (MAD), convertibles en EUR, USD ou GBP en un clic.',
        },
        {
          title: 'Durées Flexibles',
          desc: 'Location courte ou longue durée pour voyages d’affaires, vacances ou escapades week-end. Réductions sur les packs assurance pour les locations à partir de 10 jours.',
        },
        {
          title: 'Service Client',
          desc: 'Assistance dédiée 24h/24 et 7j/7 par téléphone et WhatsApp pendant toute la durée de votre location.',
        },
        {
          title: 'Tarifs Transparents',
          desc: 'Aucun frais caché : assurance de base incluse, devis détaillé avant validation de votre réservation.',
        },
      ],
      howTitle: 'Comment ça marche',
      howSubtitle:
        'Réservez votre véhicule en trois étapes simples et profitez de votre séjour en toute sérénité.',
      howSteps: [
        {
          num: '1',
          title: 'Choisissez vos dates',
          desc: 'Sélectionnez vos dates de départ et retour ainsi que le lieu de livraison (agence, aéroport ou hôtel).',
        },
        {
          num: '2',
          title: 'Choisissez votre véhicule',
          desc: 'Comparez nos véhicules disponibles et sélectionnez votre formule d’assurance.',
        },
        {
          num: '3',
          title: 'Confirmez votre réservation',
          desc: 'Recevez votre référence unique instantanément et confirmez la remise des clés via WhatsApp.',
        },
      ],
      startBooking: 'Commencer la réservation',
      faqTitle: 'Questions fréquentes',
      faqSubtitle: 'Tout ce qu’il faut savoir avant de prendre la route avec BN.LOC.',
      faqs: [
        {
          q: 'Quels documents faut-il pour louer une voiture ?',
          a: 'Un permis de conduire valide (depuis au moins 1 an), une pièce d’identité (CIN ou passeport) et une carte bancaire ou caution en espèces selon la formule choisie.',
        },
        {
          q: 'Livrez-vous les voitures à l’aéroport ?',
          a: 'Oui, BN.LOC assure la livraison et la reprise 24h/24 et 7j/7 dans les principaux aéroports du Maroc (Casablanca Mohammed V, Marrakech Menara, Agadir).',
        },
        {
          q: 'Pouvez-vous livrer la voiture à mon hôtel ou riad ?',
          a: 'Absolument ! Notre chauffeur livre votre véhicule directement devant votre hôtel, riad ou résidence à l’heure convenue.',
        },
        {
          q: 'L’assurance est-elle incluse dans le prix ?',
          a: 'Oui, l’Assurance Basique (Incluse) est comprise dans tous nos tarifs. Vous pouvez aussi opter pour l’Assurance Standard (CDW) (150 MAD/j) ou l’Assurance Premium (Protection Complète) (300 MAD/j).',
        },
        {
          q: 'Quelle est la caution ?',
          a: 'Une caution standard est demandée à la remise des clés selon la catégorie du véhicule. Avec l’Assurance Premium (Protection Complète), la franchise est réduite ou nulle selon les conditions du contrat.',
        },
        {
          q: 'Comment confirmer ou modifier ma réservation ?',
          a: 'Après votre demande en ligne, vous recevez immédiatement une référence unique (BNL-...). Vous pouvez confirmer ou ajuster vos horaires à tout moment via WhatsApp.',
        },
      ],
      ctaTitlePrefix: 'Atterrissez, Sortez et Conduisez avec',
      ctaSubtitle:
        'Nous vous livrons la voiture à l’aéroport ou à votre hôtel. Réservation simple et assistance toute la semaine.',
      ctaBook: 'Réserver',
      ctaFleet: 'Notre Flotte',
    },
    fleet: {
      title: 'Notre Flotte',
      subtitle:
        'Choisissez parmi nos véhicules récents et disponibles pour vos dates de voyage au Maroc.',
      searchPlaceholder: 'Rechercher un modèle...',
      searchLabel: 'Rechercher',
      searchInputPlaceholder: 'Marque, modèle...',
      filtersBtn: 'Filtres',
      category: 'Catégorie',
      allCategories: 'Toutes les catégories',
      transmission: 'Transmission',
      allTransmissions: 'Toutes',
      fuel: 'Carburant',
      allFuels: 'Tous',
      sortBy: 'Trier par',
      orderDefault: 'Ordre recommandé',
      priceAsc: 'Prix : croissant',
      priceDesc: 'Prix : décroissant',
      pickupDate: 'Date de départ',
      returnDate: 'Date de retour',
      applyDates: 'Appliquer les dates',
      clearFilters: 'Effacer les filtres',
      foundCount: (count) => `${count} véhicule(s) trouvé(s)`,
      emptyState: 'Aucun véhicule ne correspond à vos filtres.',
    },
    howPage: {
      title: "L'expérience BN.LOC",
      subtitle:
        "De votre réservation en ligne jusqu'au retour du véhicule, tout est pensé pour que vous voyagiez en toute confiance.",
      topSteps: [
        {
          n: '1',
          t: 'Choisissez vos dates & lieu',
          d: 'Indiquez vos dates de séjour et votre point de retrait (agence, aéroport ou hôtel).',
        },
        {
          n: '2',
          t: 'Sélectionnez votre voiture',
          d: 'Choisissez le modèle idéal et votre formule d’assurance en toute transparence.',
        },
        {
          n: '3',
          t: 'Prenez la route au Maroc',
          d: 'Notre agent vous accueille à l’heure prévue pour la remise rapide des clés.',
        },
      ],
      processTitle: 'Comment se déroule votre location',
      processCards: [
        {
          title: 'Demande & Examen',
          desc: 'Vous soumettez vos dates et coordonnées en moins de 2 minutes. Notre système bloque instantanément la disponibilité.',
        },
        {
          title: 'Confirmation',
          desc: 'Notre équipe confirme votre dossier et vous envoie le récapitulatif et le point de rendez-vous sur WhatsApp.',
        },
        {
          title: 'Remise du véhicule',
          desc: 'État des lieux rapide, signature du contrat et remise des clés à l’aéroport, à votre hôtel ou en agence.',
        },
        {
          title: 'Retour & Assistance',
          desc: 'Support 24h/24 pendant tout votre séjour et restitution simple au lieu convenu.',
        },
      ],
      includedTitle: 'Ce qui est inclus',
      includedCards: [
        {
          title: 'Assurance',
          desc: 'Assurance Basique (Incluse) comprise, avec options Standard (CDW) et Premium (Protection Complète).',
        },
        {
          title: 'Politique carburant',
          desc: 'Politique équitable même niveau au départ et au retour, sans surfacturation.',
        },
        {
          title: 'Kilométrage',
          desc: 'Kilométrage illimité sur la plupart de nos locations pour explorer tout le Maroc.',
        },
        {
          title: 'Caution',
          desc: 'Conditions claires et transparentes communiquées dès la confirmation.',
        },
      ],
      readyTitle: 'Prêt à partir ?',
      ourFleet: 'Notre Flotte',
      startBooking: 'Commencer la réservation',
    },
    contact: {
      title: 'Contactez-nous',
      subtitle: "Notre équipe répond en quelques minutes pendant les horaires d'ouverture",
      detailsHeading: 'Coordonnées',
      whatsappLabel: 'WHATSAPP',
      emailLabel: 'E-MAIL',
      addressLabel: 'ADRESSE',
      hoursLabel: "HORAIRES D'OUVERTURE",
      formHeading: 'Contactez-nous',
      sentTitle: 'Message envoyé avec succès !',
      sentDesc:
        'Merci de nous avoir contactés. Notre équipe vous répondra très rapidement sur WhatsApp.',
      sendAnother: 'Envoyer un autre message',
      nameLabel: 'Nom',
      optional: '(facultatif)',
      whatsappInputLabel: 'Numéro WhatsApp',
      messageLabel: 'Votre message',
      sending: 'Envoi...',
      sendBtn: 'Envoyer le message',
      locationHeading: 'Notre emplacement',
      agencyPrefix: 'Agence',
      viewOnMaps: "Voir l'emplacement sur Google Maps",
    },
    footer: {
      description:
        'Location de voitures premium au Maroc. Livraison aéroport, hôtel & riad 24h/24 et 7j/7 avec des tarifs transparents.',
      quickLinks: 'LIENS RAPIDES',
      servicesHeading: 'NOS SERVICES',
      services: [
        'Livraison Aéroport 24/7',
        'Livraison Hôtel & Riad',
        'Location Courte & Longue Durée',
        'Assurance Standard (CDW) & Premium',
      ],
      contactHeading: 'CONTACT',
      rights: 'Tous droits réservés.',
    },
    detail: {
      backToFleet: 'Retour à la flotte',
      specsTitle: 'Caractéristiques',
      aboutTitle: 'À propos de ce véhicule',
      insuranceTitle: 'Assurance',
      insuranceFallback:
        'Assurance Basique (TPL) incluse. Options Assurance Standard (CDW) et Assurance Premium (Protection Complète) disponibles lors de la réservation.',
      pricePerDay: 'Prix par jour',
      perDay: '/ jour',
      pickupDate: 'Date de départ',
      returnDate: 'Date de retour',
      bookThisCar: 'Réserver cette voiture',
      yes: 'Oui',
      no: 'Non',
      transmissionLabel: 'Transmission',
      specLabels: {
        transmission: 'TRANSMISSION',
        fuel: 'CARBURANT',
        seats: 'PLACES',
        doors: 'PORTES',
        ac: 'CLIMATISATION',
        year: 'ANNÉE',
      },
    },
    booking: {
      noVehicles: 'Aucun véhicule disponible pour le moment.',
      title: 'Réservez votre véhicule',
      subtitle: 'Indiquez vos dates et vos informations ci-dessous pour demander votre réservation',
      pricePerDay: 'Prix par jour',
      perDay: '/ jour',
      pickupDate: 'Date de départ',
      pickupTime: 'Heure de prise en charge',
      returnDate: 'Date de retour',
      returnTime: 'Heure de retour',
      choosePickupTime: 'Choisir l’heure de prise en charge',
      chooseReturnTime: 'Choisir l’heure de retour',
      otherTime: 'Autre heure',
      pickupPlace: 'Lieu de prise en charge',
      returnPlace: 'Lieu de retour',
      journeyHeading: 'Prise en charge & Retour',
      pickupCardTitle: 'PRISE EN CHARGE',
      returnCardTitle: 'RETOUR',
      rentalDaySingular: 'jour de location',
      rentalDayPlural: 'jours de location',
      freeDeliveryLabel: 'Livraison GRATUITE',
      pickupPlaceholder: 'Sélectionnez le lieu de départ',
      returnPlaceholder: 'Sélectionnez le lieu de retour',
      errPickupLocation: 'Veuillez sélectionner un lieu de prise en charge.',
      errReturnLocation: 'Veuillez sélectionner un lieu de retour.',
      agency: 'Agence BN.LOC',
      airport: 'Aéroport',
      hotelRiad: 'Hôtel / Riad',
      airportLabel: 'Aéroport',
      returnAirportLabel: 'Aéroport de retour',
      hotelLabel: 'Hôtel / Riad (prise en charge)',
      returnHotelLabel: 'Hôtel / Riad (retour)',
      hotelPlaceholder: 'Ex: La Mamounia, Marrakech',
      selectedVehicle: 'VÉHICULE SÉLECTIONNÉ',
      changeVehicle: 'Changer de véhicule',
      transmissionLabel: 'Transmission',
      selectTransmission: 'Choisir la boîte de vitesses',
      transmissionConflict:
        'Cette transmission est indisponible pour les dates sélectionnées. Veuillez choisir une autre option ou modifier vos dates.',
      noTransmissionAvailable:
        'Aucune transmission disponible pour ce véhicule aux dates sélectionnées.',
      perDayShort: '/ j',
      maintenanceConflict:
        'Ce véhicule est en maintenance sur la période choisie. Sélectionnez un autre modèle ou d’autres dates.',
      reservationConflict:
        'Ce véhicule est déjà réservé sur tout ou partie de ces dates. Choisissez d’autres dates ou changez de véhicule.',
      clientInfo: 'Informations client',
      clientInfoSubtitle:
        'Veuillez saisir vos coordonnées afin que nous puissions confirmer votre réservation.',
      fullName: 'Nom complet',
      fullNamePlaceholder: 'Ex: Karim Benali',
      phone: 'Numéro de téléphone',
      email: 'Adresse e-mail',
      optional: 'Facultatif',
      flightNumber: 'Numéro de vol',
      message: 'Message',
      messagePlaceholder: 'Retard de vol, demande particulière...',
      requiredNote: 'Les champs marqués d’un * sont obligatoires pour confirmer votre réservation.',
      insuranceHeading: "COUVERTURE D'ASSURANCE",
      insuranceSubtitle:
        'Voyagez en toute confiance. Choisissez le niveau de protection adapté à votre trajet.',
      insuranceNote:
        'Note : Les garanties, les dommages éligibles et les exclusions applicables sont régis par le contrat de location signé et les conditions de la police d’assurance.',
      popular: 'POPULAIRE',
      free: 'GRATUIT',
      rentalDuration: 'Durée de location',
      daySingular: 'jour',
      dayPlural: 'jours',
      dailyRate: 'Tarif journalier',
      insurancePrefix: 'Assurance',
      deliveryFeePrefix: 'Frais de lieu',
      pickupFeeLabel: 'Frais de prise en charge',
      returnFeeLabel: 'Frais de retour',
      sameLocationNote: '',
      totalLocationChargesLabel: 'Total frais de livraison',
      marrakechGroupLabel: 'Marrakech – Livraison Gratuite',
      otherCitiesGroupLabel: 'Casablanca & Agadir (Aéroports)',
      total: 'Total',
      submitting: 'Enregistrement en cours...',
      bookThisCar: 'Réserver cette voiture',
      confirmedTitle: 'Demande de réservation enregistrée !',
      confirmedSubtitle:
        'Votre demande est enregistrée en attente de confirmation. Notre équipe vous contactera rapidement par WhatsApp ou téléphone.',
      vehicleLabel: 'Véhicule',
      datesLabel: 'Dates',
      pickupLabel: 'Prise en charge',
      returnLabel: 'Retour',
      insuranceLabel: 'Assurance',
      deliveryFeeLabel: 'Frais de livraison',
      durationDiscount: 'Remise durée',
      confirmWhatsapp: 'Confirmer sur WhatsApp',
      receiptPdfPrint: 'Reçu PDF / Imprimer',
      backToFleet: 'Retour à la flotte BN.LOC',
      receiptModalTitle: 'Reçu de réservation',
      downloadPdf: 'Télécharger PDF',
      copyReceipt: 'Copier le reçu',
      copied: 'Copié !',
      printDirectly: 'Imprimer directement',
      close: 'Fermer',
      errDates: 'La date de retour doit être postérieure à la date de départ.',
      errPickupDate: 'Veuillez choisir la date de prise en charge.',
      errReturnDate: 'Veuillez choisir la date de retour.',
      selectDatesPrompt: 'Choisir les dates',
      errDateTime: 'La date et l’heure de retour doivent être postérieures à la prise en charge.',
      hoursLabel: 'Heures',
      minutesLabel: 'Minutes',
      confirmTimeLabel: 'Valider',
      errNamePhone: 'Veuillez renseigner votre nom complet et votre numéro de téléphone.',
      errFullName: 'Veuillez renseigner votre nom complet.',
      errPhone: 'Veuillez renseigner votre numéro de téléphone.',
      errHotel: 'Veuillez indiquer le nom ou l’adresse de votre hôtel / riad.',
      errReturnHotel: 'Veuillez indiquer le nom ou l’adresse de votre hôtel / riad de retour.',
      errGeneric: 'Erreur lors de la réservation.',
    },
    calendar: {
      title: 'Calendrier de disponibilité',
      subtitle: 'Disponibilités en temps réel',
      selectDate: 'Choisir une date',
      selectPickupPrompt: 'Choisissez votre date de départ',
      selectReturnPrompt: 'Choisissez votre date de retour',
      selectedRangeLabel: 'Période sélectionnée',
      availableLegend: 'Disponible',
      unavailableLegend: 'Indisponible',
      selectedLegend: 'Sélectionné',
      pastLegend: 'Passé',
      prevMonth: 'Mois précédent',
      nextMonth: 'Mois suivant',
      clearDates: 'Réinitialiser',
      loading: 'Actualisation des disponibilités...',
      conflictSpanError:
        'La période choisie chevauche des dates déjà réservées ou bloquées. Choisissez une autre plage.',
      minDaysError: (min) => `La durée minimale de location est de ${min} jour(s).`,
      unavailableDayError: 'Cette date est indisponible pour ce véhicule.',
      estimatedRental: 'Tarif véhicule estimé',
      discountBadge: (pct) => `-${pct}% longue durée`,
      discountSavings: (pct, amount) => `Remise -${pct}% appliquée (-${amount})`,
      weekdays: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'],
    },
    receipt: {
      subtitle: 'Location de voitures',
      reservation: 'Réservation :',
      client: 'Client :',
      vehicle: 'Véhicule :',
      transmission: 'Transmission :',
      departure: 'Départ :',
      returnLabel: 'Retour :',
      duration: 'Durée :',
      location: 'Lieu :',
      rental: 'Location',
      discount: 'Remise',
      insurance: 'Assurance',
      options: 'Options',
      delivery: 'Livraison',
      total: 'TOTAL',
      whatsapp: 'WhatsApp :',
      thanks: 'Merci pour votre confiance',
    },
  },

  en: {
    nav: {
      home: 'Home',
      fleet: 'Our Fleet',
      about: 'About Us',
      services: 'Services',
      how: 'How It Works',
      contact: 'Contact',
      bookCar: 'Book a Car',
      mobileHome: 'Home',
      mobileFleet: 'Fleet',
      mobileBook: 'Book',
      mobileContact: 'Contact',
      languageLabel: 'Language',
      currencyLabel: 'Currency',
    },
    hero: {
      eyebrow: 'SAVE 20% WHEN YOU BOOK ONLINE',
      badge: '★ SAVE 20% WHEN YOU BOOK ONLINE',
      titlePrefix: 'Car Rental in Marrakech and Morocco with',
      line1: 'Car Rental in Marrakech and',
      line2: 'Morocco with BN.LOC',
      subtitle: 'Travel with freedom, enjoy comfort and discover Morocco.',
      pickupDate: 'Pickup Date',
      returnDate: 'Return Date',
      pickupLocation: 'Pickup Location',
      returnLocation: 'Return Location',
      pickupLocationPlaceholder: 'Select pickup location',
      returnLocationPlaceholder: 'Select return location',
      errPickupLocation: 'Please select a pickup location.',
      errReturnLocation: 'Please select a return location.',
      pickupHotelLabel: 'Pickup Hotel / Riad',
      returnHotelLabel: 'Return Hotel / Riad',
      hotelNamePlaceholder: 'E.g. La Mamounia, Marrakech',
      checkAvailability: 'Check Availability',
      trustItems: ['Free delivery in Marrakech', 'Transparent Pricing', '24/7 WhatsApp Support'],
    },
    home: {
      fleetTitle: 'Our Fleet',
      fleetSubtitle:
        'Recent, meticulously maintained vehicles ready for all your journeys across Morocco.',
      viewAll: 'View All',
      whyTitle: 'Why Choose BN.LOC',
      whySubtitle: 'A simple, fast, and dependable car rental experience across Morocco.',
      whyCards: [
        {
          title: 'Airport Delivery',
          desc: 'Personal meet-and-greet upon arrival at Morocco’s major airports, day and night.',
        },
        {
          title: 'Hotel & Riad Delivery',
          desc: 'We deliver and collect your vehicle directly at your hotel, riad, or private residence.',
        },
        {
          title: 'Competitive Prices',
          desc: 'Fair pricing in Moroccan Dirhams (MAD), instantly viewable in EUR, USD, or GBP.',
        },
        {
          title: 'Flexible Durations',
          desc: 'Short-term or long-term rentals for business, holidays, or weekend getaways. Discounts on insurance packs for rentals over 10 days.',
        },
        {
          title: 'Customer Support',
          desc: 'Dedicated 24/7 support by phone and WhatsApp throughout your entire rental period.',
        },
        {
          title: 'Transparent Pricing',
          desc: 'No hidden fees: standard insurance included and a clear quote before confirming.',
        },
      ],
      howTitle: 'How It Works',
      howSubtitle:
        'Book your car in three simple steps and travel across Morocco with complete confidence.',
      howSteps: [
        {
          num: '1',
          title: 'Choose Your Dates',
          desc: 'Select your pickup and return dates along with your delivery point (agency, airport, or hotel).',
        },
        {
          num: '2',
          title: 'Select Your Vehicle',
          desc: 'Compare our available cars and pick the insurance coverage that fits your trip.',
        },
        {
          num: '3',
          title: 'Confirm Your Booking',
          desc: 'Receive your unique booking reference immediately and confirm handover via WhatsApp.',
        },
      ],
      startBooking: 'Start Booking',
      faqTitle: 'Frequently Asked Questions',
      faqSubtitle: 'Everything you need to know before hitting the road with BN.LOC.',
      faqs: [
        {
          q: 'What documents are required to rent a car?',
          a: 'A valid driving license (held for at least 1 year), an ID or passport, and a bank card or cash deposit depending on the chosen plan.',
        },
        {
          q: 'Do you deliver cars to the airport?',
          a: 'Yes, BN.LOC provides 24/7 airport delivery and pickup at Morocco’s main airports (Casablanca Mohammed V, Marrakech Menara, Agadir).',
        },
        {
          q: 'Can you deliver the car to my hotel or riad?',
          a: 'Absolutely! Our agent delivers your vehicle directly to your hotel, riad, or residence at your preferred time.',
        },
        {
          q: 'Is insurance included in the price?',
          a: 'Yes, Basic Insurance (Included) is included in all rates. You can also upgrade to Standard Insurance (CDW) (150 MAD/day) or Premium Insurance (Full Protection) (300 MAD/day).',
        },
        {
          q: 'What is the security deposit?',
          a: 'A standard refundable deposit is required at handover depending on the vehicle class. With Premium Insurance (Full Protection), excess is reduced or zero depending on the policy.',
        },
        {
          q: 'How can I confirm or modify my reservation?',
          a: 'After booking online, you immediately receive a unique reference (BNL-...). You can confirm or adjust your schedule anytime via WhatsApp.',
        },
      ],
      ctaTitlePrefix: 'Land, Step Out, and Drive with',
      ctaSubtitle:
        'We bring the car to the airport or your hotel. Easy booking, and we help you all week.',
      ctaBook: 'Book Now',
      ctaFleet: 'Our Fleet',
    },
    fleet: {
      title: 'Our Fleet',
      subtitle: 'Choose from our modern, available vehicles for your travel dates in Morocco.',
      searchPlaceholder: 'Search a model...',
      searchLabel: 'Search',
      searchInputPlaceholder: 'Brand, model...',
      filtersBtn: 'Filters',
      category: 'Category',
      allCategories: 'All categories',
      transmission: 'Transmission',
      allTransmissions: 'All',
      fuel: 'Fuel',
      allFuels: 'All',
      sortBy: 'Sort by',
      orderDefault: 'Featured order',
      priceAsc: 'Price: Low to High',
      priceDesc: 'Price: High to Low',
      pickupDate: 'Pickup Date',
      returnDate: 'Return Date',
      applyDates: 'Apply Dates',
      clearFilters: 'Clear Filters',
      foundCount: (count) => `${count} vehicle${count === 1 ? '' : 's'} found`,
      emptyState: 'No vehicles match your current filters.',
    },
    howPage: {
      title: 'The BN.LOC Experience',
      subtitle:
        'From online reservation to vehicle return, every detail is crafted so you can travel with confidence.',
      topSteps: [
        {
          n: '1',
          t: 'Pick Dates & Location',
          d: 'Enter your travel dates and preferred handover location (agency, airport, or hotel).',
        },
        {
          n: '2',
          t: 'Select Your Car',
          d: 'Choose the right model and insurance coverage with clear, upfront pricing.',
        },
        {
          n: '3',
          t: 'Hit the Road in Morocco',
          d: 'Our agent greets you on schedule for a quick, seamless key handover.',
        },
      ],
      processTitle: 'How Your Rental Works',
      processCards: [
        {
          title: 'Request & Review',
          desc: 'Submit your dates and details in under 2 minutes. Our system immediately reserves availability.',
        },
        {
          title: 'Confirmation',
          desc: 'Our team confirms your booking and sends your summary and meeting point via WhatsApp.',
        },
        {
          title: 'Vehicle Handover',
          desc: 'Quick inspection, simple contract signing, and key handover at the airport, hotel, or agency.',
        },
        {
          title: 'Return & Support',
          desc: '24/7 assistance throughout your trip and effortless drop-off at the agreed location.',
        },
      ],
      includedTitle: "What's Included",
      includedCards: [
        {
          title: 'Insurance',
          desc: 'Basic Insurance (Included) included, with optional Standard (CDW) and Premium (Full Protection) upgrades.',
        },
        {
          title: 'Fuel Policy',
          desc: 'Fair same-to-same fuel policy at pickup and return with no extra markups.',
        },
        {
          title: 'Mileage',
          desc: 'Unlimited mileage on most rentals so you can explore Morocco freely.',
        },
        {
          title: 'Deposit',
          desc: 'Clear, transparent deposit terms shared upfront upon confirmation.',
        },
      ],
      readyTitle: 'Ready to drive?',
      ourFleet: 'Our Fleet',
      startBooking: 'Start Booking',
    },
    contact: {
      title: 'Contact Us',
      subtitle: 'Our team replies within minutes during opening hours',
      detailsHeading: 'Contact Details',
      whatsappLabel: 'WHATSAPP',
      emailLabel: 'E-MAIL',
      addressLabel: 'ADDRESS',
      hoursLabel: 'OPENING HOURS',
      formHeading: 'Send Us a Message',
      sentTitle: 'Message sent successfully!',
      sentDesc: 'Thank you for reaching out. Our team will reply shortly on WhatsApp.',
      sendAnother: 'Send another message',
      nameLabel: 'Full Name',
      optional: '(optional)',
      whatsappInputLabel: 'WhatsApp Number',
      messageLabel: 'Your Message',
      sending: 'Sending...',
      sendBtn: 'Send Message',
      locationHeading: 'Our Location',
      agencyPrefix: 'Agency',
      viewOnMaps: 'View Location on Google Maps',
    },
    footer: {
      description:
        'Premium car rental in Morocco. 24/7 airport, hotel & riad delivery with transparent pricing.',
      quickLinks: 'QUICK LINKS',
      servicesHeading: 'OUR SERVICES',
      services: [
        '24/7 Airport Delivery',
        'Hotel & Riad Delivery',
        'Short & Long Term Rental',
        'Standard (CDW) & Premium Insurance',
      ],
      contactHeading: 'CONTACT',
      rights: 'All rights reserved.',
    },
    detail: {
      backToFleet: 'Back to fleet',
      specsTitle: 'Specifications',
      aboutTitle: 'About this vehicle',
      insuranceTitle: 'Insurance',
      insuranceFallback:
        'Basic Insurance (TPL) included. Standard Insurance (CDW) and Premium Insurance (Full Protection) upgrades available during booking.',
      pricePerDay: 'Price per day',
      perDay: '/ day',
      pickupDate: 'Pickup date',
      returnDate: 'Return date',
      bookThisCar: 'Book this car',
      yes: 'Yes',
      no: 'No',
      transmissionLabel: 'Transmission',
      specLabels: {
        transmission: 'TRANSMISSION',
        fuel: 'FUEL',
        seats: 'SEATS',
        doors: 'DOORS',
        ac: 'AIR CONDITIONING',
        year: 'YEAR',
      },
    },
    booking: {
      noVehicles: 'No vehicles are available at the moment.',
      title: 'Book your vehicle',
      subtitle: 'Enter your dates and details below to request your reservation',
      pricePerDay: 'Price per day',
      perDay: '/ day',
      pickupDate: 'Pickup date',
      pickupTime: 'Pickup time',
      returnDate: 'Return date',
      returnTime: 'Return time',
      choosePickupTime: 'Choose pickup time',
      chooseReturnTime: 'Choose return time',
      otherTime: 'Other time',
      pickupPlace: 'Pickup location',
      returnPlace: 'Return location',
      journeyHeading: 'Pick-up & Return',
      pickupCardTitle: 'PICK-UP',
      returnCardTitle: 'RETURN',
      rentalDaySingular: 'rental day',
      rentalDayPlural: 'rental days',
      freeDeliveryLabel: 'FREE delivery',
      pickupPlaceholder: 'Select pickup location',
      returnPlaceholder: 'Select return location',
      errPickupLocation: 'Please select a pickup location.',
      errReturnLocation: 'Please select a return location.',
      agency: 'BN.LOC Agency',
      airport: 'Airport',
      hotelRiad: 'Hotel / Riad',
      airportLabel: 'Airport',
      returnAirportLabel: 'Return airport',
      hotelLabel: 'Pickup hotel / riad name',
      returnHotelLabel: 'Return hotel / riad name',
      hotelPlaceholder: 'E.g. La Mamounia, Marrakech',
      selectedVehicle: 'SELECTED VEHICLE',
      changeVehicle: 'Change vehicle',
      transmissionLabel: 'Transmission',
      selectTransmission: 'Select transmission',
      transmissionConflict:
        'This transmission is unavailable for the selected dates. Please pick another option or adjust your dates.',
      noTransmissionAvailable:
        'No transmission option is available for this vehicle on the selected dates.',
      perDayShort: '/ d',
      maintenanceConflict:
        'This vehicle is scheduled for maintenance on the selected dates. Please choose another car or dates.',
      reservationConflict:
        'This vehicle is already reserved for part or all of these dates. Please pick different dates or another vehicle.',
      clientInfo: 'Customer Information',
      clientInfoSubtitle: 'Please enter your details so we can confirm your reservation.',
      fullName: 'Full name',
      fullNamePlaceholder: 'E.g. Karim Benali',
      phone: 'Phone number',
      email: 'Email address',
      optional: 'Optional',
      flightNumber: 'Flight number',
      message: 'Message',
      messagePlaceholder: 'Flight delay, special request...',
      requiredNote: 'Fields marked with * are required to confirm your reservation.',
      insuranceHeading: 'INSURANCE COVERAGE',
      insuranceSubtitle:
        'Travel with confidence. Select the level of protection tailored to your journey.',
      insuranceNote:
        'Note: Coverage benefits, eligible damages, and applicable exclusions are governed by the signed rental agreement and insurance policy terms.',
      popular: 'POPULAR',
      free: 'FREE',
      rentalDuration: 'Rental duration',
      daySingular: 'day',
      dayPlural: 'days',
      dailyRate: 'Daily rate',
      insurancePrefix: 'Insurance',
      deliveryFeePrefix: 'Location charges',
      pickupFeeLabel: 'Pickup fee',
      returnFeeLabel: 'Return fee',
      sameLocationNote: '',
      totalLocationChargesLabel: 'Total delivery fee',
      marrakechGroupLabel: 'Marrakech – Free Delivery',
      otherCitiesGroupLabel: 'Casablanca & Agadir (Airports)',
      total: 'Total',
      submitting: 'Submitting reservation...',
      bookThisCar: 'Book this car',
      confirmedTitle: 'Reservation Request Received!',
      confirmedSubtitle:
        'Your request is recorded and pending confirmation. Our team will reach out shortly via WhatsApp or phone.',
      vehicleLabel: 'Vehicle',
      datesLabel: 'Dates',
      pickupLabel: 'Pickup',
      returnLabel: 'Return',
      insuranceLabel: 'Insurance',
      deliveryFeeLabel: 'Delivery fee',
      durationDiscount: 'Duration discount',
      confirmWhatsapp: 'Confirm on WhatsApp',
      receiptPdfPrint: 'PDF Receipt / Print',
      backToFleet: 'Back to BN.LOC fleet',
      receiptModalTitle: 'Booking Receipt',
      downloadPdf: 'Download PDF',
      copyReceipt: 'Copy receipt',
      copied: 'Copied!',
      printDirectly: 'Print directly',
      close: 'Close',
      errDates: 'Return date must be after pickup date.',
      errPickupDate: 'Please select a pick-up date.',
      errReturnDate: 'Please select a return date.',
      selectDatesPrompt: 'Select dates',
      errDateTime: 'Return date and time must be after pickup date and time.',
      hoursLabel: 'Hours',
      minutesLabel: 'Minutes',
      confirmTimeLabel: 'Done',
      errNamePhone: 'Please enter your full name and phone number.',
      errFullName: 'Please enter your full name.',
      errPhone: 'Please enter your phone number.',
      errHotel: 'Please enter your hotel or riad name / address.',
      errReturnHotel: 'Please enter your return hotel or riad name / address.',
      errGeneric: 'An error occurred while submitting your reservation.',
    },
    calendar: {
      title: 'Availability Calendar',
      subtitle: 'Live vehicle availability',
      selectDate: 'Select date',
      selectPickupPrompt: 'Select your pickup date',
      selectReturnPrompt: 'Select your return date',
      selectedRangeLabel: 'Selected dates',
      availableLegend: 'Available',
      unavailableLegend: 'Unavailable',
      selectedLegend: 'Selected',
      pastLegend: 'Past',
      prevMonth: 'Previous month',
      nextMonth: 'Next month',
      clearDates: 'Reset',
      loading: 'Checking live availability...',
      conflictSpanError:
        'The selected period overlaps reserved or blocked dates. Please choose an available range.',
      minDaysError: (min) => `Minimum rental duration is ${min} day(s).`,
      unavailableDayError: 'This date is unavailable for this vehicle.',
      estimatedRental: 'Estimated vehicle rate',
      discountBadge: (pct) => `${pct}% long-stay off`,
      discountSavings: (pct, amount) => `${pct}% duration discount (-${amount})`,
      weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    },
    receipt: {
      subtitle: 'Car Rental',
      reservation: 'Reservation:',
      client: 'Client:',
      vehicle: 'Vehicle:',
      transmission: 'Transmission:',
      departure: 'Pickup:',
      returnLabel: 'Return:',
      duration: 'Duration:',
      location: 'Location:',
      rental: 'Rental',
      discount: 'Discount',
      insurance: 'Insurance',
      options: 'Extras',
      delivery: 'Delivery',
      total: 'TOTAL',
      whatsapp: 'WhatsApp:',
      thanks: 'Thank you for your trust',
    },
  },

  ar: {
    nav: {
      home: 'الرئيسية',
      fleet: 'أسطولنا',
      about: 'معلومات عنا',
      services: 'خدماتنا',
      how: 'كيف تعمل الخدمة',
      contact: 'اتصل بنا',
      bookCar: 'احجز سيارة',
      mobileHome: 'الرئيسية',
      mobileFleet: 'الأسطول',
      mobileBook: 'احجز',
      mobileContact: 'اتصل بنا',
      languageLabel: 'اللغة',
      currencyLabel: 'العملة',
    },
    hero: {
      eyebrow: 'وفر 20% عند الحجز عبر الإنترنت',
      badge: '★ وفر 20% عند الحجز عبر الإنترنت',
      titlePrefix: 'كراء السيارات في مراكش والمغرب مع',
      line1: 'تأجير السيارات في مراكش',
      line2: 'والمغرب مع BN.LOC',
      subtitle: 'سافر بكل حرية، واستمتع بالراحة واكتشف المغرب.',
      pickupDate: 'تاريخ الاستلام',
      returnDate: 'تاريخ الإرجاع',
      pickupLocation: 'مكان الاستلام',
      returnLocation: 'مكان الإرجاع',
      pickupLocationPlaceholder: 'اختر مكان الاستلام',
      returnLocationPlaceholder: 'اختر مكان الإرجاع',
      errPickupLocation: 'يرجى اختيار مكان الاستلام.',
      errReturnLocation: 'يرجى اختيار مكان الإرجاع.',
      pickupHotelLabel: 'فندق / رياض الاستلام',
      returnHotelLabel: 'فندق / رياض الإرجاع',
      hotelNamePlaceholder: 'مثال: فندق المامونية، مراكش',
      checkAvailability: 'تحقق من التوفر',
      trustItems: ['توصيل مجاني في مراكش', 'أسعار شفافة وواضحة', 'دعم واتساب 24/7'],
    },
    home: {
      fleetTitle: 'أسطولنا',
      fleetSubtitle: 'سيارات حديثة، نظيفة ومجهزة بعناية لجميع تنقلاتكم في مختلف مدن المغرب.',
      viewAll: 'عرض الكل',
      whyTitle: 'لماذا تختار BN.LOC',
      whySubtitle: 'تجربة كراء سيارات بسيطة، سريعة وموثوقة في جميع أنحاء المغرب.',
      whyCards: [
        {
          title: 'التوصيل إلى المطار',
          desc: 'استقبال شخصي عند وصولكم في أكبر المطارات المغربية ليلاً ونهاراً.',
        },
        {
          title: 'التوصيل إلى الفندق والرياض',
          desc: 'نقوم بتسليم واستلام سيارتك مباشرة أمام الفندق أو الرياض أو إقامتك الخاصة.',
        },
        {
          title: 'أسعار تنافسية',
          desc: 'أسعار مناسبة بالدرهم المغربي (MAD) مع إمكانية العرض باليورو أو الدولار أو الجنيه.',
        },
        {
          title: 'مدد كراء مرنة',
          desc: 'كراء قصير أو طويل الأمد للعمل أو العطلات أو عطلة نهاية الأسبوع. تخفيضات على باقات التأمين للحجوزات لأكثر من 10 أيام.',
        },
        {
          title: 'خدمة العملاء',
          desc: 'مساعدة مخصصة على مدار الساعة 24/7 عبر الهاتف وواتساب طوال فترة الكراء.',
        },
        {
          title: 'أسعار شفافة',
          desc: 'بدون رسوم خفية: التأمين الأساسي مشمول وتفاصيل السعر واضحة قبل تأكيد الحجز.',
        },
      ],
      howTitle: 'كيف تعمل الخدمة',
      howSubtitle: 'احجز سيارتك في ثلاث خطوات بسيطة واستمتع بإقامتك في المغرب بكل راحة.',
      howSteps: [
        {
          num: '1',
          title: 'اختر التواريخ والمكان',
          desc: 'حدد تاريخ الاستلام والإرجاع ومكان التسليم المناسب لك (الوكالة، المطار أو الفندق).',
        },
        {
          num: '2',
          title: 'اختر سيارتك',
          desc: 'قارن بين السيارات المتوفرة واختر باقة التأمين التي تناسب رحلتك.',
        },
        {
          num: '3',
          title: 'أكد حجزك',
          desc: 'احصل فوراً على رقم الحجز المرجعي وأكد موعد تسليم المفاتيح عبر واتساب.',
        },
      ],
      startBooking: 'ابدأ الحجز الآن',
      faqTitle: 'الأسئلة الشائعة',
      faqSubtitle: 'كل ما تحتاج معرفته قبل استلام سيارتك مع BN.LOC.',
      faqs: [
        {
          q: 'ما هي الوثائق المطلوبة لكراء سيارة؟',
          a: 'رخصة سياقة سارية المفعول (لمدة سنة واحدة على الأقل)، بطاقة الهوية الوطنية أو جواز السفر، وضمانة حسب الصيغة المختارة.',
        },
        {
          q: 'هل تقومون بتوصيل السيارات إلى المطار؟',
          a: 'نعم، توفر BN.LOC خدمة التسليم والاستلام على مدار الساعة 24/7 في المطارات الرئيسية بالمغرب (الدار البيضاء محمد الخامس، مراكش المنارة، أكادير).',
        },
        {
          q: 'هل يمكن توصيل السيارة إلى الفندق أو الرياض؟',
          a: 'بالتأكيد! يقوم سائقنا بتسليم سيارتك مباشرة أمام الفندق أو الرياض أو الإقامة في الوقت المتفق عليه.',
        },
        {
          q: 'هل التأمين مشمول في السعر؟',
          a: 'نعم، التأمين الأساسي (مشمول) ضمن جميع أسعارنا. يمكنك أيضاً اختيار التأمين القياسي (CDW) (150 درهم/اليوم) أو التأمين المميز (حماية شاملة) (300 درهم/اليوم).',
        },
        {
          q: 'ما هي قيمة الضمانة؟',
          a: 'تُطلب ضمانة قياسية عند تسليم المفاتيح حسب فئة السيارة. مع التأمين المميز (حماية شاملة) ينخفض مبلغ التحمل أو يُلغى حسب شروط العقد.',
        },
        {
          q: 'كيف أؤكد أو أعدل حجزي؟',
          a: 'بعد إرسال طلبك عبر الموقع، تحصل فوراً على رقم مرجعي فريد (BNL-...)، ويمكنك التأكيد أو تعديل المواعيد في أي وقت عبر واتساب.',
        },
      ],
      ctaTitlePrefix: 'اهبط، اخرج، وانطلق مع',
      ctaSubtitle: 'نُوصل لك السيارة إلى المطار أو فندقك. حجز سهل، ونساعدك طوال الأسبوع.',
      ctaBook: 'احجز الآن',
      ctaFleet: 'أسطولنا',
    },
    fleet: {
      title: 'أسطولنا',
      subtitle: 'اختر من بين سياراتنا الحديثة والمتوفرة لتواريخ رحلتك في المغرب.',
      searchPlaceholder: 'ابحث عن سيارة...',
      searchLabel: 'بحث',
      searchInputPlaceholder: 'الماركة، الموديل...',
      filtersBtn: 'الفلاتر',
      category: 'الفئة',
      allCategories: 'جميع الفئات',
      transmission: 'ناقل الحركة',
      allTransmissions: 'الكل',
      fuel: 'الوقود',
      allFuels: 'الكل',
      sortBy: 'ترتيب حسب',
      orderDefault: 'الترتيب الافتراضي',
      priceAsc: 'السعر: من الأقل للأعلى',
      priceDesc: 'السعر: من الأعلى للأقل',
      pickupDate: 'تاريخ الاستلام',
      returnDate: 'تاريخ الإرجاع',
      applyDates: 'تطبيق التواريخ',
      clearFilters: 'مسح الفلاتر',
      foundCount: (count) => `تم العثور على ${count} سيارة`,
      emptyState: 'لا توجد سيارات تطابق معايير البحث الحالية.',
    },
    howPage: {
      title: 'تجربة BN.LOC',
      subtitle: 'من الحجز عبر الإنترنت إلى إرجاع السيارة، كل شيء مصمم لراحتك واطمئنانك.',
      topSteps: [
        {
          n: '1',
          t: 'اختر التواريخ والمكان',
          d: 'حدد تواريخ إقامتك ونقطة الاستلام المفضلة (الوكالة، المطار أو الفندق).',
        },
        {
          n: '2',
          t: 'اختر سيارتك',
          d: 'اختر الموديل المناسب وصيغة التأمين بكل شفافية ووضوح.',
        },
        {
          n: '3',
          t: 'انطلق في رحلتك بالمغرب',
          d: 'يستقبلك وكيلنا في الوقت المحدد لتسليم المفاتيح بسرعة وسهولة.',
        },
      ],
      processTitle: 'كيف تتم عملية الكراء',
      processCards: [
        {
          title: 'الطلب والمراجعة',
          desc: 'أرسل التواريخ وبياناتك في أقل من دقيقتين ليتم حجز التوفر فوراً.',
        },
        {
          title: 'التأكيد',
          desc: 'يؤكد فريقنا ملفك ويرسل لك الملخص ونقطة اللقاء عبر واتساب.',
        },
        {
          title: 'تسليم السيارة',
          desc: 'معاينة سريعة، توقيع العقد وتسليم المفاتيح في المطار أو الفندق أو الوكالة.',
        },
        {
          title: 'الإرجاع والمساعدة',
          desc: 'دعم متواصل 24/7 طوال إقامتك وإرجاع سهل في المكان المتفق عليه.',
        },
      ],
      includedTitle: 'ما هو مشمول',
      includedCards: [
        {
          title: 'التأمين',
          desc: 'التأمين الأساسي مشمول في السعر مع خيارات التأمين القياسي (CDW) والتأمين المميز (حماية شاملة).',
        },
        {
          title: 'سياسة الوقود',
          desc: 'سياسة عادلة بنفس مستوى الوقود عند الاستلام والإرجاع دون رسوم إضافية.',
        },
        {
          title: 'الكيلومترات',
          desc: 'كيلومترات غير محدودة على أغلب الحجوزات لاكتشاف المغرب بحرية.',
        },
        {
          title: 'الضمانة',
          desc: 'شروط واضحة وشفافة يتم إبلاغك بها فور تأكيد الحجز.',
        },
      ],
      readyTitle: 'هل أنت مستعد للانطلاق؟',
      ourFleet: 'أسطولنا',
      startBooking: 'ابدأ الحجز الآن',
    },
    contact: {
      title: 'اتصل بنا',
      subtitle: 'يجيب فريقنا خلال دقائق معدودة طوال ساعات العمل',
      detailsHeading: 'بيانات التواصل',
      whatsappLabel: 'واتساب',
      emailLabel: 'البريد الإلكتروني',
      addressLabel: 'العنوان',
      hoursLabel: 'ساعات العمل',
      formHeading: 'أرسل لنا رسالة',
      sentTitle: 'تم إرسال رسالتك بنجاح!',
      sentDesc: 'شكراً لتواصلك معنا. سيرد عليك فريقنا في أقرب وقت عبر واتساب.',
      sendAnother: 'إرسال رسالة أخرى',
      nameLabel: 'الاسم الكامل',
      optional: '(اختياري)',
      whatsappInputLabel: 'رقم واتساب',
      messageLabel: 'رسالتك',
      sending: 'جاري الإرسال...',
      sendBtn: 'إرسال الرسالة',
      locationHeading: 'موقعنا',
      agencyPrefix: 'وكالة',
      viewOnMaps: 'عرض الموقع على خرائط جوجل',
    },
    footer: {
      description:
        'كراء سيارات فاخرة في المغرب. توصيل إلى المطار والفندق والرياض 24/7 بأسعار شفافة.',
      quickLinks: 'روابط سريعة',
      servicesHeading: 'خدماتنا',
      services: [
        'التوصيل للمطار 24/7',
        'التوصيل للفنادق والرياض',
        'كراء قصير وطويل المدى',
        'تأمين قياسي (CDW) ومميز',
      ],
      contactHeading: 'التواصل',
      rights: 'جميع الحقوق محفوظة.',
    },
    detail: {
      backToFleet: 'العودة إلى الأسطول',
      specsTitle: 'المواصفات',
      aboutTitle: 'حول هذه السيارة',
      insuranceTitle: 'التأمين',
      insuranceFallback:
        'التأمين الأساسي (TPL) مشمول في السعر. تتوفر خيارات التأمين القياسي (CDW) والتأمين المميز (حماية شاملة) أثناء الحجز.',
      pricePerDay: 'السعر لليوم',
      perDay: '/ يوم',
      pickupDate: 'تاريخ الاستلام',
      returnDate: 'تاريخ الإرجاع',
      bookThisCar: 'احجز هذه السيارة',
      yes: 'نعم',
      no: 'لا',
      transmissionLabel: 'ناقل الحركة',
      specLabels: {
        transmission: 'ناقل الحركة',
        fuel: 'الوقود',
        seats: 'المقاعد',
        doors: 'الأبواب',
        ac: 'التكييف',
        year: 'السنة',
      },
    },
    booking: {
      noVehicles: 'لا توجد سيارات متوفرة حالياً.',
      title: 'احجز سيارتك',
      subtitle: 'أدخل التواريخ ومعلوماتك أدناه لإرسال طلب الحجز',
      pricePerDay: 'السعر لليوم',
      perDay: '/ يوم',
      pickupDate: 'تاريخ الاستلام',
      pickupTime: 'ساعة الاستلام',
      returnDate: 'تاريخ الإرجاع',
      returnTime: 'ساعة الإرجاع',
      choosePickupTime: 'اختر وقت الاستلام',
      chooseReturnTime: 'اختر وقت الإرجاع',
      otherTime: 'وقت آخر',
      pickupPlace: 'مكان الاستلام',
      returnPlace: 'مكان الإرجاع',
      journeyHeading: 'الاستلام والإرجاع',
      pickupCardTitle: 'الاستلام',
      returnCardTitle: 'الإرجاع',
      rentalDaySingular: 'يوم كراء',
      rentalDayPlural: 'أيام كراء',
      freeDeliveryLabel: 'توصيل مجاني',
      pickupPlaceholder: 'اختر مكان الاستلام',
      returnPlaceholder: 'اختر مكان الإرجاع',
      errPickupLocation: 'يرجى اختيار مكان الاستلام.',
      errReturnLocation: 'يرجى اختيار مكان الإرجاع.',
      agency: 'وكالة BN.LOC',
      airport: 'المطار',
      hotelRiad: 'الفندق / الرياض',
      airportLabel: 'المطار',
      returnAirportLabel: 'مطار الإرجاع',
      hotelLabel: 'فندق / رياض الاستلام',
      returnHotelLabel: 'فندق / رياض الإرجاع',
      hotelPlaceholder: 'مثال: فندق المامونية، مراكش',
      selectedVehicle: 'السيارة المختارة',
      changeVehicle: 'تغيير السيارة',
      transmissionLabel: 'ناقل الحركة',
      selectTransmission: 'اختر ناقل الحركة',
      transmissionConflict:
        'ناقل الحركة هذا غير متاح في التواريخ المختارة. يرجى اختيار خيار آخر أو تعديل التواريخ.',
      noTransmissionAvailable:
        'لا يتوفر أي ناقل حركة لهذه السيارة في التواريخ المختارة.',
      perDayShort: '/ يوم',
      maintenanceConflict:
        'هذه السيارة في الصيانة خلال الفترة المختارة. يرجى اختيار سيارة أخرى أو تواريخ مختلفة.',
      reservationConflict:
        'هذه السيارة محجوزة بالفعل خلال هذه الفترة. يرجى اختيار تواريخ أخرى أو تغيير السيارة.',
      clientInfo: 'معلومات الزبون',
      clientInfoSubtitle: 'يرجى إدخال بياناتك لنتمكن من تأكيد حجزك.',
      fullName: 'الاسم الكامل',
      fullNamePlaceholder: 'مثال: كريم بنعلي',
      phone: 'رقم الهاتف',
      email: 'البريد الإلكتروني',
      optional: 'اختياري',
      flightNumber: 'رقم الرحلة الجوية',
      message: 'ملاحظات إضافية',
      messagePlaceholder: 'تأخر الرحلة، طلب خاص...',
      requiredNote: 'الحقول المحددة بعلامة * إجبارية لتأكيد حجزك.',
      insuranceHeading: 'تغطية التأمين',
      insuranceSubtitle:
        'سافر بكل ثقة. اختر مستوى الحماية المصمم خصيصاً لرحلتك.',
      insuranceNote:
        'ملاحظة: تخضع مزايا التغطية والأضرار المشمولة والاستثناءات المطبقة لشروط عقد الكراء الموقع وبوليصة التأمين.',
      popular: 'الأكثر اختياراً',
      free: 'مجاني',
      rentalDuration: 'مدة الكراء',
      daySingular: 'يوم',
      dayPlural: 'أيام',
      dailyRate: 'السعر اليومي',
      insurancePrefix: 'التأمين',
      deliveryFeePrefix: 'رسوم الموقع',
      pickupFeeLabel: 'رسوم الاستلام',
      returnFeeLabel: 'رسوم الإرجاع',
      sameLocationNote: '',
      totalLocationChargesLabel: 'إجمالي رسوم التوصيل',
      marrakechGroupLabel: 'مراكش – توصيل مجاني',
      otherCitiesGroupLabel: 'الدار البيضاء وأكادير (المطارات)',
      total: 'المجموع',
      submitting: 'جاري تسجيل الحجز...',
      bookThisCar: 'احجز هذه السيارة',
      confirmedTitle: 'تم استلام طلب الحجز بنجاح!',
      confirmedSubtitle:
        'تم تسجيل طلبك وهو في انتظار التأكيد. سيتواصل معك فريقنا قريباً عبر واتساب أو الهاتف.',
      vehicleLabel: 'السيارة',
      datesLabel: 'التواريخ',
      pickupLabel: 'مكان الاستلام',
      returnLabel: 'مكان الإرجاع',
      insuranceLabel: 'التأمين',
      deliveryFeeLabel: 'رسوم التوصيل',
      durationDiscount: 'خصم المدة',
      confirmWhatsapp: 'تأكيد عبر واتساب',
      receiptPdfPrint: 'وصل PDF / طباعة',
      backToFleet: 'العودة إلى أسطول BN.LOC',
      receiptModalTitle: 'وصل الحجز',
      downloadPdf: 'تحميل PDF',
      copyReceipt: 'نسخ الوصل',
      copied: 'تم النسخ!',
      printDirectly: 'طباعة مباشرة',
      close: 'إغلاق',
      errDates: 'يجب أن يكون تاريخ الإرجاع بعد تاريخ الاستلام.',
      errPickupDate: 'يرجى اختيار تاريخ الاستلام.',
      errReturnDate: 'يرجى اختيار تاريخ الإرجاع.',
      selectDatesPrompt: 'اختر التواريخ',
      errDateTime: 'يجب أن يكون تاريخ ووقت الإرجاع بعد تاريخ ووقت الاستلام.',
      hoursLabel: 'الساعات',
      minutesLabel: 'الدقائق',
      confirmTimeLabel: 'تأكيد',
      errNamePhone: 'يرجى إدخال الاسم الكامل ورقم الهاتف.',
      errFullName: 'يرجى إدخال الاسم الكامل.',
      errPhone: 'يرجى إدخال رقم الهاتف.',
      errHotel: 'يرجى إدخال اسم أو عنوان الفندق أو الرياض.',
      errReturnHotel: 'يرجى إدخال اسم أو عنوان فندق أو رياض الإرجاع.',
      errGeneric: 'حدث خطأ أثناء تسجيل الحجز.',
    },
    calendar: {
      title: 'تقويم التوفر',
      subtitle: 'التوفر المباشر للسيارة',
      selectDate: 'اختر التاريخ',
      selectPickupPrompt: 'اختر تاريخ الاستلام',
      selectReturnPrompt: 'اختر تاريخ الإرجاع',
      selectedRangeLabel: 'الفترة المختارة',
      availableLegend: 'متوفر',
      unavailableLegend: 'غير متوفر',
      selectedLegend: 'مختار',
      pastLegend: 'تاريخ سابق',
      prevMonth: 'الشهر السابق',
      nextMonth: 'الشهر التالي',
      clearDates: 'إعادة ضبط',
      loading: 'جاري تحديث التوفر...',
      conflictSpanError:
        'الفترة المختارة تتداخل مع تواريخ محجوزة أو محظورة. يرجى اختيار فترة متاحة.',
      minDaysError: (min) => `الحد الأدنى لمدة الكراء هو ${min} يوم.`,
      unavailableDayError: 'هذا التاريخ غير متاح لهذه السيارة.',
      estimatedRental: 'تكلفة الكراء التقديرية',
      discountBadge: (pct) => `خصم -${pct}%`,
      discountSavings: (pct, amount) => `تم تطبيق خصم -${pct}% (-${amount})`,
      weekdays: ['إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت', 'أحد'],
    },
    receipt: {
      subtitle: 'كراء السيارات',
      reservation: 'رقم الحجز:',
      client: 'الزبون:',
      vehicle: 'السيارة:',
      transmission: 'ناقل الحركة:',
      departure: 'الاستلام:',
      returnLabel: 'الإرجاع:',
      duration: 'المدة:',
      location: 'المكان:',
      rental: 'الكراء',
      discount: 'الخصم',
      insurance: 'التأمين',
      options: 'خيارات إضافية',
      delivery: 'التوصيل',
      total: 'المجموع',
      whatsapp: 'واتساب:',
      thanks: 'شكراً لثقتكم بنا',
    },
  },
};
