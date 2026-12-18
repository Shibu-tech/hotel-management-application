'use client';

import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import {
  User,
  Receipt,
  ChevronDown,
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
  const { state } = useDemo();
  const { isServiceEnabled } = useGuestPortalServices();
  const diningEnabled = isServiceEnabled('DINING');

  const [liveSession, setLiveSession] = useState<GuestSessionInfo | null>(null);
  const [dbOrders, setDbOrders] = useState<BackendGuestOrderDto[]>([]);
  const [dbServiceCharges, setDbServiceCharges] = useState<GuestServiceChargeDto[]>([]);
  const [dbCatalogCharges, setDbCatalogCharges] = useState<RoomServiceCharge[]>([]);
  const [dbLoaded, setDbLoaded] = useState(false);

  const syncProfileAndFolio = useCallback(() => {
    const controller = new AbortController();
    Promise.all([
      fetchGuestSession(),
      diningEnabled ? fetchMyActiveGuestOrders() : Promise.resolve([] as BackendGuestOrderDto[]),
      fetchMyGuestServiceCharges(),
      guestRoomServiceFolio(controller.signal).catch(() => [] as RoomServiceCharge[]),
    ]).then(([sessionRes, orders, serviceCharges, catalogCharges]) => {
      if (controller.signal.aborted) return;
      if (sessionRes.status === 'active') {
        setLiveSession(sessionRes.session);
      }
      setDbOrders(orders);
      setDbServiceCharges(serviceCharges);
      setDbCatalogCharges(Array.isArray(catalogCharges) ? catalogCharges : []);
      setDbLoaded(true);
    });
    return () => {
      controller.abort();
    };
  }, [diningEnabled]);

  useEffect(() => {
    const cancel = syncProfileAndFolio();
    const timer = window.setInterval(syncProfileAndFolio, 4000);
    const onRefresh = () => syncProfileAndFolio();
    window.addEventListener('guest-folio-updated', onRefresh);
    window.addEventListener('focus', onRefresh);
    return () => {
      cancel();
      window.clearInterval(timer);
      window.removeEventListener('guest-folio-updated', onRefresh);
      window.removeEventListener('focus', onRefresh);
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
      amount: Math.round((chg.amountMinor / 100) * 100) / 100,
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
    <div className="mx-auto w-full max-w-3xl space-y-2.5 text-[color:var(--gs-text)] sm:space-y-4">
      <section className="guest-card p-3 sm:p-5">
        <h2 className="mb-2 flex items-center gap-2 text-sm font-bold sm:mb-4 sm:text-base">
          <User className="h-4 w-4 shrink-0" /> Stay Profile
        </h2>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4">
          {fields.map(([label, value]) => (
            <div key={label} className="min-w-0 border-b border-[var(--gs-border)] pb-1 sm:pb-2">
              <dt className="text-[10px] font-medium text-[color:var(--gs-muted)] sm:text-xs">{label}</dt>
              <dd className="break-words text-xs font-semibold leading-tight sm:text-sm">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <button ref={folioTrigger} type="button" aria-haspopup="dialog" aria-expanded={folioOpen} onClick={() => setFolioOpen(true)}
        className="guest-card flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left sm:px-5 sm:py-3">
        <span className="flex items-center gap-2 text-sm font-bold"><Receipt className="h-4 w-4" /> Folio Details <ChevronDown className="h-3.5 w-3.5 text-[color:var(--gs-muted)]" /></span>
        <span className="text-sm font-bold tabular-nums">{money(totalFolioBalance)}</span>
      </button>
      {onLogout && <button type="button" onClick={onLogout} className="w-full rounded-xl border border-rose-500/40 bg-rose-500/10 py-2.5 text-sm font-semibold text-rose-600 hover:bg-rose-500/20 dark:text-rose-300">Logout</button>}
      {folioOpen && <div className="fixed inset-0 z-[100]">
        <button type="button" tabIndex={-1} aria-label="Close folio details" onClick={closeFolio}
          className={`absolute inset-0 h-full w-full bg-black/50 transition-opacity duration-200 motion-reduce:transition-none ${folioClosing ? 'opacity-0' : 'opacity-100'}`} />
        <section ref={folioDialog} role="dialog" aria-modal="true" aria-label="Folio Details"
          className={`absolute inset-x-0 bottom-0 mx-auto flex h-[38dvh] w-full max-w-2xl flex-col rounded-t-2xl border border-[var(--gs-border)] bg-[var(--gs-surface)] px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-[color:var(--gs-text)] shadow-2xl motion-reduce:animate-none sm:bottom-6 sm:rounded-2xl sm:px-6 ${folioClosing ? 'animate-[rise_0.18s_ease-in_reverse_both]' : 'animate-[rise_0.2s_ease-out_both]'}`}>
          <div className="flex shrink-0 items-center justify-between border-b border-[var(--gs-border)] pb-2">
            <h3 className="font-bold">Folio Details</h3>
            <button ref={closeFolioButton} type="button" aria-label="Close folio details" onClick={closeFolio} className="rounded-full p-1.5 text-[color:var(--gs-muted)] hover:bg-black/10"><X className="h-4 w-4" /></button>
          </div>
          <div tabIndex={0} aria-label="Itemized charges" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {folioLines.length ? <ul className="divide-y divide-[var(--gs-border)]">
              {folioLines.map((line) => <li key={line.id} className="flex justify-between gap-3 py-2 text-xs">
                <span>{line.label}
                  {line.id.startsWith('be-folio-') && nightlyRoomPrice > 0 && liveSession?.nights && liveSession.nights > 0 &&
                    <span className="block text-[color:var(--gs-muted)]">{money(nightlyRoomPrice)} × {liveSession.nights} {liveSession.nights === 1 ? 'night' : 'nights'}</span>}
                  {line.date && <span className="block text-[color:var(--gs-muted)]">{line.date}</span>}
                </span>
                <span className="shrink-0 font-semibold">{money(line.amount)}</span>
              </li>)}
            </ul> : <p className="py-3 text-xs text-[color:var(--gs-muted)]">No charges recorded yet.</p>}
          </div>
          <div className="flex shrink-0 justify-between border-t border-[var(--gs-border)] pt-2 text-sm font-bold"><span>Grand Total</span><span>{money(totalFolioBalance)}</span></div>
        </section>
      </div>}
    </div>
  );
}
