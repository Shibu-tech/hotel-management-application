'use client';

import { useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Clock,
  Plus,
  Trash2,
  Car,
  PhoneCall,
  LogOut,
  Briefcase,
  X,
} from 'lucide-react';
import { useDemo } from '@/lib/store';
import { cn } from '@/lib/utils';
import { GuestEmptyState, GuestPill, GuestSectionHeader } from '@/components/guest/guestUi';
import type { GuestTabProps } from '@/components/guest/types';
import type { GuestReminder } from '@/types/demo';
import { fetchGuestSession } from '@/lib/guestAuthApi';

const QUICK_PRESETS = [
  {
    title: 'Wake-Up Call at 06:00 AM',
    dueTime: 'Tomorrow, 06:00 AM',
    icon: PhoneCall,
    description: 'Automated and operator follow-up wake-up call to room telephone.',
    priority: 'normal' as const,
  },
  {
    title: 'Airport Taxi at 08:00 AM',
    dueTime: 'Tomorrow, 08:00 AM',
    icon: Car,
    description: 'Arrange private chauffeur or airport premium taxi at the main lobby.',
    priority: 'vip' as const,
  },
  {
    title: 'Checkout Reminder at 11:00 AM',
    dueTime: 'Departure Day, 11:00 AM',
    icon: LogOut,
    description: 'Front Desk alert prior to scheduled noon checkout.',
    priority: 'normal' as const,
  },
  {
    title: 'Luggage Collection Assistance',
    dueTime: 'Departure Day, 11:30 AM',
    icon: Briefcase,
    description: 'Bellhop to collect checked baggage from room for vehicle loading.',
    priority: 'normal' as const,
  },
];

function toDateInputValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function toTimeInputValue(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function nextSelectableReminderMinute(from = new Date()): Date {
  const next = new Date(from);
  next.setSeconds(0, 0);
  if (next.getTime() < from.getTime()) next.setMinutes(next.getMinutes() + 1);
  return next;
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

export function RemindersSubtab({ room, guestName }: GuestTabProps) {
  const { state, createGuestReminder, updateGuestReminderStatus, deleteGuestReminder } = useDemo();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed'>('all');

  // Form states
  const [reminderType, setReminderType] = useState<string>('Wake-up Call');
  const [customDesc, setCustomDesc] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [initialReminderAt] = useState(() => nextSelectableReminderMinute());
  const [dueDate, setDueDate] = useState(() => toDateInputValue(initialReminderAt));
  const [dueTime, setDueTime] = useState(() => toTimeInputValue(initialReminderAt));
  const [checkoutRaw, setCheckoutRaw] = useState<string | null>(null);
  const [checkoutLoaded, setCheckoutLoaded] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [clock, setClock] = useState(() => new Date());
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [priority, setPriority] = useState<GuestReminder['priority']>('normal');
  const [successToast, setSuccessToast] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchGuestSession().then((result) => {
      if (!active) return;
      if (result.status === 'active') {
        setCheckoutRaw(result.session.checkOutDate ?? null);
      } else {
        const stay = (state.frontDesk?.stays ?? []).find((item) => item.room === room && item.status === 'in_house');
        setCheckoutRaw(stay?.departureDate ?? stay?.departure ?? null);
      }
      setCheckoutLoaded(true);
    });
    return () => { active = false; };
  }, [room, state.frontDesk?.stays]);

  useEffect(() => {
    const interval = window.setInterval(() => setClock(new Date()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  const now = clock;
  const minDate = toDateInputValue(nextSelectableReminderMinute(now));
  const checkoutBound = parseCheckoutBound(checkoutRaw);
  const minTime = dueDate === minDate ? toTimeInputValue(nextSelectableReminderMinute(now)) : undefined;
  const maxDate = checkoutBound?.dateStr;
  const maxTime = checkoutBound && dueDate === checkoutBound.dateStr ? checkoutBound.timeStr : undefined;
  const selectedReminderAt = dueDate && dueTime ? new Date(`${dueDate}T${dueTime}:00`) : null;
  const checkoutAt = checkoutBound ? new Date(`${checkoutBound.dateStr}T${checkoutBound.timeStr}:00`) : null;

  function validateReminderTime(): string | null {
    if (!dueDate || !dueTime || !selectedReminderAt || Number.isNaN(selectedReminderAt.getTime())) {
      return 'Choose a valid reminder date and time.';
    }
    if (selectedReminderAt.getTime() < Date.now()) return 'Reminder time cannot be in the past.';
    if (!checkoutAt || Number.isNaN(checkoutAt.getTime())) return 'Checkout time is unavailable. Please refresh your stay and try again.';
    if (selectedReminderAt.getTime() > checkoutAt.getTime()) return 'Reminder time cannot be after checkout.';
    return null;
  }

  // Filter reminders for this room / guest
  const roomReminders = (state.guestReminders ?? []).filter(
    (r) => r.room === room || r.guestName.toLowerCase().includes(guestName.toLowerCase().split(' ')[0]),
  );

  const pendingReminders = roomReminders.filter((r) => r.status === 'pending');
  const completedReminders = roomReminders.filter((r) => r.status === 'completed' || r.status === 'dismissed');

  const displayedList =
    filter === 'pending' ? pendingReminders : filter === 'completed' ? completedReminders : roomReminders;

  function handleCreateReminder(e: React.FormEvent) {
    e.preventDefault();
    if (reminderType === 'Others' && !customDesc.trim()) return;

    const timeError = validateReminderTime();
    if (timeError) {
      setValidationError(timeError);
      return;
    }

    const finalTitle = reminderType === 'Others' ? customDesc.trim() : (title.trim() || reminderType);
    if (!finalTitle.trim()) return;

    const scheduledLabel = `${formatReminderDate(dueDate)}, ${formatReminderTime(dueTime)}`;

    createGuestReminder({
      guestName,
      room,
      title: finalTitle.trim(),
      text: description.trim() || (reminderType === 'Others' ? customDesc.trim() : `${finalTitle} scheduled for ${scheduledLabel}`),
      notes: specialInstructions.trim() || undefined,
      specialInstructions: specialInstructions.trim() || undefined,
      dueDateTime: `${dueDate}, ${dueTime}`,
      dueDate,
      dueTime,
      requestedAtMs: selectedReminderAt?.getTime(),
      status: 'pending',
      priority,
      category: 'front_desk_guest',
      createdBy: `${guestName} (Guest Portal)`,
      assignedTo: 'Front Desk Team',
      alarm: { state: 'unscheduled' },
    });

    setTitle('');
    setCustomDesc('');
    setDescription('');
    setSpecialInstructions('');
    setValidationError(null);
    setIsModalOpen(false);
    setSuccessToast(`Reminder "${finalTitle.trim()}" sent to Front Desk`);
    setTimeout(() => setSuccessToast(null), 5000);
  }

  function applyPreset(p: (typeof QUICK_PRESETS)[0]) {
    setReminderType(p.title.includes('Wake-Up') ? 'Wake-up Call' : p.title.includes('Airport') ? 'Airport Taxi Transfer' : p.title.includes('Luggage') ? 'Luggage Collection' : 'Checkout Reminder');
    setTitle(p.title);
    setDescription(p.description);
    let selectedPresetDate = p.dueTime.startsWith('Departure Day')
      ? checkoutBound?.dateStr
      : (() => {
          const tomorrow = new Date();
          tomorrow.setDate(tomorrow.getDate() + 1);
          return toDateInputValue(tomorrow);
        })();
    if (selectedPresetDate && checkoutBound && selectedPresetDate > checkoutBound.dateStr) {
      selectedPresetDate = checkoutBound.dateStr;
    }
    if (selectedPresetDate) setDueDate(selectedPresetDate);
    const presetTime = p.dueTime.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    if (presetTime) {
      let hours = Number(presetTime[1]) % 12;
      if (presetTime[3].toUpperCase() === 'PM') hours += 12;
      setDueTime(`${String(hours).padStart(2, '0')}:${presetTime[2]}`);
    }
    setValidationError(null);
    setPriority(p.priority);
    setIsModalOpen(true);
  }

  function openNewReminder() {
    const initial = nextSelectableReminderMinute();
    setTitle('');
    setDescription('');
    setSpecialInstructions('');
    setDueDate(toDateInputValue(initial));
    setDueTime(toTimeInputValue(initial));
    setValidationError(null);
    setIsModalOpen(true);
  }

  return (
    <div className="space-y-6 sm:space-y-8 pb-12 max-w-7xl mx-auto w-full">
      {/* Toast Notification */}
      {successToast && (
        <div className="guest-card flex items-start gap-2.5 border-emerald-400/40 bg-emerald-400/10 px-4 py-3 text-sm text-white">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden />
          <div>
            <p className="font-semibold text-emerald-300">Front Desk Scheduled</p>
            <p className="text-xs text-mist-200 mt-0.5">{successToast}</p>
          </div>
        </div>
      )}

      {/* Header Info Banner */}
      <div className="guest-card p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-amber-400/15 text-amber-300">
              <Bell className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-white">Front Desk Reminders</h2>
              <p className="text-[11px] text-mist-400">Scheduled services requiring Front Desk staff coordination</p>
            </div>
          </div>

          <button
            type="button"
            onClick={openNewReminder}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 text-ink-950 text-xs font-bold hover:bg-amber-300 shadow-md"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Reminder</span>
          </button>
        </div>
      </div>

      {/* Quick Presets */}
      <div>
        <GuestSectionHeader title="Popular Front Desk Reminders" hint="Tap any preset to prefill and customize" />
        <div className="grid grid-cols-2 gap-2.5">
          {QUICK_PRESETS.map((p) => {
            const Icon = p.icon;
            return (
              <button
                key={p.title}
                type="button"
                onClick={() => applyPreset(p)}
                className="guest-tile p-3 text-left flex flex-col justify-between"
              >
                <div>
                  <span className="icon-tile h-7 w-7 rounded-lg bg-amber-400/15 text-amber-300">
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <p className="mt-2 text-xs font-bold text-white">{p.title}</p>
                  <p className="text-[10px] text-mist-400 mt-0.5 line-clamp-2">{p.description}</p>
                </div>
                <span className="text-[10px] text-amber-300 font-semibold mt-2 flex items-center gap-1">
                  <Clock className="h-3 w-3" /> {p.dueTime}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Reminders List & Filter */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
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
          <GuestEmptyState icon={Bell} title="No reminders found" hint="Create a reminder above or pick a quick preset for Front Desk action." />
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

      {/* Creation Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/80 backdrop-blur-md">
        <div className="relative w-full max-w-sm max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl border border-white/10 bg-ink-900 p-4 sm:p-5 shadow-2xl text-white space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-amber-400/20 text-amber-300">
                  <Bell className="h-4 w-4" />
                </span>
                <h3 className="text-sm font-bold">Schedule Front Desk Reminder</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg text-mist-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateReminder} className="space-y-3 text-xs">
              <div>
                <label className="block text-mist-300 font-semibold mb-1">Reminder Type</label>
                <select
                  value={reminderType}
                  onChange={(e) => {
                    setReminderType(e.target.value);
                    if (e.target.value !== 'Others') {
                      setTitle(e.target.value);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-white/10 bg-ink-950 text-white focus:border-amber-400 focus:outline-none"
                >
                  <option value="Wake-up Call">Wake-up Call</option>
                  <option value="Airport Taxi Transfer">Airport Taxi Transfer</option>
                  <option value="Luggage Collection">Luggage Collection</option>
                  <option value="Checkout Reminder">Checkout Reminder</option>
                  <option value="Others">Others</option>
                </select>
              </div>

              {reminderType === 'Others' && (
                <div className="animate-in fade-in duration-150">
                  <label className="block text-mist-300 font-semibold mb-1">Custom Reminder Description *</label>
                  <input
                    type="text"
                    required
                    value={customDesc}
                    onChange={(e) => setCustomDesc(e.target.value)}
                    placeholder="Describe your reminder (e.g. Call for medication, taxi verification)..."
                    className="w-full px-3 py-2 rounded-xl border border-white/10 bg-ink-950 text-white placeholder-mist-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>
              )}

              <div className="space-y-2">
                <span className="block text-mist-300 font-semibold">Date &amp; Time *</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="min-w-0 space-y-1">
                    <span className="block text-[10px] text-mist-400">Date</span>
                    <input
                      type="date"
                      required
                      value={dueDate}
                      min={minDate}
                      max={maxDate}
                      onChange={(event) => {
                        setDueDate(event.target.value);
                        setValidationError(null);
                      }}
                      className="w-full min-w-0 px-3 py-2 rounded-xl border border-white/10 bg-ink-950 text-white focus:border-amber-400 focus:outline-none"
                    />
                  </label>
                  <label className="min-w-0 space-y-1">
                    <span className="block text-[10px] text-mist-400">Time</span>
                    <input
                      type="time"
                      required
                      value={dueTime}
                      min={minTime}
                      max={maxTime}
                      onChange={(event) => {
                        setDueTime(event.target.value);
                        setValidationError(null);
                      }}
                      className="w-full min-w-0 px-3 py-2 rounded-xl border border-white/10 bg-ink-950 text-white focus:border-amber-400 focus:outline-none"
                    />
                  </label>
                </div>
                {checkoutLoaded && !checkoutBound && (
                  <p className="text-[11px] text-rose-300" role="alert">Checkout time is unavailable. Refresh the guest stay before scheduling a reminder.</p>
                )}
                {validationError && <p className="text-[11px] text-rose-300" role="alert">{validationError}</p>}
                <p className="text-[10px] text-cyan-300/90">
                  Sent to Front Desk. Staff will manually set the alarm time.
                </p>
              </div>

              <div>
                <label className="block text-mist-300 font-semibold mb-1">Instructions for Front Desk</label>
                <textarea
                  rows={2}
                  value={specialInstructions}
                  onChange={(e) => setSpecialInstructions(e.target.value)}
                  placeholder="e.g. Please ring room telephone twice, knock gently if no answer."
                  className="w-full px-3 py-2 rounded-xl border border-white/10 bg-ink-950 text-white placeholder-mist-500 focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-mist-300 font-semibold mb-1">Priority</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPriority('normal')}
                    className={cn(
                      'py-2 px-3 rounded-xl border text-center font-semibold transition',
                      priority === 'normal'
                        ? 'border-amber-400 bg-amber-400/20 text-white'
                        : 'border-white/10 text-mist-400 hover:text-white',
                    )}
                  >
                    Standard
                  </button>
                  <button
                    type="button"
                    onClick={() => setPriority('vip')}
                    className={cn(
                      'py-2 px-3 rounded-xl border text-center font-semibold transition',
                      priority === 'vip'
                        ? 'border-amber-400 bg-amber-400/20 text-amber-300'
                        : 'border-white/10 text-mist-400 hover:text-white',
                    )}
                  >
                    VIP Priority
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-2 rounded-xl border border-white/10 text-mist-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!checkoutLoaded || !checkoutBound || (reminderType === 'Others' && !customDesc.trim())}
                  className="px-4 py-2 rounded-xl bg-amber-400 text-ink-950 font-bold hover:bg-amber-300 disabled:opacity-40"
                >
                  Schedule Reminder
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

