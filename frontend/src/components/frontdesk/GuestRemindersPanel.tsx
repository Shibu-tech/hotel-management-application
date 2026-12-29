'use client';

import { useState, useEffect, useMemo, useRef, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  BellRing,
  Calendar,
  CheckCircle2,
  Clock,
  Plus,
  Trash2,
  User,
  AlertCircle,
  Sparkles,
  RotateCcw,
  AlarmClock,
  Check,
  CheckCheck,
  Building,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useDemo } from '@/lib/store';
import {
  ALARM_TONES,
  addCustomTone,
  computeReminderTimers,
  deleteCustomTone,
  formatTimeFromMs,
  getVisibleDefaultTones,
  hideDefaultTone,
  loadCustomTones,
  playAlarmTone,
  type AlarmToneId,
  type CustomAlarmTone,
} from '@/lib/alarmTone';
import type { GuestReminder } from '@/types/demo';
import { MaterialTimePickerModal, type ReminderConfigData } from './MaterialTimePickerModal';

export type ReminderTab = 'all' | 'upcoming' | 'overdue' | 'history';

export interface GuestRemindersPanelProps {
  alarmTone?: AlarmToneId;
  alarmMuted?: boolean;
  ringingReminderId?: string | null;
  initialTab?: ReminderTab;
  initialTabTrigger?: number;
  onToneChange?: (tone: AlarmToneId) => void;
  onToggleMute?: () => void;
  onClearReminderAlarmState?: (id: string) => void;
}

function to24HourTime(raw?: string): string {
  if (!raw) return '20:00';
  const match = raw.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!match) return '20:00';
  let h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const period = match[3]?.toUpperCase();
  if (period === 'PM' && h < 12) h += 12;
  if (period === 'AM' && h === 12) h = 0;
  if (isNaN(h) || isNaN(m)) return '20:00';
  return `${String(Math.min(23, Math.max(0, h))).padStart(2, '0')}:${String(Math.min(59, Math.max(0, m))).padStart(2, '0')}`;
}

function getAlertDayAndTime24(alertAtMs?: number): { day: 'Today' | 'Tomorrow'; time24: string } | null {
  if (alertAtMs == null || !Number.isFinite(alertAtMs)) return null;
  const d = new Date(alertAtMs);
  if (Number.isNaN(d.getTime())) return null;
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const targetStart = new Date(d);
  targetStart.setHours(0, 0, 0, 0);
  const dayDiff = Math.round((targetStart.getTime() - todayStart.getTime()) / 86_400_000);
  return {
    day: dayDiff >= 1 ? 'Tomorrow' : 'Today',
    time24: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
  };
}

/**
 * Minimal alarm-sound control: just a speaker emoji. Click it to open a small panel listing every
 * preset + Front Desk-uploaded sound, with a tiny "+" to add a new one from the device and a delete
 * button on each uploaded sound. Presets can be selected but never deleted.
 */
const MAX_CUSTOM_SOUND_BYTES = 1_500_000; // keeps the data URL within localStorage limits

