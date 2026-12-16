'use client';

import { useEffect, useState } from 'react';
import { useRoomServiceSubmission } from '@/components/shared/RoomServiceRequests';
import { guestRoomServices, type RoomServiceOffer } from '@/lib/roomServiceApi';
import { money } from '@/lib/utils';
import { GuestSheet } from './guestUi';
import type { GuestTabProps } from './types';

export function HousekeepingCatalogueSection({ room, onNavigate }: GuestTabProps) {
  const [offers, setOffers] = useState<RoomServiceOffer[] | null>(null);
  const [error, setError] = useState('');
  const [category, setCategory] = useState<'SERVICE' | 'CLEANING'>('SERVICE');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [schedule, setSchedule] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const { send, submitting, error: submissionError } = useRoomServiceSubmission();
  const selected = offers?.find((offer) => offer.item.id === selectedId);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function refresh() {
      try {
        const result = await guestRoomServices(controller.signal);
        if (!controller.signal.aborted) {
          setOffers(result);
          setError('');
        }
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Could not load services.');
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(refresh, 3000);
      }
    }
    void refresh();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [room]);

  async function requestService(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const result = await send({
      serviceId: selected.item.id,
      expectedPriceMinor: selected.nextPriceMinor,
      note: note.trim(),
      requestedFor: schedule ? new Date(schedule).toLocaleString() : 'As soon as possible',
    });
    if (!result) return;
    setSelectedId(null);
    setConfirmation(`${result.reference} · ${result.chargeMinor ? money(result.chargeMinor / 100) + ' posted to your folio' : 'Complimentary'}`);
    try {
      setOffers(await guestRoomServices());
    } catch {
      // The catalogue refreshes on its next poll.
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" aria-label="Service category">
        {(['SERVICE', 'CLEANING'] as const).map((value) => (
          <button key={value} type="button" aria-pressed={category === value} onClick={() => setCategory(value)}
            className={`rounded-xl border px-4 py-2 text-sm ${category === value ? 'border-amber-400 text-amber-400' : 'border-current/20'}`}>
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
      {offers && !offers.some(({ item }) => item.settings.category === category) && <p>No services are available in this category.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {offers?.filter(({ item }) => item.settings.category === category).map((offer) => {
          const { item, freeRemaining, nextPriceMinor } = offer;
          const settings = item.settings;
          return <article key={item.id} className="guest-card min-w-0 space-y-3 p-4">
            <h3 className="font-semibold">{settings.name}</h3>
            {!!settings.photos.length && <div className="flex snap-x gap-2 overflow-x-auto">
              {settings.photos.map((photo, index) => <img key={index} src={photo} alt={`${settings.name} photo ${index + 1}`}
                className="h-40 w-56 shrink-0 snap-start rounded-lg object-cover" />)}
            </div>}
            <p className="whitespace-pre-wrap break-words text-sm">{settings.description}</p>
            {settings.specs && <p className="whitespace-pre-wrap break-words text-sm opacity-80">{settings.specs}</p>}
            <p className="text-sm font-semibold">{freeRemaining > 0
              ? `${freeRemaining} of ${settings.freeUses} free uses remaining ${settings.cycle === 'DAY' ? 'today' : 'this stay'}`
              : nextPriceMinor ? `${money(nextPriceMinor / 100)} per request` : 'Complimentary'}</p>
            <button type="button" className="rounded-lg bg-amber-400 px-3 py-2 text-sm font-semibold text-black"
              onClick={() => { setSelectedId(item.id); setSchedule(''); setNote(''); }}>
              Request {settings.name}
            </button>
          </article>;
        })}
      </div>
      {selectedId && <GuestSheet title={selected?.item.settings.name ?? 'Service unavailable'} onClose={() => setSelectedId(null)}>
        {selected ? <form onSubmit={requestService} className="space-y-3">
          <p>{selected.nextPriceMinor ? `${money(selected.nextPriceMinor / 100)} will be posted to your folio.` : 'Complimentary for this request.'}</p>
          <label className="block text-sm">Preferred time (optional)
            <input className="guest-field block w-full p-2" type="datetime-local" value={schedule} onChange={(event) => setSchedule(event.target.value)} />
          </label>
          <label className="block text-sm">Special instructions (optional)
            <textarea className="guest-field block w-full p-2" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
          </label>
          {submissionError && <p role="alert">{submissionError}</p>}
          <button type="submit" disabled={submitting || Boolean(error)} className="rounded-lg bg-amber-400 px-3 py-2 font-semibold text-black disabled:opacity-50">
            {submitting ? 'Sending…' : 'Confirm request'}
          </button>
        </form> : <p>This service is no longer available.</p>}
      </GuestSheet>}
    </div>
  );
}
