'use client';

import { useEffect, useState } from 'react';
import { Bell, Clock, Trash2 } from 'lucide-react';
import { useDemo } from '@/lib/store';
import { cn } from '@/lib/utils';
import { GuestEmptyState, GuestPill, GuestSectionHeader } from '@/components/guest/guestUi';
import { GuestAlarmTimePicker } from './GuestAlarmTimePicker';
import type { GuestTabProps } from '@/components/guest/types';
import { fetchGuestSession } from '@/lib/guestAuthApi';

function toDateInputValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function toTimeInputValue(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function parse12HourTo24(val: string): string | null {
  const match = val.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;
  let h = Number(match[1]) % 12;
  if (match[3].toUpperCase() === 'PM') h += 12;
  return `${String(h).padStart(2, '0')}:${match[2]}`;
}

function parseCheckoutBound(raw?: string | null): { dateStr: string; timeStr: string } | null {
  if (!raw) return null;
  const value = raw.trim();
  const iso = value.match(/^(\d{4}-\d{2}-\d{2})(?:[T\s](\d{2}:\d{2}))?/);
  if (iso) return { dateStr: iso[1], timeStr: iso[2] ?? '11:00' };
  const dateWithTime = value.match(/(?:\w{3}\s+)?(\d{1,2}\s+[A-Za-z]{3}(?:\s+\d{4})?|[A-Za-z]{3}\s+\d{1,2},?\s*\d{0,4})(?:\s*[·,]\s*(\d{1,2}:\d{2}))?/);
  let parsed = new Date(dateWithTime?.[1] ?? value);
  if (Number.isNaN(parsed.getTime()) && dateWithTime) {
    const dayMonth = dateWithTime[1].match(/^(\d{1,2})\s+([A-Za-z]{3})(?:\s+(\d{4}))?$/);
    if (dayMonth) {
      const months: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
      const now = new Date();
      parsed = new Date(Number(dayMonth[3] ?? now.getFullYear()), months[dayMonth[2].toLowerCase()], Number(dayMonth[1]));
      if (!dayMonth[3] && parsed < new Date(now.getFullYear(), now.getMonth() - 6, now.getDate())) parsed.setFullYear(parsed.getFullYear() + 1);
    }
  }
  if (Number.isNaN(parsed.getTime())) return null;
  return {
    dateStr: toDateInputValue(parsed),
    timeStr: dateWithTime?.[2] ?? (/:\d{2}/.test(value) ? toTimeInputValue(parsed) : '11:00'),
  };
}

function formatReminderDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatReminderTime(time: string): string {
  const [hour, minute] = time.split(':').map(Number);
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function formatReminderDateTime(value?: string): string {
  if (!value) return 'Time not set';
  const match = value.match(/^(\d{4}-\d{2}-\d{2}),\s*(\d{2}:\d{2})$/);
  return match ? `${formatReminderDate(match[1])}, ${formatReminderTime(match[2])}` : value;
}

/**
 * Unified "Schedule a Reminder" view used inside Services -> Reminders & Wake-up Calls,
 * matching the clean Quick Access reminder form on the Home screen.
 * Hardcoded preset cards have been removed completely.
 */
export function RemindersSubtab({ room, guestName }: GuestTabProps) {
  const { state, createGuestReminder, updateGuestReminderStatus, deleteGuestReminder } = useDemo();
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed'>('all');

  const [remTitle, setRemTitle] = useState('Wake-up Call');
  const [remCustomDesc, setRemCustomDesc] = useState('');
  const [remDate, setRemDate] = useState(() => toDateInputValue(new Date()));
  const [remTime, setRemTime] = useState('07:00 AM');
  const [remNotes, setRemNotes] = useState('');
  const [remValidationError, setRemValidationError] = useState<string | null>(null);
  const [remCheckoutBound, setRemCheckoutBound] = useState<{ dateStr: string; timeStr: string } | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const stay = (state.frontDesk?.stays ?? []).find((s) => s.room === room && s.status === 'in_house');
    const localBound = parseCheckoutBound(stay?.departureDate ?? stay?.departure);
    if (localBound) setRemCheckoutBound(localBound);
    fetchGuestSession()
      .then((result) => {
        if (!active || result.status !== 'active') return;
        const bound = parseCheckoutBound(result.session.checkOutDate);
        if (bound) setRemCheckoutBound(bound);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [room, state.frontDesk?.stays]);

  const remMinDate = toDateInputValue(new Date());
  const remMaxDate = remCheckoutBound?.dateStr;
  const remMinTime = remDate === remMinDate ? toTimeInputValue(new Date()) : undefined;
  const remMaxTime = remCheckoutBound && remDate === remCheckoutBound.dateStr ? remCheckoutBound.timeStr : undefined;

  function handleSendReminder(e: React.FormEvent) {
    e.preventDefault();
    setRemValidationError(null);
    if (remTitle === 'Others' && !remCustomDesc.trim()) {
      setRemValidationError('Please provide a description for the reminder.');
      return;
    }

    const time24 = parse12HourTo24(remTime);
    if (!remDate || !time24) {
      setRemValidationError('Choose a valid reminder date and time.');
      return;
    }
    const selectedAt = new Date(`${remDate}T${time24}:00`);
    if (Number.isNaN(selectedAt.getTime())) {
      setRemValidationError('Choose a valid reminder date and time.');
      return;
    }
    if (selectedAt.getTime() < Date.now()) {
      setRemValidationError('Reminder date and time cannot be in the past.');
      return;
    }
    if (remCheckoutBound) {
      const checkoutAt = new Date(`${remCheckoutBound.dateStr}T${remCheckoutBound.timeStr}:00`);
      if (!Number.isNaN(checkoutAt.getTime()) && selectedAt.getTime() > checkoutAt.getTime()) {
        setRemValidationError('Reminder date and time cannot be after checkout.');
        return;
      }
    }

    const finalTitle = remTitle === 'Others' ? (remCustomDesc.trim() || 'Custom Reminder') : remTitle;
    const finalDetails = remTitle === 'Others'
      ? `${remCustomDesc.trim()} — scheduled for ${remDate}, ${remTime}.${remNotes ? ` Note: ${remNotes}` : ''}`
      : `${remTitle} scheduled for ${remDate}, ${remTime}.${remNotes ? ` Note: ${remNotes}` : ''}`;

    createGuestReminder({
      guestName,
      room,
      title: finalTitle,
      text: finalDetails,
      dueDateTime: `${remDate}, ${remTime}`,
      dueDate: remDate,
      dueTime: remTime,
      requestedAtMs: selectedAt.getTime(),
      priority: 'normal',
      assignedTo: 'Front Desk Coordinator',
      specialInstructions: remNotes || undefined,
      alarm: { state: 'unscheduled' },
    });

    setRemCustomDesc('');
    setRemNotes('');
    setSuccessMsg(`Reminder "${finalTitle}" sent for ${remDate}, ${remTime}`);
    setTimeout(() => setSuccessMsg(null), 4000);
  }

  const roomReminders = (state.guestReminders ?? []).filter((r) => r.room === room);
  const pendingReminders = roomReminders.filter((r) => r.status === 'pending');
  const completedReminders = roomReminders.filter((r) => r.status === 'completed');
  const displayedList =
    filter === 'pending'
      ? pendingReminders
      : filter === 'completed'
        ? completedReminders
        : roomReminders;

  return (
    <div className="space-y-5 pb-10 max-w-2xl mx-auto">
      {/* Schedule a Reminder Card (exact match to Home Quick Access modal) */}
      <div className="guest-card p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2.5 border-b border-white/[0.08] pb-3">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-amber-400/15 text-amber-300 border border-amber-400/20">
            <Bell className="h-4 w-4" />
          </span>
          <h2 className="text-sm sm:text-base font-bold text-white">Schedule a Reminder</h2>
        </div>

        <form onSubmit={handleSendReminder} className="space-y-3.5 text-xs">
          <div className="space-y-1">
            <label htmlFor="srem-type" className="text-mist-300 font-semibold block">
              Reminder Type
            </label>
            <select
              id="srem-type"
              value={remTitle}
              onChange={(e) => setRemTitle(e.target.value)}
              className="guest-field w-full px-3 py-2 text-xs text-white"
            >
              <option value="Wake-up Call" className="bg-ink-900 text-white">
                Wake-up Call
              </option>
              <option value="Airport Taxi Transfer" className="bg-ink-900 text-white">
                Airport Taxi Transfer
              </option>
              <option value="Luggage Collection" className="bg-ink-900 text-white">
                Luggage Collection
              </option>
              <option value="Checkout Reminder" className="bg-ink-900 text-white">
                Checkout Reminder
              </option>
              <option value="Others" className="bg-ink-900 text-white">
                Others
              </option>
            </select>
          </div>

          {remTitle === 'Others' && (
            <div className="space-y-1 animate-in fade-in duration-150">
              <label htmlFor="srem-custom-desc" className="text-mist-300 font-semibold block">
                Custom Reminder Description *
              </label>
              <input
                id="srem-custom-desc"
                type="text"
                required
                value={remCustomDesc}
                onChange={(e) => setRemCustomDesc(e.target.value)}
                placeholder="e.g. Call for medication reminder, verify taxi arrived..."
                className="guest-field w-full px-3 py-2 text-xs text-white"
              />
            </div>
          )}

          <div className="space-y-2.5">
            <div className="space-y-1">
              <label htmlFor="srem-date" className="text-mist-300 font-semibold block">
                Date *
              </label>
              <input
                id="srem-date"
                type="date"
                required
                value={remDate}
                min={remMinDate}
                max={remMaxDate}
                onChange={(e) => {
                  setRemDate(e.target.value);
                  setRemValidationError(null);
                }}
                className="guest-field w-full px-3 py-2 text-xs text-white focus:border-cyan-400/50 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <span className="text-mist-300 font-semibold block">Time *</span>
              <GuestAlarmTimePicker
                id="srem-time-alarm"
                value={remTime}
                minTime={remMinTime}
                maxTime={remMaxTime}
                onChange={(newTime) => {
                  setRemTime(newTime);
                  setRemValidationError(null);
                }}
                showImmediately={false}
              />
            </div>

            {remValidationError && (
              <p className="text-[11px] text-rose-300" role="alert">
                {remValidationError}
              </p>
            )}
            {successMsg && (
              <p className="text-[11px] text-emerald-300 font-semibold" role="status">
                {successMsg}
              </p>
            )}
            <p className="text-[10px] text-cyan-300/90">
              Sent to Front Desk for {remDate}, {remTime}. Staff will set the alarm manually.
            </p>
          </div>

          <div className="space-y-1">
            <label htmlFor="srem-inst" className="text-mist-300 font-semibold block">
              Instructions
            </label>
            <input
              id="srem-inst"
              type="text"
              value={remNotes}
              onChange={(e) => setRemNotes(e.target.value)}
              placeholder="e.g. Please ring room telephone twice"
              className="guest-field w-full px-3 py-2 text-xs text-white"
            />
          </div>

          <button
            type="submit"
            disabled={remTitle === 'Others' && !remCustomDesc.trim()}
            className="w-full py-2.5 px-3 rounded-xl bg-amber-400 text-ink-950 text-xs font-bold hover:bg-amber-300 shadow-md flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <Clock className="h-3.5 w-3.5" />
            <span>Set Reminder</span>
          </button>
        </form>
      </div>

      {/* Real DB-backed Scheduled Reminders List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <GuestSectionHeader title="Your Scheduled Reminders" />
          <div className="flex items-center gap-1 bg-white/[0.04] p-0.5 rounded-lg border border-white/[0.08] text-[11px]">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={cn(
                'px-2 py-0.5 rounded font-semibold transition',
                filter === 'all' ? 'bg-amber-400 text-ink-950' : 'text-mist-400 hover:text-white',
              )}
            >
              All ({roomReminders.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('pending')}
              className={cn(
                'px-2 py-0.5 rounded font-semibold transition',
                filter === 'pending' ? 'bg-amber-400 text-ink-950' : 'text-mist-400 hover:text-white',
              )}
            >
              Upcoming ({pendingReminders.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('completed')}
              className={cn(
                'px-2 py-0.5 rounded font-semibold transition',
                filter === 'completed' ? 'bg-amber-400 text-ink-950' : 'text-mist-400 hover:text-white',
              )}
            >
              Completed ({completedReminders.length})
            </button>
          </div>
        </div>

        {displayedList.length === 0 ? (
          <GuestEmptyState icon={Bell} title="No reminders yet" hint="Schedule a reminder above and Front Desk will follow up." />
        ) : (
          <ul className="space-y-2.5">
            {displayedList.map((rem) => {
              const isPending = rem.status === 'pending';
              return (
                <li key={rem.id} className="guest-card p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-white truncate">{rem.title || rem.text}</span>
                        {rem.priority === 'vip' && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-400/20 text-amber-300 font-bold border border-amber-400/30">
                            VIP
                          </span>
                        )}
                      </div>
                      <p className="text-mist-300 text-xs mt-1">{rem.text}</p>
                      {rem.specialInstructions && (
                        <p className="text-[11px] text-amber-200/90 bg-white/[0.02] p-1.5 rounded mt-1 border border-white/5 italic">
                          Special Note: {rem.specialInstructions}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <GuestPill tone={isPending ? 'warning' : 'success'}>
                        {isPending ? 'Upcoming' : 'Completed'}
                      </GuestPill>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] text-[11px] text-mist-400">
                    <span className="flex items-center gap-1 text-mist-300">
                      <Clock className="h-3 w-3 text-amber-400" />
                      <span>{formatReminderDateTime(rem.dueDateTime)}</span>
                    </span>

                    <div className="flex items-center gap-2">
                      {isPending && (
                        <button
                          type="button"
                          onClick={() => updateGuestReminderStatus(rem.id, 'completed')}
                          className="text-xs text-emerald-400 hover:underline font-semibold"
                        >
                          Mark Done
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => deleteGuestReminder(rem.id)}
                        className="p-1 rounded text-mist-400 hover:text-rose-400"
                        title="Delete reminder"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
