'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/authContext';
import { manageRoomServices, changeRoomService, type RoomServiceItem, type RoomServiceSettings } from '@/lib/roomServiceApi';
import { money } from '@/lib/utils';

const empty: RoomServiceSettings = {
  category: 'SERVICE', name: '', description: '', specs: '', photos: [],
  mode: 'FREE', freeUses: 1, priceMinor: 0, cycle: 'STAY', active: true,
};
const input = 'block w-full rounded-lg border border-current/25 bg-transparent p-2';
const button = 'rounded-lg border border-current/25 px-3 py-2 disabled:opacity-50';

export function RoomServiceCatalogTab() {
  const { user } = useAuth();
  const slug = user?.hotelSlug;
  const [items, setItems] = useState<RoomServiceItem[]>([]);
  const [editing, setEditing] = useState<RoomServiceItem | null>(null);
  const [removing, setRemoving] = useState<RoomServiceItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!slug) return;
    const controller = new AbortController();
    manageRoomServices(slug, controller.signal).then(setItems).catch((error) => {
      if (!controller.signal.aborted) setError(error.message);
    });
    return () => controller.abort();
  }, [slug]);

  function update(patch: Partial<RoomServiceSettings>) {
    setEditing((item) => item && ({ ...item, settings: { ...item.settings, ...patch } }));
  }

  async function upload(files: File[]) {
    if (!editing) return;
    setError('');
    if (editing.settings.photos.length + files.length > 4 ||
        files.some((file) => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 350000)) {
      setError('Upload up to four JPEG, PNG or WebP photos, at most 350 KB each.');
      return;
    }
    setUploading(true);
    try {
      const photos = await Promise.all(files.map((file) => new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Could not read the photo.'));
        reader.readAsDataURL(file);
      })));
      setEditing((item) => item && ({ ...item, settings: { ...item.settings, photos: [...item.settings.photos, ...photos] } }));
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not upload photos.');
    } finally {
      setUploading(false);
    }
  }

  async function save(item: RoomServiceItem, remove = false) {
    if (!slug) return;
    setBusy(true);
    setError('');
    try {
      await changeRoomService(slug, item, remove);
      setEditing(null);
      setRemoving(null);
      setItems(await manageRoomServices(slug));
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not update room services.');
    } finally {
      setBusy(false);
    }
  }

  const settings = editing?.settings;
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-semibold">Room Services &amp; Room Cleaning Services</h2>
      <button type="button" className={button} disabled={busy} onClick={() => { setError(''); setEditing({ id: '', settings: empty }); }}>Add service</button>
    </div>
    {error && !editing && !removing && <p role="alert">{error}</p>}
    {items.length === 0 && <p>No services configured.</p>}
    {items.map((item) => <article key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-current/20 p-4">
      <div>
        <h3 className="font-semibold">{item.settings.name}</h3>
        <p className="text-sm opacity-80">
          {item.settings.category === 'CLEANING' ? 'Room Cleaning Service' : 'Room Service'} · {item.settings.active ? 'Active' : 'Inactive'} · {
            item.settings.mode === 'FREE' ? 'Complimentary' :
              item.settings.mode === 'PAID' ? money(item.settings.priceMinor / 100) :
                `${item.settings.freeUses} free per ${item.settings.cycle.toLowerCase()}, then ${money(item.settings.priceMinor / 100)}`}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={busy} onClick={() => { setError(''); setEditing(item); }}>Edit {item.settings.name}</button>
        <button type="button" className={button} disabled={busy} onClick={() => void save({ ...item, settings: { ...item.settings, active: !item.settings.active } })}>
          {item.settings.active ? 'Deactivate' : 'Activate'} {item.settings.name}
        </button>
        <button type="button" className={button} disabled={busy} onClick={() => { setError(''); setRemoving(item); }}>Remove {item.settings.name}</button>
      </div>
    </article>)}
    {editing && settings && (
      <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
        <section role="dialog" aria-modal="true" aria-label={editing.id ? 'Edit service' : 'Add service'}
          className="max-h-[90vh] w-full max-w-2xl overflow-auto rounded-xl border border-slate-600 bg-slate-950 p-5 text-white">
          <h3 className="mb-4 text-lg font-semibold">{editing.id ? 'Edit service' : 'Add service'}</h3>
          <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void save(editing); }}>
            <label className="block">Category<select className={input + ' bg-slate-950'} value={settings.category} onChange={(event) => update({ category: event.target.value as RoomServiceSettings['category'] })}>
              <option value="SERVICE">Room Service</option><option value="CLEANING">Room Cleaning Service</option>
            </select></label>
            <label className="block">Service name<input autoFocus required maxLength={120} className={input} value={settings.name} onChange={(event) => update({ name: event.target.value })} /></label>
            <label className="block">Description<textarea required maxLength={2000} className={input} value={settings.description} onChange={(event) => update({ description: event.target.value })} /></label>
            <label className="block">Service specs<textarea maxLength={1000} className={input} value={settings.specs} onChange={(event) => update({ specs: event.target.value })} /></label>
            <label className="block">Photos (up to four, 350 KB each)
              <input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={uploading || busy} className={input}
                onChange={(event) => { void upload(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
            </label>
            <div className="flex flex-wrap gap-2">{settings.photos.map((photo, index) => <div key={index}>
              <img src={photo} alt={`Service photo ${index + 1}`} className="h-20 w-24 rounded object-cover" />
              <button className="text-xs" type="button" onClick={() => update({ photos: settings.photos.filter((_, i) => i !== index) })}>Remove photo {index + 1}</button>
            </div>)}</div>
            <label className="block">Pricing mode<select className={input + ' bg-slate-950'} value={settings.mode} onChange={(event) => update({ mode: event.target.value as RoomServiceSettings['mode'] })}>
              <option value="FREE">Completely free</option><option value="QUOTA">Free allowance, then paid</option><option value="PAID">Paid from first request</option>
            </select></label>
            {settings.mode !== 'FREE' && <label className="block">Price per request (₹)
              <input type="number" min="0.01" max="1000000" step="0.01" required className={input} value={settings.priceMinor ? settings.priceMinor / 100 : ''}
                onChange={(event) => update({ priceMinor: Math.round(Number(event.target.value) * 100) })} />
            </label>}
            {settings.mode === 'QUOTA' && <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">Free uses<input type="number" min="1" max="1000" required className={input} value={settings.freeUses || ''}
                onChange={(event) => update({ freeUses: Number(event.target.value) })} /></label>
              <label className="block">Reset cycle<select className={input + ' bg-slate-950'} value={settings.cycle} onChange={(event) => update({ cycle: event.target.value as RoomServiceSettings['cycle'] })}>
                <option value="STAY">Per stay</option><option value="DAY">Per day</option>
              </select></label>
            </div>}
            <label className="flex items-center gap-2"><input type="checkbox" checked={settings.active} onChange={(event) => update({ active: event.target.checked })} />Show to guests</label>
            {error && <p role="alert">{error}</p>}
            <div className="flex gap-2">
              <button type="submit" className={button} disabled={busy || uploading}>{busy ? 'Saving…' : 'Save service'}</button>
              <button type="button" className={button} disabled={busy || uploading} onClick={() => setEditing(null)}>Cancel</button>
            </div>
          </form>
        </section>
      </div>
    )}
    {removing && <div role="alertdialog" aria-label="Remove service" className="space-y-2 rounded-xl border border-current/30 p-4">
      <p>Remove {removing.settings.name} from the catalogue?</p>
      {error && <p role="alert">{error}</p>}
      <div className="flex gap-2">
        <button type="button" className={button} disabled={busy} onClick={() => void save(removing, true)}>Confirm removal</button>
        <button type="button" className={button} disabled={busy} onClick={() => setRemoving(null)}>Cancel</button>
      </div>
    </div>}
  </section>;
}
