import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface NavDropdownOption<T extends string> {
  value: T;
  code: string;
  label: string;
  secondary?: string;
  lang?: string;
  icon: ReactNode;
}

export interface NavDropdownProps<T extends string> {
  id: string;
  testId?: string;
  ariaLabel: string;
  value: T;
  options: readonly NavDropdownOption<T>[];
  onChange: (nextValue: T) => void;
  triggerIcon: ReactNode;
  hideTriggerIconOnMobile?: boolean;
  panelMinWidthClass?: string;
}

export function NavDropdown<T extends string>({
  id,
  testId,
  ariaLabel,
  value,
  options,
  onChange,
  triggerIcon,
  hideTriggerIconOnMobile = false,
  panelMinWidthClass = 'min-w-[200px]',
}: NavDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(() =>
    Math.max(0, options.findIndex((o) => o.value === value))
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const selectedOption = options.find((o) => o.value === value) || options[0];

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;

    const updatePosition = () => {
      panel.style.setProperty('--bn-dropdown-shift', '0px');
      const rect = panel.getBoundingClientRect();
      const margin = 12;
      const vw = window.innerWidth;
      let shift = 0;

      if (rect.left < margin) {
        shift = margin - rect.left;
      } else if (rect.right > vw - margin) {
        shift = vw - margin - rect.right;
      }

      if (shift !== 0) {
        panel.style.setProperty('--bn-dropdown-shift', `${Math.round(shift)}px`);
      }
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('resize', updatePosition);
    };
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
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
  }, [open]);

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlightedIndex(Math.max(0, options.findIndex((o) => o.value === value)));
      } else {
        setHighlightedIndex((prev) => (prev + 1) % options.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlightedIndex(Math.max(0, options.findIndex((o) => o.value === value)));
      } else {
        setHighlightedIndex((prev) => (prev <= 0 ? options.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (open) {
        e.preventDefault();
        const chosen = options[highlightedIndex];
        if (chosen) {
          onChange(chosen.value);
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

  return (
    <div ref={containerRef} className={`relative ${open ? 'z-50' : ''}`}>
      <button
        id={id}
        data-testid={testId || id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={open ? `${listboxId}-opt-${highlightedIndex}` : undefined}
        onClick={() => {
          setOpen((prev) => {
            const next = !prev;
            if (next) {
              setHighlightedIndex(Math.max(0, options.findIndex((o) => o.value === value)));
            }
            return next;
          });
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`h-8 sm:h-9 px-2 sm:px-3 rounded-full bg-white/[0.07] hover:bg-white/[0.13] backdrop-blur-[12px] border text-[11px] sm:text-xs font-semibold text-white inline-flex items-center gap-1 sm:gap-1.5 focus:outline-none cursor-pointer transition-colors ${
          open
            ? 'border-[#D9B44A]/80 ring-2 ring-[#D9B44A]/30 bg-white/[0.14]'
            : 'border-white/15 hover:border-white/30 focus:ring-2 focus:ring-white/25 focus:border-white/40'
        }`}
      >
        <span
          className={`text-[#D9B44A] shrink-0 items-center justify-center ${
            hideTriggerIconOnMobile ? 'hidden sm:inline-flex' : 'inline-flex'
          }`}
          aria-hidden="true"
        >
          {triggerIcon}
        </span>
        <span className="font-bold tracking-wide text-white">{selectedOption.code}</span>
        <ChevronDown
          className={`w-3 h-3 text-zinc-300 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          ref={panelRef}
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          data-testid={`${testId || id}-listbox`}
          className={`bn-nav-dropdown-panel absolute end-0 top-full mt-2 z-50 ${panelMinWidthClass} max-w-[calc(100vw-1.5rem)] rounded-2xl bg-[#18181B]/95 backdrop-blur-[16px] border border-white/15 shadow-[0_16px_38px_rgba(0,0,0,0.55)] py-1.5 overflow-hidden`}
        >
          {options.map((opt, index) => {
            const isSelected = opt.value === value;
            const isHighlighted = index === highlightedIndex;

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
                className={`w-full min-h-[44px] px-3.5 py-2.5 text-xs text-start flex items-center justify-between gap-3 transition-colors cursor-pointer border-s-2 ${
                  isSelected
                    ? 'border-[#D4AF37] bg-[rgba(212,169,53,0.15)] text-[#D4AF37] font-semibold'
                    : isHighlighted
                      ? 'border-transparent bg-[rgba(212,169,53,0.15)] text-white font-medium'
                      : 'border-transparent text-slate-100 hover:bg-[rgba(212,169,53,0.15)] font-medium'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="shrink-0 flex items-center justify-center" aria-hidden="true">
                    {opt.icon}
                  </span>
                  <span
                    lang={opt.lang}
                    className={`truncate ${
                      opt.lang === 'ar' ? 'font-[Cairo,sans-serif] text-[13px]' : ''
                    } ${isSelected ? 'text-[#D4AF37]' : 'text-white'}`}
                  >
                    {opt.label}
                  </span>
                  {opt.secondary && (
                    <span
                      className={`text-[11px] font-medium shrink-0 ${
                        isSelected ? 'text-[#D4AF37]/85' : 'text-slate-400'
                      }`}
                    >
                      {opt.secondary}
                    </span>
                  )}
                </span>
                {isSelected && (
                  <Check className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
