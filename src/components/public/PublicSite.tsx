import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, LayoutGroup, MotionConfig, motion, useReducedMotion } from 'motion/react';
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
  KeyRound,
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
import { resizeLenis, scrollToTop } from '../../lib/lenis';
import { todayISO, type CurrencyRates } from '../../lib/rentalLogic';
import {
  PUBLIC_COPY,
  resolveVehicleFuelType,
  translateCategory,
  translateFuel,
  translateOpeningHours,
  translateTransmission,
} from '../../i18n/publicCopy';
import { VehicleCard } from './VehicleCard';
import { WhyChooseSection } from './WhyChooseSection';
import { HowItWorksSection } from './HowItWorksSection';
import { PreFooterCtaBanner } from './PreFooterCtaBanner';
import { Typewriter } from './Typewriter';
import { TrustBadges } from './TrustBadges';
import { LocationDropdown } from './LocationDropdown';
import { DynamicBookingCalendar } from './DynamicBookingCalendar';
import { NavDropdown, type NavDropdownOption } from './NavDropdown';
import { FilterDropdown } from './FilterDropdown';
import { CheckAvailabilityButton } from './CheckAvailabilityButton';
import { DatePicker } from '../common/DatePicker';
import { HotelSearchField } from '../common/HotelSearchField';
import { matchLocationIdOrEmpty } from '../../data/locations';
import { renderBrandGold } from '../common/BrandGoldText';
import { MobileBottomNav } from './MobileBottomNav';
import { SeoHeadManager } from './SeoHeadManager';
import { BreadcrumbNav } from './BreadcrumbNav';
import {
  CANONICAL_ORIGIN,
  DEFAULT_LOGO_IMAGE,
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
const AgencyGoogleMap = lazy(() =>
  import('./AgencyGoogleMap').then((m) => ({ default: m.AgencyGoogleMap }))
);

type PublicPage =
  | 'home'
  | 'fleet'
  | 'detail'
  | 'book'
  | 'how'
  | 'contact'
  | 'car-rental-marrakech'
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
const PROCESS_ICONS = [CalendarCheck, MessageCircle, KeyRound, Headphones];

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
    <span className="w-5 h-5 rounded-md bg-[#D9B44A]/15 border border-[#D9B44A]/35 text-[#D9B44A] text-[10px] font-bold inline-flex items-center justify-center shrink-0">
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
  return 'en';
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
    case 'automatic-car-rental-marrakech':
      return '/automatic-car-rental-marrakech';
    case 'home':
    default:
      return '/';
  }
}

