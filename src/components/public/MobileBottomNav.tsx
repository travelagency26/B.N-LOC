import { useEffect, useRef, useState } from 'react';
import { CalendarCheck, Car, Home, MessageCircle, Phone } from 'lucide-react';

export interface MobileBottomNavProps {
  activePage: string;
  labels: {
    home: string;
    fleet: string;
    book: string;
    contact: string;
  };
  whatsappUrl: string;
  onSelectPage: (page: 'home' | 'fleet' | 'book' | 'contact') => void;
}

const MOBILE_MAX_WIDTH_QUERY = '(max-width: 768px)';
const TOP_SHOW_THRESHOLD_PX = 50;
const BOTTOM_SHOW_OFFSET_PX = 20;
const SCROLL_DELTA_THRESHOLD_PX = 10;

function isFormControlFocused(): boolean {
  const active = document.activeElement;
  if (!active) return false;
  const tag = active.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function MobileBottomNav({
  activePage,
  labels,
  whatsappUrl,
  onSelectPage,
}: MobileBottomNavProps) {
  const [hidden, setHidden] = useState(false);

  const lastScrollYRef = useRef(0);
  const rafIdRef = useRef<number | null>(null);
  const inputFocusedRef = useRef(false);

  useEffect(() => {
    setHidden(false);
    lastScrollYRef.current =
      typeof window !== 'undefined' ? Math.max(0, window.scrollY || 0) : 0;
  }, [activePage]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const mobileQuery = window.matchMedia(MOBILE_MAX_WIDTH_QUERY);
    lastScrollYRef.current = Math.max(0, window.scrollY || window.pageYOffset || 0);
    inputFocusedRef.current = isFormControlFocused();

    const evaluateVisibility = () => {
      rafIdRef.current = null;

      if (!mobileQuery.matches) {
        setHidden(false);
        return;
      }

      if (inputFocusedRef.current || isFormControlFocused()) {
        setHidden(false);
        return;
      }

      const currentY = Math.max(0, window.scrollY || window.pageYOffset || 0);
      const viewportH = window.innerHeight;
      const docHeight = document.documentElement.scrollHeight;
      const maxScroll = Math.max(0, docHeight - viewportH);

      if (
        currentY <= TOP_SHOW_THRESHOLD_PX ||
        (maxScroll > 0 && currentY + viewportH >= docHeight - BOTTOM_SHOW_OFFSET_PX)
      ) {
        setHidden(false);
        lastScrollYRef.current = currentY;
        return;
      }

      const delta = currentY - lastScrollYRef.current;

      if (Math.abs(delta) < SCROLL_DELTA_THRESHOLD_PX) {
        return;
      }

      if (delta > 0) {
        setHidden(true);
      } else {
        setHidden(false);
      }

      lastScrollYRef.current = currentY;
    };

    const onScroll = () => {
      if (rafIdRef.current !== null) return;
      rafIdRef.current = window.requestAnimationFrame(evaluateVisibility);
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        inputFocusedRef.current = true;
        setHidden(false);
      }
    };

    const onFocusOut = () => {
      window.setTimeout(() => {
        inputFocusedRef.current = isFormControlFocused();
      }, 0);
    };

    const onMediaChange = () => {
      if (!mobileQuery.matches) {
        setHidden(false);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    mobileQuery.addEventListener('change', onMediaChange);

    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      mobileQuery.removeEventListener('change', onMediaChange);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, []);

  const items = [
    { id: 'home', label: labels.home, icon: Home },
    { id: 'fleet', label: labels.fleet, icon: Car },
    { id: 'book', label: labels.book, icon: CalendarCheck },
    { id: 'contact', label: labels.contact, icon: Phone },
  ] as const;

  return (
    <>
      {/* Ambient refraction backdrop layer behind the floating glass bar */}
      <div
        aria-hidden="true"
        className={`bn-mobile-glass-refraction md:hidden ${
          hidden ? 'bn-mobile-glass-refraction--hidden' : ''
        }`}
      />

      {/* Floating liquid glass mobile navigation bar */}
      <nav
        aria-label="Mobile navigation"
        aria-hidden={hidden || undefined}
        className={`bn-mobile-bottom-nav md:hidden fixed z-40 grid grid-cols-5 items-center ${
          hidden ? 'bn-mobile-bottom-nav--hidden' : ''
        }`}
      >
        {items.map((tab) => {
          const Icon = tab.icon;
          const active =
            activePage === tab.id || (tab.id === 'fleet' && activePage === 'detail');
          return (
            <button
              key={tab.id}
              type="button"
              tabIndex={hidden ? -1 : undefined}
              onClick={() => onSelectPage(tab.id)}
              className={`bn-mobile-nav-item flex flex-col items-center justify-center gap-0.5 text-[11px] cursor-pointer ${
                active
                  ? 'bn-mobile-nav-item--active font-bold text-[#FACC15]'
                  : 'text-slate-100 hover:text-[#FACC15] font-medium'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noreferrer"
          tabIndex={hidden ? -1 : undefined}
          className="bn-mobile-nav-item flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-[#25D366] hover:text-[#2EE673]"
        >
          <MessageCircle className="w-5 h-5" />
          <span>WhatsApp</span>
        </a>
      </nav>
    </>
  );
}
