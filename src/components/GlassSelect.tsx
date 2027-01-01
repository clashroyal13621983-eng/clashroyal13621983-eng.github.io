import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface GlassSelectOption<T extends string> {
  value: T;
  label: string;
  sublabel?: string;
}

interface Props<T extends string> {
  value: T;
  options: GlassSelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
  prefix?: string;
}

export function GlassSelect<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className = '',
  prefix,
}: Props<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = options.find((opt) => opt.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl glass-btn flex items-center justify-between gap-2 text-xs sm:text-sm font-medium whitespace-nowrap"
      >
        <span className="truncate">
          {prefix ? `${prefix}: ` : ''}
          {selected?.label ?? 'انتخاب کنید'}
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 z-50 max-h-60 overflow-y-auto rounded-2xl glass-sheet p-1.5 space-y-0.5 animate-glass-menu min-w-[200px]"
        >
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <li key={opt.value} role="option" aria-selected={active}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 text-right glass-nav-item ${
                    active ? 'glass-nav-item-active font-semibold' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm truncate">{opt.label}</p>
                    {opt.sublabel && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                        {opt.sublabel}
                      </p>
                    )}
                  </div>
                  {active && (
                    <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
