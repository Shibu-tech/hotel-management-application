'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Clock, Zap, Check, ChevronUp, ChevronDown, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface GuestAlarmTimePickerProps {
  value: string; // e.g. "07:30 AM" or "Immediately" or "Tomorrow, 07:00 AM"
  onChange: (newValue: string) => void;
  showImmediately?: boolean;
  label?: string;
  placeholder?: string;
  className?: string;
  id?: string;
  minTime?: string; // 24h "HH:mm" lower bound (inclusive)
  maxTime?: string; // 24h "HH:mm" upper bound (inclusive)
}

function to24HourTime(hour12: number, minute: number, ampm: 'AM' | 'PM'): string {
  let h = hour12 % 12;
  if (ampm === 'PM') h += 12;
  return `${String(h).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function format24To12Label(time24: string): string {
  const [hRaw, mRaw] = time24.split(':').map(Number);
  if (Number.isNaN(hRaw) || Number.isNaN(mRaw)) return time24;
  const period = hRaw >= 12 ? 'PM' : 'AM';
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${String(h12).padStart(2, '0')}:${String(mRaw).padStart(2, '0')} ${period}`;
}

function parseCurrentValue(val: string) {
  if (!val || val.toLowerCase().includes('immediately') || val.toLowerCase().includes('asap')) {
    return { isImmediately: true, hour: 7, minute: 0, ampm: 'AM' as 'AM' | 'PM' };
  }
  const match = val.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (match) {
    let h = parseInt(match[1], 10);
    const m = Math.min(59, Math.max(0, parseInt(match[2], 10)));
    let p: 'AM' | 'PM' = 'AM';
    if (match[3]) {
      p = match[3].toUpperCase() as 'AM' | 'PM';
      if (h > 12) h = ((h - 1) % 12) + 1;
    } else if (h >= 12) {
      p = 'PM';
      if (h > 12) h -= 12;
    }
    if (h === 0) h = 12;
    return { isImmediately: false, hour: Math.min(12, Math.max(1, h)), minute: m, ampm: p };
  }
  return { isImmediately: false, hour: 7, minute: 0, ampm: 'AM' as 'AM' | 'PM' };
}

