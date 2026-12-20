'use client';

import { useEffect, useState } from 'react';
import { useRoomServiceSubmission } from '@/components/shared/RoomServiceRequests';
import { guestRoomServices, type RoomServiceOffer } from '@/lib/roomServiceApi';
import { attachRealtimeListeners } from '@/lib/realtimeSync';
import { money } from '@/lib/utils';
import { GuestSheet } from './guestUi';
import type { GuestTabProps } from './types';

export function HousekeepingCatalogueSection({ room, onNavigate }: GuestTabProps) {
  const [offers, setOffers] = useState<RoomServiceOffer[] | null>(null);
  const [error, setError] = useState('');
  const [chosenCategory, setCategory] = useState<'SERVICE' | 'CLEANING' | null>(null);
  const [selection, setSelection] = useState<RoomServiceOffer | null>(null);
  const [note, setNote] = useState('');
  const [schedule, setSchedule] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const { send, submitting, error: submissionError } = useRoomServiceSubmission();
  const selected = offers?.find((offer) => offer.item.id === selection?.item.id);
  const priceChanged = selected && selected.nextPriceMinor !== selection?.nextPriceMinor;
  const category = chosenCategory ?? (offers?.some(({ item }) => item.settings.category === 'SERVICE') ? 'SERVICE' : 'CLEANING');
  const visible = offers?.filter(({ item }) => item.settings.category === category);
  const [revision, refresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const result = await guestRoomServices(controller.signal);
        if (!controller.signal.aborted) {
          setOffers(result);
          setError('');
        }
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Could not load services.');
      }
    }
    void refresh();
    const detach = attachRealtimeListeners({
      scope: 'guest',
      eventPrefixes: ['CATALOG_ROOM_'],
      onSync: () => {
        void refresh();
      },
    });
    return () => {
      controller.abort();
      detach();
    };
  }, [room, revision]);

  async function requestService(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || priceChanged || submitting) return;
    const result = await send({
      serviceId: selected.item.id,
      expectedPriceMinor: selected.nextPriceMinor,
      note: note.trim(),
      requestedFor: schedule ? new Date(schedule).toLocaleString() : 'As soon as possible',
    });
    refresh((value) => value + 1);
    if (!result) return;
    setSelection(null);
    setConfirmation(`${result.reference} · ${result.chargeMinor ? money(result.chargeMinor / 100) + ' posted to your folio' : 'Complimentary'}`);
    window.dispatchEvent(new Event('guest-folio-updated'));
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:flex" role="group" aria-label="Service category">
        {(['SERVICE', 'CLEANING'] as const).map((value) => (
          <button key={value} type="button" aria-pressed={category === value} onClick={() => setCategory(value)}
            className="guest-chip-btn rounded-xl px-3 py-3 text-sm font-semibold">
            {value === 'SERVICE' ? 'Room Services' : 'Room Cleaning Services'}
          </button>
        ))}
      </div>
      {confirmation && <div className="guest-card flex flex-wrap items-center justify-between gap-3 p-4">
        <p role="status">Request confirmed · {confirmation}</p>
        <button type="button" onClick={() => onNavigate('activity')}>Track progress</button>
      </div>}
      {error && <p role="alert">{error}</p>}
      {!offers && !error && <p>Loading room services…</p>}
      {visible?.length === 0 && <p className="guest-card p-6 text-center text-sm">No services are available in this category.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {visible?.map((offer) => {
          const { item, freeRemaining, nextPriceMinor } = offer;
          const settings = item.settings;
          const price = money(settings.priceMinor / 100);
          return <article key={item.id} className="guest-card flex min-w-0 flex-col overflow-hidden">
            {settings.photos.length > 0 && <div className="flex snap-x snap-mandatory gap-1 overflow-x-auto" tabIndex={0} aria-label={`${settings.name} photos`}>
              {settings.photos.map((photo, index) => <img key={index} src={photo} alt={`${settings.name} photo ${index + 1}`}
                className={`h-44 shrink-0 snap-start object-cover ${settings.photos.length > 1 ? 'w-4/5' : 'w-full'}`} />)}
            </div>}
            <div className="flex flex-1 flex-col gap-3 break-words p-5">
              <h3 className="text-lg font-bold">{settings.name}</h3>
              <p className="whitespace-pre-wrap text-sm">{settings.description}</p>
              {settings.specs && <p className="guest-muted whitespace-pre-wrap text-sm">{settings.specs}</p>}
              <div className="guest-border mt-auto border-t pt-3">
                <p className="font-semibold">{nextPriceMinor ? `${price} per request` : 'Complimentary'}</p>
                {freeRemaining > 0 && <p className="guest-muted mt-1 text-sm">
                  {freeRemaining} of {settings.freeUses} free uses remaining {settings.cycle === 'DAY' ? 'today' : 'this stay'} · Then {price} per request
                </p>}
              </div>
              <button type="button" className="rounded-xl bg-amber-400 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-amber-300"
                aria-label={`Request ${settings.name}`} disabled={!!error || submitting}
                onClick={() => { setSelection(offer); setSchedule(''); setNote(''); setConfirmation(''); }}>
                Request service
              </button>
            </div>
          </article>;
        })}
      </div>
      {selection && <GuestSheet title={selected?.item.settings.name ?? 'Service unavailable'} onClose={() => { if (!submitting) setSelection(null); }}>
        {selected ? <form onSubmit={requestService} className="space-y-3">
          <p>{selected.nextPriceMinor ? `${money(selected.nextPriceMinor / 100)} will be posted to your folio.` : 'Complimentary for this request.'}</p>
          <label className="block text-sm">Preferred time (optional)
            <input className="guest-field block w-full p-2" type="datetime-local" value={schedule} onChange={(event) => setSchedule(event.target.value)} />
          </label>
          <label className="block text-sm">Special instructions (optional)
            <textarea className="guest-field block w-full p-2" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
          </label>
          {error && <p role="alert">{error}</p>}
          {priceChanged && <p role="alert">The price has changed. Close this window and review the latest offer.</p>}
          {!priceChanged && submissionError && <p role="alert">{submissionError}</p>}
          <button type="submit" disabled={submitting || Boolean(error) || priceChanged} className="rounded-lg bg-amber-400 px-3 py-2 font-semibold text-black disabled:opacity-50">
            {submitting ? 'Sending…' : selected.nextPriceMinor ? `Confirm request · ${money(selected.nextPriceMinor / 100)}` : 'Confirm request'}
          </button>
        </form> : <p>This service is no longer available.</p>}
      </GuestSheet>}
    </div>
  );
}
