'use client';

import { useGmPopup } from '@/components/executive/GmNavigation';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Globe, Check, ChevronDown, Search, X } from 'lucide-react';
import { useI18n, SupportedLocale } from '@/lib/i18n';
import { useDemo } from '@/lib/store';
import { cn } from '@/lib/utils';

export interface LanguageSelectorProps {
  variant?: 'pill' | 'compact' | 'minimal' | 'header';
  className?: string;
  isLight?: boolean;
  allowedCodes?: string[];
  disableGoogleTranslate?: boolean;
}

export function LanguageSelector({
  variant = 'pill',
  className,
  isLight: propIsLight,
  allowedCodes,
  disableGoogleTranslate = false,
}: LanguageSelectorProps) {
  const { locale, setLocale, availableLocales, localeMeta, t } = useI18n();
  const { state } = useDemo();
  const [isOpen, setIsOpen] = useGmPopup('language', false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isMobile, setIsMobile] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const isRestricted = Boolean(allowedCodes && allowedCodes.length > 0);
  const scopedLocales = useMemo(() => {
    if (!allowedCodes || allowedCodes.length === 0) return availableLocales;
    return availableLocales.filter((l) => allowedCodes.includes(l.code));
  }, [availableLocales, allowedCodes]);

  const activeLocaleMeta = useMemo(() => {
    return scopedLocales.find((l) => l.code === locale) || scopedLocales[0] || localeMeta;
  }, [scopedLocales, locale, localeMeta]);

  // Derive light mode from store or prop
  const isLight = propIsLight !== undefined ? propIsLight : state?.theme === 'light';

  // Phones get a centered pop-up; larger screens keep the dropdown under the button
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 639px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // Close when clicking outside (the mobile pop-up lives in a portal, so check both containers)
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (dropdownRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setIsOpen(false);
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  // Close on Escape key
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // The search box is NOT focused automatically (that popped the keyboard open on phones).
  // It only appears, focused, when the person taps the search button. Reset when the menu closes.
  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
      setSearchOpen(false);
    }
  }, [isOpen]);

  const toggleSearch = () => {
    setSearchOpen((open) => {
      if (open) setSearchQuery('');
      return !open;
    });
  };

  const handleSelect = (code: SupportedLocale) => {
    setIsOpen(false);
    if (code === locale) {
      if (!disableGoogleTranslate && typeof window !== 'undefined') {
        window.__applyGoogleTranslate?.(code);
      }
      return;
    }
    setLocale(code, { skipGoogleTranslate: disableGoogleTranslate });
    if (typeof window === 'undefined') return;
    if (disableGoogleTranslate) {
      // Natively translated views never touch Google Translate, so reload once explicitly
      // (the new locale is already persisted) to re-render every server/client string.
      window.setTimeout(() => window.location.reload(), 120);
    }
    // Google Translate views: setLocale -> translateWholePage already sets the cookie and
    // reloads exactly once, so nothing more is needed (and a second reload must not be added).
  };

  const filteredLocales = useMemo(() => {
    if (!searchQuery.trim()) return scopedLocales;
    const q = searchQuery.toLowerCase();
    return scopedLocales.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q),
    );
  }, [scopedLocales, searchQuery]);

  const menu = (
    <div
      ref={menuRef}
      role="listbox"
      aria-label={isRestricted ? t('nav.language') : 'Indian Languages'}
      className={cn(
        'rounded-2xl border p-2 shadow-2xl z-[999] animate-in fade-in zoom-in-95',
        isMobile ? 'w-full' : isRestricted ? 'absolute right-0 top-full mt-2 w-56' : 'absolute right-0 top-full mt-2 w-72',
        isLight
          ? 'border-slate-300 bg-white text-slate-900 shadow-slate-900/20'
          : 'border-white/20 bg-[#0a1224] text-slate-100 shadow-black/90',
      )}
      style={{
        backgroundColor: isLight ? '#ffffff' : '#0a1224',
        color: isLight ? '#0f172a' : '#f1f5f9',
        borderColor: isLight ? '#cbd5e1' : 'rgba(255, 255, 255, 0.2)',
      }}
    >
      {/* Header with Title and Search button */}
      <div
        className="flex items-center justify-between gap-2 px-2 py-1.5 border-b mb-2"
        style={{
          borderColor: isLight ? '#f1f5f9' : 'rgba(255, 255, 255, 0.08)',
        }}
      >
        <div className="flex flex-col">
          <span
            className="text-[11px] font-bold tracking-wide"
            style={{ color: isLight ? '#0f172a' : '#f8fafc' }}
          >
            {isRestricted ? t('nav.language') : 'Indian Languages'}
          </span>
          {!isRestricted && (
            <span
              className="text-[9px] font-medium"
              style={{ color: isLight ? '#64748b' : '#94a3b8' }}
            >
              भारतीय भाषाएं (22 Official)
            </span>
          )}
        </div>

        {!isRestricted && (
          <button
            type="button"
            onClick={toggleSearch}
            aria-label={searchOpen ? 'Close language search' : 'Search languages'}
            aria-expanded={searchOpen}
            title={searchOpen ? 'Close search' : 'Search languages'}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg transition-colors cursor-pointer"
            style={{
              color: searchOpen ? '#f59e0b' : isLight ? '#475569' : '#94a3b8',
              backgroundColor: searchOpen
                ? isLight
                  ? '#fef3c7'
                  : 'rgba(245, 158, 11, 0.15)'
                : 'transparent',
            }}
          >
            {searchOpen ? <X className="h-4 w-4" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}
          </button>
        )}
      </div>

      {/* Search Box: only shown (and focused) after the search button is tapped */}
      {!isRestricted && searchOpen && (
        <div className="relative mb-2 px-1">
          <Search
            className="absolute left-3 top-2.5 h-3.5 w-3.5"
            style={{ color: isLight ? '#94a3b8' : '#64748b' }}
          />
          <input
            autoFocus
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Indian language..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs outline-none transition-all"
            style={{
              backgroundColor: isLight ? '#f1f5f9' : '#111c33',
              color: isLight ? '#0f172a' : '#f8fafc',
              border: isLight ? '1px solid #cbd5e1' : '1px solid rgba(255, 255, 255, 0.16)',
            }}
          />
        </div>
      )}

      {/* Language Options List */}
      <div className="space-y-0.5 max-h-64 overflow-y-auto pr-0.5 scroll-smooth">
        {filteredLocales.length === 0 ? (
          <p
            className="py-4 text-center text-xs"
            style={{ color: isLight ? '#94a3b8' : '#64748b' }}
          >
            No matching Indian languages
          </p>
        ) : (
          filteredLocales.map((item) => {
            const isSelected = item.code === locale;
            return (
              <button
                key={item.code}
                role="option"
                aria-selected={isSelected}
                type="button"
                onClick={() => handleSelect(item.code)}
                className={cn(
                  'w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer text-left',
                  isSelected
                    ? isLight
                      ? 'bg-amber-100 text-amber-950 font-bold border border-amber-300'
                      : 'bg-amber-500/20 text-amber-200 font-bold border border-amber-400/40'
                    : isLight
                      ? 'text-slate-800 hover:bg-slate-100 hover:text-slate-950'
                      : 'text-slate-200 hover:bg-slate-800/90 hover:text-white',
                )}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-sm shrink-0" aria-hidden>
                    {item.flag}
                  </span>
                  <div className="flex flex-col min-w-0">
                    <span className="truncate">{item.nativeName}</span>
                    <span
                      className="text-[10px] font-normal leading-tight opacity-75"
                      style={{ color: isLight ? '#64748b' : '#94a3b8' }}
                    >
                      {item.name}
                    </span>
                  </div>
                </div>

                {isSelected && (
                  <Check className="h-4 w-4 text-amber-400 shrink-0" aria-hidden />
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className={cn('relative inline-block text-left notranslate', className)} ref={dropdownRef}>
      {/* Trigger Button */}
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          aria-label={`Current language: ${activeLocaleMeta.nativeName}. Change language.`}
          title={`Language: ${activeLocaleMeta.nativeName}`}
          className={cn(
            'flex items-center justify-center gap-1 h-8 px-2 sm:h-9 sm:px-2.5 rounded-xl border text-xs font-semibold transition-all shadow-xs cursor-pointer',
            isLight
              ? 'border-slate-300 bg-[#ffffff] text-slate-800 hover:border-amber-400 hover:bg-amber-50/50'
              : 'border-white/10 bg-white/[0.04] text-mist-200 hover:border-amber-400/40 hover:bg-white/[0.08] hover:text-white',
          )}
        >
          <Globe className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden />
          <span className="font-bold text-[11px] sm:text-xs tracking-tight">
            {isRestricted ? activeLocaleMeta.nativeName : activeLocaleMeta.code.toUpperCase()}
          </span>
          <ChevronDown
            className={cn('h-3 w-3 transition-transform duration-200 text-mist-400', isOpen && 'rotate-180')}
            aria-hidden
          />
        </button>
      ) : variant === 'minimal' ? (
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          aria-label={`Change language, currently ${activeLocaleMeta.nativeName}`}
          title={`Language: ${activeLocaleMeta.nativeName}`}
          className={cn(
            'grid h-8 w-8 sm:h-9 sm:w-9 place-items-center rounded-xl border transition-colors cursor-pointer',
            isLight
              ? 'border-slate-200 bg-[#ffffff] text-slate-700 hover:border-slate-300 hover:bg-slate-50'
              : 'border-white/10 bg-white/[0.04] text-mist-300 hover:border-white/20 hover:bg-white/[0.08] hover:text-white',
          )}
        >
          <Globe className="h-4 w-4 text-amber-400" aria-hidden />
        </button>
      ) : (
        /* Default 'pill' / 'header' variant */
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          aria-label={`Select language. Currently ${activeLocaleMeta.nativeName}`}
          className={cn(
            'flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-medium transition-all shadow-xs cursor-pointer',
            isLight
              ? 'border-slate-200/80 bg-[#ffffff] text-slate-800 hover:border-amber-400/80 hover:bg-amber-50/30'
              : 'border-white/10 bg-white/[0.04] text-mist-200 hover:border-amber-400/40 hover:bg-white/[0.08] hover:text-white',
          )}
        >
          <Globe className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden />
          <span className="font-semibold text-xs tracking-wide">
            {activeLocaleMeta.nativeName}
          </span>
          <ChevronDown
            className={cn('h-3 w-3 transition-transform duration-200 opacity-60', isOpen && 'rotate-180')}
            aria-hidden
          />
        </button>
      )}

      {/* Menu: centered pop-up on phones (portal, so no parent can clip or offset it), dropdown elsewhere */}
      {isOpen &&
        (isMobile && typeof document !== 'undefined' ? (
          createPortal(
            <div className="notranslate fixed inset-0 z-[999] flex items-center justify-center p-4">
              <div className="absolute inset-0 bg-black/55" onClick={() => setIsOpen(false)} aria-hidden />
              <div className="relative w-full max-w-xs">{menu}</div>
            </div>,
            document.body,
          )
        ) : (
          menu
        ))}
    </div>
  );
}
