'use client';

import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import {
  User,
  Receipt,
  ChevronDown,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { useDemo } from '@/lib/store';
import {
  fetchGuestSession,
  fetchMyGuestServiceCharges,
  type GuestServiceChargeDto,
  type GuestSessionInfo,
} from '@/lib/guestAuthApi';
import { fetchMyActiveGuestOrders, type BackendGuestOrderDto } from '@/lib/guestOrdersApi';
import { guestRoomServiceFolio, type RoomServiceCharge } from '@/lib/roomServiceApi';
import { useGuestPortalServices } from '@/lib/useServiceVisibility';
import { attachRealtimeListeners } from '@/lib/realtimeSync';
import { money } from '@/lib/utils';
import type { GuestTabProps } from '@/components/guest/types';
import type { FolioLine } from '@/types/demo';

export function GuestProfileSubtab({ room, guestName, guestEmail, guestPhone, onLogout }: GuestTabProps) {
  const [folioOpen, setFolioOpen] = useState(false);
  const [folioClosing, setFolioClosing] = useState(false);
  const folioTrigger = useRef<HTMLButtonElement>(null);
  const closeFolioButton = useRef<HTMLButtonElement>(null);
  const folioDialog = useRef<HTMLElement>(null);
  const closeTimer = useRef<number | null>(null);

  const closeFolio = useCallback(() => {
    if (closeTimer.current !== null) return;
    setFolioClosing(true);
    closeTimer.current = window.setTimeout(() => {
      setFolioOpen(false);
      setFolioClosing(false);
      closeTimer.current = null;
    }, 180);
  }, []);

  useEffect(() => () => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
  }, []);

  useEffect(() => {
    if (!folioOpen) return;
    closeFolioButton.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeFolio();
      if (event.key === 'Tab') {
        const controls = folioDialog.current?.querySelectorAll<HTMLElement>('button, [tabindex="0"]');
        if (!controls?.length) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      folioTrigger.current?.focus();
    };
  }, [folioOpen, closeFolio]);
  const { state, setTheme } = useDemo();
  const isLight = state.theme === 'light';
  const { isServiceEnabled } = useGuestPortalServices();
  const diningEnabled = isServiceEnabled('DINING');

  const [liveSession, setLiveSession] = useState<GuestSessionInfo | null>(null);
  const [dbOrders, setDbOrders] = useState<BackendGuestOrderDto[]>([]);
  const [dbServiceCharges, setDbServiceCharges] = useState<GuestServiceChargeDto[]>([]);
  const [dbCatalogCharges, setDbCatalogCharges] = useState<RoomServiceCharge[]>([]);
  const [dbLoaded, setDbLoaded] = useState(false);

  const syncProfileAndFolio = useCallback((event?: import('@/lib/frontDeskRequestsApi').RealtimeEvent) => {
    const controller = new AbortController();
    const type = event?.type || '';
    const refreshStay = !event || /^(ROOM_UPDATED|STAY_)/.test(type);
    const refreshOrders = diningEnabled && (!event || /^(ORDER_|STAY_)/.test(type));
    const refreshCharges = !event || /^(ROOM_UPDATED|STAY_|ROOM_SERVICE_)/.test(type);
    Promise.all([
      refreshStay ? fetchGuestSession() : Promise.resolve(null),
      refreshOrders ? fetchMyActiveGuestOrders() : Promise.resolve(null),
      refreshCharges ? fetchMyGuestServiceCharges() : Promise.resolve(null),
      refreshCharges ? guestRoomServiceFolio(controller.signal).catch(() => [] as RoomServiceCharge[]) : Promise.resolve(null),
    ]).then(([sessionRes, orders, serviceCharges, catalogCharges]) => {
      if (controller.signal.aborted) return;
      if (sessionRes?.status === 'active') {
        setLiveSession(sessionRes.session);
      }
      if (orders || !diningEnabled) setDbOrders(orders ?? []);
      if (serviceCharges) setDbServiceCharges(serviceCharges);
      if (catalogCharges) setDbCatalogCharges(catalogCharges);
      setDbLoaded(true);
    });
    return () => {
      controller.abort();
    };
  }, [diningEnabled]);

  useEffect(() => {
    const cancel = syncProfileAndFolio();
    const onRefresh = () => syncProfileAndFolio();
    const detach = attachRealtimeListeners({
      scope: 'guest',
      eventPrefixes: ['ROOM_', 'STAY_', 'ORDER_', 'ROOM_SERVICE_'],
      onSync: (event) => { syncProfileAndFolio(event); },
    });
    window.addEventListener('guest-folio-updated', onRefresh);
    return () => {
      cancel();
      detach();
      window.removeEventListener('guest-folio-updated', onRefresh);
    };
  }, [room, syncProfileAndFolio]);

  const stay = (state.frontDesk?.stays ?? []).find((s) => s.room === room);
  const resolvedEmail = guestEmail ?? stay?.guestEmail ?? liveSession?.guestEmail ?? '';
  const resolvedPhone = guestPhone ?? stay?.guestPhone ?? liveSession?.guestPhone ?? '';
  const displayName = liveSession?.guestName || stay?.guest || guestName;
  const roomTypeDisplay = (liveSession?.roomType ?? stay?.roomType ?? '').trim() || '—';
  const idNumber = liveSession?.idDocNumber || stay?.idDocNumber || 'Not verified';
  const idLabel = liveSession?.idDocType || 'ID Number';

  const storeLines = useMemo(() => state.folios?.[room] ?? [], [state.folios, room]);

  // Compute live folio lines combining room stay tariff, dining orders, and paid services
  const folioLines = useMemo<FolioLine[]>(() => {
    if (!liveSession) {
      return storeLines;
    }

    const parsedLiveBalance = parseFloat(
      String(liveSession.folioBalance || '').replace(/[^0-9.]/g, ''),
    );
    const liveNumericBalance = Number.isFinite(parsedLiveBalance) ? parsedLiveBalance : 0;

    const dbOrderLines: FolioLine[] = dbOrders
      .filter((ord) => ord.addedToFolio !== false && !['Rejected', 'Cancelled'].includes(ord.status))
      .flatMap((ord): FolioLine[] => {
        const total = Number(ord.finalAmount) || 0;
        const tax = Number(ord.taxAmount) || 0;
        const separateTax = tax > 0 && tax <= total ? tax : 0;
        const lines: FolioLine[] = [{
          id: `db-order-${ord.id}`,
          label: `Dining (${ord.orderRef}) · ${ord.itemsSummary}`,
          amount: Math.round((total - separateTax) * 100) / 100,
          date: ord.createdAt,
        }];
        if (separateTax) {
          lines.push({
            id: `db-order-tax-${ord.id}`,
            label: `Dining tax (${ord.orderRef})`,
            amount: separateTax,
            date: ord.createdAt,
          });
        }
        return lines;
      });

    const dbServiceLines: FolioLine[] = dbServiceCharges.map((chg) => ({
      id: `db-svc-${chg.id}`,
      label: chg.reference ? `${chg.label} (${chg.reference})` : chg.label,
      amount: Number(chg.amount) || 0,
      date: chg.createdAt,
    }));

    const dbCatalogLines: FolioLine[] = dbCatalogCharges.map((chg) => ({
      id: `catalog-${chg.id}`,
      label: chg.title,
      amount: chg.amountMinor / 100,
      date: chg.date ? new Date(chg.date).toLocaleString() : 'Today',
    }));

    if (!dbLoaded) {
      return [...dbOrderLines, ...dbServiceLines, ...dbCatalogLines];
    }

    const ordersTotal = Math.round(dbOrderLines.reduce((s, l) => s + l.amount, 0) * 100) / 100;
    const servicesTotal = Math.round(dbServiceLines.reduce((s, l) => s + l.amount, 0) * 100) / 100;
    const catalogTotal = Math.round(dbCatalogLines.reduce((s, l) => s + l.amount, 0) * 100) / 100;
    const stayBaseBalance = Math.max(
      0,
      Math.round((liveNumericBalance - ordersTotal - servicesTotal - catalogTotal) * 100) / 100,
    );

    const stayLines: FolioLine[] = [];
    if (stayBaseBalance > 0) {
      const earlyFee = liveSession.earlyCheckIn ? Number(liveSession.earlyCheckInFee || 0) : 0;
      const appliedEarlyFee = Math.min(Math.max(0, earlyFee), stayBaseBalance);
      const remainingBalance = Math.round((stayBaseBalance - appliedEarlyFee) * 100) / 100;
      const recordedTariff = liveSession.stayTariff != null
        ? Number(liveSession.stayTariff)
        : liveSession.roomPrice && liveSession.nights
          ? Number(liveSession.roomPrice) * Number(liveSession.nights)
          : 0;
      const tariffAmount = Math.min(remainingBalance, Math.max(0, recordedTariff || 0));
      if (tariffAmount > 0) {
        const nightsNote =
          liveSession.nights && liveSession.nights > 1 ? ` · ${liveSession.nights} nights` : '';
        stayLines.push({
          id: `be-folio-${room}`,
          label: `${liveSession.roomType || stay?.roomType || 'Room'} Stay Tariff${nightsNote}`,
          amount: tariffAmount,
          date: liveSession.checkInDate || stay?.arrival || 'Check-In',
        });
      }
      if (appliedEarlyFee > 0) {
        stayLines.push({
          id: `be-early-${room}`,
          label: 'Early Check-In Fee',
          amount: appliedEarlyFee,
          date: liveSession.checkInDate || stay?.arrival || 'Check-In',
        });
      }
      const unitemized = Math.round((remainingBalance - tariffAmount) * 100) / 100;
      if (unitemized > 0) {
        stayLines.push({
          id: `be-other-${room}`,
          label: 'Other folio charges',
          amount: unitemized,
          date: '',
        });
      }
    }

    return [...stayLines, ...dbOrderLines, ...dbServiceLines, ...dbCatalogLines];
  }, [liveSession, dbOrders, dbServiceCharges, dbCatalogCharges, dbLoaded, storeLines, room, stay?.roomType, stay?.arrival]);

  const totalFolioBalance = useMemo(
    () => Math.round(folioLines.reduce((sum, l) => sum + (Number(l.amount) || 0), 0) * 100) / 100,
    [folioLines],
  );

  // Determine Room Price display (backend RoomType nightly price -> fallback to room stay tariff in store)
  const nightlyRoomPrice = useMemo(() => {
    if (liveSession?.roomPrice && liveSession.roomPrice > 0) {
      return Number(liveSession.roomPrice);
    }
    const tariffLine = folioLines.find(
      (l) =>
        l.id.startsWith('be-folio-') ||
        (!l.id.startsWith('db-order-') &&
          !l.id.startsWith('db-svc-') &&
          !l.id.startsWith('catalog-') &&
          /room|suite|tariff|night/i.test(l.label)),
    );
    if (tariffLine && tariffLine.amount > 0) {
      const nights = liveSession?.nights && liveSession.nights > 1 ? liveSession.nights : 1;
      return Math.round((tariffLine.amount / nights) * 100) / 100;
    }
    return 0;
  }, [liveSession, folioLines]);

  const fields = [
    ['Guest Name', displayName], ['Room Number', room], ['Room Type', roomTypeDisplay],
    ['Email', resolvedEmail || '—'], ['Phone', resolvedPhone || '—'],
    [idLabel, idNumber], ['Room Rate', nightlyRoomPrice > 0 ? `${money(nightlyRoomPrice)} / night` : '—'],
    ['Check-in', liveSession?.checkInDate || stay?.arrival || '—'],
    ['Check-out', liveSession?.checkOutDate || stay?.departure || '—'],
  ];

  return (
    <div className="guest-profile-layout mx-auto flex w-full max-w-3xl flex-1 flex-col gap-2.5 text-[color:var(--gs-text)] sm:gap-3.5 min-h-0">
      {/* 1. Stay Profile (expands from top right down to bottom stack with zero empty gaps) */}
      <section className="guest-profile-card guest-card flex flex-1 flex-col p-3.5 sm:p-5 min-h-0">
        <h2 className="mb-1.5 flex shrink-0 items-center gap-2 text-base font-bold sm:mb-3 sm:text-xl">
          <User className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" /> Stay Profile
        </h2>
        <dl className="flex flex-1 flex-col justify-between sm:grid sm:grid-cols-2 sm:content-start sm:gap-x-6 sm:gap-y-2 lg:grid-cols-3">
          {fields.map(([label, value]) => (
            <div key={label} className="guest-profile-field flex min-w-0 items-baseline justify-between gap-3 border-b border-[var(--gs-border)] py-1 last:border-b-0 sm:block sm:py-2 sm:last:border-b">
              <dt className="shrink-0 text-[13px] font-medium text-[color:var(--gs-muted)] sm:text-sm">{label}</dt>
              <dd className="min-w-0 break-words text-right text-sm font-semibold leading-snug [overflow-wrap:anywhere] sm:text-left sm:text-[15px]">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Bottom Stack pinned cleanly to the bottom edge */}
      <div className="mt-auto flex shrink-0 flex-col gap-2 sm:gap-2.5">
        {/* 2. Folio Details */}
        <button ref={folioTrigger} type="button" aria-haspopup="dialog" aria-expanded={folioOpen} onClick={() => setFolioOpen(true)}
          className="guest-card flex min-h-[44px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left sm:min-h-[48px] sm:px-5 sm:py-3">
          <span className="flex items-center gap-2 text-sm font-bold"><Receipt className="h-4 w-4" /> Folio Details <ChevronDown className="h-3.5 w-3.5 text-[color:var(--gs-muted)]" /></span>
          <span className="text-sm font-bold tabular-nums">{money(totalFolioBalance)}</span>
        </button>

        {/* 3. Full-Width Sliding Light Mode / Dark Mode Toggle */}
        <div
          role="group"
          aria-label="Theme mode"
          className="guest-card relative grid w-full grid-cols-2 items-center rounded-xl p-1 select-none"
        >
          <span
            aria-hidden
            className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-0.25rem)] rounded-lg shadow-sm transition-transform duration-250 ease-out ${
              isLight
                ? 'translate-x-0 bg-amber-400'
                : 'translate-x-full bg-white/15 border border-white/15'
            }`}
          />
          <button
            type="button"
            aria-pressed={isLight}
            onClick={() => setTheme('light')}
            className={`relative z-10 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors sm:text-sm cursor-pointer ${
              isLight ? 'text-ink-950' : 'text-[color:var(--gs-muted)] hover:text-[color:var(--gs-text)]'
            }`}
          >
            <Sun className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden />
            <span>Light Mode</span>
          </button>
          <button
            type="button"
            aria-pressed={!isLight}
            onClick={() => setTheme('dark')}
            className={`relative z-10 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors sm:text-sm cursor-pointer ${
              !isLight ? 'text-white' : 'text-[color:var(--gs-muted)] hover:text-[color:var(--gs-text)]'
            }`}
          >
            <Moon className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden />
            <span>Dark Mode</span>
          </button>
        </div>

        {/* 4. Log Out */}
        {onLogout && <button type="button" onClick={onLogout} className="min-h-[42px] w-full rounded-xl border border-rose-500/40 bg-rose-500/10 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-500/20 dark:text-rose-300 sm:min-h-[44px] sm:py-2.5">Logout</button>}
      </div>
      {folioOpen && <div className="fixed inset-0 z-[100]">
        <button type="button" tabIndex={-1} aria-label="Close folio details" onClick={closeFolio}
          className={`absolute inset-0 h-full w-full bg-black/50 transition-opacity duration-200 motion-reduce:transition-none ${folioClosing ? 'opacity-0' : 'opacity-100'}`} />
        <section ref={folioDialog} role="dialog" aria-modal="true" aria-label="Folio Details"
          className={`absolute inset-x-0 bottom-0 mx-auto flex h-[38dvh] w-full max-w-2xl flex-col rounded-t-2xl border border-[var(--gs-border)] bg-[var(--gs-surface)] px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-[color:var(--gs-text)] shadow-2xl motion-reduce:animate-none sm:bottom-6 sm:rounded-2xl sm:px-6 ${folioClosing ? 'animate-[rise_0.18s_ease-in_reverse_both]' : 'animate-[rise_0.2s_ease-out_both]'}`}>
          <div className="flex shrink-0 items-center justify-between border-b border-[var(--gs-border)] pb-2">
            <h3 className="font-bold">Folio Details</h3>
            <button ref={closeFolioButton} type="button" aria-label="Close folio details" onClick={closeFolio} className="rounded-full p-1.5 text-[color:var(--gs-muted)] hover:bg-black/10"><X className="h-4 w-4" /></button>
          </div>
          <div tabIndex={0} aria-label="Itemized charges" className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2.5">
            {folioLines.length ? <ul className="flex flex-col gap-2.5">
              {folioLines.map((line) => <li key={line.id} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--gs-border)] bg-[var(--gs-surface-2)] px-3 py-2.5">
                <span className="min-w-0 text-sm font-semibold leading-snug">{line.label}
                  {line.id.startsWith('be-folio-') && nightlyRoomPrice > 0 && liveSession?.nights && liveSession.nights > 0 &&
                    <span className="mt-0.5 block text-xs font-normal text-[color:var(--gs-muted)]">{money(nightlyRoomPrice)} × {liveSession.nights} {liveSession.nights === 1 ? 'night' : 'nights'}</span>}
                  {line.date && <span className="mt-0.5 block text-xs font-normal text-[color:var(--gs-muted)]">{line.date}</span>}
                </span>
                <span className="shrink-0 text-right text-sm font-bold tabular-nums">{money(line.amount)}</span>
              </li>)}
            </ul> : <p className="py-3 text-xs text-[color:var(--gs-muted)]">No charges recorded yet.</p>}
          </div>
          <div className="flex shrink-0 items-center justify-between gap-3 rounded-xl border border-[rgb(var(--a)/0.35)] bg-[rgb(var(--a)/0.12)] px-3 py-2.5 text-sm font-bold">
            <span>Grand Total</span><span className="text-base tabular-nums">{money(totalFolioBalance)}</span>
          </div>
        </section>
      </div>}
    </div>
  );
}
