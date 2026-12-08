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

  return (
    <div ref={containerRef} className={`relative ${isOpen ? 'z-50' : ''}`}>
      <label
        htmlFor={id}
        className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1"
      >
        {label}
      </label>
      <button
        id={id}
        data-testid={testId || id}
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
        className={`w-full min-h-[42px] px-3 py-2 text-sm border rounded-xl bg-white text-[#0A0A0A] text-start flex items-center justify-between gap-2 focus:outline-none cursor-pointer transition-colors ${
          isOpen
            ? 'border-[#046C4E] ring-2 ring-[#046C4E]/20'
            : 'border-slate-200 focus:border-[#046C4E] focus:ring-2 focus:ring-[#046C4E]/20'
        }`}
      >
        <span className="truncate leading-snug">{selectedOption?.label ?? ''}</span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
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
          className="absolute start-0 top-full mt-1.5 z-50 w-full bg-white border border-slate-200 rounded-xl shadow-[0_10px_28px_rgba(10,10,10,0.12)] py-1.5 max-h-[300px] overflow-y-auto"
        >
          {options.map((opt, index) => {
            const isSelected = opt.value === value;
            const isHighlighted = index === highlightedIndex;
            const OptionIcon = opt.icon;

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
                    ? 'bg-[#046C4E]/10 text-[#046C4E] font-semibold'
                    : isHighlighted
                      ? 'bg-slate-50 text-[#0A0A0A] font-medium'
                      : 'text-slate-700 font-medium hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0 flex-1">
                  <OptionIcon
                    className="w-4 h-4 text-[#046C4E] shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span className="truncate leading-snug">{opt.label}</span>
                </span>
                {isSelected && (
                  <Check className="w-4 h-4 text-[#046C4E] shrink-0" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
