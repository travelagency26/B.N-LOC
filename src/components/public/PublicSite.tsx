import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plane,
  Building2,
  BadgeDollarSign,
  CalendarClock,
  Headphones,
  ReceiptText,
  ChevronDown,
  MessageCircle,
  Phone,
  Mail,
  MapPin,
  Clock,
  ArrowRight,
  Search,
  SlidersHorizontal,
  X,
  Check,
  Car,
  Home,
  CalendarCheck,
  ShieldCheck,
  Fuel,
  Gauge,
  Wallet,
  Globe,
  ExternalLink,
  CheckCircle2,
  Send,
  Menu,
  LayoutGrid,
  Cog,
  ArrowUpDown,
  Droplet,
  Leaf,
  Zap,
  Instagram,
  Facebook,
} from 'lucide-react';
import type {
  AdditionalService,
  Currency,
  InsuranceOption,
  Language,
  TransmissionType,
  Vehicle,
  WebsiteSettings,
} from '../../types/rental';
import { apiFetch } from '../../lib/api';
import { addDaysISO, todayISO, type CurrencyRates } from '../../lib/rentalLogic';
import {
  PUBLIC_COPY,
  translateCategory,
  translateFuel,
  translateOpeningHours,
  translateTransmission,
} from '../../i18n/publicCopy';
import { VehicleCard } from './VehicleCard';
import { LocationDropdown } from './LocationDropdown';
import { DynamicBookingCalendar } from './DynamicBookingCalendar';
import { NavDropdown, type NavDropdownOption } from './NavDropdown';
import { FilterDropdown } from './FilterDropdown';
import { DatePicker } from '../common/DatePicker';
import { HotelSearchField } from '../common/HotelSearchField';
import { matchLocationIdOrEmpty } from '../../data/locations';
import { renderBrandGold } from '../common/BrandGoldText';
import { GoldGalaxyLogo } from '../common/GoldGalaxyLogo';
import { SeoHeadManager } from './SeoHeadManager';
import { BreadcrumbNav } from './BreadcrumbNav';
import {
  buildLocalizedPath,
  buildSeoMetadata,
  parseRoutePath,
  type ParsedRoute,
  type PublicRouteKind,
} from '../../seo/seoConfig';

const VehicleDetailView = lazy(() =>
  import('./VehicleDetailView').then((m) => ({ default: m.VehicleDetailView }))
);
const BookingPageView = lazy(() =>
  import('./BookingPageView').then((m) => ({ default: m.BookingPageView }))
);
const SeoLandingPage = lazy(() =>
  import('./SeoLandingPage').then((m) => ({ default: m.SeoLandingPage }))
);

type PublicPage =
  | 'home'
  | 'fleet'
  | 'detail'
  | 'book'
  | 'how'
  | 'contact'
  | 'car-rental-marrakech'
  | 'marrakech-airport-car-rental'
  | 'automatic-car-rental-marrakech';

interface PublicSiteProps {
  onOpenAdmin: () => void;
}

function GoldDivider() {
  return (
    <div className="flex items-center justify-center gap-3 mb-3" aria-hidden="true">
      <span className="h-[1.5px] w-12 bg-gradient-to-r from-transparent to-[#D9B44A]" />
      <span className="w-2 h-2 rotate-45 bg-[#D9B44A]" />
      <span className="h-[1.5px] w-12 bg-gradient-to-l from-transparent to-[#D9B44A]" />
    </div>
  );
}

function WhatsAppOfficialLogo({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M16.004 3.2C8.944 3.2 3.2 8.94 3.2 15.996c0 2.256.592 4.458 1.716 6.398L3.1 28.8l6.582-1.726a12.75 12.75 0 0 0 6.322 1.662h.006c7.054 0 12.79-5.74 12.79-12.798 0-3.418-1.33-6.632-3.746-9.048A12.72 12.72 0 0 0 16.004 3.2Zm0 23.38h-.004a10.62 10.62 0 0 1-5.414-1.482l-.388-.23-3.906 1.024 1.042-3.808-.252-.402a10.58 10.58 0 0 1-1.626-5.686c0-5.862 4.772-10.632 10.638-10.632 2.84 0 5.51 1.106 7.516 3.116a10.56 10.56 0 0 1 3.112 7.52c-.002 5.864-4.774 10.58-10.718 10.58Zm5.832-7.968c-.32-.16-1.89-.932-2.184-1.04-.292-.106-.506-.16-.718.16-.214.32-.826 1.04-1.012 1.254-.186.212-.372.24-.692.08-.32-.16-1.35-.498-2.572-1.586-.952-.848-1.594-1.896-1.78-2.216-.186-.32-.02-.492.14-.652.144-.144.32-.372.48-.56.16-.186.212-.32.32-.532.106-.214.054-.4-.026-.56-.08-.16-.72-1.732-.986-2.372-.26-.624-.524-.54-.718-.55l-.612-.01c-.214 0-.56.08-.852.4-.294.32-1.12 1.094-1.12 2.668 0 1.572 1.146 3.092 1.306 3.306.16.212 2.256 3.444 5.466 4.828.764.33 1.36.526 1.824.674.766.244 1.464.21 2.016.126.614-.092 1.89-.772 2.156-1.52.266-.746.266-1.386.186-1.52-.08-.132-.292-.212-.612-.372Z"
      />
    </svg>
  );
}

const WHY_CARD_STYLES = [
  { icon: Plane },
  { icon: Building2 },
  { icon: BadgeDollarSign },
  { icon: CalendarClock },
  { icon: Headphones },
  { icon: ReceiptText },
];

const INCLUDED_ICONS = [ShieldCheck, Fuel, Gauge, Wallet];

function FlagFR() {
  return (
    <svg viewBox="0 0 24 16" className="w-5 h-3.5 rounded-[3px] ring-1 ring-white/15 shrink-0" aria-hidden="true">
      <rect width="8" height="16" x="0" fill="#0055A4" />
      <rect width="8" height="16" x="8" fill="#FAFAFA" />
      <rect width="8" height="16" x="16" fill="#EF4135" />
    </svg>
  );
}

function FlagGB() {
  return (
    <svg viewBox="0 0 24 16" className="w-5 h-3.5 rounded-[3px] ring-1 ring-white/15 shrink-0" aria-hidden="true">
      <rect width="24" height="16" fill="#012169" />
      <path d="M0 0 L24 16 M24 0 L0 16" stroke="#FAFAFA" strokeWidth="3.2" />
      <path d="M0 0 L24 16 M24 0 L0 16" stroke="#C8102E" strokeWidth="1.6" />
      <path d="M12 0 V16 M0 8 H24" stroke="#FAFAFA" strokeWidth="4.8" />
      <path d="M12 0 V16 M0 8 H24" stroke="#C8102E" strokeWidth="2.8" />
    </svg>
  );
}

