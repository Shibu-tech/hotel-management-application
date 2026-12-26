'use client';

import { useEffect, useRef, useState } from 'react';
import { useRoomServiceSubmission } from '@/components/shared/RoomServiceRequests';
import { guestRoomServices, type RoomServiceOffer } from '@/lib/roomServiceApi';
import { attachRealtimeListeners } from '@/lib/realtimeSync';
import { ChevronLeft, ChevronRight, ImageOff } from 'lucide-react';
import { money } from '@/lib/utils';
import { ServiceClock } from './ServiceClock';
import { GuestSheet } from './guestUi';
import type { GuestTabProps } from './types';

function hotelMinute(time: number) {
  return new Date(time + 330 * 60000).toISOString().slice(0, 16);
}

function ServicePhotos({ photos, name }: { photos: string[]; name: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  function move(step: number) {
    const viewer = track.current;
    if (viewer) viewer.scrollTo({ left: viewer.clientWidth * (page + step) });
  }

  return <div className="guest-surface relative h-24 min-w-0 overflow-hidden rounded-xl sm:h-28">
    {photos.length ? <div ref={track} aria-label={`${name} photos`} tabIndex={photos.length > 1 ? 0 : undefined}
      className="absolute inset-0 flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain motion-safe:scroll-smooth [scrollbar-width:none]"
      onScroll={event => setPage(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth))}>
      {photos.map((photo, index) => <img key={index} src={photo} alt={`${name} photo ${index + 1}`}
        className="h-full w-full shrink-0 snap-start object-cover" />)}
    </div> : <div className="guest-muted grid h-full place-content-center" role="img" aria-label="No service photo">
      <ImageOff size={22} />
    </div>}
    {photos.length > 1 && <div className="pointer-events-none absolute inset-x-0 bottom-1 flex justify-center gap-1">
      <button type="button" className="guest-chip-btn pointer-events-auto grid size-8 place-items-center rounded-full disabled:opacity-40"
        aria-label="Previous photo" disabled={page <= 0} onClick={() => move(-1)}><ChevronLeft size={16} /></button>
      <button type="button" className="guest-chip-btn pointer-events-auto grid size-8 place-items-center rounded-full disabled:opacity-40"
        aria-label="Next photo" disabled={page >= photos.length - 1} onClick={() => move(1)}><ChevronRight size={16} /></button>
    </div>}
  </div>;
}

