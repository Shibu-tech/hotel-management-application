'use client';

import { useEffect, useState } from 'react';
import {
  MoonStar,
  CheckCircle2,
  ShieldCheck,
  History,
  Check,
  Sliders,
  VolumeX,
} from 'lucide-react';
import { useGuestDndSync } from '@/components/guest/useGuestDndSync';
import { useDemo } from '@/lib/store';
import { cn } from '@/lib/utils';
import { GuestEmptyState, GuestPill, GuestSectionHeader } from '@/components/guest/guestUi';
import type { GuestTabProps } from '@/components/guest/types';

const DND_DURATIONS = [
  { id: 'indefinite', label: 'Until I Turn It Off', hint: 'Remains active until manual deactivation' },
  { id: '2h', label: 'For 2 Hours', hint: 'Power nap / quick rest window' },
  { id: '4h', label: 'For 4 Hours', hint: 'Uninterrupted work or afternoon rest' },
  { id: 'tomorrow_morning', label: 'Until 11:00 AM Tomorrow', hint: 'Overnight rest without morning housekeeping' },
  { id: 'checkout', label: 'Until Scheduled Check-Out', hint: 'Privacy until departure day' },
];

export function DndSubtab({ room }: GuestTabProps) {
  const { state } = useDemo();
  const {
    isDndActive,
    dbLoaded,
    duration: syncedDuration,
    instructions: syncedInstructions,
    history: dbHistory,
    isUpdating,
    error: syncError,
    setDnd,
  } = useGuestDndSync(room, DND_DURATIONS[0].label);

  const [selectedDuration, setSelectedDuration] = useState<string>(syncedDuration || DND_DURATIONS[0].label);
  const [instructions, setInstructions] = useState<string>(syncedInstructions);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackOk, setFeedbackOk] = useState<string | null>(null);

  useEffect(() => {
    if (syncedDuration) setSelectedDuration(syncedDuration);
  }, [syncedDuration]);

  useEffect(() => {
    setInstructions(syncedInstructions);
  }, [syncedInstructions]);

  useEffect(() => {
    setFeedbackError(syncError);
  }, [syncError]);

  const displayHistory = dbLoaded
    ? dbHistory.map((h) => ({
        id: String(h.id),
        action: h.action,
        duration: h.duration || '',
        instructions: h.instructions || '',
        updatedBy: h.updatedBy,
        timestamp: h.createdAt
          ? new Date(h.createdAt).toLocaleString([], {
              month: 'short',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            })
          : 'Just now',
      }))
    : (state.dndHistory ?? []).filter((h) => h.room === room);

  async function persistDnd(enable: boolean, durationVal: string, notesVal: string) {
    setFeedbackError(null);
    setFeedbackOk(null);
    const ok = await setDnd(enable, durationVal, notesVal);
    if (ok) {
      setFeedbackOk(enable ? 'Do Not Disturb activated.' : 'Do Not Disturb turned off.');
      setTimeout(() => setFeedbackOk(null), 3000);
    }
  }

  function handleToggleDnd(enable: boolean) {
    void persistDnd(
      enable,
      enable ? selectedDuration : 'Manual release',
      instructions.trim(),
    );
  }

  function handleSaveInstructions() {
    void persistDnd(isDndActive, selectedDuration, instructions.trim());
  }

  return (
    <div className="space-y-5 sm:space-y-6 pb-12 max-w-2xl mx-auto w-full">
      {feedbackError && (
        <div role="alert" className="guest-card p-3 border-rose-500/40 bg-rose-500/10 text-xs text-rose-200">
          {feedbackError}
        </div>
      )}
      {feedbackOk && (
        <div className="guest-card p-3 border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{feedbackOk}</span>
        </div>
      )}

      {/* Hero DND Status Card */}
      <div
        className={cn(
          'guest-card p-4 sm:p-5 relative overflow-hidden transition-all duration-300',
          isDndActive
            ? 'border-rose-500/40 bg-gradient-to-br from-rose-950/40 via-ink-900 to-ink-950 shadow-rose-950/30 shadow-xl'
            : 'border-white/10 bg-gradient-to-br from-white/[0.04] to-white/[0.01]',
        )}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span
              className={cn(
                'grid h-11 w-11 shrink-0 place-items-center rounded-2xl transition-transform duration-300',
                isDndActive
                  ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30 scale-105'
                  : 'bg-white/5 text-mist-400 border border-white/10',
              )}
            >
              {isDndActive ? <MoonStar className="h-5 w-5 animate-pulse" /> : <VolumeX className="h-5 w-5" />}
            </span>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-mist-400">
                  Room {room}
                </span>
                <GuestPill tone={isDndActive ? 'danger' : 'neutral'}>
                  {isDndActive ? 'DND ACTIVE' : 'STANDARD SERVICE'}
                </GuestPill>
              </div>
              <h2 className="text-base font-bold text-white mt-1">
                {isDndActive ? 'Do Not Disturb is Active' : 'Do Not Disturb is Off'}
              </h2>
              <p className="text-xs text-mist-300 mt-0.5">
                {isDndActive
                  ? 'Housekeeping cleaning and room visits are paused.'
                  : 'Housekeeping and Front Desk service operate normally.'}
              </p>
            </div>
          </div>

          {/* Master Toggle Button */}
          <button
            type="button"
            disabled={isUpdating}
            onClick={() => handleToggleDnd(!isDndActive)}
            className={cn(
              'shrink-0 px-5 py-2.5 rounded-2xl font-bold text-xs transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50',
              isDndActive
                ? 'bg-rose-500 text-white hover:bg-rose-600 ring-2 ring-rose-400/50'
                : 'bg-amber-400 text-ink-950 hover:bg-amber-300',
            )}
          >
            <MoonStar className="h-4 w-4" />
            <span>{isUpdating ? 'Saving...' : isDndActive ? 'Deactivate DND' : 'Activate DND'}</span>
          </button>
        </div>

        {/* Live sync badge */}
        <div className="mt-4 pt-3 border-t border-white/[0.08] flex items-center justify-between text-[11px] text-mist-400 gap-2 flex-wrap">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span>Synced live with Front Desk</span>
          </span>
          <span className="font-mono text-mist-300">
            {isDndActive ? `Duration: ${selectedDuration}` : 'Normal stay mode'}
          </span>
        </div>
      </div>

      {/* DND Duration Selector */}
      <div className="space-y-2.5">
        <GuestSectionHeader title="Preferred Duration" hint="Choose how long DND stays active" />
        <div className="space-y-2">
          {DND_DURATIONS.map((dur) => {
            const isSelected = selectedDuration === dur.label;
            return (
              <button
                key={dur.id}
                type="button"
                disabled={isUpdating}
                onClick={() => {
                  setSelectedDuration(dur.label);
                  if (isDndActive) {
                    void persistDnd(true, dur.label, instructions.trim());
                  }
                }}
                className={cn(
                  'guest-card p-3 w-full flex items-center justify-between text-left transition cursor-pointer',
                  isSelected && 'ring-2 ring-amber-400 border-amber-400/40 bg-amber-400/10',
                )}
              >
                <div>
                  <p className="text-xs font-bold text-white flex items-center gap-2">
                    <span>{dur.label}</span>
                  </p>
                  <p className="text-[11px] text-mist-400 mt-0.5">{dur.hint}</p>
                </div>
                {isSelected && (
                  <span className="grid h-5 w-5 place-items-center rounded-full bg-amber-400 text-ink-950 shrink-0">
                    <Check className="h-3 w-3 stroke-[3]" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Special Instructions Field */}
      <div className="guest-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center rounded-lg bg-amber-400/15 text-amber-300">
              <Sliders className="h-3 w-3" />
            </span>
            <span className="text-xs font-bold text-white">Service Instructions</span>
          </div>
          <button
            type="button"
            disabled={isUpdating}
            onClick={handleSaveInstructions}
            className="px-3 py-1 rounded-lg bg-white/5 border border-white/10 text-xs text-amber-300 font-semibold hover:bg-white/10 cursor-pointer disabled:opacity-50"
          >
            Save Notes
          </button>
        </div>

        <textarea
          rows={2}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          placeholder="Optional privacy notes for Front Desk & Housekeeping..."
          className="guest-field w-full px-3 py-2 text-xs text-white"
        />
      </div>

      {/* DND Status Changes Record / History */}
      <div className="space-y-2.5">
        <GuestSectionHeader title="DND History" hint="Recorded changes for your current stay" />

        {displayHistory.length === 0 ? (
          <GuestEmptyState icon={History} title="No status changes yet" hint="DND updates appear here when changed." />
        ) : (
          <div className="guest-card divide-y border-white/[0.08] overflow-hidden">
            {displayHistory.map((entry) => {
              const isAct = entry.action === 'activated';
              return (
                <div key={entry.id} className="p-3.5 flex items-start justify-between gap-3 text-xs">
                  <div className="flex items-start gap-2.5">
                    <span
                      className={cn(
                        'grid h-6 w-6 place-items-center rounded-lg shrink-0 mt-0.5',
                        isAct ? 'bg-rose-500/20 text-rose-400' : 'bg-emerald-500/20 text-emerald-400',
                      )}
                    >
                      {isAct ? <MoonStar className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                    </span>
                    <div>
                      <p className="font-bold text-white capitalize">
                        DND {entry.action} {entry.duration && `· ${entry.duration}`}
                      </p>
                      {entry.instructions && (
                        <p className="text-mist-300 text-[11px] mt-0.5 italic">&ldquo;{entry.instructions}&rdquo;</p>
                      )}
                      <p className="text-mist-400 text-[10px] mt-1">{entry.updatedBy}</p>
                    </div>
                  </div>

                  <span className="font-mono text-[10px] text-amber-300 shrink-0">{entry.timestamp}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
