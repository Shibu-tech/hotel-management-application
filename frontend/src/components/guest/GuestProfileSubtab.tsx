'use client';

import { useEffect, useMemo, useState, useCallback } from 'react';
import {
  User,
  BedDouble,
  Mail,
  IdCard,
  IndianRupee,
  Receipt,
  Sparkles,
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

export function GuestProfileSubtab({ room, guestName, guestEmail, guestPhone }: GuestTabProps) {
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
  void resolvedPhone;

  const displayName = liveSession?.guestName || stay?.guest || guestName;
  const roomTypeDisplay = (liveSession?.roomType ?? stay?.roomType ?? '').trim() || '—';
  const aadharNumber = liveSession?.idDocNumber || stay?.idDocNumber || 'Not verified';
  const aadharLabel =
    liveSession?.idDocType && !/aadha+r/i.test(liveSession.idDocType)
      ? `Aadhaar / ${liveSession.idDocType}`
      : 'Aadhaar Number';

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
      .map((ord) => ({
        id: `db-order-${ord.id}`,
        label: `Dining (${ord.orderRef}) · ${ord.itemsSummary}`,
        amount: Number(ord.finalAmount) || 0,
        date: ord.createdAt,
      }));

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
      const tariffAmount = Math.max(0, Math.round((stayBaseBalance - earlyFee) * 100) / 100);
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
      if (earlyFee > 0 && stayBaseBalance >= earlyFee) {
        stayLines.push({
          id: `be-early-${room}`,
          label: 'Early Check-In Fee',
          amount: earlyFee,
          date: liveSession.checkInDate || stay?.arrival || 'Check-In',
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

  return (
    <div className="space-y-5 pb-6">
      {/* Minimal Customer Stay Details */}
      <div className="guest-card p-5 space-y-4">
        <div className="flex items-center gap-3 pb-3 border-b border-white/10">
          <div className="h-11 w-11 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300 font-bold text-base shrink-0">
            <User className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">Stay Profile</h2>
            <p className="text-[11px] text-mist-400">Verified guest &amp; room details</p>
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 space-y-1">
            <dt className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-mist-400 font-semibold">
              <User className="h-3.5 w-3.5 text-amber-400" />
              <span>Name</span>
            </dt>
            <dd className="text-sm font-bold text-white truncate">{displayName}</dd>
          </div>

          <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 space-y-1">
            <dt className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-mist-400 font-semibold">
              <BedDouble className="h-3.5 w-3.5 text-amber-400" />
              <span>Room No</span>
            </dt>
            <dd className="text-sm font-bold text-white">Room {room}</dd>
          </div>

          <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 space-y-1">
            <dt className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-mist-400 font-semibold">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              <span>Room Type</span>
            </dt>
            <dd className="text-sm font-bold text-white truncate">{roomTypeDisplay}</dd>
          </div>

          <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 space-y-1">
            <dt className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-mist-400 font-semibold">
              <Mail className="h-3.5 w-3.5 text-amber-400" />
              <span>Email</span>
            </dt>
            <dd className="text-sm font-semibold text-white truncate">{resolvedEmail || '—'}</dd>
          </div>

          <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 space-y-1">
            <dt className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-mist-400 font-semibold">
              <IdCard className="h-3.5 w-3.5 text-amber-400" />
              <span>{aadharLabel}</span>
            </dt>
            <dd className="text-sm font-mono font-semibold text-white truncate">{aadharNumber}</dd>
          </div>

          <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 space-y-1">
            <dt className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-mist-400 font-semibold">
              <IndianRupee className="h-3.5 w-3.5 text-amber-400" />
              <span>Room Price</span>
            </dt>
            <dd className="text-sm font-bold text-amber-300">
              {nightlyRoomPrice > 0 ? `${money(nightlyRoomPrice)} / night` : '—'}
            </dd>
          </div>
        </dl>
      </div>

      {/* Workable Live Folio Details */}
      <div className="guest-card p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Receipt className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Folio Details</h3>
              <p className="text-[11px] text-mist-400">Updated live with every availed service</p>
            </div>
          </div>

          <div className="text-right">
            <p className="text-[10px] uppercase tracking-wider text-mist-400 font-semibold">Total Balance</p>
            <p className="text-base font-extrabold text-amber-300 tabular-nums">{money(totalFolioBalance)}</p>
          </div>
        </div>

        {folioLines.length === 0 ? (
          <p className="py-6 text-center text-xs text-mist-400">
            No charges recorded yet for Room {room}.
          </p>
        ) : (
          <ul className="divide-y divide-white/10">
            {folioLines.map((line) => (
              <li key={line.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-white truncate">{line.label}</p>
                  {line.date && <p className="text-[11px] text-mist-400 mt-0.5">{line.date}</p>}
                </div>
                <span className="font-bold text-white tabular-nums shrink-0">{money(line.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
