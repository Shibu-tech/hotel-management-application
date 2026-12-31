'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock, Settings, X } from 'lucide-react';
import { MaterialTimePickerModal } from '@/components/frontdesk/MaterialTimePickerModal';
import {
  formatTime24To12,
  loadHotelCutoffTime,
  saveHotelCutoffTime,
  subscribeHotelCutoffTime,
} from '@/lib/hotelCutoff';
import { useDemo } from '@/lib/store';
import { cn } from '@/lib/utils';

interface FrontDeskSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Centered Front Desk Desktop Settings modal opened from Profile -> Settings.
 * Configures the hotel's standard daily Check-In / Check-Out Cutoff Time using
 * the existing FD clock scroll/dial time picker (with AM/PM toggle).
 */
export function FrontDeskSettingsModal({ isOpen, onClose }: FrontDeskSettingsModalProps) {
  const { state, currentHotelSlug, notify } = useDemo();
  const isLight = state.theme === 'light';

  const [cutoffTime, setCutoffTime] = useState<string>(() => loadHotelCutoffTime(currentHotelSlug));
  const [clockOpen, setClockOpen] = useState(false);

  useEffect(() => {
    setCutoffTime(loadHotelCutoffTime(currentHotelSlug));
    return subscribeHotelCutoffTime(currentHotelSlug, setCutoffTime);
  }, [currentHotelSlug]);

  useEffect(() => {
    if (!isOpen || clockOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, clockOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return (
    <>
      {createPortal(
        <div
          className="fixed inset-0 z-[1150] w-screen h-screen flex items-center justify-center p-4 animate-fade-in"
          style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(4px)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Front Desk Settings"
          onClick={onClose}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'w-full max-w-sm rounded-3xl border p-5 shadow-2xl space-y-4',
              isLight
                ? 'border-slate-200 bg-[#ffffff] text-slate-900'
                : 'border-white/15 bg-[#0b1322] text-[#ffffff]',
            )}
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
                    : 'text-slate-400 hover:bg-white/10 hover:text-[#ffffff]',
                )}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Check-In / Check-Out Cutoff Time */}
            <div
              className={cn(
                'rounded-2xl border p-3.5 space-y-2.5',
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.04] border-white/10',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Clock className={cn('h-4 w-4 shrink-0', isLight ? 'text-[#0b57d0]' : 'text-[#8ab4f8]')} />
                  <div className="min-w-0">
                    <p className="text-xs font-bold">Check-In / Check-Out Cutoff Time</p>
                    <p className={cn('text-[10px] mt-0.5 leading-snug', isLight ? 'text-slate-500' : 'text-slate-400')}>
                      Daily cutoff when stay days roll over and overdue checkouts trigger.
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setClockOpen(true)}
                className={cn(
                  'w-full flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition cursor-pointer',
                  isLight
                    ? 'bg-[#ffffff] border-slate-300 text-slate-900 hover:border-[#0b57d0]'
                    : 'bg-[#1e1f25] border-white/15 text-[#ffffff] hover:border-[#8ab4f8]',
                )}
              >
                <span className="font-mono text-sm font-bold">{formatTime24To12(cutoffTime)}</span>
                <span
                  className={cn(
                    'text-[10px] font-bold uppercase tracking-wider',
                    isLight ? 'text-[#0b57d0]' : 'text-[#8ab4f8]',
                  )}
                >
                  Change
                </span>
              </button>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onClose}
                className={cn(
                  'px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition',
                  isLight
                    ? 'border-slate-300 bg-[#ffffff] text-slate-700 hover:bg-slate-100'
                    : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10',
                )}
              >
                Done
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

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
    </>
  );
}
