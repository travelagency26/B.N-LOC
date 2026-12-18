import { Suspense, lazy, useEffect, useState } from 'react';
import { PublicSite } from './components/public/PublicSite';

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

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (to: string) => {
    if (window.location.pathname !== to) {
      window.history.pushState({}, '', to);
      setPathname(to);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  if (isAdminPath(pathname)) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[linear-gradient(90deg,#8399A2,#EEF2F3)] flex items-center justify-center text-slate-800 text-sm">
            Chargement...
          </div>
        }
      >
        <AdminApp onBackToSite={() => navigate('/')} />
      </Suspense>
    );
  }

  return <PublicSite onOpenAdmin={() => navigate('/admin')} />;
}
