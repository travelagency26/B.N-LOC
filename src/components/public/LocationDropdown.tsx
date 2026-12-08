import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, MapPin } from 'lucide-react';
import { LOCATIONS, type LocationId, type LocationOption } from '../../data/locations';
import { renderBrandGold } from '../common/BrandGoldText';

export interface LocationDropdownProps {
  id: string;
  testId?: string;
  label: string;
  selectedId: LocationId | '';
  placeholder?: string;
  error?: string | null;
  onSelect: (loc: LocationOption) => void;
  showPrices?: boolean;
  getFeeMeta?: (loc: LocationOption) => { label: string; isFree: boolean };
  variant?: 'hero' | 'booking';
}

export function LocationDropdown({
  id,
  testId,
  label,
  selectedId,
  placeholder,
  error,
  onSelect,
  showPrices = false,
  getFeeMeta,
  variant = 'booking',
}: LocationDropdownProps) {
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(() =>
    Math.max(0, LOCATIONS.findIndex((l) => l.id === selectedId))
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const selectedLoc = LOCATIONS.find((l) => l.id === selectedId) || null;
  const SelectedIcon = selectedLoc ? selectedLoc.icon : MapPin;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [open]);

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlightedIndex(Math.max(0, LOCATIONS.findIndex((l) => l.id === selectedId)));
      } else {
        setHighlightedIndex((prev) => (prev + 1) % LOCATIONS.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlightedIndex(Math.max(0, LOCATIONS.findIndex((l) => l.id === selectedId)));
      } else {
        setHighlightedIndex((prev) => (prev <= 0 ? LOCATIONS.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (open) {
        e.preventDefault();
        const chosen = LOCATIONS[highlightedIndex];
        if (chosen) {
          onSelect(chosen);
          setOpen(false);
        }
      }
    } else if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        setOpen(false);
      }
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    if (window.innerWidth < 768) {
      containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [open]);

  const isHero = variant === 'hero';
  const labelCls = isHero
    ? 'block text-[11px] leading-4 font-bold uppercase tracking-wider text-white/85 mb-1.5'
    : 'block text-xs font-semibold text-slate-700 mb-1.5';

  const triggerStateCls = open
    ? isHero
      ? 'border-[#D9B44A] ring-2 ring-[#D9B44A]/30'
      : 'border-[#B9932C] ring-2 ring-[#D9B44A]/30'
    : error
      ? 'border-rose-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-500/25'
      : isHero
        ? 'border-white/15 focus:border-[#D9B44A] focus:ring-2 focus:ring-[#D9B44A]/30'
        : 'border-slate-200 focus:border-[#B9932C] focus:ring-2 focus:ring-[#D9B44A]/30';

  const triggerPaddingCls = isHero ? 'px-3 py-2' : 'px-3.5 py-2.5';
  const triggerBgTextCls = isHero ? 'bg-[#161616] text-white' : 'bg-white text-[#0A0A0A]';

  return (
    <div ref={containerRef} className={`relative ${open ? 'z-50' : ''}`}>
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      <button
        id={id}
        data-testid={testId || id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-invalid={Boolean(error)}
        aria-activedescendant={open ? `${listboxId}-opt-${highlightedIndex}` : undefined}
        onClick={() => {
          setOpen((prev) => {
            const next = !prev;
            if (next) {
              setHighlightedIndex(Math.max(0, LOCATIONS.findIndex((l) => l.id === selectedId)));
            }
            return next;
          });
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`w-full min-h-[44px] ${triggerPaddingCls} text-sm border rounded-xl ${triggerBgTextCls} text-start flex items-center justify-between gap-2 focus:outline-none cursor-pointer transition-colors ${triggerStateCls}`}
      >
        <span className="flex items-center gap-2.5 flex-1 min-w-0">
          <SelectedIcon
            className={`w-4 h-4 shrink-0 ${isHero ? 'text-[#D9B44A]' : 'text-[#B9932C]'}`}
            aria-hidden="true"
          />
          <span
            className={
              isHero
                ? `truncate leading-snug font-normal ${selectedLoc ? 'text-white' : 'text-slate-400'}`
                : `whitespace-normal break-words leading-snug ${selectedLoc ? 'text-[#0A0A0A]' : 'text-slate-400'}`
            }
          >
            {selectedLoc
              ? renderBrandGold(
                  selectedLoc.name,
                  'BN.LOC',
                  isHero ? 'text-[#D9B44A] font-semibold' : 'text-[#B9932C] font-bold'
                )
              : placeholder || label}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
            isHero ? 'text-white/70' : 'text-slate-400'
          } ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {error && (
        <p
          role="alert"
          data-testid={`${testId || id}-error`}
          className={`mt-1.5 text-xs font-medium ${isHero ? 'text-rose-400' : 'text-rose-600'}`}
        >
          {error}
        </p>
      )}

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-labelledby={id}
          data-testid={`${testId || id}-listbox`}
          className={`absolute start-0 top-full mt-1.5 z-50 w-full sm:min-w-[280px] rounded-xl py-1.5 max-h-[300px] overflow-y-auto border ${
            isHero
              ? 'bg-[#141414] border-[#D9B44A]/35 shadow-[0_16px_40px_rgba(0,0,0,0.65)]'
              : 'bg-white border-[#D9B44A]/40 shadow-[0_10px_28px_rgba(10,10,10,0.14)]'
          }`}
        >
          {LOCATIONS.map((loc, index) => {
            const isSelected = loc.id === selectedId;
            const isHighlighted = index === highlightedIndex;
            const feeMeta = showPrices && getFeeMeta ? getFeeMeta(loc) : null;
            const OptionIcon = loc.icon;

            const optionCls = isHero
              ? isSelected
                ? 'bg-[#D9B44A]/15 ring-1 ring-inset ring-[#D9B44A]/45 text-[#D9B44A] font-semibold'
                : isHighlighted
                  ? 'bg-white/10 text-white font-medium'
                  : 'text-slate-200 font-medium hover:bg-white/10'
              : isSelected
                ? 'bg-[#D9B44A]/15 ring-1 ring-inset ring-[#B9932C]/35 text-[#9A781F] font-semibold'
                : isHighlighted
                  ? 'bg-[#FAF6EE] text-[#0A0A0A] font-medium'
                  : 'text-slate-700 font-medium hover:bg-[#FAF6EE]';

            return (
              <button
                key={loc.id}
                id={`${listboxId}-opt-${index}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlightedIndex(index)}
                onClick={() => {
                  onSelect(loc);
                  setOpen(false);
                }}
                className={`w-full px-4 py-3 text-sm text-start flex items-center justify-between gap-3 transition-colors cursor-pointer ${optionCls}`}
              >
                <span className="flex items-center gap-2.5 flex-1 min-w-0">
                  <OptionIcon
                    className={`w-4 h-4 shrink-0 ${isHero ? 'text-[#D9B44A]' : 'text-[#B9932C]'}`}
                    aria-hidden="true"
                  />
                  <span className="whitespace-normal break-words leading-snug">
                    {renderBrandGold(
                      loc.name,
                      'BN.LOC',
                      isHero ? 'text-[#D9B44A] font-bold' : 'text-[#B9932C] font-bold'
                    )}
                  </span>
                </span>
                {feeMeta ? (
                  <span
                    className={`text-xs font-bold tabular-nums shrink-0 ${
                      isHero
                        ? feeMeta.isFree
                          ? 'text-[#D9B44A]'
                          : 'text-slate-300'
                        : feeMeta.isFree
                          ? 'text-[#046C4E]'
                          : 'text-slate-600'
                    }`}
                  >
                    {feeMeta.label}
                  </span>
                ) : (
                  isSelected && (
                    <Check
                      className={`w-4 h-4 shrink-0 ${isHero ? 'text-[#D9B44A]' : 'text-[#B9932C]'}`}
                      aria-hidden="true"
                    />
                  )
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