function AlarmSoundPicker({
  value,
  onChange,
  muted,
  onToggleMute,
}: {
  value: AlarmToneId;
  onChange: (id: AlarmToneId) => void;
  muted: boolean;
  onToggleMute: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [defaultTones, setDefaultTones] = useState<Array<{ id: AlarmToneId; label: string }>>(ALARM_TONES);
  const [customTones, setCustomTones] = useState<CustomAlarmTone[]>([]);
  const [pendingDeleteTone, setPendingDeleteTone] = useState<{
    id: AlarmToneId;
    label: string;
    isCustom: boolean;
  } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mobilePickerRef = useRef<HTMLDivElement>(null);
  const confirmModalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setDefaultTones(getVisibleDefaultTones());
      setCustomTones(loadCustomTones());
    }
  }, [open]);

  useEffect(() => {
    if (!open && !pendingDeleteTone) return;
    const onDown = (e: MouseEvent) => {
      if (pendingDeleteTone) {
        if (!confirmModalRef.current?.contains(e.target as Node)) setPendingDeleteTone(null);
        return;
      }
      if (!ref.current?.contains(e.target as Node) && !mobilePickerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingDeleteTone) setPendingDeleteTone(null);
        else setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, pendingDeleteTone]);

  function handleFileChosen(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_CUSTOM_SOUND_BYTES) {
      setUploadError('Sound too large (max 1.5 MB).');
      return;
    }
    setUploadError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const label = file.name.replace(/\.[^/.]+$/, '').slice(0, 40) || 'Custom Sound';
      const next = addCustomTone(label, reader.result);
      setCustomTones(next);
      const added = next[next.length - 1];
      onChange(added.id);
    };
    reader.readAsDataURL(file);
  }

  function handleConfirmDelete() {
    if (!pendingDeleteTone) return;
    const { id, isCustom } = pendingDeleteTone;
    let nextDefaults = defaultTones;
    let nextCustoms = customTones;
    if (isCustom) {
      nextCustoms = deleteCustomTone(id);
      setCustomTones(nextCustoms);
    } else {
      nextDefaults = hideDefaultTone(id);
      setDefaultTones(nextDefaults);
    }
    setPendingDeleteTone(null);
    if (value === id) {
      const remaining = [...nextDefaults, ...nextCustoms];
      onChange(remaining.length > 0 ? remaining[0].id : '');
    }
  }

  const allTones = [
    ...defaultTones.map((t) => ({ ...t, isCustom: false })),
    ...customTones.map((t) => ({ ...t, isCustom: true })),
  ];

  const pickerContent = (
        <div
          role="dialog"
          aria-label="Choose alarm sound"
          className="relative w-full max-w-xs rounded-xl border border-white/15 bg-ink-900 p-3 shadow-2xl md:absolute md:right-0 md:top-full md:z-30 md:mt-1.5 md:w-64 md:p-2"
        >
          <div className="flex items-center justify-between px-1.5 pb-1.5 pt-0.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-mist-400">Alarm Sound</p>
            <button
              type="button"
              onClick={onToggleMute}
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition ${
                muted ? 'bg-rose-500/15 text-rose-300' : 'text-mist-300 hover:bg-white/10'
              }`}
            >
              {muted ? 'Unmute' : 'Mute'}
            </button>
          </div>
          <div className="max-h-48 space-y-1 overflow-y-auto pr-0.5">
            {allTones.length === 0 ? (
              <p className="px-2 py-3 text-center text-[11px] text-mist-400">
                No sounds available. Add a sound below.
              </p>
            ) : (
              allTones.map((t) => (
                <div
                  key={t.id}
                  className={`flex items-center justify-between gap-1.5 rounded-lg px-2 py-1 text-xs transition ${
                    value === t.id ? 'bg-amber-400/15 text-amber-300' : 'text-mist-200 hover:bg-white/5'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onChange(t.id)}
                    className="flex min-w-0 flex-1 items-center justify-between gap-1.5 py-0.5 text-left cursor-pointer"
                  >
                    <span className="truncate">{t.label}</span>
                    {value === t.id && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                  <button
                    type="button"
                    title={`Delete ${t.label}`}
                    aria-label={`Delete ${t.label}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPendingDeleteTone({ id: t.id, label: t.label, isCustom: t.isCustom });
                    }}
                    className="shrink-0 rounded p-0.5 text-mist-500 hover:bg-rose-500/15 hover:text-rose-300 transition cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))
            )}
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-white/15 px-2 py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-white/5 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add sound from device</span>
          </button>
          {uploadError && <p className="mt-1 px-1.5 text-[10px] text-rose-300">{uploadError}</p>}
          <input ref={fileInputRef} type="file" accept="audio/*" className="hidden" onChange={handleFileChosen} />
        </div>
  );

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Alarm sound"
        aria-label="Alarm sound"
        className="grid h-8 w-8 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-base hover:bg-white/10 transition cursor-pointer"
      >
        {muted ? '🔇' : '🔊'}
      </button>
      {open && (
        <>
          <div className="hidden md:block">{pickerContent}</div>
          {typeof document !== 'undefined' && createPortal(
            <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/50 p-4 md:hidden" onClick={() => setOpen(false)}>
              <div ref={mobilePickerRef} className="w-full max-w-xs" onClick={(e) => e.stopPropagation()}>
                {pickerContent}
              </div>
            </div>,
            document.body,
          )}
        </>
      )}

      {pendingDeleteTone && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[150] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setPendingDeleteTone(null)}
        >
          <div
            ref={confirmModalRef}
            role="dialog"
            aria-modal="true"
            aria-label="Delete this sound"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-2xl border border-white/15 bg-ink-900 p-4 text-white shadow-2xl space-y-3"
          >
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-white">Delete this sound?</h3>
              <p className="text-xs text-mist-300">
                Remove <span className="font-semibold text-white">{pendingDeleteTone.label}</span> from your alarm sound list.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingDeleteTone(null)}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-mist-200 hover:bg-white/10 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="rounded-lg border border-rose-400/40 bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 transition cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

export function GuestRemindersPanel({
  alarmTone: propAlarmTone,
  alarmMuted: propAlarmMuted,
  ringingReminderId: propRingingReminderId,
  initialTab,
  initialTabTrigger,
  onToneChange: propOnToneChange,
  onToggleMute: propOnToggleMute,
  onClearReminderAlarmState,
}: GuestRemindersPanelProps = {}) {
  const {
    state,
    currentHotelSlug,
    remindersBackendConnected,
    createGuestReminder,
    updateGuestReminderStatus,
    updateGuestReminder,
    deleteGuestReminder,
  } = useDemo();
  const isDemoHotel = !currentHotelSlug || currentHotelSlug === 'grand-adp';
  const isLight = state.theme === 'light';
  const [activeTab, setActiveTab] = useState<ReminderTab>(initialTab ?? 'all');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab, initialTabTrigger]);
  const isHostedInConsole = propRingingReminderId !== undefined || Boolean(propOnToneChange);

  // Side-by-Side Time Picker & Minimal Details Modal state
  const [editingReminder, setEditingReminder] = useState<GuestReminder | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [pendingDeleteReminder, setPendingDeleteReminder] = useState<GuestReminder | null>(null);

  // Ringing alarm & alarm tone state (delegated to FrontDeskConsole when hosted there)
  const [localRingingId, setLocalRingingId] = useState<string | null>(null);
  const [snoozedMessage, setSnoozedMessage] = useState<string | null>(null);
  const [localAlarmTone, setLocalAlarmTone] = useState<AlarmToneId>(() => {
    if (typeof window === 'undefined') return 'chime';
    const available = [...getVisibleDefaultTones(), ...loadCustomTones()];
    const saved = window.localStorage.getItem('fd_alarm_tone_v1');
    if (saved && available.some((t) => t.id === saved)) return saved as AlarmToneId;
    return available[0]?.id ?? '';
  });
  const [localAlarmMuted, setLocalAlarmMuted] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('fd_alarm_muted_v1') === 'true';
  });
  const snoozedUntilRef = useRef<Record<string, number>>({});
  const acknowledgedIdsRef = useRef<Set<string>>(new Set());

  const alarmTone = propAlarmTone ?? localAlarmTone;
  const alarmMuted = propAlarmMuted ?? localAlarmMuted;
  const ringingReminderId = isHostedInConsole ? (propRingingReminderId ?? null) : localRingingId;

  const reminders = state.guestReminders ?? [];

  // Seed default realistic reminders only in offline demo mode (when backend is not connected and on default demo hotel)
  const effectiveReminders: GuestReminder[] =
    reminders.length > 0 || remindersBackendConnected
      ? reminders
      : isDemoHotel ? [
    {
      id: 'rem-demo-1',
      title: 'Evening Turndown & Extra Pillows',
      guestName: 'Elena Rostova',
      room: '402',
      caseRef: 'REQ-2026-402',
      dueDateTime: 'Today, 20:00',
      dueDate: 'Today',
      dueTime: '20:00',
      leadMinutes: 0,
      status: 'pending',
      priority: 'vip',
      assignedTo: 'Sunita Patel (Front Desk)',
      text: 'Deliver extra hypoallergenic pillows and confirm evening dinner reservation at Azure Coastal.',
      createdAt: '09:30',
      createdBy: 'Front Desk Coordinator',
      alarm: { state: 'unscheduled' },
    },
    {
      id: 'rem-demo-2',
      title: 'Airport Limousine Pickup Check',
      guestName: 'Priya Nair',
      room: '518',
      caseRef: 'FD-2042',
      dueDateTime: 'Today, 18:00',
      dueDate: 'Today',
      dueTime: '18:00',
      leadMinutes: 30,
      alertAtMs: Date.now() + 3600000,
      status: 'pending',
      priority: 'vip',
      assignedTo: 'Concierge Team',
      text: 'Confirm Mercedes S-Class chauffeur dispatch with driver Imran for Terminal 2 arrival.',
      createdAt: '09:15',
      createdBy: 'Front Desk Coordinator',
      alarm: { state: 'scheduled' },
    },
  ] : [];

  // Calculate alert time display string
  const calculateAlertTimeString = (timeStr: string, leadMins: number) => {
    const [h, m] = timeStr.split(':').map(Number);
    if (isNaN(h) || isNaN(m)) return `${leadMins} mins before service`;
    let totalMins = h * 60 + m - leadMins;
    if (totalMins < 0) totalMins += 24 * 60;
    const alertH = Math.floor(totalMins / 60);
    const alertM = totalMins % 60;
    return `${alertH.toString().padStart(2, '0')}:${alertM.toString().padStart(2, '0')} (${leadMins}m lead time)`;
  };

  const handleOpenAddModal = () => {
    setEditingReminder(null);
    setIsCreatingNew(true);
  };

  const handleOpenEditModal = (rem: GuestReminder) => {
    setEditingReminder(rem);
    setIsCreatingNew(false);
  };

  const handleSaveReminder = (newTime: string, data?: ReminderConfigData) => {
    if (editingReminder) {
      const rawDay = editingReminder.dueDate;
      const fallbackDay = rawDay && !/^\d{1,2}:\d{2}/.test(rawDay.trim()) ? rawDay : 'Today';
      const alarmDay = data?.day || (fallbackDay === 'Tomorrow' ? 'Tomorrow' : 'Today');
      // Manual Front Desk alarm triggers at the exact date + time chosen by Front Desk (0 lead offset)
      const timers = computeReminderTimers(alarmDay, newTime, 0);
      delete snoozedUntilRef.current[editingReminder.id];
      acknowledgedIdsRef.current.delete(editingReminder.id);
      if (!isHostedInConsole && localRingingId === editingReminder.id) {
        setLocalRingingId(null);
      }
      onClearReminderAlarmState?.(editingReminder.id);
      updateGuestReminder(editingReminder.id, {
        leadMinutes: 0,
        requestedAtMs: editingReminder.requestedAtMs ?? timers.requestedAtMs,
        alertAtMs: timers.alertAtMs,
        title: data?.title || editingReminder.title,
        room: data?.room || editingReminder.room,
        guestName: data?.guestName || editingReminder.guestName,
        assignedTo: data?.assignedTo || editingReminder.assignedTo,
        text: data?.instructions || editingReminder.text,
        alarm: { state: 'scheduled', snoozeCount: 0 },
      });
      setToastMessage(
        `✓ Manual alarm set for ${data?.guestName || editingReminder.guestName} (Room ${data?.room || editingReminder.room}): ${alarmDay}, ${newTime}`
      );
    } else if (isCreatingNew && data) {
      const alarmDay = data.day || 'Today';
      const timers = computeReminderTimers(alarmDay, newTime, 0);
      createGuestReminder({
        title: data.title.trim() || 'Guest Service Reminder',
        room: data.room.trim() || 'General',
        guestName: data.guestName.trim() || 'In-House Guest',
        assignedTo: data.assignedTo || 'Front Desk Coordinator',
        text: data.instructions.trim() || 'Attend to guest service at scheduled time.',
        dueTime: newTime,
        dueDateTime: `${alarmDay}, ${newTime}`,
        dueDate: alarmDay,
        leadMinutes: 0,
        requestedAtMs: timers.requestedAtMs,
        alertAtMs: timers.alertAtMs,
        priority: 'vip',
        status: 'pending',
        createdBy: 'Front Desk Coordinator',
        alarm: { state: 'scheduled' },
      });
      setToastMessage(
        `✓ New reminder & manual alarm scheduled for ${data.guestName} (Room ${data.room}): ${alarmDay}, ${newTime}`
      );
    }
    setEditingReminder(null);
    setIsCreatingNew(false);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Alarm actions (used when standalone or for Mark Completed button)
  const handleAcknowledgeAlarm = (id: string) => {
    acknowledgedIdsRef.current.add(id);
    if (!isHostedInConsole) setLocalRingingId(null);
    onClearReminderAlarmState?.(id);
    if (remindersBackendConnected) {
      updateGuestReminder(id, { alarm: { state: 'acknowledged' } });
    }
    setSnoozedMessage('Alarm acknowledged. Front Desk coordinator attending to guest service.');
    setTimeout(() => setSnoozedMessage(null), 4000);
  };

  const handleSnoozeAlarm = (id: string, minutes: number, currentSnoozeCount = 0) => {
    snoozedUntilRef.current[id] = Date.now() + minutes * 60_000;
    if (!isHostedInConsole) setLocalRingingId(null);
    onClearReminderAlarmState?.(id);
    if (remindersBackendConnected) {
      updateGuestReminder(id, { alarm: { state: 'snoozed', snoozeCount: currentSnoozeCount + 1 } });
    }
    setSnoozedMessage(`Alarm snoozed for +${minutes} minutes.`);
    setTimeout(() => setSnoozedMessage(null), 4000);
  };

  const handleCompleteAlarm = (id: string) => {
    acknowledgedIdsRef.current.add(id);
    delete snoozedUntilRef.current[id];
    if (!isHostedInConsole) setLocalRingingId(null);
    onClearReminderAlarmState?.(id);
    updateGuestReminderStatus(id, 'completed');
    setSnoozedMessage('Reminder marked completed and closed.');
    setTimeout(() => setSnoozedMessage(null), 4000);
  };

  const handleToneChange = (nextTone: AlarmToneId) => {
    if (propOnToneChange) {
      propOnToneChange(nextTone);
      return;
    }
    setLocalAlarmTone(nextTone);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('fd_alarm_tone_v1', nextTone);
    }
    if (!alarmMuted) {
      playAlarmTone(nextTone);
    }
  };

  const handleToggleMute = () => {
    if (propOnToggleMute) {
      propOnToggleMute();
      return;
    }
    const nextMuted = !alarmMuted;
    setLocalAlarmMuted(nextMuted);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('fd_alarm_muted_v1', String(nextMuted));
    }
    if (!nextMuted) {
      playAlarmTone(alarmTone);
    }
  };

  // Standalone fallback alarm scheduler (only when not hosted in FrontDeskConsole)
  useEffect(() => {
    if (isHostedInConsole) return;
    const checkDueReminders = () => {
      const nowMs = Date.now();
      for (const rem of effectiveReminders) {
        if (rem.status !== 'pending') continue;
        if (rem.alarm?.state === 'unscheduled' || rem.alarm?.state === 'acknowledged' || rem.alarm?.state === 'completed') continue;
        if (acknowledgedIdsRef.current.has(rem.id)) continue;
        const snoozeUntil = snoozedUntilRef.current[rem.id];
        if (snoozeUntil && nowMs < snoozeUntil) continue;

        const alertAtMs = rem.alertAtMs;
        if (alertAtMs != null && Number.isFinite(alertAtMs) && nowMs >= alertAtMs) {
          setLocalRingingId((prev) => prev ?? rem.id);
          break;
        }
      }
    };

    checkDueReminders();
    const interval = window.setInterval(checkDueReminders, 5_000);
    return () => window.clearInterval(interval);
  }, [isHostedInConsole, effectiveReminders]);

  // Filter reminders
  const isOverdueReminder = (rem: GuestReminder) =>
    rem.status === 'pending' && Boolean(rem.dueTime) && to24HourTime(rem.dueTime) < '12:00';

  const filteredReminders = effectiveReminders.filter((rem) => {
    if (activeTab === 'history') return rem.status === 'completed' || rem.status === 'dismissed';
    if (rem.status !== 'pending') return false;
    if (activeTab === 'upcoming') return rem.status === 'pending';
    if (activeTab === 'overdue') return isOverdueReminder(rem);
    return activeTab === 'all';
  });

  const reminderCounts: Record<ReminderTab, number> = {
    all: effectiveReminders.filter((r) => r.status === 'pending').length,
    upcoming: effectiveReminders.filter((r) => r.status === 'pending').length,
    overdue: effectiveReminders.filter(isOverdueReminder).length,
    history: effectiveReminders.filter((r) => r.status === 'completed' || r.status === 'dismissed').length,
  };

  const ringingItem = !isHostedInConsole
    ? effectiveReminders.find((r) => r.id === ringingReminderId && r.status !== 'completed')
    : undefined;

  // Standalone fallback sound loop
  useEffect(() => {
    if (isHostedInConsole || !ringingItem || alarmMuted) return;
    playAlarmTone(alarmTone);
    const interval = window.setInterval(() => {
      playAlarmTone(alarmTone);
    }, 4500);
    return () => window.clearInterval(interval);
  }, [isHostedInConsole, ringingItem?.id, alarmMuted, alarmTone]);

  const modalInitialTime = useMemo(() => {
    if (!editingReminder) return '20:00';
    const scheduled = getAlertDayAndTime24(editingReminder.alertAtMs);
    return scheduled?.time24 || to24HourTime(editingReminder.dueTime || editingReminder.dueDateTime);
  }, [editingReminder]);

  const modalInitialData = useMemo(
    () =>
      editingReminder
        ? {
            title: editingReminder.title || '',
            room: editingReminder.room || '',
            guestName: editingReminder.guestName || '',
            assignedTo: editingReminder.assignedTo || 'Front Desk Coordinator',
            instructions: editingReminder.text || '',
            day: (
              editingReminder.alarm?.state !== 'unscheduled'
                ? getAlertDayAndTime24(editingReminder.alertAtMs)?.day || 'Today'
                : 'Today'
            ) as 'Today' | 'Tomorrow',
          }
        : {
            title: '',
            room: '',
            guestName: '',
            assignedTo: 'Front Desk Coordinator',
            instructions: '',
            day: 'Today' as const,
          },
    [editingReminder],
  );

  return (
    <div className="space-y-5">
      {/* 1. In-App Ringing Alarm Banner */}
      {ringingItem && (
        <div className="p-4 sm:p-5 rounded-2xl border-2 border-amber-400 bg-gradient-to-r from-amber-500/20 via-amber-600/10 to-amber-500/20 shadow-2xl shadow-amber-500/20 backdrop-blur-xl animate-pulse">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="h-11 w-11 rounded-2xl bg-amber-400 text-ink-950 flex items-center justify-center font-extrabold shadow-lg shrink-0">
                <BellRing className="h-6 w-6 animate-bounce" />
              </div>
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-400 text-ink-950">
                    Lead Service Alarm Ringing
                  </span>
                  <span className="text-xs font-bold text-amber-200">
                    Room {ringingItem.room} · {ringingItem.guestName}
                  </span>
                  {ringingItem.caseRef && (
                    <span className="font-mono text-[10px] text-cyan-300 bg-cyan-500/20 px-1.5 py-0.5 rounded border border-cyan-400/30">
                      {ringingItem.caseRef}
                    </span>
                  )}
                </div>
                <h3 className="text-sm font-bold text-white tracking-tight">
                  {ringingItem.title || 'Guest Operational Service Due'}
                </h3>
                <p className="text-xs text-mist-200 leading-relaxed">
                  {ringingItem.text}
                </p>
                <div className="flex items-center gap-3 text-[11px] text-mist-300 pt-1">
                  <span>Scheduled Time: <strong className="text-white">{ringingItem.dueDateTime}</strong></span>
                  <span>· Assigned to: <strong className="text-cyan-300">{ringingItem.assignedTo || 'Front Desk'}</strong></span>
                </div>
              </div>
            </div>

            {/* Alarm Quick Actions */}
            <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
              <Button
                size="sm"
                variant="accent"
                iconLeft={CheckCircle2}
                onClick={() => handleAcknowledgeAlarm(ringingItem.id)}
              >
                Acknowledge
              </Button>
              <div className="inline-flex rounded-xl border border-white/10 bg-black/40 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => handleSnoozeAlarm(ringingItem.id, 5, ringingItem.alarm?.snoozeCount)}
                  className="px-2 py-1 text-[11px] text-mist-300 hover:text-white rounded-lg hover:bg-white/10 transition"
                >
                  Snooze +5m
                </button>
                <button
                  type="button"
                  onClick={() => handleSnoozeAlarm(ringingItem.id, 10, ringingItem.alarm?.snoozeCount)}
                  className="px-2 py-1 text-[11px] text-mist-300 hover:text-white rounded-lg hover:bg-white/10 transition"
                >
                  +10m
                </button>
                <button
                  type="button"
                  onClick={() => handleSnoozeAlarm(ringingItem.id, 15, ringingItem.alarm?.snoozeCount)}
                  className="px-2 py-1 text-[11px] text-mist-300 hover:text-white rounded-lg hover:bg-white/10 transition"
                >
                  +15m
                </button>
              </div>
              <Button
                size="sm"
                variant="subtle"
                iconLeft={Check}
                onClick={() => handleCompleteAlarm(ringingItem.id)}
              >
                Mark Completed
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Snooze Toast Feedback */}
      {snoozedMessage && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-2 animate-fade-in">
          <CheckCircle2 className="h-4 w-4" />
          <span>{snoozedMessage}</span>
        </div>
      )}

      {/* Reminder Custom Time Toast Feedback */}
      {toastMessage && (
        <div className="p-3 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-200 text-xs font-semibold flex items-center gap-2 animate-fade-in">
          <CheckCircle2 className="h-4 w-4 text-blue-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Controls Row: Sub-Tabs + Action Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap p-1 rounded-xl bg-white/[0.04] border border-white/10 text-xs">
          {(['all', 'upcoming', 'overdue', 'history'] as ReminderTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setActiveTab(t)}
              className={`px-3 py-1.5 rounded-lg font-semibold capitalize transition-all ${activeTab === t
                  ? 'bg-amber-400 text-ink-950 shadow-sm'
                  : 'text-mist-300 hover:text-white'
                }`}
            >
              {t} ({reminderCounts[t]})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <AlarmSoundPicker
            value={alarmTone}
            onChange={handleToneChange}
            muted={alarmMuted}
            onToggleMute={handleToggleMute}
          />

          <Button
            size="sm"
            variant="accent"
            iconLeft={Plus}
            onClick={handleOpenAddModal}
          >
            Add Reminder
          </Button>
        </div>
      </div>

      {/* 2. Reminders List (separate dynamically spaced cards, no panel header wrapper) */}
      {filteredReminders.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-8 text-center text-sm text-mist-400">
          No reminders match this filter view.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredReminders.map((rem) => {
            const isPending = rem.status === 'pending';
            const isRinging = rem.id === ringingReminderId;

            const rawTitle = (rem.title || '').trim();
            const rawText = (rem.text || '').trim();
            const rawNote = (rem.specialInstructions || '').trim();
            const cleanTextWithoutNote = rawNote
              ? rawText.replace(new RegExp(`\\.?\\s*Note:\\s*${rawNote.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), '').trim()
              : rawText;
            const isBoilerplateScheduled =
              rawTitle &&
              cleanTextWithoutNote.toLowerCase().startsWith(`${rawTitle.toLowerCase()} scheduled for`);
            const displayDetails = [
              !isBoilerplateScheduled &&
              cleanTextWithoutNote &&
              cleanTextWithoutNote.toLowerCase() !== rawTitle.toLowerCase()
                ? cleanTextWithoutNote
                : '',
              rawNote && rawNote.toLowerCase() !== cleanTextWithoutNote.toLowerCase() ? rawNote : '',
            ]
              .filter(Boolean)
              .join(' — ');

            return (
              <div
                key={rem.id}
                className={`relative rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition shadow-sm ${
                  isRinging
                    ? 'border-amber-400 bg-amber-400/10 ring-1 ring-amber-400/40'
                    : !isPending
                      ? 'border-white/10 opacity-60 bg-white/[0.01]'
                      : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.05] hover:border-white/20'
                }`}
              >
                  <div className={`min-w-0 space-y-1.5 ${activeTab === 'history' ? 'pr-8' : ''}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-white">
                        {rem.title || rem.guestName}
                      </span>
                      <Badge tone="neutral">Room {rem.room}</Badge>
                      {rem.priority === 'urgent' && <Badge tone="danger">URGENT</Badge>}
                      {rem.priority === 'vip' && <Badge tone="accent">VIP</Badge>}
                      {!isPending && (
                        <Badge tone={rem.status === 'completed' ? 'success' : 'neutral'}>
                          {(rem.status ?? 'completed').toUpperCase()}
                        </Badge>
                      )}
                    </div>

                    {displayDetails && (
                      <p className={`text-xs font-medium leading-relaxed ${isLight ? 'text-slate-700' : 'text-mist-200'}`}>
                        {displayDetails}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-mist-400 pt-0.5">
                      <button
                        type="button"
                        onClick={() => isPending && handleOpenEditModal(rem)}
                        className={`inline-flex items-center gap-1 text-left ${isPending ? 'hover:underline cursor-pointer group' : ''
                          }`}
                        title={isPending ? 'Click to set or edit alarm time' : undefined}
                      >
                        <Clock className={`h-3 w-3 ${isLight ? 'text-amber-600' : 'text-amber-300'}`} />
                        <span>Due: <strong className="text-white">{rem.dueDateTime}</strong></span>
                      </button>
                      <span>·</span>
                      {rem.alarm?.state !== 'unscheduled' && formatTimeFromMs(rem.alertAtMs) ? (
                        <span>
                          Alarm:{' '}
                          <strong className={isLight ? 'text-emerald-700' : 'text-cyan-300'}>
                            {getAlertDayAndTime24(rem.alertAtMs)?.day}, {formatTimeFromMs(rem.alertAtMs)}
                          </strong>
                        </span>
                      ) : (
                        <span className={`font-semibold ${isLight ? 'text-amber-700' : 'text-amber-300'}`}>
                          No alarm set
                        </span>
                      )}
                      <span>·</span>
                      <span>Guest: <strong className="text-white">{rem.guestName}</strong></span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    {/* Individual Reminder Time Customization Button */}
                    {isPending && (
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(rem)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition flex items-center gap-1.5 shadow-sm cursor-pointer ${
                          isLight
                            ? 'border-blue-600/30 bg-blue-600/10 text-blue-700 hover:bg-blue-600/15'
                            : 'border-blue-400/40 bg-blue-500/10 text-[#8ab4f8] hover:bg-blue-500/20'
                        }`}
                        title="Set alarm time and reminder details"
                      >
                        <Clock className="h-3 w-3" />
                        <span>{rem.alertAtMs && rem.alarm?.state !== 'unscheduled' ? 'Edit Alarm' : 'Set Alarm'}</span>
                      </button>
                    )}

                    {isPending ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        iconLeft={CheckCircle2}
                        onClick={() => handleCompleteAlarm(rem.id)}
                      >
                        Mark Completed
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="subtle"
                        onClick={() => updateGuestReminderStatus(rem.id, 'pending')}
                      >
                        Reopen
                      </Button>
                    )}

                  </div>
                  {activeTab === 'history' && (
                    <button
                      type="button"
                      aria-label={`Permanently delete reminder for ${rem.guestName}, room ${rem.room}`}
                      onClick={() => setPendingDeleteReminder(rem)}
                      className="absolute right-3 top-3 grid h-7 w-7 place-items-center rounded-lg text-mist-400 hover:bg-white/5 hover:text-rose-400 transition cursor-pointer"
                      title="Permanently delete reminder"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

      {/* 3. Material 3 Side-by-Side Time Picker & Minimal Details Modal */}
      <MaterialTimePickerModal
        isOpen={Boolean(editingReminder) || isCreatingNew}
        showReminderFields={true}
        initialTime={modalInitialTime}
        initialData={modalInitialData}
        title={
          editingReminder
            ? `Set Time & Details · Room ${editingReminder.room} (${editingReminder.guestName})`
            : 'New Guest Reminder · Timer & Details'
        }
        onClose={() => {
          setEditingReminder(null);
          setIsCreatingNew(false);
        }}
        onConfirm={handleSaveReminder}
      />

      {pendingDeleteReminder && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-reminder-title"
          onClick={() => setPendingDeleteReminder(null)}
        >
          <div
            className={`w-full max-w-sm space-y-4 rounded-2xl border p-5 text-xs shadow-2xl ${
              isLight ? 'border-slate-200 bg-white text-slate-900' : 'border-white/10 bg-[#0b1222] text-white'
            }`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 id="delete-reminder-title" className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                Delete Reminder?
              </h3>
              <p className={`leading-relaxed ${isLight ? 'text-slate-600' : 'text-mist-300'}`}>
                Permanently delete this reminder from history?
              </p>
              <p className={`text-[11px] font-medium ${isLight ? 'text-slate-500' : 'text-mist-400'}`}>
                {pendingDeleteReminder.title || pendingDeleteReminder.guestName} · Room {pendingDeleteReminder.room}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button size="sm" variant="subtle" onClick={() => setPendingDeleteReminder(null)}>
                Cancel
              </Button>
              <button
                type="button"
                onClick={() => {
                  deleteGuestReminder(pendingDeleteReminder.id);
                  setPendingDeleteReminder(null);
                }}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