export function PublicSite({ onOpenAdmin: _onOpenAdmin }: PublicSiteProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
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

  // Search / Booking Dates (left empty so users pick their own dates)
  const [pickupDate, setPickupDate] = useState('');
  const [returnDate, setReturnDate] = useState('');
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
  const [hoveredNavId, setHoveredNavId] = useState<PublicPage | null>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // FAQ state
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    const raf = requestAnimationFrame(() => resizeLenis());
    return () => cancelAnimationFrame(raf);
  }, [page, openFaq, mobileFiltersOpen, vehicles.length]);

  // Contact form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactWa, setContactWa] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSending, setContactSending] = useState(false);
  const [contactSent, setContactSent] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);

  const bootstrapReqIdRef = useRef(0);
  const lastBootstrapSuccessRef = useRef(0);
  const bootstrapInFlightRef = useRef<Promise<void> | null>(null);

  const bootstrapRecoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadBootstrap = async (
    pDate = pickupDate,
    rDate = returnDate,
    { background = false } = {}
  ) => {
    if (background) {
      if (bootstrapInFlightRef.current) return bootstrapInFlightRef.current;
      if (Date.now() - lastBootstrapSuccessRef.current < 5000) return;
    }

    const reqId = ++bootstrapReqIdRef.current;
    const task = (async () => {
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

        if (reqId !== bootstrapReqIdRef.current) return;
        lastBootstrapSuccessRef.current = Date.now();
        if (bootstrapRecoveryTimerRef.current) {
          clearTimeout(bootstrapRecoveryTimerRef.current);
          bootstrapRecoveryTimerRef.current = null;
        }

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
        if (!background) {
          const msg = err instanceof Error ? err.message : 'Erreur de chargement';
          console.warn('Bootstrap data fetch deferred:', msg);
          if (!lastBootstrapSuccessRef.current && !bootstrapRecoveryTimerRef.current) {
            bootstrapRecoveryTimerRef.current = setTimeout(() => {
              bootstrapRecoveryTimerRef.current = null;
              loadBootstrap(pDate, rDate, { background: true });
            }, 3000);
          }
        }
      } finally {
        if (reqId === bootstrapReqIdRef.current) {
          setLoading(false);
        }
        bootstrapInFlightRef.current = null;
      }
    })();

    bootstrapInFlightRef.current = task;
    return task;
  };

  useEffect(() => {
    loadBootstrap();
    return () => {
      if (bootstrapRecoveryTimerRef.current) {
        clearTimeout(bootstrapRecoveryTimerRef.current);
        bootstrapRecoveryTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleBackgroundRefresh = () => {
      if (document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        loadBootstrap(pickupDate, returnDate, { background: true });
      }, 250);
    };
    const onOnline = () => {
      loadBootstrap(pickupDate, returnDate, { background: true });
    };
    document.addEventListener('visibilitychange', scheduleBackgroundRefresh);
    window.addEventListener('focus', scheduleBackgroundRefresh);
    window.addEventListener('online', onOnline);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', scheduleBackgroundRefresh);
      window.removeEventListener('focus', scheduleBackgroundRefresh);
      window.removeEventListener('online', onOnline);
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
      nextPage === 'automatic-car-rental-marrakech'
    ) {
      loadBootstrap(pickupDate, returnDate);
    }
    scrollToTop({ duration: 0.85 });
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
    scrollToTop({ duration: 0.85 });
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
    const hostname = window.location.hostname.toLowerCase();
    const origin =
      hostname === 'bnloc.com' || hostname === 'www.bnloc.com'
        ? CANONICAL_ORIGIN
        : window.location.origin;
    return buildSeoMetadata({
      origin,
      route: activeSeoRoute,
      settings,
      vehicles,
      vehicle: activeDetailVehicle,
    }).breadcrumbs;
  }, [activeSeoRoute, settings, vehicles, activeDetailVehicle]);

  const featuredVehicles = useMemo(() => {
    const safeVehicles = Array.isArray(vehicles)
      ? vehicles.filter((v) => v.featured)
      : [];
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
      list = list.filter((v) => {
        if (filterTrans !== 'all') {
          return resolveVehicleFuelType(v, filterTrans) === filterFuel;
        }
        const enabledTrans = (v.transmissions || []).filter(
          (t) => t.enabled && t.status !== 'maintenance' && t.is_available_for_dates !== false
        );
        if (enabledTrans.length > 0) {
          return enabledTrans.some((t) => resolveVehicleFuelType(v, t.transmission) === filterFuel);
        }
        return resolveVehicleFuelType(v, v.transmission) === filterFuel;
      });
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
    setContactError(null);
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
    } catch (err) {
      setContactError(
        err instanceof Error
          ? err.message
          : 'Impossible d’envoyer votre message pour le moment. Veuillez réessayer.'
      );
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
  const logoSrc = settings?.logo_url || DEFAULT_LOGO_IMAGE;
  const isDetailNotFound = page === 'detail' && !loading && !activeDetailVehicle;

  const navLinks: Array<{ id: PublicPage; label: string }> = [
    { id: 'home', label: copy.nav.home },
    { id: 'fleet', label: copy.nav.fleet },
    { id: 'how', label: copy.nav.how },
    { id: 'contact', label: copy.nav.contact },
  ];

  const isNavLinkActive = (id: PublicPage) =>
    page === id || (id === 'fleet' && page === 'detail');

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
        notFound={isDetailNotFound}
      />
      {/* ==================== TOP NAVBAR (Floating Frosted Pill) ==================== */}
      <MotionConfig reducedMotion="user">
        <header
          data-testid="site-navbar"
          className={`fixed top-0 inset-x-0 z-40 w-full px-2.5 sm:px-4 xl:px-5 pt-2.5 sm:pt-3.5 pb-1.5 pointer-events-none bg-transparent text-white ${
            scrolled ? 'bn-navbar--scrolled' : ''
          }`}
        >
          <div className="bn-pill-navbar pointer-events-auto max-w-[1360px] mx-auto rounded-[34px] px-3 sm:px-5 min-h-[54px] sm:min-h-[62px] py-1.5 flex items-center justify-between gap-2 min-[1120px]:gap-3 xl:gap-4">
            {/* Left: Transparent BN.LOC Logo (auto column) */}
            <div className="flex items-center justify-start shrink-0">
              <a
                href={buildLocalizedPath('/', lang)}
                aria-label={copy.nav.home}
                onClick={(e) => {
                  e.preventDefault();
                  navigate('home');
                }}
                className="inline-flex items-center shrink-0 -ms-1 sm:-ms-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9B44A]/60 rounded-full select-none"
              >
                <img
                  id="navbar-logo-img"
                  src="/assets/aistudio/BN_logo_navbar_2534f20d.png"
                  alt="BN.LOC Location de Voiture"
                  width={512}
                  height={512}
                  loading="eager"
                  decoding="async"
                  className="w-[58px] sm:w-[68px] -my-2.5 sm:-my-3 max-w-none h-auto block select-none [filter:drop-shadow(0_3px_8px_rgba(0,0,0,0.48))]"
                />
              </a>
            </div>

            {/* Center: Navigation Links centered inside the free zone (flex-1 column) */}
            <LayoutGroup id="bn-navbar-links">
              <nav
                aria-label="Main navigation"
                onMouseLeave={() => setHoveredNavId(null)}
                className="hidden min-[1120px]:flex flex-1 min-w-[380px] items-center justify-center gap-1.5 xl:gap-2 px-2"
              >
                {navLinks.map((link) => {
                  const active = isNavLinkActive(link.id);
                  const isHovered = hoveredNavId === link.id;
                  return (
                    <button
                      key={link.id}
                      type="button"
                      onClick={() => navigate(link.id)}
                      onMouseEnter={() => setHoveredNavId(link.id)}
                      onFocus={() => setHoveredNavId(link.id)}
                      onBlur={() => setHoveredNavId((prev) => (prev === link.id ? null : prev))}
                      aria-current={active ? 'page' : undefined}
                      className={`relative h-9 inline-flex items-center justify-center px-2.5 xl:px-3.5 rounded-full text-[13px] xl:text-sm tracking-wide transition-colors duration-250 cursor-pointer whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                        active || isHovered
                          ? 'text-white font-semibold'
                          : 'text-zinc-300 font-medium'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="bn-navbar-active-pill"
                          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full bg-white/[0.11] border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                        />
                      )}
                      {isHovered && (
                        <motion.span
                          layoutId="bn-navbar-hover-pill"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full bg-white/[0.15]"
                        />
                      )}
                      <span className="relative z-10">{link.label}</span>
                    </button>
                  );
                })}
              </nav>
            </LayoutGroup>

            {/* Right Controls: Language + Currency + White Pill CTA + WhatsApp + Responsive Menu (auto column) */}
            <div className="flex items-center justify-end gap-1.5 xl:gap-2 shrink-0">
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

              {/* Emerald Rounded Pill CTA */}
              <button
                type="button"
                onClick={() => handleStartBooking()}
                className="hidden sm:inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-full bg-[#046C4E] hover:bg-[#03583F] text-white text-xs md:text-[13px] font-bold tracking-wide shadow-[0_2px_10px_rgba(4,108,78,0.35)] transition-all duration-200 hover:scale-[1.02] cursor-pointer whitespace-nowrap shrink-0"
              >
                <CalendarCheck className="w-3.5 h-3.5 text-white shrink-0" />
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
                className="min-[1120px]:hidden inline-flex w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-zinc-100 items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Responsive Tablet/Mobile Header Drawer (Frosted Glass Pill Dropdown) */}
          <AnimatePresence>
            {mobileNavOpen && (
              <motion.nav
                aria-label="Tablet and mobile navigation"
                initial={{ opacity: 0, y: -8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.98 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="min-[1120px]:hidden pointer-events-auto max-w-[1360px] mx-auto mt-2 rounded-[26px] border border-white/15 bg-[#18181B]/92 backdrop-blur-[16px] shadow-[0_18px_40px_rgba(0,0,0,0.45)] p-3 space-y-1 max-h-[calc(100dvh-84px)] overflow-y-auto"
              >
                {navLinks.map((link) => {
                  const active = isNavLinkActive(link.id);
                  return (
                    <button
                      key={link.id}
                      type="button"
                      onClick={() => navigate(link.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full text-start px-4 py-2.5 rounded-full text-sm transition-colors duration-200 cursor-pointer border ${
                        active
                          ? 'bg-white/[0.12] text-white font-semibold border-white/15'
                          : 'text-zinc-300 border-transparent hover:text-white hover:bg-white/[0.08] font-medium'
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
                  className="sm:hidden w-full mt-2 min-h-[44px] px-4 py-2.5 rounded-full bg-[#046C4E] hover:bg-[#03583F] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm"
                >
                  <CalendarCheck className="w-4 h-4 text-white" />
                  <span>{copy.nav.bookCar}</span>
                </button>
              </motion.nav>
            )}
          </AnimatePresence>
        </header>
      </MotionConfig>

      {/* ==================== PAGE CONTENT ==================== */}
      <main
        className={`flex-1 pb-[calc(6.75rem+env(safe-area-inset-bottom,0px))] md:pb-0 ${
          page === 'home' || page === 'fleet' || page === 'how' || page === 'contact'
            ? 'bg-[#0A0A0A]'
            : 'bg-[#FAF6EE] pt-[76px] sm:pt-[88px]'
        }`}
      >
        {/* ---------- VIEW 1: ACCUEIL (HOME) ---------- */}
        {page === 'home' && (
          <>
            {/* Hero Section */}
            <section className="relative z-20 bg-[#0A0A0A] text-white overflow-visible min-h-[100svh] md:min-h-0 flex flex-col justify-center">
              {/* Hero background image */}
              <div
                data-testid="hero-bg-layer"
                className="hero-bg-container absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
              >
                <img
                  src="/assets/aistudio/b__Photorealistic_nigh_0afbd72b.webp"
                  alt={
                    lang === 'en'
                      ? 'Range Rover and dark sedans parked outside an illuminated Moroccan building at dusk with a traveler pulling luggage — BN.LOC car rental in Marrakech'
                      : lang === 'ar'
                        ? 'سيارة رنج روفر وسيارات فاخرة متوقفة أمام مبنى مغربي مضاء عند الغسق مع مسافر — كراء السيارات في مراكش BN.LOC'
                        : 'Range Rover et berlines garées devant un bâtiment marocain illuminé au crépuscule avec un voyageur — Location de voiture à Marrakech BN.LOC'
                  }
                  width={2608}
                  height={1456}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="hero-bg-img w-full h-full max-w-full object-cover object-[53%_38%] sm:object-[52%_40%] md:object-[52%_42%] lg:object-[50%_42%] xl:object-[center_40%] 2xl:object-[center_42%]"
                />
                {/* Luminous luxury scrim: ultra-light gradient preserving full vehicle and palace visibility with crisp text readability */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-b from-black/32 via-transparent to-black/20 pointer-events-none"
                />
              </div>

              <div className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-[92px] pb-12 sm:pt-[116px] sm:pb-16 lg:pt-[124px] lg:pb-20 text-center">
                {/* Eyebrow gold badge */}
                <div className="relative z-20 inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#0A0A0A]/60 border border-[#d4af37] text-[#d4af37] text-[11px] sm:text-xs font-extrabold tracking-wider uppercase mb-4 sm:mb-5 backdrop-blur-[12px]">
                  <span>{copy.hero.badge}</span>
                </div>

                {/* Main Display Headline (exact txt-mask-reveal structure) */}
                <h1 key={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'} className="txt-mask-reveal">
                  <span><span>{copy.hero.line1}</span></span>
                  <span><span>{renderBrandGold(copy.hero.line2, 'BN.LOC', 'accent')}</span></span>
                </h1>

                <h2 dir={lang === 'ar' ? 'rtl' : 'ltr'} className="hero__subtitle">
                  <Typewriter text={copy.hero.subtitle || 'Travel with freedom, enjoy comfort and discover Morocco.'} />
                </h2>

                {/* Frosted-Glass Booking Search Panel */}
                <form
                  onSubmit={handleHeroSearch}
                  data-testid="hero-search-form"
                  className="hero-search-dark relative z-30 mt-6 sm:mt-8 bg-[#0A0A0A]/78 backdrop-blur-[12px] text-white border border-white/15 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.65)] p-4 sm:p-5 max-w-5xl mx-auto text-start"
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
                        lang={lang}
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
                        lang={lang}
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
                    <CheckAvailabilityButton
                      type="submit"
                      label={copy.hero.checkAvailability}
                      className="w-full min-h-[44px] md:col-span-2 lg:col-span-1 lg:mt-[22px]"
                    />
                  </div>
                </form>

                {/* Trust Badge Pills */}
                <TrustBadges items={copy.hero.trustItems} />
              </div>
            </section>

            {/* Featured Fleet Section */}
            <div className="bg-[#FAF6EE]">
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
                    <div
                      key={i}
                      className="h-80 rounded-2xl bg-white border border-slate-200 animate-pulse"
                    />
                  ))}
                </div>
              ) : featuredVehicles.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white/80 p-8 text-center text-sm text-slate-500">
                  {lang === 'en'
                    ? 'No featured vehicles selected yet.'
                    : lang === 'ar'
                      ? 'لا توجد مركبات مميزة محددة حالياً.'
                      : 'Aucun véhicule en vedette sélectionné pour le moment.'}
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
                      showFeaturedBadge={true}
                      onViewDetails={handleOpenDetail}
                      onReserve={(veh, trans) => handleStartBooking(veh, undefined, undefined, trans)}
                    />
                  ))}
                </div>
              )}

              <div className="text-center mt-10">
                <motion.button
                  type="button"
                  onClick={() => navigate('fleet')}
                  whileHover={prefersReducedMotion ? undefined : { y: -2, scale: 1.015 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.985, y: 0 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 26 }}
                  className="bn-fleet-cta group relative min-h-[50px] inline-flex items-center justify-center gap-3.5 px-7 py-3 rounded-2xl text-sm sm:text-[15px] font-bold tracking-[0.01em] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#046C4E] focus-visible:outline-offset-4"
                >
                  <span aria-hidden="true" className="bn-fleet-cta-sweep" />
                  <span className="relative z-10">{copy.home.viewAll}</span>
                  <span
                    aria-hidden="true"
                    className="bn-fleet-cta-arrow-badge relative z-10 w-7 h-7 rounded-lg flex items-center justify-center overflow-hidden"
                  >
                    <ArrowRight className="bn-fleet-cta-arrow w-4 h-4 rtl:rotate-180" />
                  </span>
                </motion.button>
              </div>
            </section>
            </div>

            {/* Why Choose BN.LOC (Smoky Frosted Glassmorphism 3x2 grid) */}
            <WhyChooseSection
              title={copy.home.whyTitle}
              subtitle={copy.home.whySubtitle}
              brandName={brandName}
              cards={whyCards}
            />

            {/* How It Works (Cinematic Timeline & Smoky Frosted Glass) */}
            <HowItWorksSection
              title={copy.home.howTitle}
              subtitle={copy.home.howSubtitle}
              steps={copy.home.howSteps}
              startBookingLabel={copy.home.startBooking}
              lang={lang}
              onStartBooking={() => handleStartBooking()}
            />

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
                          <h3 className="font-semibold text-sm sm:text-base text-[#0A0A0A]">
                            {renderBrandGold(item.q, brandName, 'text-[#B9932C] font-bold')}
                          </h3>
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
            <PreFooterCtaBanner
              titlePrefix={copy.home.ctaTitlePrefix}
              brandName={brandName}
              subtitle={copy.home.ctaSubtitle}
              bookLabel={copy.home.ctaBook}
              fleetLabel={copy.home.ctaFleet}
              onStartBooking={() => handleStartBooking()}
              onBrowseFleet={() => navigate('fleet')}
              sectionClassName="bg-[#FAF6EE] pb-14 pt-2"
            />
          </>
        )}

        {/* ---------- VIEW 2: NOTRE FLOTTE (CATALOG) ---------- */}
        {page === 'fleet' && (
          <>
            <section className="bg-[#0A0A0A] text-white pt-24 pb-10 sm:pt-28 sm:pb-12 px-4">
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

            <div className="bg-[#FAF6EE]">
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
              {/* Mobile Filter Toggle */}
              <div className="md:hidden flex items-center justify-between gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#B9932C] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    aria-label={copy.fleet.searchLabel}
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder={copy.fleet.searchPlaceholder}
                    className="bn-fleet-neu-input w-full min-h-[44px] ps-9 pe-3 py-2 text-sm text-white placeholder:text-slate-400 rounded-xl"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen((v) => !v)}
                  className="bn-fleet-neu-control min-h-[44px] px-4 rounded-xl text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <SlidersHorizontal className="w-4 h-4 text-[#B9932C]" />
                  <span>{copy.fleet.filtersBtn}</span>
                </button>
              </div>

              {/* Filter Card */}
              <div
                className={`${
                  mobileFiltersOpen ? 'block' : 'hidden'
                } md:block bn-fleet-filter-panel relative z-20 rounded-3xl p-5 sm:p-6 space-y-4`}
              >
                {/* Row 1: Category, Transmission, Fuel, Sort */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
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
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5 items-end pt-4 border-t border-white/10">
                  <div className="hidden md:block lg:col-span-4">
                    <label
                      htmlFor="fleet-desktop-search"
                      className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5"
                    >
                      {copy.fleet.searchLabel}
                    </label>
                    <div className="relative">
                      <Search className="w-4 h-4 text-[#B9932C] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="fleet-desktop-search"
                        type="text"
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                        placeholder={copy.fleet.searchInputPlaceholder}
                        className="bn-fleet-neu-input w-full min-h-[42px] ps-9 pe-3 py-2 text-sm text-white placeholder:text-slate-400 rounded-xl"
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
                        const nextRet = returnDate && iso > returnDate ? '' : returnDate;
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
                      className="bn-btn-neumorph-emerald w-full min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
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
                      className="bn-fleet-neu-control w-full min-h-[42px] px-3 py-2 rounded-xl text-slate-300 hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <X className="w-3.5 h-3.5 text-slate-400" strokeWidth={2.2} />
                      <span>{copy.fleet.clearFilters}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Count */}
              <div className="text-sm font-semibold text-slate-600 tabular-nums">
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
                      showFeaturedBadge={false}
                      onViewDetails={handleOpenDetail}
                      onReserve={(veh, trans) => handleStartBooking(veh, undefined, undefined, trans)}
                    />
                  ))}
                </div>
              )}
            </section>
            </div>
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

        {isDetailNotFound && (
          <section className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0A0A0A]">
              {lang === 'en'
                ? 'Vehicle Not Found'
                : lang === 'ar'
                  ? 'السيارة غير متوفرة'
                  : 'Véhicule introuvable'}
            </h1>
            <p className="text-sm text-slate-500">
              {lang === 'en'
                ? 'This vehicle is no longer available in our fleet. Browse all active cars in Marrakech.'
                : lang === 'ar'
                  ? 'هذه السيارة لم تعد متوفرة حالياً في أسطولنا. تصفح السيارات المتاحة في مراكش.'
                  : 'Ce véhicule n’est plus disponible dans notre flotte. Consultez nos autres voitures à Marrakech.'}
            </p>
            <a
              href={buildLocalizedPath('/fleet', lang)}
              onClick={(e) => {
                e.preventDefault();
                navigate('fleet');
              }}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#046C4E] hover:bg-[#03543D] text-white text-sm font-bold transition-colors"
            >
              <span>{copy.howPage.ourFleet}</span>
              <ArrowRight className="w-4 h-4 rtl:rotate-180" />
            </a>
          </section>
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

        {/* ---------- SEO LANDING PAGES (MARRAKECH / AUTOMATIC) ---------- */}
        {(page === 'car-rental-marrakech' ||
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
            <HowItWorksSection
              title={copy.howPage.title}
              titleNode={renderBrandGold(copy.howPage.title, brandName, 'text-[#D9B44A]')}
              subtitle={copy.howPage.subtitle}
              steps={copy.howPage.topSteps.map((s) => ({
                num: s.n,
                title: s.t,
                desc: s.d,
              }))}
              startBookingLabel={copy.howPage.startBooking}
              lang={lang}
              onStartBooking={() => handleStartBooking()}
              headingAs="h1"
              triggerOnMount
              sectionClassName="pt-24 pb-12 sm:pt-28 sm:pb-16"
              topSlot={
                <div className="mb-4 text-start">
                  <BreadcrumbNav
                    items={activeBreadcrumbs}
                    onNavigatePath={navigatePath}
                    variant="dark"
                  />
                </div>
              }
            />

            {/* 4 Process Cards — Modern Obsidian Smoky Glass Theme */}
            <WhyChooseSection
              title={copy.howPage.processTitle}
              brandName={brandName}
              columns={4}
              showStepNumbers
              cards={copy.howPage.processCards.map((card, i) => ({
                title: card.title,
                desc: card.desc,
                icon: PROCESS_ICONS[i] || CalendarCheck,
              }))}
            />

            {/* Included (4 cards) — Modern Obsidian Smoky Glass Theme */}
            <WhyChooseSection
              title={copy.howPage.includedTitle}
              brandName={brandName}
              columns={4}
              sectionClassName="border-b border-white/10 py-12 sm:py-16"
              cards={copy.howPage.includedCards.map((inc, idx) => ({
                title: inc.title,
                desc: inc.desc,
                icon: INCLUDED_ICONS[idx] || ShieldCheck,
              }))}
            />

            {/* CTA Banner — Modern Smoky Glass Panel */}
            <PreFooterCtaBanner
              titlePrefix={copy.howPage.readyTitle}
              bookLabel={copy.howPage.startBooking}
              fleetLabel={copy.howPage.ourFleet}
              onStartBooking={() => handleStartBooking()}
              onBrowseFleet={() => navigate('fleet')}
              sectionClassName="bg-[#0A0A0A] py-12 sm:py-14"
            />
          </>
        )}

        {/* ---------- VIEW 6: CONTACT ---------- */}
        {page === 'contact' && (
          <>
            <section className="bg-[#0A0A0A] text-white border-b border-white/10 pt-24 pb-10 sm:pt-28 sm:pb-12 px-4">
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
                {/* Left Contact Details (4 Modern Obsidian Smoky Glass Cards) */}
                <MotionConfig reducedMotion="user">
                  <div className="lg:col-span-5 space-y-4">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-[1.5px] w-6 bg-gradient-to-r from-[#D9B44A] to-transparent"
                        aria-hidden="true"
                      />
                      <h2 className="text-xl font-extrabold text-white tracking-tight">
                        {copy.contact.detailsHeading}
                      </h2>
                    </div>

                    <div className="space-y-3.5">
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
                      ].map((card, idx) => {
                        const Icon = card.icon;
                        const styleVars = {
                          '--bn-why-delay': `${-(idx * 1.15)}s`,
                          '--bn-why-edge-delay': `${-(idx * 1.65)}s`,
                        } as CSSProperties;

                        return (
                          <motion.div
                            key={card.label}
                            initial={{ opacity: 0, y: 18 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true, amount: 0.15 }}
                            transition={{
                              duration: 0.48,
                              delay: idx * 0.075,
                              ease: [0.16, 1, 0.3, 1],
                            }}
                          >
                            <div className="bn-why-float" style={styleVars}>
                              <div className="bn-why-smoky-card bn-contact-obsidian-card group/card rounded-2xl p-4 sm:p-5 flex items-center gap-4 text-start">
                                <div aria-hidden="true" className="bn-why-edge-glow" />
                                <div aria-hidden="true" className="bn-why-smoky-sheen" />

                                <div className="bn-why-icon-pod relative z-10 w-12 h-12 rounded-2xl flex items-center justify-center shrink-0">
                                  <Icon className={`bn-why-icon-svg w-6 h-6 stroke-[1.75] ${card.icon === WhatsAppOfficialLogo ? 'text-[#25D366]' : ''}`} />
                                </div>

                                <div className="relative z-10 min-w-0 flex-1">
                                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#D9B44A]/90 mb-0.5">
                                    {card.label}
                                  </div>
                                  {card.href ? (
                                    <a
                                      href={card.href}
                                      target={card.href.startsWith('http') ? '_blank' : undefined}
                                      rel="noreferrer"
                                      dir={card.ltr ? 'ltr' : undefined}
                                      className="inline-block text-sm font-semibold text-white hover:text-[#34D399] break-words transition-colors"
                                    >
                                      {card.value}
                                    </a>
                                  ) : (
                                    <div className="text-sm font-semibold text-white leading-snug">
                                      {card.value}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  </div>
                </MotionConfig>

                {/* Right Contact Form Card — Frosted Glass Customer Information Theme */}
                <div className="lg:col-span-7 bn-client-info-panel p-5 sm:p-7 space-y-5">
                  <div className="pb-3.5 border-b border-slate-200/75">
                    <h2 className="text-base sm:text-lg font-extrabold text-[#0A0A0A] tracking-tight">
                      {copy.contact.formHeading}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                      {copy.contact.subtitle}
                    </p>
                  </div>

                  {contactSent ? (
                    <div className="p-6 rounded-2xl bg-emerald-50/90 border border-emerald-200 text-center space-y-3">
                      <CheckCircle2 className="w-10 h-10 text-[#046C4E] mx-auto" />
                      <div className="font-bold text-[#0A0A0A]">{copy.contact.sentTitle}</div>
                      <p className="text-sm text-slate-600">{copy.contact.sentDesc}</p>
                      <button
                        type="button"
                        onClick={() => setContactSent(false)}
                        className="bn-primary-neu-btn min-h-[42px] px-5 py-2 rounded-xl text-white text-xs font-bold cursor-pointer"
                      >
                        {copy.contact.sendAnother}
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleContactSubmit} className="space-y-4 sm:space-y-5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
                        <div>
                          <label
                            htmlFor="contact-name"
                            className="flex items-baseline justify-between gap-2 text-[13px] sm:text-sm font-semibold text-[#0F172A] mb-2"
                          >
                            <span>
                              {copy.contact.nameLabel}
                              <span className="text-rose-600 font-bold ms-1" aria-hidden="true">*</span>
                            </span>
                          </label>
                          <input
                            id="contact-name"
                            type="text"
                            required
                            value={contactName}
                            onChange={(e) => setContactName(e.target.value)}
                            placeholder={copy.booking.fullNamePlaceholder}
                            className="bn-client-input w-full min-h-[52px] px-4 py-3 text-[15px] text-[#0A0A0A] placeholder:text-slate-500/85 rounded-xl"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="contact-email"
                            className="flex items-baseline justify-between gap-2 text-[13px] sm:text-sm font-semibold text-[#0F172A] mb-2"
                          >
                            <span>{copy.contact.emailLabel}</span>
                            <span className="text-xs font-medium text-slate-500">{copy.booking.optional}</span>
                          </label>
                          <input
                            id="contact-email"
                            type="email"
                            dir="ltr"
                            value={contactEmail}
                            onChange={(e) => setContactEmail(e.target.value)}
                            placeholder="name@email.com"
                            className="bn-client-input w-full min-h-[52px] px-4 py-3 text-[15px] text-[#0A0A0A] placeholder:text-slate-500/85 rounded-xl"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="contact-wa"
                          className="flex items-baseline justify-between gap-2 text-[13px] sm:text-sm font-semibold text-[#0F172A] mb-2"
                        >
                          <span>
                            {copy.contact.whatsappInputLabel}
                            <span className="text-rose-600 font-bold ms-1" aria-hidden="true">*</span>
                          </span>
                        </label>
                        <input
                          id="contact-wa"
                          type="tel"
                          dir="ltr"
                          required
                          value={contactWa}
                          onChange={(e) => setContactWa(e.target.value)}
                          placeholder="+212 6 61 00 00 00"
                          className="bn-client-input w-full min-h-[52px] px-4 py-3 text-[15px] text-[#0A0A0A] placeholder:text-slate-500/85 rounded-xl tabular-nums"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="contact-msg"
                          className="flex items-baseline justify-between gap-2 text-[13px] sm:text-sm font-semibold text-[#0F172A] mb-2"
                        >
                          <span>
                            {copy.contact.messageLabel}
                            <span className="text-rose-600 font-bold ms-1" aria-hidden="true">*</span>
                          </span>
                        </label>
                        <textarea
                          id="contact-msg"
                          rows={4}
                          required
                          value={contactMessage}
                          onChange={(e) => setContactMessage(e.target.value)}
                          placeholder={copy.booking.messagePlaceholder}
                          className="bn-client-input w-full min-h-[112px] px-4 py-3 text-[15px] text-[#0A0A0A] placeholder:text-slate-500/85 rounded-xl leading-relaxed"
                        />
                      </div>

                      {contactError && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                          {contactError}
                        </div>
                      )}

                      <div className="pt-3 border-t border-slate-200/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                        <div className="flex items-center gap-2 text-xs sm:text-[13px] font-medium text-slate-600">
                          <span className="text-rose-600 font-extrabold text-sm leading-none" aria-hidden="true">*</span>
                          <span>{copy.booking.requiredNote}</span>
                        </div>

                        <button
                          type="submit"
                          disabled={contactSending}
                          className="bn-primary-neu-btn min-h-[48px] px-6 py-2.5 rounded-xl text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shrink-0"
                        >
                          <Send className="w-4 h-4" />
                          <span>{contactSending ? copy.contact.sending : copy.contact.sendBtn}</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>

              {/* Location Card — Modern Obsidian Smoky Glass Theme */}
              <MotionConfig reducedMotion="user">
                <div className="space-y-4">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-[1.5px] w-6 bg-gradient-to-r from-[#D9B44A] to-transparent"
                      aria-hidden="true"
                    />
                    <h2 className="text-xl font-extrabold text-white tracking-tight">
                      {copy.contact.locationHeading}
                    </h2>
                  </div>

                  <motion.div
                    initial={{ opacity: 0, y: 18 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{ duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <div className="bn-why-smoky-card bn-contact-obsidian-card group/card rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div aria-hidden="true" className="bn-why-edge-glow" />
                      <div aria-hidden="true" className="bn-why-smoky-sheen" />

                      <div className="relative z-10 flex items-start sm:items-center gap-4">
                        <div className="bn-why-icon-pod w-12 h-12 rounded-2xl flex items-center justify-center shrink-0">
                          <MapPin className="bn-why-icon-svg w-6 h-6 stroke-[1.75]" />
                        </div>
                        <div>
                          <div className="font-bold text-white text-base">
                            {copy.contact.agencyPrefix}{' '}
                            <span dir="ltr" className="inline-block text-[#D9B44A] font-extrabold">
                              {brandName}
                            </span>
                          </div>
                          <div className="text-xs sm:text-sm text-slate-300 mt-0.5 leading-relaxed">
                            {settings?.address}
                            {settings?.city ? `, ${settings.city}` : ''}
                          </div>
                        </div>
                      </div>

                      <motion.a
                        href={settings?.google_maps_url || '#'}
                        target="_blank"
                        rel="noreferrer"
                        whileHover={{ y: -1.5, scale: 1.01 }}
                        whileTap={{ scale: 0.985, y: 0 }}
                        transition={{ type: 'spring', stiffness: 360, damping: 26 }}
                        className="bn-how-cta bn-how-cta--black-edge relative z-10 min-h-[46px] px-5 py-2.5 rounded-xl text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap cursor-pointer"
                      >
                        <span aria-hidden="true" className="bn-how-cta-sweep" />
                        <MapPin className="relative z-10 w-4 h-4 text-[#D9B44A]" />
                        <span className="relative z-10">{copy.contact.viewOnMaps}</span>
                        <ExternalLink className="relative z-10 w-3.5 h-3.5 text-white/80" />
                      </motion.a>
                    </div>
                  </motion.div>

                  <Suspense
                    fallback={
                      <div className="w-full h-[360px] sm:h-[420px] rounded-2xl border border-white/15 bg-[#0E0F12] flex items-center justify-center text-slate-300 text-sm">
                        {lang === 'en'
                          ? 'Loading Google Maps...'
                          : lang === 'ar'
                            ? 'جاري تحميل خرائط جوجل...'
                            : 'Chargement de Google Maps...'}
                      </div>
                    }
                  >
                    <AgencyGoogleMap settings={settings} lang={lang} />
                  </Suspense>
                </div>
              </MotionConfig>
            </section>
          </>
        )}
      </main>

      {/* ==================== FOOTER ==================== */}
      <footer className="bg-[#0A0A0A] text-slate-300 border-t border-white/10 pb-[calc(6.75rem+env(safe-area-inset-bottom,0px))] md:pb-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {/* Col 1: Brand */}
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => navigate('home')}
                className="w-[136px] h-[68px] bg-black rounded-xl p-1.5 border border-[#D9B44A]/55 flex items-center justify-center shrink-0 overflow-hidden shadow-xs cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D9B44A]/60"
              >
                <img
                  src={
                    !logoSrc ||
                    logoSrc === '/assets/aistudio/image_a286fff9.png' ||
                    logoSrc === '/assets/aistudio/Max_a_keep_logo_as_was__re__1__12b2e2f0.png' ||
                    logoSrc === '/assets/aistudio/bn_logo_wide.webp' ||
                    logoSrc === '/assets/bnloc-logo-wide-2x.png'
                      ? '/assets/aistudio/Max_a_keep_logo_as_was__re__1__12b2e2f0.png'
                      : logoSrc
                  }
                  alt={`${brandName} Marrakech Car Rental`}
                  loading="lazy"
                  decoding="async"
                  width={124}
                  height={56}
                  className="w-full h-full object-contain select-none"
                />
              </button>
              <p className="text-xs leading-relaxed text-neutral-300">{copy.footer.description}</p>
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

            {/* Col 3: OUR SERVICES */}
            <div className="space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
                {copy.footer.servicesHeading}
              </h3>
              <ul className="space-y-2 text-xs text-slate-300">
                {copy.footer.services.map((service) => (
                  <li key={service}>{service}</li>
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
                  <a
                    href={`tel:${(settings?.phone || '+212 777882400').replace(/\s+/g, '')}`}
                    dir="ltr"
                    className="hover:text-[#D9B44A] transition-colors"
                  >
                    {settings?.phone || '+212 777882400'}
                  </a>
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

          <div className="mt-10 pt-6 border-t border-white/10 flex flex-wrap items-center justify-center sm:justify-between gap-4 text-xs text-neutral-300">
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
      <MobileBottomNav
        activePage={page}
        labels={{
          home: copy.nav.mobileHome,
          fleet: copy.nav.mobileFleet,
          book: copy.nav.mobileBook,
          contact: copy.nav.mobileContact,
        }}
        whatsappUrl={waDirectUrl}
        onSelectPage={(tabId) =>
          tabId === 'book' ? handleStartBooking() : navigate(tabId)
        }
      />
    </div>
  );
}
