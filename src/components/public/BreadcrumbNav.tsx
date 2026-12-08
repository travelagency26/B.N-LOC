import { ChevronRight } from 'lucide-react';
import type { BreadcrumbItem } from '../../seo/seoConfig';

interface BreadcrumbNavProps {
  items: BreadcrumbItem[];
  onNavigatePath: (path: string) => void;
  variant?: 'light' | 'dark';
}

export function BreadcrumbNav({
  items,
  onNavigatePath,
  variant = 'light',
}: BreadcrumbNavProps) {
  if (!items || items.length <= 1) return null;

  const isDark = variant === 'dark';

  return (
    <nav
      aria-label="Breadcrumb"
      className={`text-xs ${isDark ? 'text-slate-300' : 'text-slate-500'}`}
    >
      <ol className="flex flex-wrap items-center gap-1.5 justify-start">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={`${item.path}-${idx}`} className="inline-flex items-center gap-1.5">
              {idx > 0 && (
                <ChevronRight
                  className={`w-3.5 h-3.5 rtl:rotate-180 ${
                    isDark ? 'text-slate-500' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
              )}
              {isLast ? (
                <span
                  aria-current="page"
                  className={
                    isDark
                      ? 'font-semibold text-[#D9B44A]'
                      : 'font-semibold text-[#0A0A0A]'
                  }
                >
                  {item.name}
                </span>
              ) : (
                <a
                  href={item.path}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigatePath(item.path);
                  }}
                  className={
                    isDark
                      ? 'hover:text-[#D9B44A] transition-colors'
                      : 'hover:text-[#046C4E] transition-colors'
                  }
                >
                  {item.name}
                </a>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
