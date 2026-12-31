'use client';

import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export function toLocalDateIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatPastDateLabel(isoDate: string): string {
  if (!isoDate) return 'Select date';
  const todayIso = toLocalDateIso(new Date());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayIso = toLocalDateIso(yesterday);
  if (isoDate === todayIso) return 'Today';
  if (isoDate === yesterdayIso) return 'Yesterday';

  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return isoDate;
  const parsed = new Date(parts[0], parts[1] - 1, parts[2]);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export interface PastDatePickerProps {
  id?: string;
  value: string; // YYYY-MM-DD
  onChange: (nextIsoDate: string) => void;
  variant?: 'frontdesk' | 'guest';
  isLight?: boolean;
  className?: string;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

/**
 * Custom calendar picker styled to match Reminders modals while strictly restricting
 * selection to Today and past dates (all future dates are disabled).
 */
export function PastDatePicker({
  id,
  value,
  onChange,
  variant = 'frontdesk',
  isLight = false,
  className,
}: PastDatePickerProps) {
  const [open, setOpen] = useState(false);

  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);
  const todayIso = toLocalDateIso(today);

  const initialView = useMemo(() => {
    const parts = (value || todayIso).split('-').map(Number);
    if (parts.length === 3 && !parts.some((n) => Number.isNaN(n))) {
      return { year: parts[0], month: parts[1] - 1 };
    }
    return { year: today.getFullYear(), month: today.getMonth() };
  }, [value, today, todayIso]);

  const [viewYear, setViewYear] = useState(initialView.year);
  const [viewMonth, setViewMonth] = useState(initialView.month);

  const handleOpen = (e: React.MouseEvent) => {
    e.stopPropagation();
    const parts = (value || todayIso).split('-').map(Number);
    if (parts.length === 3 && !parts.some((n) => Number.isNaN(n))) {
      setViewYear(parts[0]);
      setViewMonth(parts[1] - 1);
    } else {
      setViewYear(today.getFullYear());
      setViewMonth(today.getMonth());
    }
    setOpen(true);
  };

  const canGoNextMonth =
    viewYear < today.getFullYear() ||
    (viewYear === today.getFullYear() && viewMonth < today.getMonth());

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (!canGoNextMonth) return;
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ iso: string; day: number; disabled: boolean } | null> = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const cellDate = new Date(viewYear, viewMonth, d);
      cellDate.setHours(0, 0, 0, 0);
      const iso = toLocalDateIso(cellDate);
      cells.push({
        iso,
        day: d,
        disabled: cellDate.getTime() > today.getTime(),
      });
    }
    return cells;
  }, [viewYear, viewMonth, today]);

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const yesterdayIso = useMemo(() => {
    const y = new Date(today);
    y.setDate(y.getDate() - 1);
    return toLocalDateIso(y);
  }, [today]);

  const isGuest = variant === 'guest';
  const accentText = isGuest ? 'text-cyan-300' : isLight ? 'text-[#0b57d0]' : 'text-[#8ab4f8]';
  const accentBg = isGuest
    ? 'bg-cyan-400 text-ink-950'
    : 'bg-[#0b57d0] text-[#ffffff]';

  const modalNode = open ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Select Date Lost"
      className={cn(
        'fixed inset-0 z-[1200] flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in duration-150',
        isLight && !isGuest ? 'bg-slate-900/45' : 'bg-black/70',
      )}
      onClick={(e) => {
        e.stopPropagation();
        setOpen(false);
      }}
    >
      <div
        className={cn(
          'relative w-[min(100%,22rem)] rounded-3xl border p-4 sm:p-5 shadow-2xl space-y-4 select-none',
          isGuest
            ? 'border-cyan-400/30 bg-ink-950 text-white ring-1 ring-cyan-400/20'
            : isLight
              ? 'border-slate-300 bg-[#ffffff] text-slate-900 shadow-[0_25px_50px_-12px_rgba(15,23,42,0.25),0_0_0_1px_rgba(226,232,240,0.8)]'
              : 'border-white/10 bg-[#1e1f25] text-[#ffffff]',
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={cn(
            'flex items-center justify-between pb-3 border-b',
            isLight && !isGuest ? 'border-slate-200' : 'border-white/10',
          )}
        >
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'grid h-8 w-8 place-items-center rounded-xl',
                isGuest
                  ? 'bg-cyan-400/20 text-cyan-300'
                  : isLight
                    ? 'bg-blue-50 text-[#0b57d0]'
                    : 'bg-[#0b57d0]/25 text-[#8ab4f8]',
              )}
            >
              <Calendar className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold">Select Date Lost</h3>
              <p className={cn('text-[10px]', isLight && !isGuest ? 'text-slate-500' : 'text-mist-400')}>
                Today and past dates only
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close calendar"
            className={cn(
              'p-1.5 rounded-lg cursor-pointer transition',
              isLight && !isGuest ? 'text-slate-500 hover:bg-slate-100' : 'text-mist-400 hover:text-white hover:bg-white/10',
            )}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Quick presets */}
        <div className="grid grid-cols-2 gap-2">
          {[
            { label: 'Today', iso: todayIso },
            { label: 'Yesterday', iso: yesterdayIso },
          ].map((preset) => {
            const active = value === preset.iso;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  onChange(preset.iso);
                  setOpen(false);
                }}
                className={cn(
                  'py-1.5 px-3 rounded-xl text-xs font-bold border transition cursor-pointer',
                  active
                    ? cn(accentBg, 'border-transparent shadow-sm')
                    : isLight && !isGuest
                      ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      : 'border-white/10 bg-white/5 text-mist-200 hover:bg-white/10',
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Month Navigation */}
        <div className="flex items-center justify-between px-1">
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="Previous month"
            className={cn(
              'p-1.5 rounded-lg cursor-pointer transition',
              isLight && !isGuest ? 'hover:bg-slate-100 text-slate-700' : 'hover:bg-white/10 text-mist-200',
            )}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-xs font-bold tracking-wide">{monthLabel}</span>
          <button
            type="button"
            onClick={handleNextMonth}
            disabled={!canGoNextMonth}
            aria-label="Next month"
            className={cn(
              'p-1.5 rounded-lg transition',
              canGoNextMonth
                ? cn('cursor-pointer', isLight && !isGuest ? 'hover:bg-slate-100 text-slate-700' : 'hover:bg-white/10 text-mist-200')
                : 'opacity-25 cursor-not-allowed',
            )}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Calendar Grid */}
        <div className="space-y-1.5">
          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((wd) => (
              <span
                key={wd}
                className={cn('text-[10px] font-semibold uppercase', isLight && !isGuest ? 'text-slate-400' : 'text-mist-400')}
              >
                {wd}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell, idx) => {
              if (!cell) return <span key={`empty-${idx}`} />;
              const isSelected = value === cell.iso;
              const isToday = cell.iso === todayIso;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={cell.disabled}
                  onClick={() => {
                    onChange(cell.iso);
                    setOpen(false);
                  }}
                  aria-label={cell.iso}
                  aria-pressed={isSelected}
                  className={cn(
                    'h-8 rounded-xl text-xs font-semibold transition flex items-center justify-center',
                    cell.disabled
                      ? isLight && !isGuest
                        ? 'text-slate-400/70 bg-slate-50/70 cursor-not-allowed line-through'
                        : 'opacity-25 cursor-not-allowed line-through text-mist-500'
                      : 'cursor-pointer',
                    isSelected
                      ? cn(accentBg, 'font-bold shadow-sm')
                      : !cell.disabled && isToday
                        ? cn(
                            'border font-bold',
                            isGuest
                              ? 'border-cyan-400/50 text-cyan-300 bg-cyan-400/10'
                              : isLight
                                ? 'border-[#0b57d0]/50 text-[#0b57d0] bg-blue-50'
                                : 'border-[#8ab4f8]/50 text-[#8ab4f8] bg-[#0b57d0]/20',
                          )
                        : !cell.disabled
                          ? isLight && !isGuest
                            ? 'text-slate-800 hover:bg-slate-100'
                            : 'text-mist-200 hover:bg-white/10'
                          : '',
                  )}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div
          className={cn(
            'flex items-center justify-end pt-2 border-t',
            isLight && !isGuest ? 'border-slate-200' : 'border-white/10',
          )}
        >
          <button
            type="button"
            onClick={() => setOpen(false)}
            className={cn(
              'px-3.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition',
              isLight && !isGuest
                ? 'border-slate-200 text-slate-600 hover:bg-slate-100'
                : 'border-white/10 text-mist-300 hover:text-white hover:bg-white/10',
            )}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <div className={cn('relative', className)}>
      <button
        id={id}
        type="button"
        onClick={handleOpen}
        className={cn(
          'w-full flex items-center justify-between gap-2 text-left text-xs cursor-pointer transition-colors',
          isGuest
            ? 'guest-field px-3 py-2 text-white hover:border-cyan-400/50'
            : 'field px-3 py-2 hover:border-amber-400/50',
        )}
      >
        <span className="flex items-center gap-2 min-w-0 truncate font-medium">
          <Calendar className={cn('h-3.5 w-3.5 shrink-0', isGuest ? 'text-amber-400' : 'text-amber-400')} />
          <span className="truncate">{formatPastDateLabel(value)}</span>
        </span>
        <span className={cn('text-[10px] font-semibold uppercase tracking-wider shrink-0', accentText)}>
          Change
        </span>
      </button>

      {modalNode && typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode}
    </div>
  );
}
