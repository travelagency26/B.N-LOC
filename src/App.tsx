import { Suspense, lazy, useEffect, useState } from 'react';
import { PublicSite } from './components/public/PublicSite';
import { mountGlobalLenis, resizeLenis, scrollToTop } from './lib/lenis';

const AdminApp = lazy(() =>
  import('./components/admin/AdminApp').then((m) => ({ default: m.AdminApp }))
);

function isAdminPath(pathname: string): boolean {
  return (
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname === '/login' ||
    pathname.startsWith('/login/')
  );
}

export default function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    return mountGlobalLenis();
  }, []);

  useEffect(() => {
    const raf = requestAnimationFrame(() => resizeLenis());
    return () => cancelAnimationFrame(raf);
  }, [pathname]);

  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname);
      requestAnimationFrame(() => resizeLenis());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (to: string) => {
    if (window.location.pathname !== to) {
      window.history.pushState({}, '', to);
      setPathname(to);
      scrollToTop({ immediate: true });
    }
  };

  const quotaBanner = gmpQuotaExceeded ? (
    <div
      role="alert"
      className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm"
    >
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  if (isAdminPath(pathname)) {
    return (
      <>
        {quotaBanner}
        <Suspense
          fallback={
            <div className="min-h-screen bg-[linear-gradient(90deg,#8399A2,#EEF2F3)] flex items-center justify-center text-slate-800 text-sm">
              Chargement...
            </div>
          }
        >
          <AdminApp onBackToSite={() => navigate('/')} />
        </Suspense>
      </>
    );
  }

  return (
    <>
      {quotaBanner}
      <PublicSite onOpenAdmin={() => navigate('/admin')} />
    </>
  );
}
