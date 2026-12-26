'use client';

import { useGmPopup, dismissOutside } from '@/components/executive/GmNavigation';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BellRing, Camera, Pencil, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useAuth } from '@/lib/authContext';
import { attachRealtimeListeners } from '@/lib/realtimeSync';
import { listCategories, saveCategory, removeCategory, type ServiceCategory, manageRoomServices, changeRoomService, type RoomServiceItem, type RoomServiceSettings } from '@/lib/roomServiceApi';
import { readPhoto } from '@/lib/roomServicePhoto';
import { money } from '@/lib/utils';

const empty: RoomServiceSettings = {
  category: 'SERVICE', name: '', description: '', photos: [],
  mode: 'FREE', freeUses: 1, priceMinor: 0, cycle: 'STAY', active: true,
};
const input = 'mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-amber-500 dark:border-white/15 dark:bg-ink-900 dark:text-white';
const button = 'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-500/10 disabled:opacity-50 dark:border-white/15';
const primary = 'inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50';

export function RoomServiceCatalogTab() {
  const { user } = useAuth();
  const slug = user?.hotelSlug;
  const manager = user?.role === 'GENERAL_MANAGER';
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [actionsFor, setActionsFor] = useState('');
  const [draft, setDraft] = useState<ServiceCategory | null>(null);
  const [items, setItems] = useState<RoomServiceItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [editing, setEditing] = useGmPopup<RoomServiceItem | null>('editing', null, busy || uploading);
  const [removing, setRemoving] = useGmPopup<RoomServiceItem | null>('removing', null, busy || uploading);
  const [error, setError] = useState('');

  useEffect(() => {
    setItems(null);
    if (!slug) return;
    const controller = new AbortController();
    let revision = 0;
    const refresh = () => {
      const current = ++revision;
      Promise.all([manageRoomServices(slug, controller.signal), listCategories(slug, controller.signal)]).then(([data, rows]) => {
        if (!controller.signal.aborted && current === revision) { setItems(data); setCategories(rows); }
      }).catch((error) => {
        if (!controller.signal.aborted && current === revision) setError(error.message);
      });
    };
    refresh();
    const detach = attachRealtimeListeners({
      scope: 'hotel', hotelSlug: slug, eventPrefixes: ['CATALOG_ROOM_'], onSync: refresh,
    });
    return () => { controller.abort(); detach(); };
  }, [slug]);

  useEffect(() => {
    if (!editing && !removing) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy && !uploading) {
        if (draft) { setDraft(null); return; }
        if (categoryOpen) { setCategoryOpen(false); setActionsFor(''); return; }
        setEditing(null);
        setRemoving(null);
        setError('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, removing, busy, uploading, draft, categoryOpen, setEditing, setRemoving]);

  function close() {
    if (busy || uploading) return;
    setEditing(null);
    setRemoving(null);
    setError('');
  }

  function update(patch: Partial<RoomServiceSettings>) {
    setEditing((item) => item && ({ ...item, settings: { ...item.settings, ...patch } }));
  }

  async function upload(files: File[]) {
    if (!editing) return;
    setError('');
    if (editing.settings.photos.length + files.length > 4) {
      setError('Choose up to four photos.');
      return;
    }
    setUploading(true);
    try {
      const photos = await Promise.all(files.map(readPhoto));
      update({ photos: [...editing.settings.photos, ...photos] });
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

  async function deleteCategory(category: ServiceCategory) {
    if (!slug || !window.confirm(`Remove ${category.name}?`)) return;
    setBusy(true);
    setError('');
    try {
      await removeCategory(slug, category.code);
      setCategories(rows => rows.filter(c => c.code !== category.code));
      if (editing?.settings.category === category.code) update({ category: 'SERVICE' });
      setDraft(null);
      setActionsFor('');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not remove category.');
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft() {
    if (!slug || !draft) return;
    setBusy(true);
    setError('');
    try {
      const saved = await saveCategory(slug, draft);
      setCategories(rows => [...rows.filter(c => c.code !== saved.code), saved]);
      if (!draft.code) update({ category: saved.code });
      setDraft(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save category.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { if (!editing) { setDraft(null); setCategoryOpen(false); setActionsFor(''); } }, [editing]);
  const settings = editing?.settings;
  const current = categories.find(c => c.code === settings?.category);
  const title = removing ? 'Remove service' : editing?.id ? 'Edit service' : 'Add service';
  return <section className="space-y-5 text-slate-900 dark:text-white">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-bold">Room Services &amp; Cleaning</h2>
      <button type="button" className={primary} disabled={busy || !items}
        onClick={() => { setError(''); setEditing({ id: '', settings: empty }); }}>
        <Plus size={17} /> Add service
      </button>
    </div>
    {error && !editing && !removing && <p role="alert">{error}</p>}
    {!items && !error && <p role="status">Loading services…</p>}
    {items?.length === 0 && <div className="rounded-2xl border border-dashed border-slate-400/50 p-10 text-center">
      <BellRing className="mx-auto mb-3 text-amber-500" size={32} />
      <h3 className="font-semibold">Your catalogue is empty</h3>
      <p className="mt-1 text-sm opacity-75">Add your first amenity or cleaning service to show it on the Guest Portal.</p>
    </div>}
    <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
      {items?.map((item) => {
        const { name, active, category, mode, freeUses, cycle, priceMinor, photos, description } = item.settings;
        const group = categories.find(c => c.code === category);
        const cleaning = group?.kind === 'CLEANING';
        const Icon = cleaning ? Sparkles : BellRing;
        return <article key={item.id} className="flex min-w-0 flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-ink-900">
          <div className="flex gap-3">
            {photos.length ? <img src={photos[0]} alt="" className="h-20 w-20 shrink-0 rounded-xl object-cover" /> :
              <div className="grid h-20 w-20 shrink-0 place-items-center rounded-xl bg-amber-400/10 text-amber-600 dark:text-amber-300"><Icon /></div>}
            <div className="min-w-0">
              <p className="text-xs font-medium opacity-70">{group?.name}</p>
              <h3 className="mt-1 break-words font-bold">{name}</h3>
              <p className="mt-1 line-clamp-2 break-words text-sm opacity-75">{description}</p>
            </div>
          </div>
          <p className="mt-auto text-sm font-semibold">{mode === 'FREE' ? 'Complimentary' :
            mode === 'PAID' ? money(priceMinor / 100) + ' per request' :
              `${freeUses} free per ${cycle.toLowerCase()}, then ${money(priceMinor / 100)} per request`}</p>
          {manager && <div className="flex flex-wrap items-center gap-2 border-t border-slate-400/20 pt-3">
            <button type="button" role="switch" aria-checked={active} aria-label={`Show ${name} to guests`}
              className="mr-auto flex items-center gap-2 py-2 text-sm font-medium" disabled={busy}
              onClick={() => void save({ ...item, settings: { ...item.settings, active: !active } })}>
              <span className={`w-9 rounded-full p-0.5 ${active ? 'bg-emerald-600' : 'bg-slate-500'}`}>
                <span className={`block h-4 w-4 rounded-full bg-white transition-transform ${active ? 'translate-x-4' : ''}`} />
              </span>{active ? 'Active' : 'Inactive'}
            </button>
            <button className={button} disabled={busy} aria-label={`Edit ${name}`} onClick={() => { setError(''); setEditing(item); }}><Pencil size={14} />Edit</button>
            <button className={button} disabled={busy} aria-label={`Remove ${name}`} onClick={() => { setError(''); setRemoving(item); }}><Trash2 size={16} className="text-rose-500" /></button>
          </div>}
        </article>;
      })}
    </div>
    {(editing || removing) && typeof document !== 'undefined' && createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={dismissOutside(close)}
        className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
      >
        <div className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white text-slate-900 shadow-2xl dark:bg-ink-950 dark:text-white">
          <div className="flex items-center justify-between border-b border-slate-400/20 px-5 py-4">
            <h3 className="text-lg font-bold">{title}</h3>
            <button type="button" aria-label="Close" disabled={busy || uploading} onClick={close}><X size={20} /></button>
          </div>
          <form className="text-sm font-medium" onSubmit={(event) => {
            event.preventDefault();
            if (busy || uploading) return;
            if (removing) void save(removing, true);
            if (draft) return;
            if (editing && settings) {
              const price = new FormData(event.currentTarget).get('price');
              void save({ ...editing, settings: { ...settings, priceMinor: Math.round(Number(price) * 100) } });
            }
          }}>
            {removing && <p className="break-words p-5">Remove {removing.settings.name} from the catalogue?</p>}
            {settings && <fieldset disabled={busy} className="grid min-w-0 gap-4 p-5">
                <div>
                  <div className="flex items-end gap-2">
                    <div className="min-w-0 flex-1">
                      <div id="service-category-label">Category</div>
                      <button type="button" aria-labelledby="service-category-label service-category-value"
                        aria-expanded={categoryOpen} aria-controls="service-category-options"
                        className={input + ' flex justify-between gap-2 text-left'}
                        onClick={() => { setCategoryOpen(!categoryOpen); setActionsFor(''); }}>
                        <span id="service-category-value">{current?.name ?? 'Choose category'}</span>
                        <span aria-hidden>▾</span>
                      </button>
                    </div>
                    {manager && <button type="button" className={button + ' min-h-10'} aria-label="Add category" title="Add category"
                      onClick={() => { setActionsFor(''); setCategoryOpen(true); setDraft({ code: '', name: '', kind: current?.kind ?? 'SERVICE' }); }}>
                      <Plus size={18} />
                    </button>}
                  </div>
                  <ul id="service-category-options" hidden={!categoryOpen}
                    className="mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-400/30 p-1">
                    {categories.map(c => <li key={c.code} className="group rounded-lg hover:bg-slate-500/10 focus-within:bg-slate-500/10">
                      <div className="flex items-center">
                        <button type="button" className="min-w-0 flex-1 break-words px-3 py-2 text-left"
                          aria-pressed={settings.category === c.code}
                          onClick={() => { update({ category: c.code }); setCategoryOpen(false); setActionsFor(''); }}>
                          {c.name}{settings.category === c.code && <span aria-hidden> ✓</span>}
                        </button>
                        {manager && <button type="button" aria-label={`Actions for ${c.name}`} aria-expanded={actionsFor === c.code}
                          className="min-h-10 min-w-10 rounded-full text-xl [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 aria-expanded:opacity-100"
                          onClick={() => setActionsFor(actionsFor === c.code ? '' : c.code)}>⋮</button>}
                      </div>
                      {actionsFor === c.code && <div className="mb-1 ml-2 flex gap-2">
                        <button type="button" className={button} onClick={() => setDraft(c)}>Edit</button>
                        {!['SERVICE', 'CLEANING'].includes(c.code) &&
                          <button type="button" className={button} onClick={() => void deleteCategory(c)}>Remove</button>}
                      </div>}
                    </li>)}
                  </ul>
                </div>
                {draft && <div className="grid gap-3 rounded-xl border border-slate-400/40 p-3">
                  <label>Category name<input autoFocus maxLength={80} className={input} value={draft.name}
                    onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
                  {!draft.code && <label>Route to<select className={input} value={draft.kind}
                    onChange={event => setDraft({ ...draft, kind: event.target.value as ServiceCategory['kind'] })}>
                    <option value="SERVICE">Room Service</option><option value="CLEANING">Housekeeping (cleaning)</option>
                  </select></label>}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={primary} disabled={!draft.name.trim()} onClick={saveDraft}>Save category</button>
                    <button type="button" className={button} onClick={() => { setDraft(null); setError(''); }}>Cancel category</button>
                  </div>
                </div>}
                <label className="block">Service name<input autoFocus required maxLength={120} className={input} value={settings.name} onChange={(event) => update({ name: event.target.value })} /></label>
                <label className="block">Description<textarea required maxLength={2000} className={input} value={settings.description} onChange={(event) => update({ description: event.target.value })} /></label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={settings.quantifiable ?? false}
                    onChange={event => update({ quantifiable: event.target.checked })} /> Allow guests to select quantity
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  {settings.photos.map((photo, index) => <div key={index} className="relative">
                    <img src={photo} alt={`Service photo ${index + 1}`} className="h-20 w-20 rounded-xl object-cover" />
                    <button className="absolute right-1 top-1 rounded-full bg-black/75 p-1 text-white" type="button"
                      disabled={uploading} aria-label={`Remove photo ${index + 1}`}
                      onClick={() => update({ photos: settings.photos.filter((_, i) => i !== index) })}><X size={14} /></button>
                  </div>)}
                  {settings.photos.length < 4 && <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-400 p-3 focus-within:ring-2 focus-within:ring-amber-500">
                    <Camera size={18} />{uploading ? 'Preparing photos…' : 'Add photos'}
                    <input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={uploading} className="sr-only"
                      onChange={(event) => { void upload(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
                  </label>}
                  <span className="text-xs opacity-70">{settings.photos.length}/4 · JPEG, PNG or WebP · 10 MB each</span>
                </div>
                <label className="block">Pricing mode<select className={input} value={settings.mode} onChange={(event) => update({ mode: event.target.value as RoomServiceSettings['mode'], freeUses: settings.freeUses || 1 })}>
                  <option value="FREE">Completely free</option><option value="QUOTA">Free allowance, then paid</option><option value="PAID">Paid from first request</option>
                </select></label>
                {settings.mode !== 'FREE' && <label className="block">Price per request (₹)
                  <input type="number" min="0.01" max="1000000" step="0.01" required name="price" className={input} defaultValue={settings.priceMinor ? settings.priceMinor / 100 : ''} />
                </label>}
                {settings.mode === 'QUOTA' && <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">Free uses<input type="number" min="1" max="1000" required className={input} value={settings.freeUses || ''}
                    onChange={(event) => update({ freeUses: Number(event.target.value) })} /></label>
                  <label className="block">Reset cycle<select className={input} value={settings.cycle} onChange={(event) => update({ cycle: event.target.value as RoomServiceSettings['cycle'] })}>
                    <option value="STAY">Per stay</option><option value="DAY">Per day</option>
                  </select></label>
                </div>}
            </fieldset>}
            {error && <p role="alert" className="px-5 pb-3 text-rose-600 dark:text-rose-300">{error}</p>}
            <div className="sticky bottom-0 flex justify-end gap-3 border-t border-slate-400/20 bg-white px-5 py-3 dark:bg-ink-950">
              <button type="button" className={button} disabled={busy || uploading} onClick={close}>Cancel</button>
              <button type="submit" className={removing ? button + ' text-rose-500' : primary} disabled={busy || uploading || !!draft}>
                {busy ? 'Saving…' : removing ? 'Confirm removal' : 'Save service'}
              </button>
            </div>
          </form>
        </div>
      </div>,
      document.body,
    )}
  </section>;
}
