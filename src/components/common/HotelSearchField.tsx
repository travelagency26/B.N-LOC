import { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Home, Search, X } from 'lucide-react';
import {
  searchHotelsAndRiads,
  type HotelRiadEntry,
} from '../../data/hotelsAndRiads';

export interface HotelSearchFieldProps {
  id: string;
  testId: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (nextVal: string) => void;
  error?: string | null;
  variant?: 'booking' | 'hero';
  required?: boolean;
}

export function HotelSearchField({
  id,
  testId,
  label,
  placeholder,
  value,
  onChange,
  error = null,
  variant = 'booking',
  required = true,
}: HotelSearchFieldProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const hasQuery = value.trim().length >= 1;
  const isHero = variant === 'hero';

  const { hotels, riads } = useMemo(
    () => (hasQuery ? searchHotelsAndRiads(value, 6) : { hotels: [], riads: [] }),
    [hasQuery, value]
  );

  const flatSuggestions = useMemo<HotelRiadEntry[]>(
    () => [...hotels, ...riads],
    [hotels, riads]
  );

  const showDropdown = isOpen && hasQuery;

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [isOpen]);

  const handleSelectHotel = (hotelName: string) => {
    onChange(hotelName);
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      if (!hasQuery) return;
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(flatSuggestions.length > 0 ? 0 : -1);
      } else if (flatSuggestions.length > 0) {
        setActiveIndex((prev) => (prev + 1) % flatSuggestions.length);
      }
    } else if (e.key === 'ArrowUp') {
      if (!hasQuery || flatSuggestions.length === 0) return;
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(flatSuggestions.length - 1);
      } else {
        setActiveIndex((prev) => (prev <= 0 ? flatSuggestions.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter') {
      if (showDropdown && activeIndex >= 0 && flatSuggestions[activeIndex]) {
        e.preventDefault();
        handleSelectHotel(flatSuggestions[activeIndex].name);
      }
    } else if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        setIsOpen(false);
        setActiveIndex(-1);
      }
    }
  };

  const labelCls = isHero
    ? 'block text-[11px] leading-4 font-bold uppercase tracking-wider text-white/85 mb-1.5'
    : 'block text-xs font-semibold text-slate-700 mb-1.5';

  const inputCls = isHero
    ? `w-full min-h-[44px] ps-10 pe-10 py-2 text-sm bg-[#161616]/85 backdrop-blur-[12px] text-white placeholder:text-slate-400 border rounded-xl focus:outline-none focus:ring-2 transition-colors ${
        error
          ? 'border-rose-400 focus:border-rose-400 focus:ring-rose-500/25'
          : 'border-white/15 focus:border-[#D9B44A] focus:ring-[#D9B44A]/30'
      }`
    : `w-full min-h-[44px] ps-10 pe-10 py-2.5 text-sm bg-white text-[#0A0A0A] placeholder:text-slate-400 border rounded-xl focus:outline-none focus:ring-2 transition-colors ${
        error
          ? 'border-rose-400 focus:border-rose-400 focus:ring-rose-500/20'
          : 'border-slate-200 focus:border-[#B9932C] focus:ring-[#D9B44A]/30'
      }`;

  const renderCategoryGroup = (
    title: string,
    items: HotelRiadEntry[],
    startOffset: number,
    Icon: typeof Building2
  ) => {
    if (items.length === 0) return null;
    return (
      <div>
        <div
          className={`px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider border-b ${
            isHero
              ? 'text-[#D9B44A] bg-[#1C1C1C]/80 border-white/10'
              : 'text-[#B9932C] bg-[#FAF6EE]/90 border-slate-100'
          }`}
        >
          {title}
        </div>
        {items.map((entry, idx) => {
          const flatIdx = startOffset + idx;
          const isActive = flatIdx === activeIndex;
          return (
            <button
              key={`${entry.category}:${entry.name}`}
              type="button"
              role="option"
              aria-selected={isActive}
              onMouseEnter={() => setActiveIndex(flatIdx)}
              onMouseDown={(e) => {
                e.preventDefault();
              }}
              onClick={() => handleSelectHotel(entry.name)}
              className={`w-full px-3.5 py-2.5 text-start flex items-start gap-2.5 transition-colors cursor-pointer ${
                isHero
                  ? isActive
                    ? 'bg-[#D9B44A]/15 text-[#D9B44A]'
                    : 'text-slate-200 hover:bg-white/10'
                  : isActive
                    ? 'bg-[#FAF6EE] text-[#0A0A0A]'
                    : 'text-slate-700 hover:bg-[#FAF6EE]/70'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 mt-0.5 ${isHero ? 'text-[#D9B44A]' : 'text-[#B9932C]'}`}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <div
                  className={`font-semibold text-sm whitespace-normal break-words leading-snug ${
                    isHero
                      ? isActive
                        ? 'text-[#D9B44A]'
                        : 'text-white'
                      : isActive
                        ? 'text-[#9A781F]'
                        : 'text-[#0A0A0A]'
                  }`}
                >
                  {entry.name}
                </div>
                <div
                  className={`text-xs whitespace-normal break-words leading-snug mt-0.5 ${
                    isHero ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  {entry.area}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div ref={containerRef} className={`relative ${showDropdown ? 'z-50' : ''}`}>
      <label htmlFor={id} className={labelCls}>
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      <div className="relative">
        <Search
          className={`w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${
            isHero ? 'text-[#D9B44A]' : 'text-[#B9932C]'
          }`}
        />
        <input
          ref={inputRef}
          id={id}
          data-testid={testId}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-required={required}
          aria-invalid={Boolean(error)}
          autoComplete="off"
          placeholder={placeholder}
          value={value}
          onFocus={() => {
            if (hasQuery) setIsOpen(true);
          }}
          onChange={(e) => {
            const next = e.target.value;
            onChange(next);
            setIsOpen(next.trim().length >= 1);
            setActiveIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          className={inputCls}
        />
        {value.length > 0 && (
          <button
            type="button"
            aria-label="Clear"
            data-testid={`${testId}-clear`}
            onClick={() => {
              onChange('');
              setIsOpen(false);
              setActiveIndex(-1);
              inputRef.current?.focus();
            }}
            className={`w-7 h-7 rounded-lg absolute end-2 top-1/2 -translate-y-1/2 flex items-center justify-center cursor-pointer ${
              isHero
                ? 'text-slate-400 hover:text-white hover:bg-white/10'
                : 'text-slate-400 hover:text-[#0A0A0A] hover:bg-slate-100'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {showDropdown && (
          <div
            role="listbox"
            data-testid={`${testId}-listbox`}
            className={`absolute start-0 top-full mt-1.5 z-50 w-full sm:min-w-[290px] rounded-2xl py-1 max-h-72 overflow-y-auto ${
              isHero
                ? 'border backdrop-blur-[12px] bg-[#141414]/90 border-[#D9B44A]/35 shadow-[0_16px_40px_rgba(0,0,0,0.65)]'
                : 'bn-dropdown-opaque-glass'
            }`}
          >
            {flatSuggestions.length > 0 ? (
              <>
                {renderCategoryGroup('Hotels & Resorts', hotels, 0, Building2)}
                {renderCategoryGroup('Riads', riads, hotels.length, Home)}
              </>
            ) : (
              <div
                className={`px-3.5 py-2.5 text-xs whitespace-normal break-words leading-relaxed ${
                  isHero ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                Not in our list? Keep typing your hotel or riad name
              </div>
            )}
          </div>
        )}
      </div>

      {error && (
        <p
          role="alert"
          data-testid={`${testId}-error`}
          className={`mt-1.5 text-xs font-medium ${isHero ? 'text-rose-400' : 'text-rose-600'}`}
        >
          {error}
        </p>
      )}
    </div>
  );
}
