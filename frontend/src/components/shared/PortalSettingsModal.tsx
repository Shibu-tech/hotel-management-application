'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock, Globe, Moon, QrCode, Settings, Sun, X } from 'lucide-react';
import { LanguageSelector } from '@/components/shared/LanguageSelector';
import { MaterialTimePickerModal } from '@/components/frontdesk/MaterialTimePickerModal';
import {
  formatTime24To12,
  loadHotelCutoffTime,
  saveHotelCutoffTime,
  subscribeHotelCutoffTime,
} from '@/lib/hotelCutoff';
import { useDemo } from '@/lib/store';
import { cn } from '@/lib/utils';

export interface PortalSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Shown only for General Manager mobile Settings view. */
  onOpenQrCode?: () => void;
  /** Shown only for Front Desk Settings view to configure daily Check-In / Check-Out cutoff time. */
  showCutoffTimeSetting?: boolean;
}

/**
 * Clean, compact mobile Settings sub-view opened from the staff Profile modal.
 * Contains Light/Dark Mode toggle, full 22-language selector, optional cutoff time (FD),
 * and (for GM) My Hotel QR Code.
 */
export function PortalSettingsModal({
  isOpen,
  onClose,
  onOpenQrCode,
  showCutoffTimeSetting = false,
}: PortalSettingsModalProps) {
  const { state, setTheme, currentHotelSlug, notify } = useDemo();
  const isLight = state.theme === 'light';
  const [cutoffTime, setCutoffTime] = useState<string>(() => loadHotelCutoffTime(currentHotelSlug));
  const [clockOpen, setClockOpen] = useState(false);

  useEffect(() => {
    if (!showCutoffTimeSetting) return;
    setCutoffTime(loadHotelCutoffTime(currentHotelSlug));
    return subscribeHotelCutoffTime(currentHotelSlug, setCutoffTime);
  }, [showCutoffTimeSetting, currentHotelSlug]);

  useEffect(() => {
    if (!isOpen || clockOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, clockOpen, onClose]);

  if (!isOpen) return null;

  const modalNode = (
    <div
      className="fixed inset-0 z-[135] flex items-center justify-center bg-black/65 backdrop-blur-md p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      onClick={onClose}
    >
      <div
        className={cn(
          'w-full max-w-sm rounded-3xl border p-5 shadow-2xl space-y-4',
          isLight
            ? 'border-slate-200 bg-[#ffffff] text-slate-900'
            : 'border-white/15 bg-[#0b1322] text-[#ffffff]',
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={cn(
            'flex items-center justify-between gap-3 pb-3 border-b',
            isLight ? 'border-slate-200' : 'border-white/10',
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Settings
              className={cn('h-4 w-4 shrink-0', isLight ? 'text-amber-600' : 'text-amber-300')}
            />
            <h2 className="text-sm font-bold truncate">Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className={cn(
              'p-1.5 rounded-xl transition cursor-pointer',
              isLight
                ? 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                : 'text-slate-400 hover:bg-white/10 hover:text-white',
            )}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 1. Light Mode / Dark Mode Toggle */}
        <div
          className={cn(
            'flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl border',
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.04] border-white/10',
          )}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {isLight ? (
              <Sun className="h-4 w-4 text-amber-500 shrink-0" />
            ) : (
              <Moon className="h-4 w-4 text-sky-300 shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold truncate">
                {isLight ? 'Light Mode' : 'Dark Mode'}
              </p>
              <p className={cn('text-[10px] truncate', isLight ? 'text-slate-500' : 'text-slate-400')}>
                Switch display appearance
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={!isLight}
            aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
            onClick={() => setTheme(isLight ? 'dark' : 'light')}
            className={cn(
              'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-out',
              !isLight ? 'bg-amber-400' : 'bg-slate-300',
            )}
          >
            <span
              className={cn(
                'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition duration-200 ease-out',
                !isLight ? 'translate-x-5' : 'translate-x-0',
              )}
            />
          </button>
        </div>

        {/* 2. Full Language Selector */}
        <div
          className={cn(
            'flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl border',
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.04] border-white/10',
          )}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Globe className={cn('h-4 w-4 shrink-0', isLight ? 'text-amber-600' : 'text-amber-300')} />
            <div className="min-w-0">
              <p className="text-xs font-bold truncate">Language</p>
              <p className={cn('text-[10px] truncate', isLight ? 'text-slate-500' : 'text-slate-400')}>
                Choose portal language
              </p>
            </div>
          </div>
          <LanguageSelector isLight={isLight} variant="compact" />
        </div>

        {/* 2.5 Front Desk: Check-In / Check-Out Cutoff Time */}
        {showCutoffTimeSetting && (
          <div
            className={cn(
              'rounded-2xl border px-3.5 py-3 space-y-2',
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.04] border-white/10',
            )}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Clock className={cn('h-4 w-4 shrink-0', isLight ? 'text-[#0b57d0]' : 'text-[#8ab4f8]')} />
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">Check-In / Check-Out Cutoff</p>
                <p className={cn('text-[10px] truncate', isLight ? 'text-slate-500' : 'text-slate-400')}>
                  Daily stay rollover &amp; overdue cutoff
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setClockOpen(true)}
              className={cn(
                'w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer',
                isLight
                  ? 'bg-[#ffffff] border-slate-300 text-slate-900 hover:border-[#0b57d0]'
                  : 'bg-[#1e1f25] border-white/15 text-[#ffffff] hover:border-[#8ab4f8]',
              )}
            >
              <span className="font-mono font-bold">{formatTime24To12(cutoffTime)}</span>
              <span className={cn('text-[10px] font-bold uppercase tracking-wider', isLight ? 'text-[#0b57d0]' : 'text-[#8ab4f8]')}>
                Change
              </span>
            </button>
          </div>
        )}

        {/* 3. General Manager Mobile Only: My Hotel QR Code */}
        {onOpenQrCode && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenQrCode();
            }}
            className={cn(
              'w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer',
              isLight
                ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20',
            )}
          >
            <QrCode className="h-4 w-4 shrink-0" />
            <span>My Hotel QR Code</span>
          </button>
        )}
      </div>
    </div>
  );

  const pickerNode = showCutoffTimeSetting ? (
    <MaterialTimePickerModal
      isOpen={clockOpen}
      initialTime={cutoffTime}
      title="Check-In / Check-Out Cutoff Time"
      isLight={isLight}
      hideGuestTimeBadge
      showAmPmToggle
      onClose={() => setClockOpen(false)}
      onConfirm={(next24) => {
        const saved = saveHotelCutoffTime(currentHotelSlug, next24);
        setCutoffTime(saved);
        notify(`Check-In / Check-Out cutoff time updated to ${formatTime24To12(saved)}.`);
      }}
    />
  ) : null;

  if (typeof document !== 'undefined') {
    return (
      <>
        {createPortal(modalNode, document.body)}
        {pickerNode}
      </>
    );
  }
  return (
    <>
      {modalNode}
      {pickerNode}
    </>
  );
}