function FlagMA() {
  return (
    <svg viewBox="0 0 24 16" className="w-5 h-3.5 rounded-[3px] ring-1 ring-white/15 shrink-0" aria-hidden="true">
      <rect width="24" height="16" fill="#C1272D" />
      <path
        d="M12 3.3 L13.15 6.85 H16.9 L13.88 9.05 L15.03 12.6 L12 10.4 L8.97 12.6 L10.12 9.05 L7.1 6.85 H10.85 Z"
        fill="none"
        stroke="#006233"
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const LANGUAGE_OPTIONS: readonly NavDropdownOption<Language>[] = [
  { value: 'fr', code: 'FR', label: 'French', secondary: 'FR', icon: <FlagFR /> },
  { value: 'en', code: 'EN', label: 'English', secondary: 'EN', icon: <FlagGB /> },
  { value: 'ar', code: 'AR', label: 'العربية', secondary: 'AR', lang: 'ar', icon: <FlagMA /> },
];

function CurrencyBadge({ symbol }: { symbol: string }) {
  return (
    <span className="w-5 h-5 rounded-md bg-[#D9B44A]/15 border border-[#D9B44A]/30 text-[#D9B44A] text-[10px] font-bold inline-flex items-center justify-center shrink-0">
      {symbol}
    </span>
  );
}

const CURRENCY_OPTIONS: readonly NavDropdownOption<Currency>[] = [
  { value: 'MAD', code: 'MAD', label: 'MAD – Moroccan Dirham', icon: <CurrencyBadge symbol="DH" /> },
  { value: 'EUR', code: 'EUR', label: 'EUR – Euro', icon: <CurrencyBadge symbol="€" /> },
  { value: 'USD', code: 'USD', label: 'USD – US Dollar', icon: <CurrencyBadge symbol="$" /> },
  { value: 'GBP', code: 'GBP', label: 'GBP – British Pound', icon: <CurrencyBadge symbol="£" /> },
];

function getStoredLang(): Language {
  try {
    const v = localStorage.getItem('bnloc_lang');
    if (v === 'fr' || v === 'en' || v === 'ar') return v;
  } catch {
    // ignore storage access issues
  }
  return 'fr';
}

function getStoredCurrency(): Currency {
  try {
    const v = localStorage.getItem('bnloc_currency');
    if (v === 'MAD' || v === 'EUR' || v === 'USD' || v === 'GBP') return v;
  } catch {
    // ignore storage access issues
  }
  return 'MAD';
}

function routeKindToPage(kind: PublicRouteKind): PublicPage {
  switch (kind) {
    case 'vehicle':
      return 'detail';
    case 'fleet':
    case 'how':
    case 'contact':
    case 'book':
    case 'car-rental-marrakech':
    case 'marrakech-airport-car-rental':
    case 'automatic-car-rental-marrakech':
      return kind;
    default:
      return 'home';
  }
}

function pageToBasePath(page: PublicPage, slug?: string | null): string {
  switch (page) {
    case 'fleet':
      return '/fleet';
    case 'detail':
      return slug ? `/cars/${encodeURIComponent(slug)}` : '/fleet';
    case 'book':
      return slug ? `/book/${encodeURIComponent(slug)}` : '/book';
    case 'how':
      return '/how-it-works';
    case 'contact':
      return '/contact';
    case 'car-rental-marrakech':
      return '/car-rental-marrakech';
    case 'marrakech-airport-car-rental':
      return '/marrakech-airport-car-rental';
    case 'automatic-car-rental-marrakech':
      return '/automatic-car-rental-marrakech';
    case 'home':
    default:
      return '/';
  }
}

export function PublicSite({ onOpenAdmin: _onOpenAdmin }: PublicSiteProps) {
  const initialParsed = useMemo(
    () => parseRoutePath(window.location.pathname, getStoredLang()),
    []
  );
  const [page, setPage] = useState<PublicPage>(() => routeKindToPage(initialParsed.kind));
  const [lang, setLang] = useState<Language>(() => initialParsed.lang);
  const [routeSlug, setRouteSlug] = useState<string | null>(() => initialParsed.slug || null);
  const [currency, setCurrency] = useState<Currency>(getStoredCurrency);

  const [settings, setSettings] = useState<WebsiteSettings | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [insuranceOptions, setInsuranceOptions] = useState<InsuranceOption[]>([]);
  const [, setAdditionalServices] = useState<AdditionalService[]>([]);
  const [loading, setLoading] = useState(true);

  // Search / Booking Dates
  const [pickupDate, setPickupDate] = useState(addDaysISO(todayISO(), 1));
  const [returnDate, setReturnDate] = useState(addDaysISO(todayISO(), 3));
  const [pickupLocation, setPickupLocation] = useState('');
  const [returnLocation, setReturnLocation] = useState('');
  const [heroPickupLocError, setHeroPickupLocError] = useState<string | null>(null);
  const [heroReturnLocError, setHeroReturnLocError] = useState<string | null>(null);
  const [pickupHotelName, setPickupHotelName] = useState('');
  const [returnHotelName, setReturnHotelName] = useState('');

  // Selected vehicle for Detail / Booking
  const [detailVehicle, setDetailVehicle] = useState<Vehicle | null>(null);
  const [detailTransmission, setDetailTransmission] = useState<TransmissionType | null>(null);
  const [bookingVehicleId, setBookingVehicleId] = useState<number | null>(null);
  const [bookingTransmission, setBookingTransmission] = useState<TransmissionType | null>(null);

  // Fleet filters
  const [filterCat, setFilterCat] = useState('all');
  const [filterTrans, setFilterTrans] = useState('all');
  const [filterFuel, setFilterFuel] = useState('all');
  const [sortBy, setSortBy] = useState<'default' | 'price_asc' | 'price_desc'>('default');
  const [searchText, setSearchText] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('q') || '';
    } catch {
      return '';
    }
  });
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [openFilterDropdown, setOpenFilterDropdown] = useState<'cat' | 'trans' | 'fuel' | 'sort' | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // FAQ state
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // Contact form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactWa, setContactWa] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSending, setContactSending] = useState(false);
  const [contactSent, setContactSent] = useState(false);

  const loadBootstrap = async (pDate = pickupDate, rDate = returnDate) => {
    try {
      const qs =
        pDate && rDate
          ? `?pickup_date=${encodeURIComponent(pDate)}&return_date=${encodeURIComponent(rDate)}`
          : '';
      const data = await apiFetch<{
        settings?: WebsiteSettings;
        vehicles?: Vehicle[];
        insurance_options?: InsuranceOption[];
        additional_services?: AdditionalService[];
      }>(`/api/public/bootstrap${qs}`);

      if (data?.settings && typeof data.settings === 'object') {
        setSettings(data.settings);
      }
      if (Array.isArray(data?.vehicles)) {
        setVehicles(data.vehicles);
      }
      if (Array.isArray(data?.insurance_options)) {
        setInsuranceOptions(data.insurance_options);
      }
      if (Array.isArray(data?.additional_services)) {
        setAdditionalServices(data.additional_services);
      }
    } catch (err) {
      console.error('Failed to load bootstrap data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBootstrap();
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadBootstrap(pickupDate, returnDate);
      }
    };
    const onFocus = () => {
      loadBootstrap(pickupDate, returnDate);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }, [pickupDate, returnDate]);

  const brandName = settings?.agency_name?.trim() || 'BN.LOC';

  useEffect(() => {
    try {
      localStorage.setItem('bnloc_lang', lang);
    } catch {
      // ignore storage access issues
    }
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem('bnloc_currency', currency);
    } catch {
      // ignore storage access issues
    }
  }, [currency]);

  // Sync deep-linked /cars/:slug or /book/:slug once vehicles finish loading
  useEffect(() => {
    if (!routeSlug || vehicles.length === 0) return;
    const matched = vehicles.find(
      (v) => v.slug.toLowerCase() === routeSlug.toLowerCase()
    );
    if (page === 'detail') {
      if (matched) {
        setDetailVehicle(matched);
      } else {
        setPage('fleet');
        setRouteSlug(null);
      }
    } else if (page === 'book' && matched) {
      setBookingVehicleId(matched.id);
    }
  }, [routeSlug, vehicles, page]);

  // Browser Back/Forward support
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseRoutePath(window.location.pathname, lang);
      if (parsed.explicitLangInUrl || parsed.lang !== lang) {
        setLang(parsed.lang);
      }
      setPage(routeKindToPage(parsed.kind));
      setRouteSlug(parsed.slug || null);
      if (parsed.kind === 'vehicle' && parsed.slug) {
        const matched = vehicles.find(
          (v) => v.slug.toLowerCase() === parsed.slug!.toLowerCase()
        );
        if (matched) setDetailVehicle(matched);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [lang, vehicles]);

  const rates: CurrencyRates = useMemo(
    () => ({
      EUR: settings?.rate_eur || 0.09,
      USD: settings?.rate_usd || 0.095,
      GBP: settings?.rate_gbp || 0.085,
    }),
    [settings]
  );

  const pushLocalizedUrl = useCallback(
    (basePath: string, targetLang: Language = lang) => {
      const nextUrl = buildLocalizedPath(basePath, targetLang);
      if (window.location.pathname !== nextUrl) {
        window.history.pushState({}, '', nextUrl);
      }
    },
    [lang]
  );

  const navigate = (nextPage: PublicPage, slugOverride?: string | null) => {
    setPage(nextPage);
    if (slugOverride !== undefined) {
      setRouteSlug(slugOverride);
    } else if (nextPage !== 'detail' && nextPage !== 'book') {
      setRouteSlug(null);
    }
    setMobileNavOpen(false);
    pushLocalizedUrl(pageToBasePath(nextPage, slugOverride ?? null), lang);
    if (
      nextPage === 'fleet' ||
      nextPage === 'home' ||
      nextPage === 'detail' ||
      nextPage === 'book' ||
      nextPage === 'car-rental-marrakech' ||
      nextPage === 'marrakech-airport-car-rental' ||
      nextPage === 'automatic-car-rental-marrakech'
    ) {
      loadBootstrap(pickupDate, returnDate);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigatePath = (rawPath: string) => {
    const parsed = parseRoutePath(rawPath, lang);
    const nextPage = routeKindToPage(parsed.kind);
    const nextLang = parsed.explicitLangInUrl ? parsed.lang : lang;
    if (nextLang !== lang) setLang(nextLang);
    if (parsed.kind === 'vehicle' && parsed.slug) {
      const matched = vehicles.find(
        (v) => v.slug.toLowerCase() === parsed.slug!.toLowerCase()
      );
      if (matched) setDetailVehicle(matched);
    }
    setPage(nextPage);
    setRouteSlug(parsed.slug || null);
    setMobileNavOpen(false);
    pushLocalizedUrl(parsed.basePath, nextLang);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLanguageChange = (nextLang: Language) => {
    setLang(nextLang);
    const currentSlug =
      page === 'detail'
        ? detailVehicle?.slug || routeSlug
        : page === 'book'
          ? vehicles.find((v) => v.id === bookingVehicleId)?.slug || routeSlug
          : null;
    pushLocalizedUrl(pageToBasePath(page, currentSlug), nextLang);
  };

  const handleHeroSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    let hasLocError = false;
    if (!pickupLocation.trim()) {
      setHeroPickupLocError(copy.hero.errPickupLocation);
      hasLocError = true;
    }
    if (!returnLocation.trim()) {
      setHeroReturnLocError(copy.hero.errReturnLocation);
      hasLocError = true;
    }
    if (hasLocError) return;
    await loadBootstrap(pickupDate, returnDate);
    navigate('fleet');
  };

  const handleOpenDetail = (v: Vehicle, transmission?: TransmissionType) => {
    setDetailVehicle(v);
    setDetailTransmission(transmission || null);
    navigate('detail', v.slug);
  };

  const handleStartBooking = (
    v?: Vehicle,
    customPickup?: string,
    customReturn?: string,
    transmission?: TransmissionType
  ) => {
    if (customPickup) setPickupDate(customPickup);
    if (customReturn) setReturnDate(customReturn);
    const safeVehicles = Array.isArray(vehicles) ? vehicles : [];
    const fallbackAvail = safeVehicles.find(
      (item) => item.status !== 'maintenance' && item.is_available_for_dates !== false
    );
    const targetVeh = v || fallbackAvail || safeVehicles[0] || null;
    setBookingVehicleId(targetVeh?.id || null);
    setBookingTransmission(transmission || null);
    navigate('book', targetVeh?.slug || null);
  };

  const activeDetailVehicle = useMemo(() => {
    if (detailVehicle) {
      return vehicles.find((v) => v.id === detailVehicle.id) || detailVehicle;
    }
    if (page === 'detail' && routeSlug) {
      return (
        vehicles.find((v) => v.slug.toLowerCase() === routeSlug.toLowerCase()) || null
      );
    }
    return null;
  }, [vehicles, detailVehicle, page, routeSlug]);

  const activeSeoRoute: ParsedRoute = useMemo(() => {
    const slug =
      page === 'detail'
        ? activeDetailVehicle?.slug || routeSlug || undefined
        : page === 'book'
          ? vehicles.find((v) => v.id === bookingVehicleId)?.slug || routeSlug || undefined
          : undefined;
    return parseRoutePath(
      buildLocalizedPath(pageToBasePath(page, slug), lang),
      lang
    );
  }, [page, lang, activeDetailVehicle?.slug, routeSlug, vehicles, bookingVehicleId]);

  const activeBreadcrumbs = useMemo(() => {
    return buildSeoMetadata({
      origin: window.location.origin,
      route: activeSeoRoute,
      settings,
      vehicles,
      vehicle: activeDetailVehicle,
    }).breadcrumbs;
  }, [activeSeoRoute, settings, vehicles, activeDetailVehicle]);

  const featuredVehicles = useMemo(() => {
    const safeVehicles = Array.isArray(vehicles) ? [...vehicles] : [];
    safeVehicles.sort((a, b) => {
      const orderDiff = (a.display_order ?? 999999) - (b.display_order ?? 999999);
      return orderDiff !== 0 ? orderDiff : a.id - b.id;
    });
    return safeVehicles.slice(0, 8);
  }, [vehicles]);

  const categories = useMemo(() => {
    const safeVehicles = Array.isArray(vehicles) ? vehicles : [];
    return Array.from(new Set(safeVehicles.map((v) => v.category)));
  }, [vehicles]);

  const filteredVehicles = useMemo(() => {
    let list = Array.isArray(vehicles) ? [...vehicles] : [];
    if (filterCat !== 'all') {
      list = list.filter((v) => v.category === filterCat);
    }
    if (filterTrans !== 'all') {
      list = list.filter((v) => {
        if (v.transmissions && v.transmissions.length > 0) {
          return v.transmissions.some(
            (t) =>
              t.enabled &&
              t.status !== 'maintenance' &&
              t.is_available_for_dates !== false &&
              t.transmission === filterTrans
          );
        }
        return v.transmission === filterTrans;
      });
    }
    if (filterFuel !== 'all') {
      list = list.filter((v) => v.fuel_type === filterFuel);
    }
    if (searchText.trim()) {
      const q = searchText.trim().toLowerCase();
      list = list.filter(
        (v) =>
          v.name.toLowerCase().includes(q) ||
          v.brand.toLowerCase().includes(q) ||
          v.model.toLowerCase().includes(q) ||
          v.category.toLowerCase().includes(q)
      );
    }
    list.sort((a, b) => {
      if (sortBy === 'price_asc') return a.daily_price - b.daily_price;
      if (sortBy === 'price_desc') return b.daily_price - a.daily_price;
      const orderDiff = (a.display_order ?? 999999) - (b.display_order ?? 999999);
      return orderDiff !== 0 ? orderDiff : a.id - b.id;
    });
    return list;
  }, [vehicles, filterCat, filterTrans, filterFuel, searchText, sortBy]);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactSending(true);
    try {
      await apiFetch('/api/public/contact', {
        method: 'POST',
        body: JSON.stringify({
          full_name: contactName,
          email: contactEmail,
          whatsapp: contactWa,
          message: contactMessage,
        }),
      });
      setContactSent(true);
      setContactName('');
      setContactEmail('');
      setContactWa('');
      setContactMessage('');
    } finally {
      setContactSending(false);
    }
  };

  const copy = PUBLIC_COPY[lang];

  const waClean = (settings?.whatsapp || '+212 777882400').replace(/[^\d]/g, '');
  const waGreeting =
    lang === 'en'
      ? 'Hello BN.LOC, I would like more information about renting a car in Morocco.'
      : lang === 'ar'
        ? 'مرحباً BN.LOC، أرغب في الحصول على معلومات حول كراء سيارة في المغرب.'
        : 'Bonjour BN.LOC, je souhaite obtenir des informations sur la location de voiture au Maroc.';
  const waDirectUrl = `https://wa.me/${waClean}?text=${encodeURIComponent(waGreeting)}`;
  const logoSrc =
    settings?.logo_url || '/assets/aistudio/bn_loc_logo_black_text_dots_a6826463.png';

  const navLinks: Array<{ id: PublicPage; label: string }> = [
    { id: 'home', label: copy.nav.home },
    { id: 'fleet', label: copy.nav.fleet },
    { id: 'how', label: copy.nav.how },
    { id: 'contact', label: copy.nav.contact },
  ];

  const whyCards = copy.home.whyCards.map((card, idx) => ({
    ...card,
    icon: WHY_CARD_STYLES[idx]?.icon || Plane,
  }));

  return (
    <div className="min-h-screen bg-[#FAF6EE] text-[#0A0A0A] flex flex-col overflow-x-clip">
      <SeoHeadManager
        route={activeSeoRoute}
        settings={settings}
        vehicles={vehicles}
        vehicle={activeDetailVehicle}
      />
      {/* ==================== TOP NAVBAR (Luxury Black & Emerald) ==================== */}
      <header
        data-testid="site-navbar"
        className="sticky top-0 z-40 bg-[#0A0A0A]/95 backdrop-blur-md text-white border-b border-white/10 shadow-[0_4px_24px_rgba(0,0,0,0.28)]"
      >
        <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 min-h-[56px] sm:min-h-[64px] py-1.5 flex items-center justify-between gap-1.5 sm:gap-3">
          {/* Logo */}
          <GoldGalaxyLogo
            logoSrc={logoSrc}
            alt={`${brandName} Marrakech Car Rental`}
            href={buildLocalizedPath('/', lang)}
            ariaLabel={copy.nav.home}
            onClick={(e) => {
              e.preventDefault();
              navigate('home');
            }}
          />

          {/* Desktop Center Nav */}
          <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-1.5">
            {navLinks.map((link) => {
              const active =
                page === link.id || (link.id === 'fleet' && page === 'detail');
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => navigate(link.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative px-3.5 py-2 rounded-xl text-sm tracking-wide transition-all duration-200 cursor-pointer whitespace-nowrap border ${
                    active
                      ? 'bg-[#D9B44A]/15 text-[#D9B44A] font-semibold border-[#D9B44A]/45'
                      : 'text-slate-200 border-transparent hover:text-[#D9B44A] hover:bg-white/5 font-medium'
                  }`}
                >
                  {link.label}
                </button>
              );
            })}
          </nav>

          {/* Right Controls: Language + Currency + Emerald CTA + WhatsApp + Responsive Menu */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* Language Dropdown */}
            <NavDropdown
              id="nav-language-switcher"
              testId="language-switcher"
              ariaLabel={copy.nav.languageLabel}
              value={lang}
              options={LANGUAGE_OPTIONS}
              onChange={handleLanguageChange}
              triggerIcon={<Globe className="w-3 h-3 sm:w-3.5 sm:h-3.5" />}
              panelMinWidthClass="min-w-[190px]"
            />

            {/* Currency Dropdown */}
            <NavDropdown
              id="nav-currency-switcher"
              testId="currency-switcher"
              ariaLabel={copy.nav.currencyLabel}
              value={currency}
              options={CURRENCY_OPTIONS}
              onChange={setCurrency}
              triggerIcon={<BadgeDollarSign className="w-3 h-3 sm:w-3.5 sm:h-3.5" />}
              hideTriggerIconOnMobile
              panelMinWidthClass="min-w-[225px]"
            />

            {/* Emerald Primary CTA */}
            <button
              type="button"
              onClick={() => handleStartBooking()}
              className="hidden sm:inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-xs md:text-sm font-bold tracking-wide shadow-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <CalendarCheck className="w-4 h-4 text-white shrink-0" />
              <span>{copy.nav.bookCar}</span>
            </button>

            {/* WhatsApp Contact Button */}
            <a
              href={waDirectUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="WhatsApp BN.LOC"
              title="WhatsApp"
              data-testid="navbar-whatsapp-link"
              className="inline-flex w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#25D366]/15 hover:bg-[#25D366]/25 border border-[#25D366]/45 text-[#25D366] items-center justify-center transition-all duration-200 hover:scale-105 shrink-0"
            >
              <WhatsAppOfficialLogo className="w-4 h-4 sm:w-5 sm:h-5" />
            </a>

            {/* Responsive Tablet/Mobile Menu Toggle */}
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-expanded={mobileNavOpen}
              aria-label={mobileNavOpen ? copy.booking.close : 'Menu'}
              data-testid="navbar-mobile-toggle"
              className="lg:hidden inline-flex w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Responsive Tablet/Mobile Header Drawer */}
        {mobileNavOpen && (
          <nav
            aria-label="Tablet and mobile navigation"
            className="lg:hidden border-t border-white/10 bg-[#0A0A0A] px-4 py-3 space-y-1.5 max-h-[calc(100dvh-56px)] overflow-y-auto"
          >
            {navLinks.map((link) => {
              const active =
                page === link.id || (link.id === 'fleet' && page === 'detail');
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => navigate(link.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full text-start px-3.5 py-2.5 rounded-xl text-sm transition-colors cursor-pointer border ${
                    active
                      ? 'bg-[#D9B44A]/15 text-[#D9B44A] font-semibold border-[#D9B44A]/45'
                      : 'text-slate-200 border-transparent hover:text-[#D9B44A] hover:bg-white/5 font-medium'
                  }`}
                >
                  {link.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                handleStartBooking();
              }}
              className="sm:hidden w-full mt-2 min-h-[42px] px-4 py-2.5 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <CalendarCheck className="w-4 h-4 text-white" />
              <span>{copy.nav.bookCar}</span>
            </button>
          </nav>
        )}
      </header>

      {/* ==================== PAGE CONTENT ==================== */}
      <main className="flex-1 pb-20 md:pb-0">
        {/* ---------- VIEW 1: ACCUEIL (HOME) ---------- */}
        {page === 'home' && (
          <>
            {/* Centered Luxury Black Hero */}
            <section
              className="relative z-20 bg-[#0A0A0A] text-white overflow-visible min-h-[100svh] md:min-h-0 flex flex-col justify-center"
            >
              <div
                data-testid="hero-bg-layer"
                className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
              >
                <picture className="block w-full h-full">
                  <source
                    media="(max-width: 767px)"
                    srcSet="/assets/aistudio/hero_airport_mobile_v2.webp"
                  />
                  <img
                    src="/assets/aistudio/hero_airport_desktop_v2.webp"
                    srcSet="/assets/aistudio/hero_airport_desktop_v2.webp 1920w, /assets/aistudio/hero_airport_4k_v2.webp 3840w"
                    sizes="100vw"
                    alt="Luxury car rental at Marrakech airport – BN.LOC"
                    fetchPriority="high"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-[35%_center] md:object-[center_60%]"
                  />
                </picture>
              </div>

              <div className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-12 sm:pt-12 sm:pb-16 lg:pt-14 lg:pb-20 text-center">
                {/* Gold Eyebrow */}
                <div className="relative z-20 inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#0A0A0A]/60 border border-[#D9B44A]/45 text-[#D9B44A] text-[11px] sm:text-xs font-bold tracking-wider uppercase mb-4 sm:mb-5 backdrop-blur-[2px]">
                  <span>★</span>
                  <span>{copy.hero.eyebrow}</span>
                </div>

                {/* Main Headline */}
                <h1 className="relative z-20 text-[28px] sm:text-5xl lg:text-[54px] font-extrabold tracking-tight leading-[1.14] max-w-3xl mx-auto [text-shadow:0_2px_18px_rgba(0,0,0,0.9)]">
                  {copy.hero.titlePrefix}{' '}
                  <span dir="ltr" className="inline-block text-[#D9B44A]">
                    {brandName}
                  </span>
                </h1>

                <p className="relative z-20 mt-4 text-sm sm:text-base lg:text-lg text-white max-w-2xl mx-auto [text-shadow:0_2px_14px_rgba(0,0,0,0.95),0_1px_4px_rgba(0,0,0,0.9)]">
                  {copy.hero.subtitle}
                </p>

                {/* Floating Black & Gold Search Card */}
                <form
                  onSubmit={handleHeroSearch}
                  data-testid="hero-search-form"
                  className="hero-search-dark relative z-30 mt-6 sm:mt-8 bg-[#0A0A0A] text-white border border-white/[0.08] rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.65)] p-4 sm:p-5 max-w-5xl mx-auto text-start"
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 items-start">
                    <DynamicBookingCalendar
                      layout="hero"
                      pickupDate={pickupDate}
                      returnDate={returnDate}
                      lang={lang}
                      pickupLabel={copy.hero.pickupDate}
                      returnLabel={copy.hero.returnDate}
                      pickupInputId="hero-pickup"
                      returnInputId="hero-return"
                      pickupTestId="hero-pickup-date-trigger"
                      returnTestId="hero-return-date-trigger"
                      onChangeDates={(p, r) => {
                        setPickupDate(p);
                        setReturnDate(r);
                      }}
                    />
                    <div>
                      <LocationDropdown
                        id="hero-loc-pickup"
                        testId="hero-loc-pickup"
                        label={copy.hero.pickupLocation}
                        selectedId={matchLocationIdOrEmpty(pickupLocation)}
                        placeholder={copy.hero.pickupLocationPlaceholder}
                        error={heroPickupLocError}
                        variant="hero"
                        showPrices={false}
                        onSelect={(loc) => {
                          setPickupLocation(loc.name);
                          setHeroPickupLocError(null);
                        }}
                      />
                      {/h[oô]tel|riad/i.test(pickupLocation) && (
                        <div className="mt-2.5">
                          <HotelSearchField
                            id="hero-pickup-hotel"
                            testId="hero-pickup-hotel"
                            label={copy.hero.pickupHotelLabel}
                            placeholder={copy.hero.hotelNamePlaceholder}
                            value={pickupHotelName}
                            onChange={setPickupHotelName}
                            variant="hero"
                            required={false}
                          />
                        </div>
                      )}
                    </div>
                    <div>
                      <LocationDropdown
                        id="hero-loc-return"
                        testId="hero-loc-return"
                        label={copy.hero.returnLocation}
                        selectedId={matchLocationIdOrEmpty(returnLocation)}
                        placeholder={copy.hero.returnLocationPlaceholder}
                        error={heroReturnLocError}
                        variant="hero"
                        showPrices={false}
                        onSelect={(loc) => {
                          setReturnLocation(loc.name);
                          setHeroReturnLocError(null);
                        }}
                      />
                      {/h[oô]tel|riad/i.test(returnLocation) && (
                        <div className="mt-2.5">
                          <HotelSearchField
                            id="hero-return-hotel"
                            testId="hero-return-hotel"
                            label={copy.hero.returnHotelLabel}
                            placeholder={copy.hero.hotelNamePlaceholder}
                            value={returnHotelName}
                            onChange={setReturnHotelName}
                            variant="hero"
                            required={false}
                          />
                        </div>
                      )}
                    </div>
                    <button
                      type="submit"
                      className="w-full min-h-[44px] px-4 py-2.5 md:col-span-2 lg:col-span-1 lg:mt-[22px] rounded-xl bg-[#D9B44A] hover:bg-[#E5C567] text-[#0A0A0A] text-sm font-extrabold transition-colors cursor-pointer shadow-sm whitespace-nowrap"
                    >
                      {copy.hero.checkAvailability}
                    </button>
                  </div>
                </form>

                {/* 3 Subtle Trust Indicators */}
                <div
                  data-testid="hero-trust-badges"
                  className="relative z-20 mt-6 flex flex-wrap items-center justify-center gap-6 text-xs sm:text-sm text-slate-100"
                >
                  {copy.hero.trustItems.map((item) => (
                    <span
                      key={item}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#0A0A0A]/55 border border-white/15 backdrop-blur-[2px]"
                    >
                      <Check className="w-3.5 h-3.5 text-[#D9B44A]" />
                      <span>{item}</span>
                    </span>
                  ))}
                </div>
              </div>
            </section>

            {/* Featured Fleet Section */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
              <div className="text-center max-w-2xl mx-auto mb-10">
                <GoldDivider />
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0A0A0A] tracking-tight">
                  {copy.home.fleetTitle}
                </h2>
                <p className="text-sm sm:text-base text-slate-600 mt-2">
                  {copy.home.fleetSubtitle}
                </p>
              </div>

              {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-80 rounded-2xl bg-white border border-slate-200 animate-pulse" />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {featuredVehicles.map((v) => (
                    <VehicleCard
                      key={v.id}
                      vehicle={v}
                      lang={lang}
                      currency={currency}
                      rates={rates}
                      onViewDetails={handleOpenDetail}
                      onReserve={(veh, trans) => handleStartBooking(veh, undefined, undefined, trans)}
                    />
                  ))}
                </div>
              )}

              <div className="text-center mt-10">
                <button
                  type="button"
                  onClick={() => navigate('fleet')}
                  className="min-h-[46px] inline-flex items-center gap-2 px-7 py-2.5 rounded-xl border-2 border-[#046C4E] text-[#046C4E] hover:bg-[#046C4E] hover:border-[#046C4E] hover:text-white text-sm font-bold transition-colors cursor-pointer"
                >
                  <span>{copy.home.viewAll}</span>
                  <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                </button>
              </div>
            </section>

            {/* Why Choose BN.LOC (6 cards in 3x2 grid) */}
            <section className="bg-white border-y border-slate-200/70 py-14 sm:py-16">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="text-center max-w-2xl mx-auto mb-10">
                  <GoldDivider />
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0A0A0A] tracking-tight">
                    {renderBrandGold(copy.home.whyTitle, brandName, 'text-[#B9932C]')}
                  </h2>
                  <p className="text-sm sm:text-base text-slate-600 mt-2">
                    {copy.home.whySubtitle}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {whyCards.map((c) => {
                    const Icon = c.icon;
                    return (
                      <div
                        key={c.title}
                        className="group/card bg-[#FAF6EE]/60 rounded-2xl border border-slate-200/80 hover:border-[#D9B44A]/50 p-6 space-y-3 transition-all duration-200"
                      >
                        <div className="w-12 h-12 rounded-2xl flex items-center justify-center bg-[#0A0A0A] text-[#D9B44A] group-hover/card:scale-105 transition-all duration-300 shadow-xs">
                          <Icon className="w-7 h-7 stroke-[1.75]" />
                        </div>
                        <h3 className="font-bold text-base text-[#0A0A0A]">{c.title}</h3>
                        <p className="text-sm text-slate-600 leading-relaxed">{c.desc}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* How It Works (Dark Banner with 3 Gold Numbered Circles) */}
            <section className="bg-[#0A0A0A] text-white py-14 sm:py-16">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
                <GoldDivider />
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                  {copy.home.howTitle}
                </h2>
                <p className="text-sm sm:text-base text-slate-300 mt-2 max-w-xl mx-auto">
                  {copy.home.howSubtitle}
                </p>

                <div className="relative grid grid-cols-1 md:grid-cols-3 gap-8 mt-12">
                  <div
                    className="hidden md:block absolute top-7 left-[18%] right-[18%] border-t-2 border-dashed border-[#D9B44A]/35"
                    aria-hidden="true"
                  />
                  {copy.home.howSteps.map((step) => (
                    <div key={step.num} className="relative flex flex-col items-center space-y-3.5">
                      <div className="w-14 h-14 rounded-full bg-[#D9B44A] text-[#0A0A0A] font-extrabold text-xl flex items-center justify-center shadow-[0_6px_20px_rgba(217,180,74,0.28)] relative z-10">
                        {step.num}
                      </div>
                      <h3 className="font-bold text-lg text-white">{step.title}</h3>
                      <p className="text-sm text-slate-300 max-w-xs leading-relaxed">
                        {step.desc}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="mt-10">
                  <button
                    type="button"
                    onClick={() => handleStartBooking()}
                    className="min-h-[48px] inline-flex items-center gap-2 px-7 py-3 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-sm font-bold transition-colors cursor-pointer shadow-sm"
                  >
                    <span>{copy.home.startBooking}</span>
                    <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                  </button>
                </div>
              </div>
            </section>

            {/* Frequently Asked Questions */}
            <section className="bg-[#FAF6EE] py-14 sm:py-16">
              <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="text-center mb-10">
                  <GoldDivider />
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0A0A0A] tracking-tight">
                    {copy.home.faqTitle}
                  </h2>
                  <p className="text-sm text-slate-600 mt-2">
                    {renderBrandGold(copy.home.faqSubtitle, brandName, 'text-[#B9932C] font-bold')}
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden shadow-xs">
                  {copy.home.faqs.map((item, idx) => {
                    const isOpen = openFaq === idx;
                    return (
                      <div key={idx}>
                        <button
                          type="button"
                          onClick={() => setOpenFaq(isOpen ? null : idx)}
                          className="w-full px-5 sm:px-6 py-4 text-start flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors cursor-pointer min-h-[54px]"
                        >
                          <span className="font-semibold text-sm sm:text-base text-[#0A0A0A]">
                            {renderBrandGold(item.q, brandName, 'text-[#B9932C] font-bold')}
                          </span>
                          <ChevronDown
                            className={`w-5 h-5 text-slate-400 shrink-0 transition-transform ${
                              isOpen ? 'rotate-180 text-[#046C4E]' : ''
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <div className="px-5 sm:px-6 pb-4 text-sm text-slate-600 leading-relaxed">
                            {renderBrandGold(item.a, brandName, 'text-[#B9932C] font-bold')}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Pre-Footer CTA Banner */}
            <section className="bg-[#FAF6EE] pb-14 pt-2">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="bg-[#0A0A0A] text-white rounded-3xl px-6 py-10 sm:py-12 text-center space-y-5 shadow-[0_16px_42px_rgba(0,0,0,0.2)]">
                  <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                    {copy.home.ctaTitlePrefix}{' '}
                    <span dir="ltr" className="inline-block text-[#D9B44A]">
                      {brandName}
                    </span>
                  </h2>
                  <p className="text-sm sm:text-base text-slate-300 max-w-xl mx-auto">
                    {copy.home.ctaSubtitle}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => handleStartBooking()}
                      className="min-h-[46px] inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-sm font-bold cursor-pointer transition-colors"
                    >
                      <span>{copy.home.ctaBook}</span>
                      <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('fleet')}
                      className="min-h-[46px] inline-flex items-center gap-2 px-6 py-2.5 rounded-xl border border-white/25 hover:bg-white/10 text-white text-sm font-semibold cursor-pointer transition-colors"
                    >
                      {copy.home.ctaFleet}
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {/* ---------- VIEW 2: NOTRE FLOTTE (CATALOG) ---------- */}
        {page === 'fleet' && (
          <>
            <section className="bg-[#0A0A0A] text-white py-10 sm:py-12 px-4">
              <div className="max-w-7xl mx-auto">
                <div className="mb-4">
                  <BreadcrumbNav
                    items={activeBreadcrumbs}
                    onNavigatePath={navigatePath}
                    variant="dark"
                  />
                </div>
                <div className="text-center">
                  <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
                    {copy.fleet.title}
                  </h1>
                  <p className="text-sm sm:text-base text-slate-300 mt-2 max-w-xl mx-auto">
                    {copy.fleet.subtitle}
                  </p>
                </div>
              </div>
            </section>

            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
              {/* Mobile Filter Toggle */}
              <div className="md:hidden flex items-center justify-between gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder={copy.fleet.searchPlaceholder}
                    className="w-full min-h-[44px] ps-9 pe-3 py-2 text-sm bg-white text-[#0A0A0A] placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen((v) => !v)}
                  className="min-h-[44px] px-4 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#0A0A0A] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <SlidersHorizontal className="w-4 h-4 text-[#046C4E]" />
                  <span>{copy.fleet.filtersBtn}</span>
                </button>
              </div>

              {/* Filter Card */}
              <div
                className={`${
                  mobileFiltersOpen ? 'block' : 'hidden'
                } md:block relative z-20 bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs space-y-4`}
              >
                {/* Row 1: Category, Transmission, Fuel, Sort */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <FilterDropdown
                    id="fleet-filter-category"
                    testId="fleet-filter-category"
                    label={copy.fleet.category}
                    value={filterCat}
                    onChange={setFilterCat}
                    open={openFilterDropdown === 'cat'}
                    onOpenChange={(next) => setOpenFilterDropdown(next ? 'cat' : null)}
                    options={[
                      { value: 'all', label: copy.fleet.allCategories, icon: LayoutGrid },
                      ...categories.map((c) => ({
                        value: c,
                        label: translateCategory(c, lang),
                        icon: Car,
                      })),
                    ]}
                  />
                  <FilterDropdown
                    id="fleet-filter-transmission"
                    testId="fleet-filter-transmission"
                    label={copy.fleet.transmission}
                    value={filterTrans}
                    onChange={setFilterTrans}
                    open={openFilterDropdown === 'trans'}
                    onOpenChange={(next) => setOpenFilterDropdown(next ? 'trans' : null)}
                    options={[
                      { value: 'all', label: copy.fleet.allTransmissions, icon: Cog },
                      {
                        value: 'Automatique',
                        label: translateTransmission('Automatique', lang),
                        icon: Cog,
                      },
                      {
                        value: 'Manuelle',
                        label: translateTransmission('Manuelle', lang),
                        icon: Cog,
                      },
                    ]}
                  />
                  <FilterDropdown
                    id="fleet-filter-fuel"
                    testId="fleet-filter-fuel"
                    label={copy.fleet.fuel}
                    value={filterFuel}
                    onChange={setFilterFuel}
                    open={openFilterDropdown === 'fuel'}
                    onOpenChange={(next) => setOpenFilterDropdown(next ? 'fuel' : null)}
                    options={[
                      { value: 'all', label: copy.fleet.allFuels, icon: LayoutGrid },
                      { value: 'Essence', label: translateFuel('Essence', lang), icon: Fuel },
                      { value: 'Diesel', label: translateFuel('Diesel', lang), icon: Droplet },
                      { value: 'Hybride', label: translateFuel('Hybride', lang), icon: Leaf },
                      { value: 'Électrique', label: translateFuel('Électrique', lang), icon: Zap },
                    ]}
                  />
                  <FilterDropdown<'default' | 'price_asc' | 'price_desc'>
                    id="fleet-filter-sort"
                    testId="fleet-filter-sort"
                    label={copy.fleet.sortBy}
                    value={sortBy}
                    onChange={setSortBy}
                    open={openFilterDropdown === 'sort'}
                    onOpenChange={(next) => setOpenFilterDropdown(next ? 'sort' : null)}
                    options={[
                      { value: 'default', label: copy.fleet.orderDefault, icon: ArrowUpDown },
                      { value: 'price_asc', label: copy.fleet.priceAsc, icon: ArrowUpDown },
                      { value: 'price_desc', label: copy.fleet.priceDesc, icon: ArrowUpDown },
                    ]}
                  />
                </div>

                {/* Row 2: Search + Pickup Date + Return Date + Apply + Clear */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end pt-3 border-t border-slate-100">
                  <div className="hidden md:block lg:col-span-4">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                      {copy.fleet.searchLabel}
                    </label>
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                        placeholder={copy.fleet.searchInputPlaceholder}
                        className="w-full min-h-[42px] ps-9 pe-3 py-2 text-sm bg-white text-[#0A0A0A] placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
                      />
                    </div>
                  </div>
                  <div className="lg:col-span-2">
                    <DatePicker
                      id="fleet-pickup-date"
                      testId="fleet-pickup-date-trigger"
                      label={copy.fleet.pickupDate}
                      value={pickupDate}
                      lang={lang}
                      minDate={todayISO()}
                      rangeStart={pickupDate}
                      rangeEnd={returnDate}
                      variant="fleet"
                      align="start"
                      onChange={(iso) => {
                        const nextRet = !returnDate || iso > returnDate ? addDaysISO(iso, 1) : returnDate;
                        setPickupDate(iso);
                        if (nextRet !== returnDate) {
                          setReturnDate(nextRet);
                        }
                        if (nextRet) {
                          loadBootstrap(iso, nextRet);
                        }
                      }}
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <DatePicker
                      id="fleet-return-date"
                      testId="fleet-return-date-trigger"
                      label={copy.fleet.returnDate}
                      value={returnDate}
                      lang={lang}
                      minDate={pickupDate && pickupDate > todayISO() ? pickupDate : todayISO()}
                      rangeStart={pickupDate}
                      rangeEnd={returnDate}
                      variant="fleet"
                      align="responsive-return"
                      onChange={(iso) => {
                        setReturnDate(iso);
                        if (pickupDate && iso >= pickupDate) {
                          loadBootstrap(pickupDate, iso);
                        }
                      }}
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <button
                      type="button"
                      onClick={() => {
                        loadBootstrap(pickupDate, returnDate);
                        setMobileFiltersOpen(false);
                      }}
                      className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-xs font-bold cursor-pointer whitespace-nowrap transition-colors"
                    >
                      {copy.fleet.applyDates}
                    </button>
                  </div>
                  <div className="lg:col-span-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFilterCat('all');
                        setFilterTrans('all');
                        setFilterFuel('all');
                        setSearchText('');
                        setSortBy('default');
                      }}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <X className="w-3.5 h-3.5 text-slate-500" />
                      {copy.fleet.clearFilters}
                    </button>
                  </div>
                </div>
              </div>

              {/* Count */}
              <div className="text-sm font-semibold text-slate-600">
                {copy.fleet.foundCount(filteredVehicles.length)}
              </div>

              {/* 3-Column Vehicle Grid */}
              {filteredVehicles.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500">
                  {copy.fleet.emptyState}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredVehicles.map((v) => (
                    <VehicleCard
                      key={v.id}
                      vehicle={v}
                      lang={lang}
                      currency={currency}
                      rates={rates}
                      onViewDetails={handleOpenDetail}
                      onReserve={(veh, trans) => handleStartBooking(veh, undefined, undefined, trans)}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {/* ---------- VIEW 3: VEHICLE DETAIL ---------- */}
        {page === 'detail' && activeDetailVehicle && settings && (
          <Suspense
            fallback={
              <div className="max-w-7xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
                ...
              </div>
            }
          >
            <VehicleDetailView
              vehicle={activeDetailVehicle}
              initialTransmission={detailTransmission}
              lang={lang}
              currency={currency}
              rates={rates}
              settings={settings}
              pickupDate={pickupDate}
              returnDate={returnDate}
              onChangeDates={(p, r) => {
                setPickupDate(p);
                setReturnDate(r);
              }}
              onBack={() => navigate('fleet')}
              breadcrumbs={activeBreadcrumbs}
              onNavigatePath={navigatePath}
              onBookNow={(veh, p, r, trans) => handleStartBooking(veh, p, r, trans)}
            />
          </Suspense>
        )}

        {/* ---------- VIEW 4: RÉSERVER (BOOKING PAGE) ---------- */}
        {page === 'book' && settings && (
          <Suspense
            fallback={
              <div className="max-w-7xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
                ...
              </div>
            }
          >
            <BookingPageView
              vehicles={vehicles}
              initialVehicleId={bookingVehicleId}
              initialTransmission={bookingTransmission}
              insuranceOptions={insuranceOptions}
              settings={settings}
              lang={lang}
              currency={currency}
              rates={rates}
              initialPickupDate={pickupDate}
              initialReturnDate={returnDate}
              initialLocation={pickupLocation}
              initialReturnLocation={returnLocation}
              initialHotelAddress={pickupHotelName}
              initialReturnHotelAddress={returnHotelName}
              onBackToFleet={() => navigate('fleet')}
              onBookingCreated={() => loadBootstrap(pickupDate, returnDate)}
            />
          </Suspense>
        )}

        {/* ---------- SEO LANDING PAGES (MARRAKECH / AIRPORT / AUTOMATIC) ---------- */}
        {(page === 'car-rental-marrakech' ||
          page === 'marrakech-airport-car-rental' ||
          page === 'automatic-car-rental-marrakech') && (
          <Suspense
            fallback={
              <div className="max-w-7xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
                ...
              </div>
            }
          >
            <SeoLandingPage
              kind={page}
              lang={lang}
              currency={currency}
              rates={rates}
              vehicles={vehicles}
              settings={settings}
              breadcrumbs={activeBreadcrumbs}
              onNavigatePath={navigatePath}
              onViewDetails={handleOpenDetail}
              onReserve={(veh, trans) => handleStartBooking(veh, undefined, undefined, trans)}
            />
          </Suspense>
        )}

        {/* ---------- VIEW 5: COMMENT ÇA MARCHE ---------- */}
        {page === 'how' && (
          <>
            <section className="bg-[#0A0A0A] text-white py-12 sm:py-16 px-4 text-center">
              <div className="max-w-5xl mx-auto">
                <div className="mb-4 text-start">
                  <BreadcrumbNav
                    items={activeBreadcrumbs}
                    onNavigatePath={navigatePath}
                    variant="dark"
                  />
                </div>
                <GoldDivider />
                <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
                  {renderBrandGold(copy.howPage.title, brandName, 'text-[#D9B44A]')}
                </h1>
                <p className="text-sm sm:text-base text-slate-300 mt-2 max-w-xl mx-auto">
                  {copy.howPage.subtitle}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mt-12">
                  {copy.howPage.topSteps.map((s) => (
                    <div key={s.n} className="bg-white/5 border border-white/10 rounded-2xl p-6 space-y-3">
                      <div className="w-12 h-12 rounded-full bg-[#D9B44A] text-[#0A0A0A] font-extrabold text-lg flex items-center justify-center mx-auto">
                        {s.n}
                      </div>
                      <h2 className="font-bold text-base text-white">{s.t}</h2>
                      <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{s.d}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* 4 Process Cards */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-12">
              <div>
                <div className="text-center mb-8">
                  <GoldDivider />
                  <h2 className="text-2xl font-extrabold text-[#0A0A0A]">
                    {copy.howPage.processTitle}
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {copy.howPage.processCards.map((card, i) => (
                    <div
                      key={card.title}
                      className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-2.5"
                    >
                      <span className="inline-flex w-8 h-8 rounded-lg bg-[#0A0A0A] text-[#D9B44A] font-extrabold text-sm items-center justify-center shadow-xs">
                        0{i + 1}
                      </span>
                      <h3 className="font-bold text-[#0A0A0A] text-base">{card.title}</h3>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{card.desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Included (4 cards) */}
              <div>
                <div className="text-center mb-8">
                  <GoldDivider />
                  <h2 className="text-2xl font-extrabold text-[#0A0A0A]">
                    {copy.howPage.includedTitle}
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {copy.howPage.includedCards.map((inc, idx) => {
                    const Icon = INCLUDED_ICONS[idx] || ShieldCheck;
                    return (
                      <div
                        key={inc.title}
                        className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3"
                      >
                        <div className="w-10 h-10 rounded-xl bg-[#0A0A0A] text-[#D9B44A] flex items-center justify-center shadow-xs">
                          <Icon className="w-5 h-5" />
                        </div>
                        <h3 className="font-bold text-[#0A0A0A] text-base">{inc.title}</h3>
                        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{inc.desc}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* CTA Banner */}
              <div className="bg-[#0A0A0A] text-white rounded-3xl p-8 sm:p-10 text-center space-y-4">
                <h2 className="text-2xl font-extrabold">{copy.howPage.readyTitle}</h2>
                <div className="flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('fleet')}
                    className="min-h-[46px] px-6 py-2.5 rounded-xl border border-white/25 hover:bg-white/10 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <span>{copy.howPage.ourFleet}</span>
                    <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStartBooking()}
                    className="min-h-[46px] px-6 py-2.5 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <span>{copy.howPage.startBooking}</span>
                    <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                  </button>
                </div>
              </div>
            </section>
          </>
        )}

        {/* ---------- VIEW 6: CONTACT ---------- */}
        {page === 'contact' && (
          <>
            <section className="bg-[#0A0A0A] text-white py-10 sm:py-12 px-4">
              <div className="max-w-6xl mx-auto">
                <div className="mb-4">
                  <BreadcrumbNav
                    items={activeBreadcrumbs}
                    onNavigatePath={navigatePath}
                    variant="dark"
                  />
                </div>
                <div className="text-center">
                  <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
                    {copy.contact.title}
                  </h1>
                  <p className="text-sm sm:text-base text-slate-300 mt-2">{copy.contact.subtitle}</p>
                </div>
              </div>
            </section>

            <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-10">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                {/* Left Contact Details (4 white cards) */}
                <div className="lg:col-span-5 space-y-4">
                  <h2 className="text-lg font-bold text-[#0A0A0A]">{copy.contact.detailsHeading}</h2>

                  {[
                    {
                      icon: WhatsAppOfficialLogo,
                      label: copy.contact.whatsappLabel,
                      value: settings?.whatsapp || '+212 777882400',
                      href: waDirectUrl,
                      ltr: true,
                    },
                    {
                      icon: Mail,
                      label: copy.contact.emailLabel,
                      value: settings?.email || 'contact@bnloc.com',
                      href: `mailto:${settings?.email || 'contact@bnloc.com'}`,
                      ltr: true,
                    },
                    {
                      icon: MapPin,
                      label: copy.contact.addressLabel,
                      value:
                        settings?.address ||
                        'Gh1 N°20 Imm9, Jardins Abrar, 4eme Etage, Mhamid, Marrakech 40000',
                      href: null,
                      ltr: false,
                    },
                    {
                      icon: Clock,
                      label: copy.contact.hoursLabel,
                      value: translateOpeningHours(settings?.opening_hours, lang),
                      href: null,
                      ltr: false,
                    },
                  ].map((card) => {
                    const Icon = card.icon;
                    return (
                      <div
                        key={card.label}
                        className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center gap-4 shadow-xs"
                      >
                        <div className="w-11 h-11 rounded-full bg-[#0A0A0A] text-[#D9B44A] flex items-center justify-center shrink-0">
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            {card.label}
                          </div>
                          {card.href ? (
                            <a
                              href={card.href}
                              target={card.href.startsWith('http') ? '_blank' : undefined}
                              rel="noreferrer"
                              dir={card.ltr ? 'ltr' : undefined}
                              className="inline-block text-sm font-semibold text-[#0A0A0A] hover:text-[#046C4E] break-words transition-colors"
                            >
                              {card.value}
                            </a>
                          ) : (
                            <div className="text-sm font-semibold text-[#0A0A0A]">{card.value}</div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Right Contact Form Card */}
                <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 sm:p-8">
                  <h2 className="text-lg font-bold text-[#0A0A0A] mb-5">{copy.contact.formHeading}</h2>

                  {contactSent ? (
                    <div className="p-6 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-3">
                      <CheckCircle2 className="w-10 h-10 text-[#046C4E] mx-auto" />
                      <div className="font-bold text-[#0A0A0A]">{copy.contact.sentTitle}</div>
                      <p className="text-sm text-slate-600">{copy.contact.sentDesc}</p>
                      <button
                        type="button"
                        onClick={() => setContactSent(false)}
                        className="px-4 py-2 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-xs font-bold cursor-pointer transition-colors"
                      >
                        {copy.contact.sendAnother}
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleContactSubmit} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            {copy.contact.nameLabel} <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            value={contactName}
                            onChange={(e) => setContactName(e.target.value)}
                            className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white text-[#0A0A0A] placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                            {copy.contact.emailLabel}{' '}
                            <span className="text-slate-400 font-normal">{copy.contact.optional}</span>
                          </label>
                          <input
                            type="email"
                            dir="ltr"
                            value={contactEmail}
                            onChange={(e) => setContactEmail(e.target.value)}
                            className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white text-[#0A0A0A] placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          {copy.contact.whatsappInputLabel} <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="tel"
                          dir="ltr"
                          required
                          value={contactWa}
                          onChange={(e) => setContactWa(e.target.value)}
                          placeholder="+212 6..."
                          className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white text-[#0A0A0A] placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          {copy.contact.messageLabel} <span className="text-rose-500">*</span>
                        </label>
                        <textarea
                          rows={4}
                          required
                          value={contactMessage}
                          onChange={(e) => setContactMessage(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-white text-[#0A0A0A] placeholder:text-slate-400 border border-slate-200 rounded-xl focus:outline-none focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={contactSending}
                        className="min-h-[46px] px-6 py-2.5 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
                      >
                        <Send className="w-4 h-4" />
                        <span>{contactSending ? copy.contact.sending : copy.contact.sendBtn}</span>
                      </button>
                    </form>
                  )}
                </div>
              </div>

              {/* Location Card */}
              <div className="space-y-3">
                <h2 className="text-lg font-bold text-[#0A0A0A]">{copy.contact.locationHeading}</h2>
                <div className="bg-white rounded-2xl border border-slate-200/80 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
                  <div className="flex items-start gap-3.5">
                    <div className="w-11 h-11 rounded-xl bg-[#0A0A0A] text-[#D9B44A] flex items-center justify-center shrink-0">
                      <MapPin className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-bold text-[#0A0A0A] text-sm">
                        {copy.contact.agencyPrefix}{' '}
                        <span dir="ltr" className="inline-block text-[#B9932C] font-extrabold">
                          {brandName}
                        </span>
                      </div>
                      <div className="text-xs sm:text-sm text-slate-600 mt-0.5">
                        {settings?.address}
                        {settings?.city ? `, ${settings.city}` : ''}
                      </div>
                    </div>
                  </div>
                  <a
                    href={settings?.google_maps_url || '#'}
                    target="_blank"
                    rel="noreferrer"
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0A0A0A] text-xs font-bold inline-flex items-center justify-center gap-2 shrink-0 transition-colors"
                  >
                    <MapPin className="w-4 h-4 text-[#046C4E]" />
                    <span>{copy.contact.viewOnMaps}</span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                  </a>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* ==================== FOOTER ==================== */}
      <footer className="bg-[#0A0A0A] text-slate-300 border-t border-white/10 pb-20 md:pb-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {/* Col 1: Brand */}
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => navigate('home')}
                className="inline-block bg-black rounded-lg px-2.5 py-1.5 border border-[#D9B44A]/30 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9B44A]/60"
              >
                <img
                  src={logoSrc}
                  alt={`${brandName} Marrakech Car Rental`}
                  loading="lazy"
                  decoding="async"
                  width={132}
                  height={40}
                  className="h-10 w-auto object-contain select-none"
                />
              </button>
              <p className="text-xs leading-relaxed text-slate-400">{copy.footer.description}</p>
              <div className="flex items-center gap-2.5 pt-1">
                {settings?.facebook_url && (
                  <a
                    href={settings.facebook_url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Facebook"
                    className="w-10 h-10 rounded-2xl bg-black border border-[#D9B44A]/40 hover:border-[#D9B44A] hover:bg-[#D9B44A]/15 text-[#D9B44A] flex items-center justify-center transition-all shadow-xs"
                  >
                    <Facebook className="w-4 h-4" />
                  </a>
                )}
                {settings?.instagram_url && (
                  <a
                    href={settings.instagram_url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Instagram"
                    className="w-10 h-10 rounded-2xl bg-black border border-[#D9B44A]/40 hover:border-[#D9B44A] hover:bg-[#D9B44A]/15 text-[#D9B44A] flex items-center justify-center transition-all shadow-xs"
                  >
                    <Instagram className="w-4 h-4" />
                  </a>
                )}
              </div>
            </div>

            {/* Col 2: QUICK LINKS */}
            <div className="space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
                {copy.footer.quickLinks}
              </h3>
              <ul className="space-y-2 text-xs">
                {navLinks.map((l) => {
                  const href = buildLocalizedPath(pageToBasePath(l.id), lang);
                  return (
                    <li key={l.id}>
                      <a
                        href={href}
                        onClick={(e) => {
                          e.preventDefault();
                          navigate(l.id);
                        }}
                        className="hover:text-[#D9B44A] transition-colors cursor-pointer"
                      >
                        {l.label}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Col 3: OUR SERVICES (Linked SEO Landing Pages) */}
            <div className="space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
                {copy.footer.servicesHeading}
              </h3>
              <ul className="space-y-2 text-xs text-slate-300">
                {[
                  {
                    label: copy.footer.services[0],
                    href: buildLocalizedPath('/marrakech-airport-car-rental', lang),
                  },
                  {
                    label: copy.footer.services[1],
                    href: buildLocalizedPath('/car-rental-marrakech', lang),
                  },
                  {
                    label: copy.footer.services[2],
                    href: buildLocalizedPath('/automatic-car-rental-marrakech', lang),
                  },
                  {
                    label: copy.footer.services[3],
                    href: buildLocalizedPath('/fleet', lang),
                  },
                ].map((srv) => (
                  <li key={srv.href}>
                    <a
                      href={srv.href}
                      onClick={(e) => {
                        e.preventDefault();
                        navigatePath(srv.href);
                      }}
                      className="hover:text-[#D9B44A] transition-colors"
                    >
                      {srv.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* Col 4: CONTACT */}
            <div className="space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
                {copy.footer.contactHeading}
              </h3>
              <ul className="space-y-2.5 text-xs">
                <li className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-[#D9B44A] shrink-0" />
                  <span dir="ltr">{settings?.phone || '+212 661 234 567'}</span>
                </li>
                <li className="flex items-center gap-2">
                  <MessageCircle className="w-3.5 h-3.5 text-[#D9B44A] shrink-0" />
                  <a href={waDirectUrl} target="_blank" rel="noreferrer" className="hover:text-[#D9B44A] transition-colors">
                    WhatsApp
                  </a>
                </li>
                <li className="flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-[#D9B44A] shrink-0" />
                  <span dir="ltr">{settings?.email || 'contact@bnloc.com'}</span>
                </li>
                <li className="flex items-start gap-2">
                  <MapPin className="w-3.5 h-3.5 text-[#D9B44A] shrink-0 mt-0.5" />
                  <span>
                    {settings?.address ||
                      'Gh1 N°20 Imm9, Jardins Abrar, 4eme Etage, Mhamid, Marrakech 40000'}
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-[#D9B44A] shrink-0" />
                  <span>{translateOpeningHours(settings?.opening_hours, lang)}</span>
                </li>
                <li>
                  <a
                    href={settings?.google_maps_url || '#'}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#D9B44A] hover:underline font-semibold"
                  >
                    <span>Google Maps</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-white/10 flex flex-wrap items-center justify-center sm:justify-between gap-4 text-xs text-slate-400">
            <span>
              © {new Date().getFullYear()}{' '}
              <span dir="ltr" className="inline-block text-[#D9B44A] font-semibold">
                {brandName}
              </span>
              . {copy.footer.rights}
            </span>
          </div>
        </div>
      </footer>

      {/* ==================== MOBILE BOTTOM THUMB NAV (58px) ==================== */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-[58px] bg-[#0A0A0A]/95 backdrop-blur-md border-t border-white/10 shadow-[0_-4px_24px_rgba(0,0,0,0.28)] grid grid-cols-5 px-1"
      >
        {(
          [
            { id: 'home', label: copy.nav.mobileHome, icon: Home },
            { id: 'fleet', label: copy.nav.mobileFleet, icon: Car },
            { id: 'book', label: copy.nav.mobileBook, icon: CalendarCheck },
            { id: 'contact', label: copy.nav.mobileContact, icon: Phone },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = page === tab.id || (tab.id === 'fleet' && page === 'detail');
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => (tab.id === 'book' ? handleStartBooking() : navigate(tab.id))}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] rounded-xl transition-colors cursor-pointer ${
                active
                  ? 'text-[#D9B44A] font-bold'
                  : 'text-slate-300 hover:text-[#D9B44A] font-medium'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
        <a
          href={waDirectUrl}
          target="_blank"
          rel="noreferrer"
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-[#25D366] hover:text-[#2EE673] transition-colors"
        >
          <MessageCircle className="w-5 h-5" />
          <span>WhatsApp</span>
        </a>
      </nav>
    </div>
  );
}