export function HousekeepingCatalogueSection({ room, onNavigate }: GuestTabProps) {
  const [offers, setOffers] = useState<RoomServiceOffer[] | null>(null);
  const [error, setError] = useState('');
  const [chosenCategory, setCategory] = useState<string | null>(null);
  const [selection, setSelection] = useState<RoomServiceOffer | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [requestQuantity, setRequestQuantity] = useState(1);
  const [note, setNote] = useState('');
  const [schedule, setSchedule] = useState('');
  const [customTiming, setCustomTiming] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const { send, submitting, error: submissionError } = useRoomServiceSubmission();
  const selected = offers?.find((offer) => offer.item.id === selection?.item.id);
  const priceChanged = selected && (selected.nextPriceMinor !== selection?.nextPriceMinor || (requestQuantity > 1 && !selected.item.settings.quantifiable));
  const groups = new Map(offers?.map(offer => [offer.category.code, offer.category.name]));
  const category = chosenCategory && groups.has(chosenCategory) ? chosenCategory : groups.has('SERVICE') ? 'SERVICE' : offers?.[0]?.category.code;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!selection) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 10000);
    return () => window.clearInterval(timer);
  }, [selection]);
  const checkout = selected?.checkoutAt ? Date.parse(selected.checkoutAt) : 0;
  const earliest = hotelMinute(Math.ceil(now / 60000) * 60000);
  const latest = checkout ? hotelMinute(checkout) : '';
  const timingError = !checkout || checkout <= now ? 'Confirm your checkout time with Front Desk.'
    : schedule && schedule < earliest ? 'Choose a time in the future.'
    : schedule && schedule > latest ? 'Choose a time no later than checkout.' : '';
  const needsTime = customTiming && !schedule;
  const visible = offers?.filter(({ item }) => item.settings.category === category);
  const [revision, refresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let version = 0;
    async function refresh() {
      const current = ++version;
      try {
        const result = await guestRoomServices(controller.signal);
        if (!controller.signal.aborted && current === version) {
          setOffers(result);
          setError('');
        }
      } catch (error) {
        if (!controller.signal.aborted && current === version) setError(error instanceof Error ? error.message : 'Could not load services.');
      }
    }
    void refresh();
    const poll = window.setInterval(() => { if (!document.hidden) void refresh(); }, 15000);
    const detach = attachRealtimeListeners({
      scope: 'guest',
      eventPrefixes: ['CATALOG_ROOM_'],
      onSync: () => {
        void refresh();
      },
    });
    return () => {
      controller.abort();
      window.clearInterval(poll);
      detach();
    };
  }, [room, revision]);

  async function requestService(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNow(Date.now());
    if (!selected || priceChanged || submitting || needsTime || timingError || checkout <= Date.now() ||
        (schedule && Date.parse(schedule + ':00+05:30') < Date.now())) return;
    const result = await send({
      serviceId: selected.item.id,
      expectedPriceMinor: selected.nextPriceMinor,
      quantity: requestQuantity,
      note: note.trim(),
      requestedFor: schedule ? schedule + ':00+05:30' : 'As soon as possible',
    });
    refresh((value) => value + 1);
    if (!result) return;
    setSelection(null);
    setConfirmation(`${result.reference} · ${result.chargeMinor ? money(result.chargeMinor / 100) + ' posted to your folio' : 'Complimentary'}`);
    window.dispatchEvent(new Event('guest-folio-updated'));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Service category">
        {[...groups].map(([value, label]) => (
          <button key={value} type="button" aria-pressed={category === value} onClick={() => setCategory(value)}
            className="guest-chip-btn rounded-full px-3 py-2 text-sm font-semibold">
            {label}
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
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,23rem),1fr))]">
        {visible?.map((offer) => {
          const { item, freeRemaining, nextPriceMinor } = offer;
          const settings = item.settings;
          const quantity = settings.quantifiable ? quantities[item.id] ?? 1 : 1;
          const price = money(settings.priceMinor / 100);
          return <article key={item.id} className="guest-card grid min-w-0 grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-3 rounded-2xl p-2.5 sm:grid-cols-[7rem_minmax(0,1fr)]">
            <ServicePhotos photos={settings.photos} name={settings.name} />
            <div className="min-w-0 space-y-1.5 break-words">
              <div>
                <p className="guest-muted text-[11px] leading-4">{offer.category.name}</p>
                <h3 className="text-sm font-bold leading-5">{settings.name}</h3>
              </div>
              <p className="guest-muted line-clamp-2 whitespace-pre-wrap text-xs leading-4">{settings.description}</p>
              <div>
                <p className="text-xs font-semibold">{nextPriceMinor ? `${price} per request` : 'Complimentary'}</p>
                {freeRemaining > 0 && <p className="guest-muted text-[11px] leading-4">
                  {freeRemaining} of {settings.freeUses} free uses remaining {settings.cycle === 'DAY' ? 'today' : 'this stay'} · Then {price} per request
                </p>}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {settings.quantifiable && <div className="flex items-center gap-1" role="group" aria-label={`Quantity for ${settings.name}`}>
                  <button type="button" className="guest-chip-btn h-9 w-8 rounded-lg disabled:opacity-40" disabled={quantity === 1}
                    aria-label="Decrease quantity" onClick={() => setQuantities(values => ({ ...values, [item.id]: quantity - 1 }))}>−</button>
                  <output className="min-w-4 text-center text-xs tabular-nums" aria-label="Selected quantity">{quantity}</output>
                  <button type="button" className="guest-chip-btn h-9 w-8 rounded-lg disabled:opacity-40" disabled={quantity === 20}
                    aria-label="Increase quantity" onClick={() => setQuantities(values => ({ ...values, [item.id]: quantity + 1 }))}>+</button>
                </div>}
                <button type="button" className="min-h-9 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300"
                  aria-label={`Request ${settings.name}`} disabled={!!error || submitting}
                  onClick={() => { setSelection(offer); setRequestQuantity(quantity); setCustomTiming(false); setSchedule(''); setNote(''); setConfirmation(''); }}>
                  Request service
                </button>
              </div>
            </div>
          </article>;
        })}
      </div>
      {selection && <GuestSheet title={selected?.item.settings.name ?? 'Service unavailable'} onClose={() => { if (!submitting) setSelection(null); }}>
        {selected ? <form onSubmit={requestService} className="space-y-3">
          <p>{selected.nextPriceMinor ? `${money(selected.nextPriceMinor / 100)} will be posted to your folio.` : 'Complimentary for this request.'}</p>
          {selected.item.settings.quantifiable && <p>Quantity: {requestQuantity}</p>}
          <p className="guest-muted whitespace-pre-wrap break-words text-sm">{selected.item.settings.description}</p>
          <label className="block text-sm">Preferred time
            <select className="guest-field mt-1 block w-full p-2" value={customTiming ? 'custom' : 'asap'}
              onChange={event => {
                setCustomTiming(event.target.value === 'custom');
                if (event.target.value === 'asap') setSchedule('');
              }}>
              <option value="asap">ASAP</option>
              <option value="custom">Custom timing</option>
            </select>
          </label>
          {customTiming && <ServiceClock value={schedule} min={earliest} max={latest} checkInDate={selected.checkInDate} onChange={setSchedule} />}
          {needsTime && !timingError && <p className="text-xs">Choose a date and time before confirming.</p>}
          {latest && <p className="text-xs">Checkout {latest.replace('T', ' ')} IST.</p>}
          {timingError && <p role="alert" className="text-sm text-red-500">{timingError}</p>}
          <label className="block text-sm">Special instructions (optional)
            <textarea className="guest-field block w-full p-2" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
          </label>
          {error && <p role="alert">{error}</p>}
          {priceChanged && <p role="alert">The offer has changed. Close this window and review the latest offer.</p>}
          {!priceChanged && submissionError && <p role="alert">{submissionError}</p>}
          <button type="submit" disabled={submitting || needsTime || !!timingError || Boolean(error) || priceChanged} className="rounded-lg bg-amber-400 px-3 py-2 font-semibold text-black disabled:opacity-50">
            {submitting ? 'Sending…' : selected.nextPriceMinor ? `Confirm request · ${money(selected.nextPriceMinor / 100)}` : 'Confirm request'}
          </button>
        </form> : <p>This service is no longer available.</p>}
      </GuestSheet>}
    </div>
  );
}
