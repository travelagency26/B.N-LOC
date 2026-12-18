import { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Car,
  ClipboardList,
  CalendarDays,
  Users,
  Settings,
  Building2,
  ExternalLink,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import type { AdminUser } from '../../types/rental';
import { apiFetch, clearAdminAuthToken, onAdminUnauthorized } from '../../lib/api';
import { AdminLogin } from './AdminLogin';
import { DashboardOverview } from './DashboardOverview';
import { VehiclesManager } from './VehiclesManager';
import { ReservationsManager } from './ReservationsManager';
import { BookingCalendar } from './BookingCalendar';
import { CustomersManager } from './CustomersManager';
import { SettingsManager } from './SettingsManager';
import { HotelsRiadsManager } from './HotelsRiadsManager';
import { ReservationDetailModal } from './ReservationDetailModal';
import { SeoHeadManager } from '../public/SeoHeadManager';
import type { ParsedRoute } from '../../seo/seoConfig';

const ADMIN_SEO_ROUTE: ParsedRoute = {
  lang: 'fr',
  explicitLangInUrl: false,
  kind: 'admin',
  canonicalPath: '/admin',
  basePath: '/admin',
  indexable: false,
};

type AdminSection =
  | 'dashboard'
  | 'vehicles'
  | 'hotels_riads'
  | 'reservations'
  | 'calendar'
  | 'customers'
  | 'settings';

interface AdminAppProps {
  onBackToSite: () => void;
}

export function AdminApp({ onBackToSite }: AdminAppProps) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [section, setSection] = useState<AdminSection>('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openReservationId, setOpenReservationId] = useState<number | null>(null);
  const [refreshSignal, setRefreshSignal] = useState(0);

  useEffect(() => {
    document.documentElement.lang = 'fr';
    document.documentElement.dir = 'ltr';
    const unsubscribe = onAdminUnauthorized(() => {
      setUser(null);
    });
    apiFetch<{ authenticated: boolean; user: AdminUser }>('/api/admin/me')
      .then((res) => {
        if (res.authenticated && res.user) {
          setUser(res.user);
        } else {
          clearAdminAuthToken();
          setUser(null);
        }
      })
      .catch(() => {
        clearAdminAuthToken();
        setUser(null);
      })
      .finally(() => setAuthChecked(true));
    return unsubscribe;
  }, []);

  const handleLogout = async () => {
    await apiFetch('/api/admin/logout', { method: 'POST' }).catch(() => {});
    clearAdminAuthToken();
    setUser(null);
  };

  if (!authChecked) {
    return (
      <>
        <SeoHeadManager route={ADMIN_SEO_ROUTE} />
        <div className="bn-admin-surface min-h-screen bg-[linear-gradient(90deg,#8399A2,#EEF2F3)] flex items-center justify-center text-slate-800 text-sm">
          Vérification de session...
        </div>
      </>
    );
  }

  if (!user) {
    return (
      <>
        <SeoHeadManager route={ADMIN_SEO_ROUTE} />
        <AdminLogin onSuccess={(u) => setUser(u)} onBackToSite={onBackToSite} />
      </>
    );
  }

  const navItems: Array<{ id: AdminSection; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
    { id: 'vehicles', label: 'Voitures', icon: Car },
    { id: 'hotels_riads', label: 'Hôtels & Riads', icon: Building2 },
    { id: 'reservations', label: 'Réservations', icon: ClipboardList },
    { id: 'calendar', label: 'Calendrier', icon: CalendarDays },
    { id: 'customers', label: 'Clients', icon: Users },
    { id: 'settings', label: 'Paramètres', icon: Settings },
  ];

  const triggerRefresh = () => setRefreshSignal((n) => n + 1);

  const SidebarContent = (
    <div className="h-full flex flex-col bg-[#0A0A0A] border-r border-white/10 text-white">
      <div className="px-5 py-5 flex items-center justify-between border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="w-[88px] h-[44px] bg-black rounded-xl p-1 border border-[#D9B44A]/55 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
            <img
              src="/assets/bnloc-logo-wide-2x.png"
              alt="BN.LOC"
              width={61}
              height={28}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-extrabold tracking-tight text-white">
              BN<span className="text-[#D9B44A]">.</span>LOC
            </div>
            <div className="text-[11px] text-[#eef2f3]">Location de Voiture</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Fermer le menu"
          className="lg:hidden p-1.5 rounded-lg text-[#eef2f3] hover:bg-white/10 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Menu administration" className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#046C4E] text-white font-semibold'
                  : 'text-[#eef2f3] hover:text-white hover:bg-white/10'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-3">
        <div className="px-1">
          <div className="text-xs font-bold text-white truncate">
            <span className="text-[#D9B44A]">BN.LOC</span> Admin
          </div>
          <div className="text-[11px] text-[#eef2f3] truncate">admin@bnloc.com</div>
        </div>

        <div className="space-y-1">
          <button
            type="button"
            onClick={onBackToSite}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[#eef2f3] hover:text-white hover:bg-white/10 text-xs font-medium cursor-pointer transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#D9B44A]" />
            Voir le site
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[#eef2f3] hover:text-rose-300 hover:bg-rose-500/15 text-xs font-medium cursor-pointer transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Déconnexion
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="bn-admin-surface min-h-screen bg-[linear-gradient(90deg,#8399A2,#EEF2F3)] text-[#0A0A0A] flex">
      <SeoHeadManager route={ADMIN_SEO_ROUTE} />
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full">{SidebarContent}</div>
          <button
            type="button"
            aria-label="Fermer l'arrière-plan"
            onClick={() => setMobileOpen(false)}
            className="flex-1 bg-black/50 backdrop-blur-[12px]"
          />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-30 bg-[#0A0A0A]/90 backdrop-blur-[12px] text-white px-3.5 h-[52px] flex items-center justify-between border-b border-white/15">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Ouvrir la navigation admin"
            className="w-11 h-11 rounded-lg hover:bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-bold text-sm text-[#D9B44A] truncate">
            {navItems.find((i) => i.id === section)?.label || 'BN.LOC Admin'}
          </span>
          <button
            type="button"
            onClick={onBackToSite}
            className="min-h-[40px] px-2.5 rounded-lg text-xs font-medium text-[#eef2f3] hover:text-white hover:bg-white/10 cursor-pointer"
          >
            Site
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {section === 'dashboard' && (
            <DashboardOverview
              refreshSignal={refreshSignal}
              onViewAllReservations={() => setSection('reservations')}
              onOpenReservation={(id) => setOpenReservationId(id)}
            />
          )}
          {section === 'vehicles' && (
            <VehiclesManager
              refreshSignal={refreshSignal}
              onDataChanged={triggerRefresh}
              onOpenReservation={(id) => setOpenReservationId(id)}
            />
          )}
          {section === 'hotels_riads' && <HotelsRiadsManager />}
          {section === 'reservations' && (
            <ReservationsManager
              refreshSignal={refreshSignal}
              onDataChanged={triggerRefresh}
              onOpenReservation={(id) => setOpenReservationId(id)}
            />
          )}
          {section === 'calendar' && (
            <BookingCalendar
              refreshSignal={refreshSignal}
              onOpenReservation={(id) => setOpenReservationId(id)}
              onDataChanged={triggerRefresh}
            />
          )}
          {section === 'customers' && (
            <CustomersManager
              refreshSignal={refreshSignal}
              onOpenReservation={(id) => setOpenReservationId(id)}
            />
          )}
          {section === 'settings' && <SettingsManager />}
        </main>
      </div>

      <nav
        aria-label="Navigation rapide administration"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-[58px] bg-[#0A0A0A]/90 backdrop-blur-[12px] border-t border-white/15 grid grid-cols-5 px-1"
      >
        {(
          [
            { id: 'dashboard', label: 'Accueil', icon: LayoutDashboard },
            { id: 'vehicles', label: 'Voitures', icon: Car },
            { id: 'reservations', label: 'Résa', icon: ClipboardList },
            { id: 'calendar', label: 'Agenda', icon: CalendarDays },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] rounded-lg cursor-pointer transition-colors ${
                active ? 'text-[#D9B44A] font-bold' : 'text-[#eef2f3] font-medium hover:text-white'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] rounded-lg cursor-pointer transition-colors ${
            section === 'customers' || section === 'settings' || section === 'hotels_riads'
              ? 'text-[#D9B44A] font-bold'
              : 'text-[#eef2f3] font-medium hover:text-white'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span>Plus</span>
        </button>
      </nav>

      {openReservationId !== null && (
        <ReservationDetailModal
          reservationId={openReservationId}
          onClose={() => setOpenReservationId(null)}
          onUpdated={triggerRefresh}
        />
      )}
    </div>
  );
}
