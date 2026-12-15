import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, HelpCircle, Search, X } from 'lucide-react';

export interface ToolbarActionItem {
  id: string;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: 'default' | 'danger';
  dividerBefore?: boolean;
}

export interface CompactToolbarProps {
  title?: string;
  subtitle?: string;
  tooltip?: string;
  filters?: React.ReactNode;
  search?: {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    widthClassName?: string;
    ariaLabel?: string;
  };
  primaryAction?: {
    label: string;
    onClick: () => void;
    icon?: React.ReactNode;
    disabled?: boolean;
    tone?: 'primary' | 'secondary' | 'emerald';
  };
  secondaryActions?: ToolbarActionItem[];
  actionsLabel?: string;
  rightSlot?: React.ReactNode;
  className?: string;
}

export const CompactToolbar: React.FC<CompactToolbarProps> = ({
  title,
  subtitle,
  tooltip,
  filters,
  search,
  primaryAction,
  secondaryActions,
  actionsLabel = 'Aksi',
  rightSlot,
  className = '',
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen && !tooltipOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (tooltipOpen && tooltipRef.current && !tooltipRef.current.contains(e.target as Node)) {
        setTooltipOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setTooltipOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen, tooltipOpen]);

  const primaryToneClass =
    primaryAction?.tone === 'emerald'
      ? 'bg-emerald-700 text-white hover:bg-emerald-800 border-transparent'
      : primaryAction?.tone === 'secondary'
      ? 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
      : 'bg-slate-900 text-white hover:bg-slate-800 border-transparent';

  const visibleSecondary = (secondaryActions ?? []).filter(Boolean);

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 bg-white ${className}`}
    >
      {/* Left: Title + Info Tooltip + Primary Filters */}
      <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
        {(title || tooltip) && (
          <div className="flex items-center gap-1.5 mr-1 min-w-0">
            {title && (
              <h2 className="text-sm font-extrabold tracking-tight text-slate-900 whitespace-nowrap truncate">
                {title}
              </h2>
            )}
            {subtitle && (
              <span className="hidden xl:inline text-xs font-medium text-slate-500 whitespace-nowrap truncate">
                · {subtitle}
              </span>
            )}
            {tooltip && (
              <div ref={tooltipRef} className="relative inline-flex items-center shrink-0">
                <button
                  type="button"
                  onClick={() => setTooltipOpen((v) => !v)}
                  onMouseEnter={() => setTooltipOpen(true)}
                  onMouseLeave={() => setTooltipOpen(false)}
                  aria-label="Informasi halaman"
                  className="inline-flex h-5 w-5 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                </button>
                {tooltipOpen && (
                  <div className="absolute left-0 top-full mt-1.5 z-50 w-72 sm:w-80 rounded-lg border border-slate-200 bg-slate-900 px-3 py-2 text-[11px] leading-relaxed text-slate-100 shadow-lg">
                    {tooltip}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {filters && <div className="flex flex-wrap items-center gap-1.5">{filters}</div>}

        {search && (
          <div className={`relative ${search.widthClassName ?? 'w-44 sm:w-56'}`}>
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label={search.ariaLabel ?? search.placeholder ?? 'Cari'}
              value={search.value}
              onChange={(e) => search.onChange(e.target.value)}
              placeholder={search.placeholder ?? 'Cari...'}
              className="h-8 w-full rounded-md border border-slate-300 bg-white pl-7 pr-7 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
            />
            {search.value && (
              <button
                type="button"
                onClick={() => search.onChange('')}
                aria-label="Hapus pencarian"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Right: Optional custom slot + Primary CTA + Aksi Dropdown */}
      {(rightSlot || primaryAction || visibleSecondary.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {rightSlot}

          {primaryAction && (
            <button
              type="button"
              disabled={primaryAction.disabled}
              onClick={primaryAction.onClick}
              className={`h-8 inline-flex items-center gap-1.5 rounded-md border px-3 text-xs font-bold transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed ${primaryToneClass}`}
            >
              {primaryAction.icon}
              <span>{primaryAction.label}</span>
            </button>
          )}

          {visibleSecondary.length > 0 && (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                className="h-8 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <span>{actionsLabel}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 top-full mt-1.5 z-50 w-64 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                  {visibleSecondary.map((item) => (
                    <React.Fragment key={item.id}>
                      {item.dividerBefore && <div className="my-1 border-t border-slate-100" />}
                      <button
                        type="button"
                        disabled={item.disabled}
                        onClick={() => {
                          setMenuOpen(false);
                          item.onClick();
                        }}
                        className={`w-full px-3 py-2 text-left text-xs flex items-start gap-2.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                          item.tone === 'danger'
                            ? 'text-rose-700 hover:bg-rose-50'
                            : 'text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        {item.icon && <span className="mt-0.5 shrink-0">{item.icon}</span>}
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold truncate">{item.label}</span>
                          {item.description && (
                            <span className="block text-[11px] text-slate-500 truncate">
                              {item.description}
                            </span>
                          )}
                        </span>
                      </button>
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