export function GuestAlarmTimePicker({
  value,
  onChange,
  showImmediately = true,
  label,
  placeholder = 'Select time...',
  className,
  id,
  minTime,
  maxTime,
}: GuestAlarmTimePickerProps) {
  const [isOpen, setIsOpen] = useState(false);

  const parsed = parseCurrentValue(value);
  const [selectedHour, setSelectedHour] = useState<number>(parsed.hour);
  const [selectedMinute, setSelectedMinute] = useState<number>(parsed.minute);
  const [selectedAmPm, setSelectedAmPm] = useState<'AM' | 'PM'>(parsed.ampm);
  const [isImmediately, setIsImmediately] = useState<boolean>(parsed.isImmediately);

  // Sync state from incoming value only when modal is closed or right when it opens
  useEffect(() => {
    if (!isOpen) {
      const p = parseCurrentValue(value);
      setSelectedHour(p.hour);
      setSelectedMinute(p.minute);
      setSelectedAmPm(p.ampm);
      setIsImmediately(p.isImmediately);
    }
  }, [value, isOpen]);

  const hours = Array.from({ length: 12 }, (_, i) => i + 1); // 1 to 12
  const minutes = Array.from({ length: 60 }, (_, i) => i); // 0 to 59

  const hourScrollRef = useRef<HTMLDivElement>(null);
  const minuteScrollRef = useRef<HTMLDivElement>(null);
  const isProgrammaticScrollRef = useRef(false);
  const programmaticTimerRef = useRef<number | null>(null);

  const scrollValueIntoCenter = useCallback(
    (container: HTMLDivElement | null, val: number, behavior: ScrollBehavior = 'smooth') => {
      if (!container) return;
      const target = container.querySelector<HTMLElement>(`[data-wheel-val="${val}"]`);
      if (!target) return;
      isProgrammaticScrollRef.current = true;
      if (programmaticTimerRef.current) {
        window.clearTimeout(programmaticTimerRef.current);
      }
      const top = target.offsetTop - container.clientHeight / 2 + target.clientHeight / 2;
      container.scrollTo({ top: Math.max(0, top), behavior });
      programmaticTimerRef.current = window.setTimeout(() => {
        isProgrammaticScrollRef.current = false;
      }, behavior === 'smooth' ? 280 : 60);
    },
    [],
  );

  // Center wheels once when picker opens
  useEffect(() => {
    if (!isOpen) return;
    const p = parseCurrentValue(value);
    setSelectedHour(p.hour);
    setSelectedMinute(p.minute);
    setSelectedAmPm(p.ampm);
    setIsImmediately(p.isImmediately);
    if (!p.isImmediately) {
      const t = window.setTimeout(() => {
        scrollValueIntoCenter(hourScrollRef.current, p.hour, 'auto');
        scrollValueIntoCenter(minuteScrollRef.current, p.minute, 'auto');
      }, 40);
      return () => window.clearTimeout(t);
    }
  }, [isOpen, value, scrollValueIntoCenter]);

  useEffect(() => {
    return () => {
      if (programmaticTimerRef.current) {
        window.clearTimeout(programmaticTimerRef.current);
      }
    };
  }, []);

  function findCenteredWheelValue(container: HTMLDivElement): number | null {
    const centerY = container.scrollTop + container.clientHeight / 2;
    const buttons = container.querySelectorAll<HTMLElement>('[data-wheel-val]');
    let bestVal: number | null = null;
    let bestDist = Infinity;
    for (const btn of buttons) {
      const btnCenter = btn.offsetTop + btn.clientHeight / 2;
      const dist = Math.abs(btnCenter - centerY);
      if (dist < bestDist) {
        bestDist = dist;
        const parsedVal = Number(btn.dataset.wheelVal);
        if (!Number.isNaN(parsedVal)) {
          bestVal = parsedVal;
        }
      }
    }
    return bestVal;
  }

  function handleHourScroll() {
    if (isProgrammaticScrollRef.current || !hourScrollRef.current) return;
    const centered = findCenteredWheelValue(hourScrollRef.current);
    if (centered !== null && centered !== selectedHour) {
      setSelectedHour(centered);
      setIsImmediately(false);
    }
  }

  function handleMinuteScroll() {
    if (isProgrammaticScrollRef.current || !minuteScrollRef.current) return;
    const centered = findCenteredWheelValue(minuteScrollRef.current);
    if (centered !== null && centered !== selectedMinute) {
      setSelectedMinute(centered);
      setIsImmediately(false);
    }
  }

  function stepHour(delta: number) {
    const next = ((selectedHour - 1 + delta + 12) % 12) + 1;
    setSelectedHour(next);
    setIsImmediately(false);
    scrollValueIntoCenter(hourScrollRef.current, next, 'smooth');
  }

  function stepMinute(delta: number) {
    const next = (selectedMinute + delta + 60) % 60;
    setSelectedMinute(next);
    setIsImmediately(false);
    scrollValueIntoCenter(minuteScrollRef.current, next, 'smooth');
  }

  function handleSelectImmediately() {
    setIsImmediately(true);
    onChange('Immediately');
    setIsOpen(false);
  }

  const selected24 = to24HourTime(selectedHour, selectedMinute, selectedAmPm);
  const maxTimeParts = maxTime ? maxTime.split(':').map(Number) : null;
  const maxHour24 = maxTimeParts && !Number.isNaN(maxTimeParts[0]) ? maxTimeParts[0] : null;
  const maxMinute24 = maxTimeParts && !Number.isNaN(maxTimeParts[1]) ? maxTimeParts[1] : null;

  const isHour12Disabled = (h12: number, ampm: 'AM' | 'PM') => {
    if (maxHour24 === null) return false;
    let h24 = h12 % 12;
    if (ampm === 'PM') h24 += 12;
    return h24 > maxHour24;
  };

  const isMinuteDisabled = (m: number) => {
    if (maxHour24 === null || maxMinute24 === null) return false;
    let h24 = selectedHour % 12;
    if (selectedAmPm === 'PM') h24 += 12;
    if (h24 > maxHour24) return true;
    return h24 === maxHour24 && m > maxMinute24;
  };

  const isPmDisabled = maxHour24 !== null && maxHour24 < 12;

  const timeBoundError =
    minTime && selected24 < minTime
      ? `Choose a time at or after ${format24To12Label(minTime)}.`
      : maxTime && selected24 > maxTime
        ? `Choose a time at or before ${format24To12Label(maxTime)}.`
        : null;

  function handleConfirmTime() {
    if (timeBoundError) return;
    setIsImmediately(false);
    const formatted = `${String(selectedHour).padStart(2, '0')}:${String(selectedMinute).padStart(2, '0')} ${selectedAmPm}`;
    onChange(formatted);
    setIsOpen(false);
  }

  const displayTime = value || placeholder || (isImmediately ? 'Immediately' : `${String(selectedHour).padStart(2, '0')}:${String(selectedMinute).padStart(2, '0')} ${selectedAmPm}`);

  const modalNode = isOpen ? (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-ink-950/80 backdrop-blur-md animate-in fade-in duration-150"
      onClick={(e) => {
        e.stopPropagation();
        setIsOpen(false);
      }}
    >
      <div
        className="relative w-[min(100%,24rem)] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl border border-cyan-400/30 bg-ink-950 p-4 sm:p-5 shadow-2xl text-white space-y-4 ring-1 ring-cyan-400/20"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-cyan-400/20 text-cyan-300">
              <Clock className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-white">Select Preferred Time</h3>
              <p className="text-[10px] text-mist-400">Scroll, tap, or use arrows</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="p-1 rounded-lg text-mist-400 hover:text-white"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Immediately quick option if enabled */}
        {showImmediately && (
          <div className="pt-1">
            <button
              type="button"
              onClick={handleSelectImmediately}
              className={`w-full py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                isImmediately
                  ? 'bg-cyan-400 text-ink-950 border-cyan-300 shadow-md ring-1 ring-cyan-300'
                  : 'bg-white/5 border-white/10 text-mist-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              <span>Request Immediately (ASAP)</span>
            </button>
          </div>
        )}

        {/* Digital Clock Display Preview */}
        <div className="text-center py-2 px-3 rounded-2xl bg-white/[0.03] border border-white/5">
          <span className="text-[10px] uppercase font-semibold text-mist-400 tracking-wider block mb-1">
            Selected Window
          </span>
          <p className="text-2xl font-black font-mono tracking-wider text-cyan-300">
            {String(selectedHour).padStart(2, '0')}:{String(selectedMinute).padStart(2, '0')}{' '}
            <span className="text-lg text-amber-300">{selectedAmPm}</span>
          </p>
        </div>

        {/* Alarm Wheel Columns */}
        <div className="space-y-1.5">
          {/* Column Headers (separated so highlight lens centers strictly on wheel rows) */}
          <div className="grid grid-cols-[1fr_1fr_5rem] gap-2 items-center text-center">
            <div className="flex items-center justify-center gap-0.5">
              <span className="text-[10px] font-bold text-mist-400 uppercase tracking-wider">
                Hour
              </span>
              <button
                type="button"
                onClick={() => stepHour(-1)}
                className="p-0.5 rounded text-mist-400 hover:text-cyan-300"
                aria-label="Previous hour"
              >
                <ChevronUp className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => stepHour(1)}
                className="p-0.5 rounded text-mist-400 hover:text-cyan-300"
                aria-label="Next hour"
              >
                <ChevronDown className="h-3 w-3" />
              </button>
            </div>

            <div className="flex items-center justify-center gap-0.5">
              <span className="text-[10px] font-bold text-mist-400 uppercase tracking-wider">
                Minute
              </span>
              <button
                type="button"
                onClick={() => stepMinute(-1)}
                className="p-0.5 rounded text-mist-400 hover:text-cyan-300"
                aria-label="Previous minute"
              >
                <ChevronUp className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => stepMinute(1)}
                className="p-0.5 rounded text-mist-400 hover:text-cyan-300"
                aria-label="Next minute"
              >
                <ChevronDown className="h-3 w-3" />
              </button>
            </div>

            <span className="text-[10px] font-bold text-mist-400 uppercase tracking-wider block">
              Period
            </span>
          </div>

          {/* Wheel Row: Highlight Lens frames ONLY Hour & Minute; AM/PM sits separately to the right */}
          <div className="grid grid-cols-[1fr_1fr_5rem] gap-2 items-center">
            <div className="relative col-span-2 grid grid-cols-2 gap-1">
              {/* Center Highlight Lens Indicator (Hour & Minute ONLY) */}
              <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-10 rounded-xl bg-cyan-400/15 border border-cyan-400/40 z-0" />

              {/* 1. Hours Column */}
              <div
                ref={hourScrollRef}
                onScroll={handleHourScroll}
                className="relative z-10 h-32 sm:h-36 overflow-y-auto no-scrollbar py-[44px] sm:py-[52px] px-1 snap-y snap-mandatory"
              >
                {hours.map((h) => {
                  const isSel = selectedHour === h;
                  const disabled = isHour12Disabled(h, selectedAmPm);
                  return (
                    <button
                      key={h}
                      type="button"
                      data-wheel-val={h}
                      disabled={disabled}
                      onClick={() => {
                        if (disabled) return;
                        setSelectedHour(h);
                        setIsImmediately(false);
                        scrollValueIntoCenter(hourScrollRef.current, h, 'smooth');
                      }}
                      className={`w-full h-10 flex items-center justify-center rounded-lg text-sm font-mono font-bold transition-all snap-center ${
                        disabled
                          ? 'text-mist-600 opacity-25 cursor-not-allowed line-through'
                          : isSel
                            ? 'text-cyan-300 scale-110'
                            : 'text-mist-500 hover:text-mist-300 opacity-60 hover:opacity-100'
                      }`}
                    >
                      {String(h).padStart(2, '0')}
                    </button>
                  );
                })}
              </div>

              {/* 2. Minutes Column */}
              <div
                ref={minuteScrollRef}
                onScroll={handleMinuteScroll}
                className="relative z-10 h-32 sm:h-36 overflow-y-auto no-scrollbar py-[44px] sm:py-[52px] px-1 snap-y snap-mandatory"
              >
                {minutes.map((m) => {
                  const isSel = selectedMinute === m;
                  const disabled = isMinuteDisabled(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      data-wheel-val={m}
                      disabled={disabled}
                      onClick={() => {
                        if (disabled) return;
                        setSelectedMinute(m);
                        setIsImmediately(false);
                        scrollValueIntoCenter(minuteScrollRef.current, m, 'smooth');
                      }}
                      className={`w-full h-10 flex items-center justify-center rounded-lg text-sm font-mono font-bold transition-all snap-center ${
                        disabled
                          ? 'text-mist-600 opacity-25 cursor-not-allowed line-through'
                          : isSel
                            ? 'text-cyan-300 scale-110'
                            : 'text-mist-500 hover:text-mist-300 opacity-60 hover:opacity-100'
                      }`}
                    >
                      {String(m).padStart(2, '0')}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. AM / PM Column (separate, unobstructed) */}
            <div className="flex flex-col gap-2 justify-center h-32 sm:h-36">
              <button
                type="button"
                onClick={() => {
                  setSelectedAmPm('AM');
                  setIsImmediately(false);
                }}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all ${
                  selectedAmPm === 'AM'
                    ? 'bg-amber-400 text-ink-950 shadow-md ring-1 ring-amber-300 font-black'
                    : 'bg-white/5 text-mist-400 hover:text-white border border-white/10'
                }`}
              >
                AM
              </button>
              <button
                type="button"
                disabled={isPmDisabled}
                onClick={() => {
                  if (isPmDisabled) return;
                  setSelectedAmPm('PM');
                  setIsImmediately(false);
                }}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all ${
                  isPmDisabled
                    ? 'bg-white/5 text-mist-600 border border-white/5 opacity-30 cursor-not-allowed'
                    : selectedAmPm === 'PM'
                      ? 'bg-amber-400 text-ink-950 shadow-md ring-1 ring-amber-300 font-black'
                      : 'bg-white/5 text-mist-400 hover:text-white border border-white/10'
                }`}
              >
                PM
              </button>
            </div>
          </div>
        </div>

        {timeBoundError && (
          <p className="text-[11px] text-rose-300 text-center font-medium" role="alert">
            {timeBoundError}
          </p>
        )}

        {/* Quick Time Presets */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1 border-t border-white/10">
          {['07:00 AM', '08:30 AM', '12:00 PM', '06:30 PM'].map((preset) => {
            const [t, p] = preset.split(' ');
            const [h, m] = t.split(':').map(Number);
            const preset24 = to24HourTime(h, m, p as 'AM' | 'PM');
            const presetDisabled = Boolean(
              (minTime && preset24 < minTime) || (maxTime && preset24 > maxTime),
            );
            return (
              <button
                key={preset}
                type="button"
                disabled={presetDisabled}
                onClick={() => {
                  if (presetDisabled) return;
                  setSelectedHour(h);
                  setSelectedMinute(m);
                  setSelectedAmPm(p as 'AM' | 'PM');
                  setIsImmediately(false);
                  scrollValueIntoCenter(hourScrollRef.current, h, 'smooth');
                  scrollValueIntoCenter(minuteScrollRef.current, m, 'smooth');
                }}
                className={`min-w-0 px-1.5 sm:px-2 py-1 rounded-lg text-[10px] font-mono border ${
                  presetDisabled
                    ? 'bg-white/[0.02] text-mist-600 border-white/5 opacity-30 cursor-not-allowed line-through'
                    : 'bg-white/5 hover:bg-white/10 text-mist-300 border-white/5 cursor-pointer'
                }`}
              >
                {preset}
              </button>
            );
          })}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="px-3 py-2 rounded-xl border border-white/10 text-mist-300 hover:text-white text-xs font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={Boolean(timeBoundError)}
            onClick={handleConfirmTime}
            className="flex-1 py-2 px-4 rounded-xl bg-cyan-400 text-ink-950 font-bold text-xs hover:bg-cyan-300 shadow-md flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Check className="h-3.5 w-3.5 stroke-[3]" />
            <span>Confirm Time</span>
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <div className={cn('relative', className)}>
      {label && (
        <label htmlFor={id} className="block text-mist-300 font-semibold mb-1 text-xs">
          {label}
        </label>
      )}

      {/* Trigger Button */}
      <button
        id={id}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(true);
        }}
        className="w-full guest-field px-3 py-2 text-xs text-white flex items-center justify-between gap-2 hover:border-cyan-400/50 transition-colors text-left"
      >
        <span className="flex items-center gap-2 truncate">
          {isImmediately ? (
            <span className="flex items-center gap-1.5 text-cyan-300 font-bold">
              <Zap className="h-3.5 w-3.5 fill-cyan-400 text-cyan-400" />
              <span>Immediately (ASAP)</span>
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-white font-mono font-medium">
              <Clock className="h-3.5 w-3.5 text-amber-400" />
              <span>{displayTime}</span>
            </span>
          )}
        </span>
        <span className="text-[10px] text-cyan-300 font-semibold shrink-0 uppercase tracking-wider">
          Change
        </span>
      </button>

      {modalNode && typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode}
    </div>
  );
}

