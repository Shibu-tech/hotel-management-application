'use client';

import { useEffect, useRef, useState } from 'react';
import { CalendarClock, ChevronLeft, MoonStar, X } from 'lucide-react';
import { useGuestDndSync } from './useGuestDndSync';
import { cn } from '@/lib/utils';

function localMinute(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
    + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

export function GuestDndQuickAction({ room, onNotice }: { room: string; onNotice: (message: string) => void }) {
  const dnd = useGuestDndSync(room);
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const [value, setValue] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [validation, setValidation] = useState<string | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const checkout = dnd.checkoutAt ? Date.parse(dnd.checkoutAt) : NaN;
  const min = (Math.floor(now / 60000) + 1) * 60000;
  const max = (Math.ceil(checkout / 60000) - 1) * 60000;
  const canSchedule = Number.isFinite(max) && max >= min;

  function close() {
    setOpen(false);
    setCustom(false);
    setValidation(null);
  }

  useEffect(() => {
    if (dnd.isDndActive) {
      setOpen(false);
      setCustom(false);
      setValidation(null);
    }
  }, [dnd.isDndActive]);

  useEffect(() => {
    if (!open) return;
    const tick = window.setInterval(() => setNow(Date.now()), 10000);
    const onPointer = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) {
        setOpen(false);
        setCustom(false);
        setValidation(null);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setCustom(false);
        setValidation(null);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function apply(active: boolean, until: string | null = null) {
    const ok = await dnd.setDnd(active, until);
    if (ok) {
      close();
      onNotice(active ? 'Do Not Disturb is on' : 'Do Not Disturb is off');
      trigger.current?.focus();
    } else {
      onNotice('Could not update Do Not Disturb. Please try again.');
    }
  }

  function selectCustom() {
    const current = Date.now();
    setNow(current);
    const first = (Math.floor(current / 60000) + 1) * 60000;
    const last = (Math.ceil(checkout / 60000) - 1) * 60000;
    setValue(Number.isFinite(last) && last >= first
      ? localMinute(new Date(Math.min(last, Math.max(first, current + 3600000))))
      : '');
    setValidation(null);
    setCustom(true);
  }

  function confirmTime(event: React.FormEvent) {
    event.preventDefault();
    const selected = new Date(value);
    const time = selected.getTime();
    if (!Number.isFinite(time) || !Number.isFinite(checkout) || localMinute(selected) !== value || time <= Date.now() || time >= checkout) {
      setValidation('Choose a time after now and before checkout.');
      return;
    }
    void apply(true, selected.toISOString());
  }

  return (
    <div ref={container} className="contents">
      <button ref={trigger} type="button" aria-label={dnd.isDndActive ? 'Turn off Do Not Disturb' : 'Do Not Disturb'}
        aria-pressed={dnd.isDndActive} aria-expanded={open} aria-haspopup={dnd.isDndActive ? undefined : 'dialog'}
        disabled={dnd.isUpdating}
        title={dnd.isDndActive ? 'Turn off Do Not Disturb' : 'Do Not Disturb'}
        onClick={() => {
          if (dnd.isDndActive) void apply(false);
          else if (open) close();
          else { setNow(Date.now()); setOpen(true); }
        }}
        className={cn('guest-chip-btn relative grid h-8 w-8 shrink-0 place-items-center rounded-full transition-colors disabled:opacity-60 sm:h-9 sm:w-9',
          dnd.isDndActive && 'border-rose-400/60 bg-rose-500/20 text-rose-400')}>
        <MoonStar className={cn('h-4 w-4', dnd.isDndActive && 'fill-rose-400/30')} aria-hidden />
        {dnd.isDndActive && <span className="absolute right-0 top-0 h-2 w-2 rounded-full bg-rose-500" />}
      </button>
      {open && <section role="dialog" aria-label="Do Not Disturb"
        className="absolute right-3 top-full z-50 mt-2 w-[min(20rem,calc(100vw-1.5rem))] rounded-2xl border border-[var(--gs-border)] bg-[var(--gs-surface)] p-3 text-[color:var(--gs-text)] shadow-xl sm:right-6">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold">{custom ? 'Custom Turn Off' : 'Do Not Disturb'}</h2>
          <button type="button" aria-label="Close" onClick={close} className="rounded-full p-1.5 hover:bg-black/10">
            <X className="h-4 w-4" />
          </button>
        </div>
        {!dnd.loaded ? <div className="text-xs text-[color:var(--gs-muted)]">
          {dnd.error || 'Loading…'}
          {dnd.error && <button type="button" className="ml-2 underline" onClick={() => void dnd.refresh()}>Retry</button>}
        </div> : custom ? (
          <form onSubmit={confirmTime} className="space-y-3">
            <button type="button" onClick={() => { setCustom(false); setValidation(null); }}
              className="flex items-center gap-1 text-xs text-[color:var(--gs-muted)]"><ChevronLeft className="h-3.5 w-3.5" /> Back</button>
            {!canSchedule ? <div className="space-y-2 text-sm text-[color:var(--gs-muted)]">
              <p>{Number.isFinite(checkout)
                ? 'There is no available time before checkout. Please check your checkout time with Front Desk.'
                : 'Your checkout time is unavailable. Please ask Front Desk to confirm your stay dates.'}</p>
              <button type="button" onClick={() => void dnd.refresh()} className="text-xs font-semibold underline">Refresh checkout time</button>
            </div> : (
              <>
                <label className="block text-xs font-semibold">
                  Date and time (your local time)
                  <input type="datetime-local" required value={value} min={localMinute(new Date(min))}
                    max={localMinute(new Date(max))}
                    onChange={(event) => { setValue(event.target.value); setValidation(null); }}
                    className="mt-1 block w-full min-w-0 rounded-lg border border-[var(--gs-border)] bg-transparent px-2 py-2 text-sm" />
                </label>
                {dnd.checkoutAt && <p className="text-xs text-[color:var(--gs-muted)]">
                  Before checkout {new Date(dnd.checkoutAt).toLocaleString()}
                </p>}
                <button type="submit" disabled={dnd.isUpdating}
                  className="w-full rounded-lg bg-amber-400 px-3 py-2 text-xs font-bold text-ink-950 disabled:opacity-50">
                  {dnd.isUpdating ? 'Setting…' : 'Set turn-off time'}
                </button>
              </>
            )}
          </form>
        ) : <div className="space-y-1">
          <button type="button" disabled={dnd.isUpdating} onClick={() => void apply(true)}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-2.5 text-left text-sm font-semibold hover:bg-black/10 disabled:opacity-50">
            <MoonStar className="h-4 w-4 shrink-0" /> Until I turn off
          </button>
          <button type="button" disabled={dnd.isUpdating} onClick={selectCustom}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-2.5 text-left text-sm font-semibold hover:bg-black/10 disabled:opacity-50">
            <CalendarClock className="h-4 w-4 shrink-0" /> Custom Turn Off
          </button>
        </div>}
        {(validation || (dnd.loaded && dnd.error)) && <p role="alert" className="mt-2 text-xs text-rose-600">{validation || dnd.error}</p>}
      </section>}
    </div>
  );
}
