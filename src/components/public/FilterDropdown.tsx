import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, type LucideIcon } from 'lucide-react';

export interface FilterDropdownOption<T extends string = string> {
  value: T;
  label: string;
  icon: LucideIcon;
}

export interface FilterDropdownProps<T extends string = string> {
  id: string;
  testId?: string;
  label: string;
  value: T;
  options: readonly FilterDropdownOption<T>[];
  onChange: (nextValue: T) => void;
  open?: boolean;
  onOpenChange?: (nextOpen: boolean) => void;
}

export function FilterDropdown<T extends string = string>({
  id,
  testId,
  label,
  value,
  options,
  onChange,
  open: openProp,
  onOpenChange,
}: FilterDropdownProps<T>) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = openProp !== undefined ? openProp : internalOpen;

  const setOpen = (next: boolean) => {
    if (openProp === undefined) {
      setInternalOpen(next);
    }
    onOpenChange?.(next);
  };

  const [highlightedIndex, setHighlightedIndex] = useState<number>(() =>
    Math.max(0, options.findIndex((o) => o.value === value))
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const selectedOption = options.find((o) => o.value === value) || options[0];

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleGlobalKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleGlobalKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleGlobalKey);
    };
  }, [isOpen]);

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setHighlightedIndex(Math.max(0, options.findIndex((o) => o.value === value)));
        setOpen(true);
      } else {
        setHighlightedIndex((prev) => (prev + 1) % options.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        setHighlightedIndex(Math.max(0, options.findIndex((o) => o.value === value)));
        setOpen(true);
      } else {
        setHighlightedIndex((prev) => (prev <= 0 ? options.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (isOpen) {
        e.preventDefault();
        const chosen = options[highlightedIndex];
        if (chosen) {
          onChange(chosen.value);
          setOpen(false);
        }
      }
    } else if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        setOpen(false);
      }
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const getOptionIconColor = (val: string) => {
    const lower = val.toLowerCase();
    if (
      lower.includes('family') ||
      lower.includes('familiale') ||
      lower.includes('عائلية')
    ) {
      return '#ffffff';
    }
    if (lower === 'all' || lower.includes('tous') || lower.includes('toutes')) return '#046146';
    if (lower.includes('compact') || lower.includes('automatique')) return '#0284c7'; // blue
    if (lower.includes('suv') || lower.includes('diesel')) return '#ea580c'; // orange
    if (lower.includes('manual') || lower.includes('manuelle')) return '#64748b'; // grey
    if (lower.includes('price_asc') || lower.includes('asc')) return '#dc2626'; // red
    if (lower.includes('price_desc') || lower.includes('desc')) return '#16a34a'; // green
    if (lower.includes('essence') || lower.includes('petrol') || lower.includes('pétrole')) return '#ca8a04'; // yellow
    if (lower.includes('hybride') || lower.includes('hybrid') || lower.includes('économique') || lower.includes('economique')) return '#16a34a'; // green
    if (lower.includes('luxe') || lower.includes('premium')) return '#9333ea'; // purple
    if (lower.includes('électrique') || lower.includes('electrique')) return '#06b6d4'; // cyan
    return '#B9932C';
  };

  const SelectedIcon = selectedOption?.icon;
  const selectedIconColor = getOptionIconColor(selectedOption?.value || '');

  return (
    <div ref={containerRef} className={`relative ${isOpen ? 'z-50' : ''}`}>
      <label
        htmlFor={id}
        className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5"
      >
        {label}
      </label>
      <button
        id={id}
        data-testid={testId || id}
        data-open={isOpen ? 'true' : 'false'}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-activedescendant={isOpen ? `${listboxId}-opt-${highlightedIndex}` : undefined}
        onClick={() => {
          const next = !isOpen;
          if (next) {
            setHighlightedIndex(Math.max(0, options.findIndex((o) => o.value === value)));
          }
          setOpen(next);
        }}
        onKeyDown={handleTriggerKeyDown}
        className="bn-fleet-neu-control w-full min-h-[42px] px-3 py-2 text-sm rounded-xl text-white text-start flex items-center justify-between gap-2 cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0 flex-1">
          {SelectedIcon && (
            <SelectedIcon
              className="w-4 h-4 shrink-0"
              style={{ color: selectedIconColor }}
              strokeWidth={1.85}
              aria-hidden="true"
            />
          )}
          <span className="truncate leading-snug font-medium text-white">{selectedOption?.label ?? ''}</span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-white' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-labelledby={id}
          data-testid={`${testId || id}-listbox`}
          onMouseLeave={() =>
            setHighlightedIndex(Math.max(0, options.findIndex((o) => o.value === value)))
          }
          className="absolute start-0 top-full mt-1.5 z-50 w-full bg-[#161720]/98 backdrop-blur-[16px] border border-white/15 rounded-xl shadow-[0_18px_44px_rgba(0,0,0,0.7)] py-1.5 max-h-[300px] overflow-y-auto"
        >
          {options.map((opt, index) => {
            const isSelected = opt.value === value;
            const isHighlighted = index === highlightedIndex;
            const OptionIcon = opt.icon;
            const iconColor = getOptionIconColor(opt.value);

            return (
              <button
                key={opt.value}
                id={`${listboxId}-opt-${index}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                data-testid={`${testId || id}-opt-${opt.value}`}
                onMouseEnter={() => setHighlightedIndex(index)}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full px-4 py-3 text-sm text-start flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-white/12 text-white font-bold'
                    : isHighlighted
                      ? 'bg-white/8 text-slate-100 font-semibold'
                      : 'text-slate-300 font-medium hover:bg-white/6 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0 flex-1">
                  <OptionIcon
                    className="w-4 h-4 shrink-0"
                    style={{ color: iconColor }}
                    strokeWidth={1.85}
                    aria-hidden="true"
                  />
                  <span className="truncate leading-snug">{opt.label}</span>
                </span>
                {isSelected && (
                  <Check className="w-4 h-4 text-[#34d399] shrink-0" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
