'use client';

import { useMemo, useState, useEffect, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Phone, Mail, Crown, X } from 'lucide-react';
import { resolveStayBoundsIso } from '@/lib/frontDesk';
import { useDemo } from '@/lib/store';
import { cn } from '@/lib/utils';
import type { StayRecord } from '@/types/demo';

interface BookingPalette {
  bar: string;
  barHover: string;
  dot: string;
  badgeLight: string;
  badgeDark: string;
  borderLight: string;
  borderDark: string;
}

const PALETTES: BookingPalette[] = [
  {
    bar: 'bg-sky-500',
    barHover: 'hover:bg-sky-400',
    dot: 'bg-sky-500',
    badgeLight: 'bg-sky-50 text-sky-800 border-sky-200',
    badgeDark: 'bg-sky-500/20 text-sky-200 border-sky-400/35',
    borderLight: 'border-sky-200',
    borderDark: 'border-sky-500/35',
  },
  {
    bar: 'bg-amber-500',
    barHover: 'hover:bg-amber-400',
    dot: 'bg-amber-500',
    badgeLight: 'bg-amber-50 text-amber-800 border-amber-200',
    badgeDark: 'bg-amber-500/20 text-amber-200 border-amber-400/35',
    borderLight: 'border-amber-200',
    borderDark: 'border-amber-500/35',
  },
  {
    bar: 'bg-emerald-500',
    barHover: 'hover:bg-emerald-400',
    dot: 'bg-emerald-500',
    badgeLight: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    badgeDark: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35',
    borderLight: 'border-emerald-200',
    borderDark: 'border-emerald-500/35',
  },
  {
    bar: 'bg-violet-500',
    barHover: 'hover:bg-violet-400',
    dot: 'bg-violet-500',
    badgeLight: 'bg-violet-50 text-violet-800 border-violet-200',
    badgeDark: 'bg-violet-500/20 text-violet-200 border-violet-400/35',
    borderLight: 'border-violet-200',
    borderDark: 'border-violet-500/35',
  },
  {
    bar: 'bg-rose-500',
    barHover: 'hover:bg-rose-400',
    dot: 'bg-rose-500',
    badgeLight: 'bg-rose-50 text-rose-800 border-rose-200',
    badgeDark: 'bg-rose-500/20 text-rose-200 border-rose-400/35',
    borderLight: 'border-rose-200',
    borderDark: 'border-rose-500/35',
  },
  {
    bar: 'bg-cyan-500',
    barHover: 'hover:bg-cyan-400',
    dot: 'bg-cyan-500',
    badgeLight: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    badgeDark: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/35',
    borderLight: 'border-cyan-200',
    borderDark: 'border-cyan-500/35',
  },
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function toIso(year: number, monthIdx: number, day: number): string {
  return `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function fmtShortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]?.slice(0, 3) ?? ''} ${y}`;
}

function todayIsoLocal(): string {
  const d = new Date();
  return toIso(d.getFullYear(), d.getMonth(), d.getDate());
}

function getStatusLabel(status: StayRecord['status']): string {
  if (status === 'checked_out') return 'Completed';
  if (status === 'expected') return 'Arriving';
  return 'In-House';
}

interface NormalizedBooking {
  stay: StayRecord;
  start: string;
  end: string;
  palette: BookingPalette;
}

interface PopoverCoords {
  x: number;
  y: number;
}

function computePopoverPosition(anchorX: number, anchorY: number): { left: number; top: number } {
  const cardW = 280;
  const cardH = 165;
  const pad = 12;
  const gap = 14;
  if (typeof window === 'undefined') {
    return { left: anchorX + gap, top: anchorY + gap };
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let left = anchorX + gap;
  if (left + cardW + pad > vw) {
    left = Math.max(pad, anchorX - cardW - gap);
  }
  left = Math.max(pad, Math.min(left, vw - cardW - pad));

  let top = anchorY - cardH - gap;
  if (top < pad) {
    top = Math.min(vh - cardH - pad, anchorY + gap);
  }
  top = Math.max(pad, Math.min(top, vh - cardH - pad));

  return { left, top };
}

export function RoomBookingCalendar({ roomNo }: { roomNo: string }) {
  const { state } = useDemo();
  const isLight = state.theme === 'light';
  const today = useMemo(() => todayIsoLocal(), []);

  // Include active, upcoming, AND completed (checked_out) historical stays for this room.
  // Deleting a checked-out stay from Stay -> Check-Out removes it from state.frontDesk.stays,
  // automatically clearing its bar from this calendar.
  const bookings: NormalizedBooking[] = useMemo(() => {
    const relevant = (state.frontDesk?.stays ?? [])
      .filter((st) => st.room === roomNo)
      .map((stay) => {
        const bounds = resolveStayBoundsIso(stay);
        if (!bounds.start || !bounds.end) return null;
        return { stay, start: bounds.start, end: bounds.end };
      })
      .filter((item): item is { stay: StayRecord; start: string; end: string } => item !== null)
      .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));

    return relevant.map((item, idx) => ({
      ...item,
      palette: PALETTES[idx % PALETTES.length],
    }));
  }, [state.frontDesk?.stays, roomNo]);

  const now = useMemo(() => new Date(), []);
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [activeBooking, setActiveBooking] = useState<NormalizedBooking | null>(null);
  const [popoverCoords, setPopoverCoords] = useState<PopoverCoords | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);

  // If the currently hovered/pinned booking gets deleted (e.g. from Check-Out), close popover
  useEffect(() => {
    if (activeBooking && !bookings.some((b) => b.stay.id === activeBooking.stay.id)) {
      setActiveBooking(null);
      setPopoverCoords(null);
      setPinnedId(null);
    }
  }, [bookings, activeBooking]);

  const monthCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ iso: string | null; day: number | null; col: number }> = [];
    for (let i = 0; i < firstDay; i++) {
      cells.push({ iso: null, day: null, col: i });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ iso: toIso(viewYear, viewMonth, d), day: d, col: (firstDay + d - 1) % 7 });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ iso: null, day: null, col: cells.length % 7 });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const monthStart = toIso(viewYear, viewMonth, 1);
  const monthEnd = toIso(viewYear, viewMonth, new Date(viewYear, viewMonth + 1, 0).getDate());

  const monthBookings = useMemo(
    () => bookings.filter((b) => b.start <= monthEnd && b.end >= monthStart),
    [bookings, monthStart, monthEnd],
  );

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
    setActiveBooking(null);
    setPopoverCoords(null);
    setPinnedId(null);
  };

  const jumpToToday = () => {
    const d = new Date();
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const showHoverPopover = (b: NormalizedBooking, e: MouseEvent<HTMLElement>) => {
    if (pinnedId) return;
    setActiveBooking(b);
    setPopoverCoords({ x: e.clientX, y: e.clientY });
  };

  const moveHoverPopover = (e: MouseEvent<HTMLElement>) => {
    if (pinnedId || !activeBooking) return;
    setPopoverCoords({ x: e.clientX, y: e.clientY });
  };

  const hideHoverPopover = () => {
    if (pinnedId) return;
    setActiveBooking(null);
    setPopoverCoords(null);
  };

  const togglePinnedPopover = (b: NormalizedBooking, e: MouseEvent<HTMLElement>) => {
    if (pinnedId === b.stay.id) {
      setPinnedId(null);
      setActiveBooking(null);
      setPopoverCoords(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setPinnedId(b.stay.id);
    setActiveBooking(b);
    setPopoverCoords({ x: rect.left + rect.width / 2, y: rect.top });
  };

  const popoverPos = popoverCoords ? computePopoverPosition(popoverCoords.x, popoverCoords.y) : null;

  return (
    <div className="space-y-3">
      {/* Month Navigation Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarIcon className={cn('h-4 w-4 shrink-0', isLight ? 'text-sky-600' : 'text-cyan-400')} />
          <h3 className={cn('text-sm font-bold truncate', isLight ? 'text-slate-900' : 'text-[#ffffff]')}>
            {MONTHS[viewMonth]} {viewYear}
          </h3>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={jumpToToday}
            className={cn(
              'px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer',
              isLight
                ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                : 'border-white/10 bg-white/[0.04] text-mist-200 hover:bg-white/10',
            )}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
            className={cn(
              'h-7 w-7 rounded-lg border grid place-items-center transition cursor-pointer',
              isLight
                ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                : 'border-white/10 bg-white/[0.04] text-mist-200 hover:bg-white/10',
            )}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
            className={cn(
              'h-7 w-7 rounded-lg border grid place-items-center transition cursor-pointer',
              isLight
                ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                : 'border-white/10 bg-white/[0.04] text-mist-200 hover:bg-white/10',
            )}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Calendar Grid */}
      <div
        className={cn(
          'rounded-2xl border overflow-hidden',
          isLight ? 'border-slate-200 bg-[#ffffff]' : 'border-white/10 bg-black/25',
        )}
      >
        <div
          className={cn(
            'grid grid-cols-7 border-b text-[10px] font-bold uppercase tracking-wider text-center py-2',
            isLight ? 'border-slate-200 bg-slate-50 text-slate-500' : 'border-white/10 bg-white/[0.03] text-mist-400',
          )}
        >
          {WEEKDAYS.map((w) => (
            <div key={w}>{w}</div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {monthCells.map((cell, idx) => {
            if (!cell.iso || cell.day === null) {
              return (
                <div
                  key={`empty-${idx}`}
                  className={cn(
                    'min-h-[54px] sm:min-h-[60px] border-b border-r',
                    idx % 7 === 6 && 'border-r-0',
                    isLight ? 'border-slate-100 bg-slate-50/50' : 'border-white/[0.05] bg-white/[0.01]',
                  )}
                />
              );
            }

            const dayIso = cell.iso;
            const isPast = dayIso < today;
            const isToday = dayIso === today;
            const dayBookings = bookings.filter((b) => dayIso >= b.start && dayIso <= b.end);

            return (
              <div
                key={dayIso}
                aria-disabled={isPast || undefined}
                className={cn(
                  'relative min-h-[54px] sm:min-h-[60px] border-b border-r pt-1.5 pb-1 flex flex-col gap-0.5 transition',
                  idx % 7 === 6 && 'border-r-0',
                  isLight ? 'border-slate-200/70' : 'border-white/[0.06]',
                  isPast
                    ? isLight
                      ? 'bg-slate-200/65'
                      : 'bg-black/45'
                    : isLight
                      ? 'bg-[#ffffff]'
                      : 'bg-transparent',
                  isPast && dayBookings.length === 0 && 'cursor-not-allowed',
                )}
              >
                <div className="px-1.5 flex items-center justify-between">
                  <span
                    className={cn(
                      'inline-flex h-5 min-w-5 px-1 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums',
                      isToday
                        ? 'bg-sky-500 text-[#ffffff] font-bold shadow-xs'
                        : isPast
                          ? isLight
                            ? 'text-slate-500'
                            : 'text-slate-500'
                          : isLight
                            ? 'text-slate-800'
                            : 'text-mist-100',
                    )}
                  >
                    {cell.day}
                  </span>
                </div>

                {/* Continuous color-coded booking bars (active, upcoming, and historical completed) */}
                <div className="flex flex-col gap-[3px] mt-0.5">
                  {dayBookings.map((b) => {
                    const isStart = dayIso === b.start;
                    const isEnd = dayIso === b.end;
                    const isWeekStart = cell.col === 0;
                    const isWeekEnd = cell.col === 6;
                    const isSelected = activeBooking?.stay.id === b.stay.id;
                    const firstName = b.stay.guest.trim().split(/\s+/)[0] || b.stay.guest;

                    return (
                      <button
                        key={`${b.stay.id}-${dayIso}`}
                        type="button"
                        onMouseEnter={(e) => showHoverPopover(b, e)}
                        onMouseMove={moveHoverPopover}
                        onMouseLeave={hideHoverPopover}
                        onClick={(e) => togglePinnedPopover(b, e)}
                        aria-label={`${b.stay.guest} (${getStatusLabel(b.stay.status)}): ${fmtShortDate(b.start)} to ${fmtShortDate(b.end)}`}
                        className={cn(
                          'h-4 w-full text-left text-[9px] font-bold text-[#ffffff] leading-none px-1.5 flex items-center overflow-hidden transition cursor-pointer',
                          b.palette.bar,
                          b.palette.barHover,
                          (isStart || isWeekStart) && 'rounded-l-md ml-[2px]',
                          (isEnd || isWeekEnd) && 'rounded-r-md mr-[2px]',
                          (isStart || isWeekStart) && (isEnd || isWeekEnd) && 'w-[calc(100%-4px)]',
                          ((isStart || isWeekStart) !== (isEnd || isWeekEnd)) && 'w-[calc(100%-2px)]',
                          isSelected && 'ring-2 ring-offset-1 ring-slate-900/40 dark:ring-white/80 z-10',
                          b.stay.status === 'checked_out' && 'opacity-85',
                        )}
                      >
                        {(isStart || isWeekStart) && (
                          <span className="truncate">{firstName}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Cursor-Anchored Floating Tooltip / Tap Popover (portaled so it never clips or drops low) */}
      {activeBooking && popoverPos && typeof document !== 'undefined' && createPortal(
        <div
          role="tooltip"
          style={{ left: popoverPos.left, top: popoverPos.top, width: 280 }}
          className={cn(
            'fixed z-[120] rounded-2xl border p-3 shadow-2xl space-y-2 transition-opacity',
            pinnedId ? 'pointer-events-auto' : 'pointer-events-none',
            isLight
              ? cn('bg-[#ffffff] text-slate-900', activeBooking.palette.borderLight)
              : cn('bg-[#0b1322] text-[#ffffff]', activeBooking.palette.borderDark),
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className={cn('h-2.5 w-2.5 rounded-full shrink-0', activeBooking.palette.dot)} />
                <span className={cn('text-sm font-bold truncate', isLight ? 'text-slate-900' : 'text-[#ffffff]')}>
                  {activeBooking.stay.guest}
                </span>
                {activeBooking.stay.vip && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">
                    <Crown className="h-2.5 w-2.5" />
                    VIP
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                <span
                  className={cn(
                    'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border',
                    isLight ? activeBooking.palette.badgeLight : activeBooking.palette.badgeDark,
                  )}
                >
                  {getStatusLabel(activeBooking.stay.status)}
                </span>
                {activeBooking.stay.bookingRef && (
                  <span className={cn('text-[10px] font-mono', isLight ? 'text-slate-500' : 'text-mist-400')}>
                    {activeBooking.stay.bookingRef}
                  </span>
                )}
              </div>
            </div>
            {pinnedId && (
              <button
                type="button"
                onClick={() => {
                  setPinnedId(null);
                  setActiveBooking(null);
                  setPopoverCoords(null);
                }}
                aria-label="Close booking details"
                className={cn(
                  'p-1 rounded-lg transition cursor-pointer shrink-0',
                  isLight ? 'text-slate-400 hover:text-slate-700 hover:bg-slate-100' : 'text-mist-400 hover:text-[#ffffff] hover:bg-white/10',
                )}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div
            className={cn(
              'grid grid-cols-2 gap-2 rounded-xl border p-2 text-[11px]',
              isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-white/[0.04]',
            )}
          >
            <div>
              <span className={cn('block text-[10px] uppercase font-semibold', isLight ? 'text-slate-500' : 'text-mist-400')}>
                Check-In
              </span>
              <span className={cn('font-semibold', isLight ? 'text-slate-900' : 'text-[#ffffff]')}>
                {fmtShortDate(activeBooking.start)}
              </span>
            </div>
            <div>
              <span className={cn('block text-[10px] uppercase font-semibold', isLight ? 'text-slate-500' : 'text-mist-400')}>
                Check-Out
              </span>
              <span className={cn('font-semibold', isLight ? 'text-slate-900' : 'text-[#ffffff]')}>
                {fmtShortDate(activeBooking.end)}
              </span>
            </div>
          </div>

          {(activeBooking.stay.guestPhone || activeBooking.stay.guestEmail) && (
            <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]', isLight ? 'text-slate-600' : 'text-mist-300')}>
              {activeBooking.stay.guestPhone && (
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3 w-3 shrink-0 opacity-70" />
                  {activeBooking.stay.guestPhone}
                </span>
              )}
              {activeBooking.stay.guestEmail && (
                <span className="inline-flex items-center gap-1 truncate">
                  <Mail className="h-3 w-3 shrink-0 opacity-70" />
                  {activeBooking.stay.guestEmail}
                </span>
              )}
            </div>
          )}
        </div>,
        document.body,
      )}

      {/* Compact Legend for Bookings in This Month */}
      {monthBookings.length === 0 ? (
        <div
          className={cn(
            'rounded-xl border border-dashed px-3 py-3 text-center text-[11px]',
            isLight ? 'border-slate-300 text-slate-500' : 'border-white/10 text-mist-400',
          )}
        >
          No bookings for Room {roomNo} in {MONTHS[viewMonth]}.
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {monthBookings.map((b) => (
            <button
              key={b.stay.id}
              type="button"
              onMouseEnter={(e) => showHoverPopover(b, e)}
              onMouseMove={moveHoverPopover}
              onMouseLeave={hideHoverPopover}
              onClick={(e) => togglePinnedPopover(b, e)}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition cursor-pointer',
                isLight ? b.palette.badgeLight : b.palette.badgeDark,
                activeBooking?.stay.id === b.stay.id && 'ring-2 ring-offset-1 ring-slate-900/30 dark:ring-white/60',
                b.stay.status === 'checked_out' && 'opacity-85',
              )}
            >
              <span className={cn('h-2 w-2 rounded-full shrink-0', b.palette.dot)} />
              <span className="truncate max-w-[120px]">{b.stay.guest}</span>
              <span className="opacity-75 text-[10px]">
                {fmtShortDate(b.start).slice(0, 6)}–{fmtShortDate(b.end).slice(0, 6)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
