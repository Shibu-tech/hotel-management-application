'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  ArrowRightLeft,
  BedDouble,
  CircleAlert,
  CircleCheck,
  Crown,
  LogIn,
  LogOut,
  Mail,
  Pencil,
  Phone,
  Plus,
  Receipt,
  Search,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Panel';
import { FieldLabel, Modal } from '@/components/frontdesk/Modal';
import { READINESS_TONE } from '@/components/frontdesk/RoomsPanel';
import {
  RegisterVipMemberModal,
  VipMemberProfileModal,
  buildVipProfileFromStay,
} from '@/components/vip/VipGuestModals';
import { ApiError } from '@/lib/authApi';
import { pruneExpiredCheckedOutStays } from '@/lib/activityRetention';
import {
  addHotelIdType,
  deleteHotelIdType,
  fetchHotelIdTypes,
  type GuestIdTypeDto,
} from '@/lib/hotelIdTypesApi';
import {
  checkInHotelStay,
  checkOutHotelStay,
  deleteHotelCheckedOutStay,
  fetchFolioPayments,
  fetchRoomAvailability,
  moveHotelStay,
  recordFolioPayment,
  syncHotelStay,
  updateHotelFolioBalance,
  updateHotelStayContact,
  verifyHotelStayId,
  type FolioPaymentDto,
  type RoomAvailabilityResponse,
} from '@/lib/hotelStaysApi';
import { attachRealtimeListeners } from '@/lib/realtimeSync';
import { hotelRoomServiceFolio, type RoomServiceCharge } from '@/lib/roomServiceApi';
import {
  READINESS_LABEL,
  addStay,
  checkIn,
  checkInBlocker,
  checkOut,
  checkoutBlockers,
  confirmFolioLinesPayment,
  deleteCheckedOutStay,
  effectiveTodayIso,
  resolveStayBoundsIso,
  stayDateRangesOverlap,
  inr,
  manualVerifyId,
  markRoomReady,
  moveRoom,
  realTodayIso,
  resolveStayFolioLines,
  stayBalance,
  updateStayProfile,
  updateStayContact,
  validateStayContact,
  type StayCategory,
} from '@/lib/frontDesk';
import { addDays, DEMO_TODAY, fmtDay, fmtLong, formatCompactStayRange, nightsBetween, parseDemoDay } from '@/lib/bookings';
import { ROOM_TYPES, roomByNo, roomTypeById } from '@/lib/hotelCatalog';
import { useDemo } from '@/lib/store';
import { getComputedRoomsAndFloors } from '@/lib/inventoryRooms';
import { fetchHotelRoomTypes, type RoomTypeDto } from '@/lib/hotelRoomTypesApi';
import { cn } from '@/lib/utils';
import { summarizeStayFolio } from '@/lib/stayReport';
import { getOverdueCheckoutConflict, loadHotelCutoffTime, subscribeHotelCutoffTime } from '@/lib/hotelCutoff';
import { StayReportButton } from './StayReportButton';
import type { RoomRecord, StayRecord } from '@/types/demo';

type Filter = 'all' | 'arrivals' | 'inhouse' | 'departures';
type Dialog =
  | { kind: 'verify' | 'checkout' | 'move' | 'editContact' | 'detail'; stayId: string }
  | { kind: 'add' }
  | null;

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'arrivals', label: 'Check In' },
  { id: 'inhouse', label: 'In House' },
  { id: 'departures', label: 'Check Out' },
];

const MOVE_REASONS = ['AC or maintenance fault', 'Noise complaint', 'Guest-requested upgrade', 'Room not as booked', 'Safety concern'];

const ORDER: Record<StayRecord['status'], number> = { expected: 0, in_house: 1, checked_out: 2 };

/** The catalog room type for a room number, when the sample dataset knows it. */
const catalogTypeName = (no: string): string | undefined => roomTypeById[roomByNo[no]?.typeId ?? '']?.name;

const departureIso = (st: StayRecord) => st.departureDate ?? parseDemoDay(st.departure);
const isDepartingToday = (st: StayRecord) => st.status === 'in_house' && (Boolean(st.departsToday) || departureIso(st) === DEMO_TODAY);
const idIsVerified = (st: StayRecord) => st.idChecked || st.idVerificationStatus === 'verified';

const DEFAULT_FALLBACK_ID_TYPES: GuestIdTypeDto[] = [
  { id: -1, name: 'Aadhaar Card' },
  { id: -2, name: 'Passport' },
  { id: -3, name: 'Driving License' },
  { id: -4, name: 'Voter ID' },
];

export function StaysPanel({
  initialFilter = 'all',
  addStayRequest = 0,
  onAddStayOpened,
  onOpenVipProfile,
}: {
  initialFilter?: Filter;
  addStayRequest?: number;
  onAddStayOpened?: () => void;
  onOpenVipProfile?: (stay: StayRecord) => void;
}) {
  const { state, fdAction, currentHotelSlug, notify } = useDemo();
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [fallbackVipStay, setFallbackVipStay] = useState<StayRecord | null>(null);
  const [busyStayAction, setBusyStayAction] = useState(false);
  const [idTypes, setIdTypes] = useState<GuestIdTypeDto[]>(() => (currentHotelSlug ? [] : DEFAULT_FALLBACK_ID_TYPES));
  const [idTypesError, setIdTypesError] = useState<string | null>(null);

  useEffect(() => {
    if (addStayRequest > 0) {
      setDialog({ kind: 'add' });
      onAddStayOpened?.();
    }
  }, [addStayRequest, onAddStayOpened]);

  useEffect(() => {
    if (initialFilter) setFilter(initialFilter);
  }, [initialFilter]);

  useEffect(() => {
    if (!currentHotelSlug) {
      setIdTypes(DEFAULT_FALLBACK_ID_TYPES);
      setIdTypesError(null);
      return;
    }
    let cancelled = false;
    fetchHotelIdTypes(currentHotelSlug)
      .then((list) => {
        if (!cancelled && Array.isArray(list)) {
          setIdTypes(list);
          setIdTypesError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setIdTypesError(err instanceof Error ? err.message : 'Unable to load ID types.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [currentHotelSlug]);

  const refreshIdTypes = async () => {
    if (!currentHotelSlug) return;
    try {
      const list = await fetchHotelIdTypes(currentHotelSlug);
      if (Array.isArray(list)) {
        setIdTypes(list);
        setIdTypesError(null);
      }
    } catch (err: unknown) {
      setIdTypesError(err instanceof Error ? err.message : 'Unable to load ID types.');
    }
  };

  const stays = pruneExpiredCheckedOutStays(state.frontDesk?.stays ?? []);
  const term = query.trim().toLowerCase();

  const matches = (st: StayRecord, f: Filter) => {
    if (f === 'arrivals') return st.status === 'expected';
    if (f === 'inhouse') return st.status === 'in_house';
    if (f === 'departures') return st.status === 'checked_out' || isDepartingToday(st);
    return true;
  };

  const counts: Record<Filter, number> = {
    all: stays.length,
    arrivals: stays.filter((st) => matches(st, 'arrivals')).length,
    inhouse: stays.filter((st) => matches(st, 'inhouse')).length,
    departures: stays.filter((st) => matches(st, 'departures')).length,
  };

  const rows = stays
    .filter((st) => {
      const text = `${st.guest} ${st.room} ${st.roomType}`.toLowerCase();
      if (term && !text.includes(term)) return false;
      return matches(st, filter);
    })
    .sort((a, b) => ORDER[a.status] - ORDER[b.status]);

  const dialogStay = dialog && 'stayId' in dialog ? stays.find((st) => st.id === dialog.stayId) : undefined;

  return (
    <Panel
      sticky
      stickyClassName="top-[52px] lg:top-0"
      headerLeft={
        <div role="group" aria-label="Filter stays" className="flex w-full items-center gap-1 sm:gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn('flex-1 whitespace-nowrap rounded-full border px-1.5 py-1.5 text-center text-[11px] font-semibold transition sm:px-3 sm:text-xs', filter === f.id ? 'chip-accent' : 'border-white/10 text-mist-300 hover:bg-white/5')}
            >
              {f.label}
            </button>
          ))}
        </div>
      }
      action={
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
          <StayReportButton />
          <Button size="sm" variant="accent" iconLeft={Plus} className="shrink-0" onClick={() => setDialog({ kind: 'add' })}>
            Add Stay
          </Button>
          <div className="relative w-full min-w-0 sm:w-56 sm:min-w-[12rem]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mist-400" aria-hidden />
            <label htmlFor="stay-search" className="sr-only">
              Search guests or rooms
            </label>
            <input
              id="stay-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Guest or room"
              autoComplete="off"
              className="field w-full pl-9"
            />
          </div>
        </div>
      }
    >
      {rows.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-white/10 py-12 text-center">
          <BedDouble className="h-6 w-6 text-mist-500" aria-hidden />
          <p className="text-sm text-mist-300">{term ? `No stays match “${query}”.` : 'No stays in this view.'}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((st) => (
            <StayRow
              key={st.id}
              stay={st}
              onDialog={(kind) => setDialog({ kind, stayId: st.id })}
              onVipClick={() => {
                if (onOpenVipProfile) onOpenVipProfile(st);
                else setFallbackVipStay(st);
              }}
            />
          ))}
        </ul>
      )}

      {dialog?.kind === 'add' && (
        <AddStayDialog
          idTypes={idTypes}
          onIdTypesChange={setIdTypes}
          idTypesError={idTypesError}
          onOpenRefreshIdTypes={refreshIdTypes}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'verify' && dialogStay && (
        <VerifyIdDialog
          stay={dialogStay}
          idTypes={idTypes}
          onIdTypesChange={setIdTypes}
          idTypesError={idTypesError}
          onOpenRefreshIdTypes={refreshIdTypes}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'checkout' && dialogStay && (
        <CheckoutDialog
          stay={dialogStay}
          busy={busyStayAction}
          onClose={() => setDialog(null)}
          onCheckout={async () => {
            if (checkoutBlockers(state, dialogStay).length > 0) return;
            setBusyStayAction(true);
            try {
              if (currentHotelSlug) {
                await checkOutHotelStay(currentHotelSlug, dialogStay.room);
              }
              if (!fdAction((s) => checkOut(s, dialogStay.id))) setDialog(null);
            } catch (err: unknown) {
              notify(err instanceof ApiError || err instanceof Error ? err.message : 'Checkout failed on server.');
            } finally {
              setBusyStayAction(false);
            }
          }}
        />
      )}
      {dialog?.kind === 'move' && dialogStay && (
        <MoveDialog
          stay={dialogStay}
          busy={busyStayAction}
          onClose={() => setDialog(null)}
          onConfirm={async (toRoom, reason, roomType, roomTypeTag) => {
            if (!toRoom) return;
            setBusyStayAction(true);
            try {
              if (currentHotelSlug) {
                const targetRoomObj = (state.frontDesk?.rooms ?? []).find((r) => r.no === toRoom);
                await moveHotelStay(currentHotelSlug, {
                  fromRoomNumber: dialogStay.room,
                  toRoomNumber: toRoom,
                  toFloor: targetRoomObj?.floor,
                  toTypeTag: roomTypeTag,
                  toTypeFull: roomType,
                  guestName: dialogStay.guest,
                  guestEmail: dialogStay.guestEmail,
                  guestPhone: dialogStay.guestPhone,
                  checkInDate: dialogStay.arrivalDate ? fmtLong(dialogStay.arrivalDate) : dialogStay.arrival,
                  checkOutDate: dialogStay.departureDate ? fmtLong(dialogStay.departureDate) : dialogStay.departure,
                  vip: Boolean(dialogStay.vip),
                });
              }
              if (!fdAction((s) => moveRoom(s, dialogStay.id, toRoom, reason, roomType, roomTypeTag))) setDialog(null);
            } catch (err: unknown) {
              notify(err instanceof ApiError || err instanceof Error ? err.message : 'Room move failed on server.');
            } finally {
              setBusyStayAction(false);
            }
          }}
        />
      )}
      {dialog?.kind === 'editContact' && dialogStay && (
        <EditContactDialog
          stay={dialogStay}
          idTypes={idTypes}
          onIdTypesChange={setIdTypes}
          onRefreshIdTypes={refreshIdTypes}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'detail' && dialogStay && (
        <StayDetailDialog
          stay={dialogStay}
          onClose={() => setDialog(null)}
          onEdit={() => setDialog({ kind: 'editContact', stayId: dialogStay.id })}
          onOpenFolio={() => setDialog({ kind: 'checkout', stayId: dialogStay.id })}
        />
      )}
      {fallbackVipStay && (
        <VipMemberProfileModal
          profile={buildVipProfileFromStay(
            fallbackVipStay,
            state,
            (state.vipGuests ?? []).find(
              (v) =>
                (v.stayRef && fallbackVipStay.bookingRef && v.stayRef === fallbackVipStay.bookingRef) ||
                v.roomNumber === fallbackVipStay.room,
            ),
          )}
          onClose={() => setFallbackVipStay(null)}
          onOpenFolio={() => {
            const stayId = fallbackVipStay.id;
            setFallbackVipStay(null);
            setDialog({ kind: 'checkout', stayId });
          }}
        />
      )}
    </Panel>
  );
}

/* --------------------------------------------------------------------- */
/* Guest card                                                            */
/* --------------------------------------------------------------------- */

/** Short reason shown next to a disabled Check in button. */
function checkInHint(stay: StayRecord, room: RoomRecord | undefined, blocker: string | null): string | null {
  if (!blocker) return null;
  if (stay.arrivalDate && stay.arrivalDate > effectiveTodayIso()) return `Arrives ${fmtDay(stay.arrivalDate)}`;
  if (!idIsVerified(stay)) return 'Verify ID first';
  if (!room) return `Room ${stay.room} not found`;
  if (room.occupied) return `Room ${room.no} is occupied`;
  if (room.readiness !== 'ready') return `Room ${room.no} must be Ready`;
  return 'Not ready yet';
}

function StayRow({
  stay,
  onDialog,
  onVipClick,
}: {
  stay: StayRecord;
  onDialog: (kind: 'verify' | 'checkout' | 'move' | 'editContact' | 'detail') => void;
  onVipClick: () => void;
}) {
  const { state, fdAction, currentHotelSlug, notify } = useDemo();
  const [cleanerAssigned, setCleanerAssigned] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [cutoffTime, setCutoffTime] = useState<string>(() => loadHotelCutoffTime(currentHotelSlug));

  useEffect(() => {
    setCutoffTime(loadHotelCutoffTime(currentHotelSlug));
    return subscribeHotelCutoffTime(currentHotelSlug, setCutoffTime);
  }, [currentHotelSlug]);

  const room = (state.frontDesk?.rooms ?? []).find((r) => r.no === stay.room);
  const overdueConflict = getOverdueCheckoutConflict(state.frontDesk?.stays ?? [], stay, cutoffTime);
  const arriving = stay.status === 'expected';
  const blocker = arriving ? checkInBlocker(state, stay) : null;
  const hint = checkInHint(stay, room, blocker);
  const balance = stayBalance(state, stay);
  const verified = idIsVerified(stay);

  async function handleCheckInClick() {
    if (blocker !== null || checkingIn) return;
    setCheckingIn(true);
    try {
      if (currentHotelSlug) {
        const actualCheckIn = realTodayIso();
        const revisedNights = stay.departureDate && stay.departureDate > actualCheckIn
          ? Math.max(1, nightsBetween(actualCheckIn, stay.departureDate))
          : stay.nights;
        if (!stay.guestEmail && !stay.guestPhone) {
          await checkInHotelStay(currentHotelSlug, stay.room, stay.bookingRef);
        } else {
          // Ensure room & contact exist on backend before checking in
          await checkInHotelStay(currentHotelSlug, stay.room, stay.bookingRef).catch(async () => {
            await syncHotelStay(currentHotelSlug, {
              roomNumber: stay.room,
              floor: room?.floor,
              typeFull: stay.roomType,
              guestName: stay.guest,
              guestEmail: stay.guestEmail,
              guestPhone: stay.guestPhone,
              category: 'in_house',
              checkInDate: fmtLong(actualCheckIn),
              checkOutDate: stay.departureDate ? fmtLong(stay.departureDate) : undefined,
              nights: revisedNights,
              duration: `${revisedNights} Night${revisedNights === 1 ? '' : 's'} · 1 Guest`,
              bookingRef: stay.bookingRef,
              vip: Boolean(stay.vip),
              idDocType: stay.idDocType,
              idDocNumber: stay.idDocNumber,
            });
          });
        }
      }
      fdAction((s) => checkIn(s, stay.id));
    } catch (err: unknown) {
      notify(err instanceof ApiError || err instanceof Error ? err.message : 'Unable to check in on server.');
    } finally {
      setCheckingIn(false);
    }
  }

  return (
    <li
      className={cn(
        'work-row cursor-pointer transition',
        overdueConflict
          ? '!border-2 !border-rose-500 !bg-rose-50/80 dark:!bg-rose-500/15 ring-1 ring-rose-500/40'
          : 'hover:border-white/20',
      )}
      data-priority={stay.vip ? 'vip' : 'normal'}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button, a')) return;
        onDialog('detail');
      }}
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          {overdueConflict && (
            <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#ffffff]">
              <CircleAlert className="h-3 w-3 shrink-0" />
              <span>Overdue Check-Out / Conflict · Next: {overdueConflict.guest}</span>
            </div>
          )}
          <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white">
            <button
              type="button"
              onClick={() => onDialog('detail')}
              className="text-left text-white transition hover:text-amber-300 cursor-pointer"
            >
              {stay.guest}
            </button>
            {stay.vip && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onVipClick();
                }}
                title="Open VIP Member Profile"
                className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300 transition hover:bg-amber-500/25 cursor-pointer"
              >
                <Crown className="h-3 w-3" aria-hidden />
                <span>VIP</span>
              </button>
            )}
          </h3>
          <p className="mt-0.5 text-xs text-mist-400">
            Room {stay.room} · {stay.roomType} · {stay.nights} night{stay.nights === 1 ? '' : 's'} ·{' '}
            {formatCompactStayRange(stay.arrival, stay.departure, stay.arrivalDate, stay.departureDate)}
            {stay.movedFrom ? ` · Moved from ${stay.movedFrom}` : ''}
          </p>
          {(stay.guestPhone || stay.guestEmail) && (
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-mist-300">
              {stay.guestPhone && (
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3 w-3 text-cyan-400" aria-hidden />
                  <span>{stay.guestPhone}</span>
                </span>
              )}
              {stay.guestEmail && (
                <span className="inline-flex items-center gap-1">
                  <Mail className="h-3 w-3 text-amber-400" aria-hidden />
                  <span className="truncate">{stay.guestEmail}</span>
                </span>
              )}
            </div>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {arriving && (
              <>
                <Badge tone={verified ? 'success' : 'warning'}>
                  {verified ? `ID Verified${stay.idDocType ? ` · ${stay.idDocType}` : ''}` : 'ID Check Needed'}
                </Badge>
                {room && <RoomReadinessTag room={room} onMarkReady={() => fdAction((s) => markRoomReady(s, room.no))} />}
              </>
            )}
            {stay.status === 'in_house' && (
              <>
                {isDepartingToday(stay) && <Badge tone="warning">Departing Today</Badge>}
                <Badge tone={balance > 0 ? 'warning' : 'success'}>{balance > 0 ? `Balance ${inr(balance)}` : 'Settled'}</Badge>
                {stay.idDocType && <Badge tone="neutral">ID · {stay.idDocType}</Badge>}
              </>
            )}
            {stay.status === 'checked_out' && (
              <Badge tone="neutral">Checked out</Badge>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-start gap-2 lg:justify-end">
          {arriving && (
            <>
              {!verified && (
                <Button size="sm" variant="ghost" iconLeft={ShieldCheck} onClick={() => onDialog('verify')}>
                  Verify ID
                </Button>
              )}
              <div className="flex flex-col items-end gap-1">
                <Button
                  size="sm"
                  variant="accent"
                  iconLeft={LogIn}
                  disabled={blocker !== null || checkingIn}
                  title={blocker ?? undefined}
                  onClick={handleCheckInClick}
                >
                  {checkingIn ? 'Checking in...' : 'Check in'}
                </Button>
                {hint && <span className="text-[11px] text-mist-400">{hint}</span>}
              </div>
            </>
          )}
          {stay.status === 'in_house' && (
            <>
              <Button size="sm" variant="ghost" iconLeft={ArrowRightLeft} onClick={() => onDialog('move')}>
                Move room
              </Button>
              <Button size="sm" variant="accent" iconLeft={LogOut} onClick={() => onDialog('checkout')}>
                Folio & checkout
              </Button>
            </>
          )}
          {stay.status === 'checked_out' && (
            <>
              <Button
                size="sm"
                variant={cleanerAssigned ? 'ghost' : 'accent'}
                iconLeft={Sparkles}
                disabled={cleanerAssigned}
                onClick={() => {
                  setCleanerAssigned(true);
                  fdAction((s) => {
                    const updatedRooms = (s.frontDesk?.rooms ?? []).map((rm) =>
                      rm.no === stay.room ? { ...rm, readiness: 'cleaning' as const, note: 'Housekeeping turnover assigned by Front Desk' } : rm,
                    );
                    return {
                      next: { ...s, frontDesk: { ...s.frontDesk, rooms: updatedRooms } },
                      message: 'Housekeeping turnover assigned',
                    };
                  });
                }}
              >
                {cleanerAssigned ? 'Cleaner Assigned' : 'Assign Cleaner (Housekeeping)'}
              </Button>
            </>
          )}
        </div>
      </div>
    </li>
  );
}

/** "Room 304: Ready" or "Room 304: Awaiting Inspection". An awaiting room can be marked Ready from a small popover. */
function RoomReadinessTag({ room, onMarkReady }: { room: RoomRecord; onMarkReady: () => string | null }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (room.readiness === 'ready' && !room.occupied) return <Badge tone="success">{`Room ${room.no}: Ready`}</Badge>;

  if (room.readiness !== 'inspection_pending') {
    // dirty, cleaning, failed inspection, out of order or occupied: show the real state
    return <Badge tone={room.occupied ? 'warning' : READINESS_TONE[room.readiness]}>{`Room ${room.no}: ${room.occupied ? 'Occupied' : READINESS_LABEL[room.readiness]}`}</Badge>;
  }

  return (
    <span ref={ref} className="relative inline-block">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Click to mark this room Ready"
        onClick={() => setOpen((v) => !v)}
        className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
      >
        <Badge tone="warning">{`Room ${room.no}: Awaiting Inspection`}</Badge>
      </button>
      {open && (
        <span role="dialog" aria-label={`Mark Room ${room.no} Ready`} className="absolute left-0 top-full z-20 mt-1.5 block w-64 rounded-xl border border-white/15 bg-ink-900 p-3 text-xs shadow-2xl">
          <span className="block font-semibold text-white">Mark Room {room.no} Ready?</span>
          <span className="mt-1 block text-mist-400">Demo shortcut. Normally a supervisor approves the inspection.</span>
          <span className="mt-2.5 flex justify-end gap-2">
            <Button size="sm" variant="subtle" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="accent"
              iconLeft={CircleCheck}
              onClick={() => {
                if (!onMarkReady()) setOpen(false);
              }}
            >
              Mark Ready
            </Button>
          </span>
        </span>
      )}
    </span>
  );
}

/* --------------------------------------------------------------------- */
/* Dialogs                                                               */
/* --------------------------------------------------------------------- */

export function IdTypeSelector({
  idPrefix,
  hotelSlug,
  idTypes,
  selectedName,
  onSelectName,
  onIdTypesChange,
  onError,
}: {
  idPrefix: string;
  hotelSlug?: string;
  idTypes: GuestIdTypeDto[];
  selectedName: string;
  onSelectName: (name: string) => void;
  onIdTypesChange: (next: GuestIdTypeDto[]) => void;
  onError: (msg: string | null) => void;
}) {
  const [showManager, setShowManager] = useState(false);
  const [newName, setNewName] = useState('');
  const [pendingDelete, setPendingDelete] = useState<GuestIdTypeDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const mergedOptions = useMemo(() => {
    if (!selectedName || idTypes.some((t) => t.name === selectedName)) {
      return idTypes;
    }
    return [{ id: -999, name: selectedName }, ...idTypes];
  }, [idTypes, selectedName]);

  const selectedObj = mergedOptions.find((t) => t.name === selectedName) ?? mergedOptions[0];
  const activeName = selectedObj?.name ?? '';

  async function handleAdd() {
    const clean = newName.trim();
    if (!hotelSlug || clean.length < 2 || busy) return;
    setBusy(true);
    setModalError(null);
    onError(null);
    try {
      const created = await addHotelIdType(hotelSlug, clean);
      const next = [...idTypes.filter((t) => t.id !== created.id), created].sort((a, b) => a.name.localeCompare(b.name));
      onIdTypesChange(next);
      onSelectName(created.name);
      setNewName('');
    } catch (err: unknown) {
      const msg = err instanceof ApiError || err instanceof Error ? err.message : 'Unable to add ID type.';
      setModalError(msg);
      onError(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (!hotelSlug || !pendingDelete || pendingDelete.id <= 0 || busy) return;
    setBusy(true);
    setModalError(null);
    onError(null);
    try {
      await deleteHotelIdType(hotelSlug, pendingDelete.id);
      const next = idTypes.filter((t) => t.id !== pendingDelete.id);
      onIdTypesChange(next);
      if (selectedName === pendingDelete.name) {
        onSelectName(next[0]?.name ?? '');
      }
      setPendingDelete(null);
    } catch (err: unknown) {
      const msg = err instanceof ApiError || err instanceof Error ? err.message : 'Unable to delete ID type.';
      setModalError(msg);
      onError(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-1.5 flex min-h-5 items-center justify-between gap-2">
        <label htmlFor={`${idPrefix}-id-type`} className="text-xs font-medium text-mist-300">
          ID type
        </label>
        {hotelSlug && (
          <button
            type="button"
            onClick={() => {
              setModalError(null);
              setPendingDelete(null);
              setShowManager(true);
            }}
            className="shrink-0 text-[11px] font-semibold text-amber-300 hover:text-amber-200 cursor-pointer"
          >
            + Add ID type
          </button>
        )}
      </div>
      <select
        id={`${idPrefix}-id-type`}
        value={activeName}
        onChange={(e) => onSelectName(e.target.value)}
        className="field h-10 w-full"
      >
        {mergedOptions.length === 0 && <option value="">Loading...</option>}
        {mergedOptions.map((opt) => (
          <option key={opt.id} value={opt.name}>
            {opt.name}
          </option>
        ))}
      </select>

      {showManager && (
        <div
          className="fixed inset-0 z-[60] grid place-items-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Manage ID Types"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) {
              setShowManager(false);
              setPendingDelete(null);
            }
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-ink-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h4 className="text-base font-semibold text-white">Manage ID Types</h4>
              <button
                type="button"
                onClick={() => {
                  if (busy) return;
                  setShowManager(false);
                  setPendingDelete(null);
                }}
                className="rounded-lg px-2 py-1 text-xs text-mist-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAdd();
                  }
                }}
                placeholder="New ID type (e.g. PAN Card)"
                className="field flex-1 text-xs"
                autoFocus
              />
              <Button size="sm" variant="accent" onClick={handleAdd} disabled={busy || newName.trim().length < 2}>
                {busy ? 'Adding...' : 'Add ID Type'}
              </Button>
            </div>

            {modalError && (
              <p role="alert" className="text-xs text-rose-400">
                {modalError}
              </p>
            )}

            <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
              {idTypes.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/10 py-6 text-center text-xs text-mist-400">
                  No custom or saved ID types found.
                </p>
              ) : (
                idTypes.map((opt) => (
                  <div
                    key={opt.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectName(opt.name);
                        setShowManager(false);
                      }}
                      className="flex-1 text-left font-medium text-white hover:text-amber-300 cursor-pointer"
                    >
                      {opt.name}
                      {opt.name === activeName && (
                        <span className="ml-2 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                          Selected
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={busy || opt.id <= 0}
                      onClick={() => setPendingDelete(opt)}
                      title={`Delete ${opt.name}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/20 cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete
                    </button>
                  </div>
                ))
              )}
            </div>

            {pendingDelete && (
              <div
                className="rounded-xl border border-rose-500/35 bg-rose-950/50 p-3.5 space-y-2.5"
                role="alertdialog"
                aria-label="Confirm ID type delete"
              >
                <p className="text-xs font-semibold text-white">
                  Delete ID type &ldquo;{pendingDelete.name}&rdquo;?
                </p>
                <p className="text-[11px] text-mist-300">
                  This removes &ldquo;{pendingDelete.name}&rdquo; from future dropdown options. Previous guests who already submitted &ldquo;{pendingDelete.name}&rdquo; will keep their saved ID record in the database.
                </p>
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="subtle" onClick={() => setPendingDelete(null)} disabled={busy}>
                    Cancel
                  </Button>
                  <Button size="sm" variant="danger" onClick={handleConfirmDelete} disabled={busy}>
                    {busy ? 'Deleting...' : 'Confirm Delete'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function VerifyIdDialog({
  stay,
  idTypes,
  onIdTypesChange,
  idTypesError,
  onOpenRefreshIdTypes,
  onClose,
}: {
  stay: StayRecord;
  idTypes: GuestIdTypeDto[];
  onIdTypesChange: (next: GuestIdTypeDto[]) => void;
  idTypesError: string | null;
  onOpenRefreshIdTypes: () => Promise<void>;
  onClose: () => void;
}) {
  const { fdAction, currentHotelSlug } = useDemo();
  const [docType, setDocType] = useState(stay.idDocType || idTypes[0]?.name || '');
  const [docNumber, setDocNumber] = useState(stay.idDocNumber || '');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void onOpenRefreshIdTypes();
  }, []);

  useEffect(() => {
    if (!docType && idTypes.length > 0) {
      setDocType(stay.idDocType || idTypes[0].name);
    }
  }, [idTypes, docType, stay.idDocType]);

  const activeDocType = docType || idTypes[0]?.name || '';
  const bookingId = stay.bookingRef || `STAY-${stay.room}`;
  const numberOk = docNumber.trim().length >= 4;
  const initials = stay.guest
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  async function confirm() {
    setTried(true);
    setError(null);
    if (!activeDocType.trim() || !numberOk || busy) return;
    setBusy(true);
    try {
      if (currentHotelSlug) {
        await verifyHotelStayId(currentHotelSlug, stay.room, {
          idDocType: activeDocType.trim(),
          idDocNumber: docNumber.trim(),
        });
      }
      const err = fdAction((s) =>
        manualVerifyId(s, stay.id, {
          docType: activeDocType.trim(),
          docNumber: docNumber.trim(),
          status: 'verified',
          notes: 'Verified at Front Desk on guest arrival',
          verifiedBy: 'Front Desk',
        }),
      );
      if (err) setError(err);
      else onClose();
    } catch (err: unknown) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Unable to save ID verification.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Verify ID · ${stay.guest}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="subtle" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="accent" iconLeft={CircleCheck} onClick={confirm} disabled={busy || !activeDocType}>
            {busy ? 'Saving...' : 'Save & Verify ID'}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm text-mist-200">
        <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.06] to-white/[0.02] p-4">
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-xl border border-white/15 bg-white/[0.05] text-lg font-bold text-white" aria-hidden>
            {initials || <User className="h-6 w-6" />}
          </span>
          <dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
            <div>
              <dt className="text-mist-400">Guest</dt>
              <dd className="truncate font-semibold text-white">{stay.guest}</dd>
            </div>
            <div>
              <dt className="text-mist-400">Booking</dt>
              <dd className="font-semibold text-cyan-300">{bookingId}</dd>
            </div>
            <div>
              <dt className="text-mist-400">Document</dt>
              <dd className="font-medium text-white">{activeDocType || 'Select ID type'}</dd>
            </div>
            <div>
              <dt className="text-mist-400">Number</dt>
              <dd className="font-mono font-medium text-white">{docNumber.trim() || 'Not entered'}</dd>
            </div>
          </dl>
        </div>

        <div className="grid grid-cols-1 items-start gap-3.5 sm:grid-cols-2">
          <IdTypeSelector
            idPrefix="verify"
            hotelSlug={currentHotelSlug}
            idTypes={idTypes}
            selectedName={activeDocType}
            onSelectName={setDocType}
            onIdTypesChange={onIdTypesChange}
            onError={setError}
          />
          <div>
            <div className="mb-1.5 flex min-h-5 items-center justify-between gap-2">
              <label htmlFor="id-number" className="text-xs font-medium text-mist-300">
                ID number
              </label>
            </div>
            <input
              id="id-number"
              value={docNumber}
              onChange={(e) => setDocNumber(e.target.value)}
              placeholder="Enter document number"
              className="field h-10 w-full"
              aria-invalid={tried && !numberOk}
            />
            {tried && !numberOk && <p className="mt-1 text-xs text-rose-400">Enter a valid ID number (min 4 characters).</p>}
          </div>
        </div>
        {(error || idTypesError) && (
          <p role="alert" className="text-xs text-rose-400">
            {error || idTypesError}
          </p>
        )}
      </div>
    </Modal>
  );
}

function AddStayDialog({
  idTypes,
  onIdTypesChange,
  idTypesError,
  onOpenRefreshIdTypes,
  onClose,
}: {
  idTypes: GuestIdTypeDto[];
  onIdTypesChange: (next: GuestIdTypeDto[]) => void;
  idTypesError: string | null;
  onOpenRefreshIdTypes: () => Promise<void>;
  onClose: () => void;
}) {
  const { state, fdAction, currentHotelSlug } = useDemo();
  const rooms = state.frontDesk?.rooms ?? [];
  const stays = pruneExpiredCheckedOutStays(state.frontDesk?.stays ?? []);
  const typed = Boolean(currentHotelSlug);

  // Room type of every room, so only vacant rooms of the chosen type are offered
  const tagByRoom = useMemo(
    () =>
      new Map<string, string>(
        getComputedRoomsAndFloors(state, undefined, currentHotelSlug).allRooms.map((r): [string, string] => [r.no, (r.typeTag || '').toUpperCase()]),
      ),
    [state, currentHotelSlug],
  );

  // Room types with their fixed prices come from the backend (per hotel)
  const [hotelRoomTypes, setHotelRoomTypes] = useState<RoomTypeDto[]>([]);
  const [typesLoading, setTypesLoading] = useState(typed);
  const [typesError, setTypesError] = useState<string | null>(null);
  useEffect(() => {
    if (!currentHotelSlug) return;
    let cancelled = false;
    fetchHotelRoomTypes(currentHotelSlug)
      .then((t) => {
        if (!cancelled) setHotelRoomTypes(t);
      })
      .catch((err: unknown) => {
        if (!cancelled) setTypesError(err instanceof Error ? err.message : 'Unable to load room types.');
      })
      .finally(() => {
        if (!cancelled) setTypesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentHotelSlug]);

  // Hotel workspace: backend room types (priced). No hotel context: the static catalogue (no price).
  const allTypeOptions: RoomTypeDto[] = typed ? hotelRoomTypes : ROOM_TYPES.map((t) => ({ tag: t.name, name: t.name, price: 0, roomCount: 0 }));

  // Guest ID types shared with StaysPanel
  const [idDocType, setIdDocType] = useState('');
  const [idDocNumber, setIdDocNumber] = useState('');

  useEffect(() => {
    void onOpenRefreshIdTypes();
  }, []);

  const [guest, setGuest] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [checkInDate, setCheckInDate] = useState(() => realTodayIso());
  const [checkOutDate, setCheckOutDate] = useState(() => addDays(realTodayIso(), 1));
  const [typeTag, setTypeTag] = useState('');
  const [room, setRoom] = useState('');
  const [category, setCategory] = useState<StayCategory>('in_house');
  const [guestsCount, setGuestsCount] = useState(1);
  const [vip, setVip] = useState(false);
  const [showVipModal, setShowVipModal] = useState(false);
  const [tried, setTried] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isArriving = category === 'arriving';
  const effectiveCheckInDate = category === 'in_house' ? realTodayIso() : checkInDate;
  const dateRangeOk = Boolean(effectiveCheckInDate && checkOutDate && checkOutDate > effectiveCheckInDate);

  // Push-driven backend date-range availability (zero polling; re-runs on date change or SSE STAY_UPDATED/ROOM_UPDATED)
  const [availability, setAvailability] = useState<RoomAvailabilityResponse | null>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityTick, setAvailabilityTick] = useState(0);

  // Refresh room types whenever backend pushes ROOM_UPDATED so GM maxGuests changes apply live
  useEffect(() => {
    if (!currentHotelSlug || availabilityTick === 0) return;
    let cancelled = false;
    fetchHotelRoomTypes(currentHotelSlug)
      .then((t) => {
        if (!cancelled) setHotelRoomTypes(t);
      })
      .catch(() => { });
    return () => {
      cancelled = true;
    };
  }, [currentHotelSlug, availabilityTick]);

  useEffect(() => {
    if (!currentHotelSlug) return;
    return attachRealtimeListeners({
      scope: 'hotel',
      hotelSlug: currentHotelSlug,
      eventPrefixes: ['STAY_', 'ROOM_UPDATED'],
      onSync: () => setAvailabilityTick((n) => n + 1),
    });
  }, [currentHotelSlug]);

  useEffect(() => {
    if (!currentHotelSlug || !dateRangeOk) {
      setAvailability(null);
      return;
    }
    let cancelled = false;
    setAvailabilityLoading(true);
    fetchRoomAvailability(currentHotelSlug, effectiveCheckInDate, checkOutDate)
      .then((res) => {
        if (!cancelled) setAvailability(res);
      })
      .catch(() => {
        if (!cancelled) setAvailability(null);
      })
      .finally(() => {
        if (!cancelled) setAvailabilityLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentHotelSlug, effectiveCheckInDate, checkOutDate, dateRangeOk, availabilityTick]);

  // Date-range-based room eligibility: blocks ONLY overlapping bookings, never open gaps!
  const eligible = useMemo(() => {
    if (!dateRangeOk) return [];
    const backendAllowed =
      availability &&
        availability.checkIn === effectiveCheckInDate &&
        availability.checkOut === checkOutDate
        ? new Set(availability.availableRoomNumbers)
        : null;

    return rooms
      .filter((r) => {
        if (r.readiness === 'out_of_order') return false;
        if (!isArriving && r.occupied) return false;
        if (backendAllowed && !backendAllowed.has(r.no)) return false;
        const hasOverlap = stays.some((st) => {
          if (st.room !== r.no || st.status === 'checked_out') return false;
          const bounds = resolveStayBoundsIso(st);
          return stayDateRangesOverlap(effectiveCheckInDate, checkOutDate, bounds.start, bounds.end);
        });
        return !hasOverlap;
      })
      .sort((a, b) => a.no.localeCompare(b.no, undefined, { numeric: true }));
  }, [rooms, stays, dateRangeOk, availability, effectiveCheckInDate, checkOutDate, isArriving]);

  // Only show Room Types that have >= 1 vacant, non-overlapping room for the selected dates
  const typeOptions: RoomTypeDto[] = useMemo(() => {
    if (!dateRangeOk) return [];
    if (!typed) return allTypeOptions;
    return allTypeOptions.filter((t) =>
      eligible.some((r) => tagByRoom.get(r.no) === t.tag.toUpperCase()),
    );
  }, [dateRangeOk, typed, allTypeOptions, eligible, tagByRoom]);

  const selectedIdTypeObj = idTypes.find((t) => t.name === idDocType) ?? idTypes[0];
  const activeIdTypeName = selectedIdTypeObj?.name ?? '';

  const activeType = useMemo(() => {
    if (typeTag) {
      const match = typeOptions.find((t) => t.tag === typeTag);
      if (match) return match;
    }
    if (typed) {
      const firstPriced = typeOptions.find((t) => t.price > 0);
      if (firstPriced) return firstPriced;
    }
    return typeOptions[0];
  }, [typeTag, typeOptions, typed]);
  const roomType = activeType?.name ?? '';
  const roomsForType = typed
    ? eligible.filter((r) => tagByRoom.get(r.no) === (activeType?.tag ?? '').toUpperCase())
    : eligible;
  const activeRoom = roomsForType.some((r) => r.no === room) ? room : (roomsForType[0]?.no ?? '');
  const stayNights = dateRangeOk ? Math.max(1, nightsBetween(effectiveCheckInDate, checkOutDate)) : 1;
  const price = typed ? (activeType?.price ?? 0) : 0;
  const priceMissing = typed && Boolean(activeType) && price <= 0;
  const maxGuestsLimit =
    activeType?.maxGuests != null && activeType.maxGuests >= 1 ? activeType.maxGuests : null;
  const atMaxGuests = maxGuestsLimit != null && guestsCount >= maxGuestsLimit;
  const roomChargeForNights = price * stayNights;
  const totalRoomFolioCharge = roomChargeForNights;

  // Automatically clamp Number of Persons down when switching to a room type with a lower limit
  useEffect(() => {
    if (maxGuestsLimit != null && guestsCount > maxGuestsLimit) {
      setGuestsCount(maxGuestsLimit);
    }
  }, [maxGuestsLimit, guestsCount]);

  const guestOk = guest.trim().length >= 2;
  const contactValidation = validateStayContact(guestEmail, guestPhone);
  const contactOk = !contactValidation.error;
  const idNumberTrimmed = idDocNumber.trim();
  const idRequiredAndMissing = !isArriving && (!activeIdTypeName || idNumberTrimmed.length < 4);
  const idPartialMissing = isArriving && idNumberTrimmed.length > 0 && idNumberTrimmed.length < 4;

  async function submit() {
    setTried(true);
    setError(null);
    if (!guestOk || !contactOk || !dateRangeOk || idRequiredAndMissing || idPartialMissing || !activeRoom || !activeType || priceMissing || submitting) return;

    setSubmitting(true);
    try {
      let backendBookingRef: string | undefined;
      if (currentHotelSlug) {
        const roomObj = rooms.find((r) => r.no === activeRoom);
        const synced = (await syncHotelStay(currentHotelSlug, {
          roomNumber: activeRoom,
          floor: roomObj?.floor,
          typeTag: activeType.tag,
          typeFull: roomType,
          guestName: guest.trim(),
          guestEmail: contactValidation.email,
          guestPhone: contactValidation.phone,
          checkInDate: fmtLong(effectiveCheckInDate),
          checkOutDate: fmtLong(checkOutDate),
          duration: `${stayNights} Night${stayNights === 1 ? '' : 's'} · ${guestsCount} Guest${guestsCount === 1 ? '' : 's'}`,
          nights: stayNights,
          guestsCount,
          category,
          readiness: 'ready',
          vip,
          idDocType: activeIdTypeName || undefined,
          idDocNumber: idNumberTrimmed || undefined,
        })) as { bookingRef?: string } | null;
        backendBookingRef = synced?.bookingRef ?? undefined;
      }

      const err = fdAction((s) =>
        addStay(s, {
          guest,
          guestEmail: contactValidation.email,
          guestPhone: contactValidation.phone,
          bookingRef: backendBookingRef,
          room: activeRoom,
          roomType,
          arrivalDate: effectiveCheckInDate,
          departureDate: checkOutDate,
          nights: stayNights,
          guestsCount,
          category,
          roomStatus: 'ready',
          idDocType: activeIdTypeName || undefined,
          idDocNumber: idNumberTrimmed || undefined,
          earlyCheckIn: false,
          folioBalance: roomChargeForNights,
          vip,
        }),
      );
      if (err) setError(err);
      else onClose();
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to register stay with the backend.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const Seg = ({ options, value, onChange, disabled }: { options: Array<{ id: string; label: string }>; value: string; onChange: (id: string) => void; disabled?: boolean }) => (
    <div className={cn('flex flex-wrap gap-1.5', disabled && 'opacity-50')}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          disabled={disabled}
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn('rounded-full border px-3 py-1.5 text-xs font-semibold transition', value === o.id ? 'chip-accent' : 'border-white/10 text-mist-300 hover:bg-white/5')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );

  if (showVipModal) {
    return (
      <RegisterVipMemberModal
        prefill={{
          guestName: guest,
          contactPhone: guestPhone,
          contactEmail: guestEmail,
          typeTag: activeType?.tag ?? typeTag,
          roomNo: activeRoom || room,
          checkInDate,
          checkOutDate,
          category,
          roomStatus: 'ready',
          idDocType: activeIdTypeName,
          idDocNumber,
        }}
        verifiedByLabel="Front Desk"
        idTypes={idTypes}
        onIdTypesChange={onIdTypesChange}
        onClose={() => setShowVipModal(false)}
        onSuccess={onClose}
        renderIdTypeSelector={({ selectedName, onSelectName, onError }) => (
          <IdTypeSelector
            idPrefix="add-vip"
            hotelSlug={currentHotelSlug}
            idTypes={idTypes}
            selectedName={selectedName}
            onSelectName={onSelectName}
            onIdTypesChange={onIdTypesChange}
            onError={onError}
          />
        )}
      />
    );
  }

  return (
    <Modal
      title="Add Stay"
      onClose={onClose}
      footer={
        <>
          <Button variant="subtle" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="accent" iconLeft={Plus} disabled={!dateRangeOk || eligible.length === 0 || !activeRoom || !activeType || priceMissing || submitting} onClick={submit}>
            {submitting ? 'Registering...' : 'Add stay'}
          </Button>
        </>
      }
    >
      {rooms.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/15 px-3 py-6 text-center text-sm text-mist-300">No rooms exist in inventory yet. Add rooms in the Rooms tab first.</p>
      ) : (
        <div className="space-y-4 text-sm">
          {/* Step 1: Guest Information */}
          <div>
            <FieldLabel htmlFor="add-guest">Guest name</FieldLabel>
            <input id="add-guest" value={guest} onChange={(e) => setGuest(e.target.value)} placeholder="e.g. Anya Sharma" className="field w-full" aria-invalid={tried && !guestOk} />
            {tried && !guestOk && <p className="mt-1 text-xs text-rose-400">Enter the guest name.</p>}
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="add-phone">Phone number</FieldLabel>
                <input
                  id="add-phone"
                  type="tel"
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  placeholder="10-digit Indian mobile (e.g. 9876543210)"
                  className="field w-full"
                  aria-invalid={tried && !contactOk}
                />
              </div>
              <div>
                <FieldLabel htmlFor="add-email">Email address</FieldLabel>
                <input
                  id="add-email"
                  type="email"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  placeholder="e.g. anya@example.com"
                  className="field w-full"
                  aria-invalid={tried && !contactOk}
                />
              </div>
            </div>
            {tried && contactValidation.error && (
              <p role="alert" className="text-xs text-rose-400">
                {contactValidation.error}
              </p>
            )}
          </div>

          {/* Step 2: Stay Category & Dates */}
          <div>
            <FieldLabel>Stay category</FieldLabel>
            <Seg
              value={category}
              onChange={(id) => {
                const nextCat = id as StayCategory;
                setCategory(nextCat);
                if (nextCat === 'in_house') {
                  const today = realTodayIso();
                  setCheckInDate(today);
                  if (!checkOutDate || checkOutDate <= today) {
                    setCheckOutDate(addDays(today, 1));
                  }
                }
                setRoom('');
              }}
              options={[
                { id: 'arriving', label: 'Arriving' },
                { id: 'in_house', label: 'Arrived' },
              ]}
            />
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">Stay Dates &amp; Duration</span>
              <span className="text-[11px] font-semibold text-amber-300">
                {dateRangeOk ? `${stayNights} Night${stayNights === 1 ? '' : 's'} · ${guestsCount} Guest${guestsCount === 1 ? '' : 's'}` : 'Select valid dates'}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="add-checkin-date">
                  {isArriving ? 'Scheduled Check-In Date *' : 'Check-In Date (Today) *'}
                </FieldLabel>
                <input
                  id="add-checkin-date"
                  type="date"
                  value={effectiveCheckInDate}
                  min={isArriving ? realTodayIso() : undefined}
                  disabled={!isArriving}
                  onChange={(e) => {
                    const nextIn = e.target.value;
                    setCheckInDate(nextIn);
                    if (nextIn && (!checkOutDate || checkOutDate <= nextIn)) {
                      setCheckOutDate(addDays(nextIn, 1));
                    }
                    setRoom('');
                  }}
                  className={cn('field w-full', !isArriving && 'opacity-70 cursor-not-allowed')}
                  aria-invalid={tried && !dateRangeOk}
                />
              </div>
              <div>
                <FieldLabel htmlFor="add-checkout-date">Check-Out Date *</FieldLabel>
                <input
                  id="add-checkout-date"
                  type="date"
                  value={checkOutDate}
                  min={effectiveCheckInDate ? addDays(effectiveCheckInDate, 1) : undefined}
                  onChange={(e) => {
                    setCheckOutDate(e.target.value);
                    setRoom('');
                  }}
                  className="field w-full"
                  aria-invalid={tried && !dateRangeOk}
                />
              </div>
            </div>
            {tried && !dateRangeOk && (
              <p role="alert" className="text-xs text-rose-400">
                Check-Out date must be after Check-In date (at least 1 night).
              </p>
            )}
          </div>

          {/* Step 3: Dynamic Room Type & Room Number Filtering (Dependent on Step 2 Dates) */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="add-type">Room type</FieldLabel>
              <select
                id="add-type"
                value={activeType?.tag ?? ''}
                onChange={(e) => {
                  setTypeTag(e.target.value);
                  setRoom('');
                }}
                className="field w-full"
                disabled={!dateRangeOk || typesLoading || availabilityLoading || typeOptions.length === 0}
              >
                {typeOptions.length === 0 && (
                  <option value="">
                    {!dateRangeOk
                      ? 'Select valid dates first'
                      : typesLoading || availabilityLoading
                        ? 'Checking availability...'
                        : 'No available room types for these dates'}
                  </option>
                )}
                {typeOptions.map((t) => (
                  <option key={t.tag} value={t.tag}>
                    {t.name}
                    {typed ? (t.price > 0 ? ` · ${inr(t.price)} / night` : ' · price not set') : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="add-room">Room number (available)</FieldLabel>
              <select
                id="add-room"
                value={activeRoom}
                onChange={(e) => setRoom(e.target.value)}
                className="field w-full"
                disabled={!dateRangeOk || availabilityLoading || roomsForType.length === 0}
              >
                {roomsForType.length === 0 && (
                  <option value="">
                    {!dateRangeOk
                      ? 'Select valid dates first'
                      : availabilityLoading
                        ? 'Checking rooms...'
                        : 'No available room for these dates'}
                  </option>
                )}
                {roomsForType.map((r) => (
                  <option key={r.no} value={r.no}>
                    Room {r.no} · Floor {r.floor}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {dateRangeOk && !typesLoading && !availabilityLoading && eligible.length === 0 && (
            <p role="alert" className="text-xs text-amber-300">
              All rooms are booked or out of order during {fmtLong(effectiveCheckInDate)} to {fmtLong(checkOutDate)}. Choose different dates.
            </p>
          )}
          {typed && !typesLoading && allTypeOptions.length === 0 && (
            <p role="alert" className="text-xs text-amber-300">
              No room types are set up yet. Ask General Manager to add room types &amp; prices under Rooms → Manage Rooms.
            </p>
          )}
          {typesError && (
            <p role="alert" className="text-xs text-rose-400">
              {typesError}
            </p>
          )}
          {priceMissing && activeType && (
            <p role="alert" className="text-xs text-amber-300">
              Price is not set for {activeType.name}. Ask General Manager to set it in Manage Rooms → Room Types.
            </p>
          )}

          {/* Guest ID Document Box */}
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">Guest ID Verification</span>
              <span
                className={cn(
                  'rounded-full border px-2 py-0.5 text-[10px] font-medium',
                  isArriving
                    ? 'border-white/10 bg-white/[0.04] text-mist-300'
                    : 'border-amber-400/25 bg-amber-400/10 text-amber-300',
                )}
              >
                {isArriving ? 'Optional while arriving' : 'Required for Arrived guest'}
              </span>
            </div>

            <div className="grid items-start gap-3.5 sm:grid-cols-2">
              <IdTypeSelector
                idPrefix="add"
                hotelSlug={currentHotelSlug}
                idTypes={idTypes}
                selectedName={activeIdTypeName}
                onSelectName={setIdDocType}
                onIdTypesChange={onIdTypesChange}
                onError={setError}
              />

              <div>
                <div className="mb-1.5 flex min-h-5 items-center justify-between gap-2">
                  <label htmlFor="add-id-number" className="text-xs font-medium text-mist-300">
                    ID number {isArriving ? '(optional)' : '*'}
                  </label>
                </div>
                <input
                  id="add-id-number"
                  value={idDocNumber}
                  onChange={(e) => setIdDocNumber(e.target.value)}
                  placeholder="e.g. XXXX-XXXX-1234"
                  className="field h-10 w-full"
                  aria-invalid={tried && (idRequiredAndMissing || idPartialMissing)}
                />
              </div>
            </div>

            {tried && idRequiredAndMissing && (
              <p role="alert" className="text-xs text-rose-400">
                Select an ID type and enter a valid ID number (min 4 characters) for an Arrived guest.
              </p>
            )}
            {tried && idPartialMissing && (
              <p role="alert" className="text-xs text-rose-400">
                Enter at least 4 characters for the ID number, or leave it blank to verify later.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.3fr_auto_auto] sm:items-end">
            <div>
              <FieldLabel>Room charge (added to folio)</FieldLabel>
              <div className="field flex h-10 w-full items-center justify-between gap-2">
                <span className="font-semibold tabular-nums text-white">
                  {totalRoomFolioCharge > 0 ? inr(totalRoomFolioCharge) : '—'}
                </span>
                <span className="truncate text-[11px] text-mist-400">
                  {price > 0
                    ? `${inr(price)} × ${stayNights} night${stayNights === 1 ? '' : 's'}`
                    : 'fixed by room type'}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:items-center">
              <FieldLabel>
                {maxGuestsLimit != null ? `Number of Persons (max ${maxGuestsLimit})` : 'Number of Persons'}
              </FieldLabel>
              <div className="field flex h-10 items-center justify-between gap-2 px-1.5 min-w-[120px]">
                <button
                  type="button"
                  aria-label="Decrease number of persons"
                  disabled={guestsCount <= 1}
                  onClick={() => setGuestsCount((n) => Math.max(1, n - 1))}
                  className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-sm font-bold text-white transition hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  −
                </button>
                <span className="min-w-[2ch] text-center text-sm font-bold tabular-nums text-white">
                  {guestsCount}
                </span>
                <button
                  type="button"
                  aria-label="Increase number of persons"
                  disabled={atMaxGuests}
                  title={atMaxGuests && maxGuestsLimit != null ? `Maximum capacity for ${roomType} is ${maxGuestsLimit}` : undefined}
                  onClick={() =>
                    setGuestsCount((n) => (maxGuestsLimit != null ? Math.min(maxGuestsLimit, n + 1) : n + 1))
                  }
                  className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-sm font-bold text-white transition hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            <div className="flex h-10 items-center sm:justify-end">
              <label className="flex cursor-pointer items-center gap-2 whitespace-nowrap text-xs font-semibold text-mist-200">
                <input
                  type="checkbox"
                  checked={vip || showVipModal}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setShowVipModal(true);
                    } else {
                      setVip(false);
                    }
                  }}
                  className="h-4 w-4 cursor-pointer"
                />
                <span>VIP Guest</span>
              </label>
            </div>
          </div>

          {(error || idTypesError) && (
            <p role="alert" className="text-xs text-rose-400">
              {error || idTypesError}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}

export function CheckoutDialog({
  stay,
  busy = false,
  onClose,
  onCheckout,
}: {
  stay: StayRecord;
  busy?: boolean;
  onClose: () => void;
  onCheckout: () => void;
}) {
  const { state, fdAction, currentHotelSlug } = useDemo();
  const isLight = state.theme === 'light';
  const [selectedFolioIds, setSelectedFolioIds] = useState<Record<string, boolean>>({});
  const [paymentStepOpen, setPaymentStepOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'UPI' | 'Cash + UPI'>('Cash');
  const [cashAmountInput, setCashAmountInput] = useState('');
  const [upiAmountInput, setUpiAmountInput] = useState('');
  const [upiTxnId, setUpiTxnId] = useState('');
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [dbPayments, setDbPayments] = useState<FolioPaymentDto[]>([]);
  const [extraDesc, setExtraDesc] = useState('');
  const [extraAmountInput, setExtraAmountInput] = useState('');

  const customRoomBalance = parseFloat(
    String((state.customRooms ?? []).find((cr) => cr.no === stay.room)?.folioBalance || '').replace(/[^0-9.]/g, ''),
  );
  const [serviceCharges, setServiceCharges] = useState<RoomServiceCharge[]>([]);
  useEffect(() => {
    setServiceCharges([]);
    if (!currentHotelSlug || stay.status !== 'in_house') return;
    let active = true;
    hotelRoomServiceFolio(currentHotelSlug, stay.room)
      .then(charges => { if (active) setServiceCharges(charges); })
      .catch(() => { }); // Retain the full inventory balance if the breakdown is unavailable.
    return () => { active = false; };
  }, [currentHotelSlug, stay.room, stay.status, customRoomBalance]);

  useEffect(() => {
    if (!currentHotelSlug) {
      setDbPayments([]);
      return;
    }
    let active = true;
    const loadPayments = () => {
      fetchFolioPayments(currentHotelSlug, stay.room, stay.bookingRef)
        .then((rows) => {
          if (active) setDbPayments(Array.isArray(rows) ? rows : []);
        })
        .catch(() => {
          if (active) setDbPayments([]);
        });
    };
    loadPayments();
    const detach = attachRealtimeListeners({
      scope: 'hotel',
      hotelSlug: currentHotelSlug,
      eventPrefixes: ['ROOM_UPDATED', 'STAY_'],
      onSync: loadPayments,
    });
    return () => {
      active = false;
      detach();
    };
  }, [currentHotelSlug, stay.room, stay.bookingRef]);

  const rawLines = resolveStayFolioLines(
    state,
    stay.room,
    stay,
    Number.isFinite(customRoomBalance) ? customRoomBalance : undefined,
    serviceCharges,
  );

  const { lines, totalCharges: baseTotalCharges, paidAmount, unpaidLines } = summarizeStayFolio(rawLines, dbPayments, stay.paid ?? 0);
  const parsedExtraAmount = Number(extraAmountInput);
  const validExtraAmount =
    Number.isFinite(parsedExtraAmount) && parsedExtraAmount > 0
      ? Math.round(parsedExtraAmount * 100) / 100
      : 0;
  const extraLine = validExtraAmount > 0
    ? {
        id: `extra-${stay.id}-manual`,
        label: extraDesc.trim() || 'Additional Payment / Extra Charge',
        amount: validExtraAmount,
        date: new Date().toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }),
        paid: false,
      }
    : null;
  const totalCharges = Math.round((baseTotalCharges + validExtraAmount) * 100) / 100;
  const selectedLines = unpaidLines.filter((l) => selectedFolioIds[l.id]);
  const linesToCollect = extraLine ? [...selectedLines, extraLine] : selectedLines;
  const selectedAmount = Math.round(linesToCollect.reduce((sum, l) => sum + l.amount, 0) * 100) / 100;
  const outstanding = Math.max(0, Math.round((totalCharges - paidAmount) * 100) / 100);
  const projectedPaid = Math.min(totalCharges, Math.round((paidAmount + selectedAmount) * 100) / 100);
  const projectedBalance = Math.max(0, Math.round((totalCharges - projectedPaid) * 100) / 100);

  const isCheckedOut = stay.status === 'checked_out';
  const blockers = isCheckedOut ? [] : checkoutBlockers(state, stay);
  const hasOutstanding = outstanding > 0 || blockers.length > 0;

  const toggleLine = (id: string) => {
    setSelectedFolioIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleSelectAllUnpaid = () => {
    const allSelected = unpaidLines.length > 0 && unpaidLines.every((l) => selectedFolioIds[l.id]);
    if (allSelected) {
      setSelectedFolioIds({});
    } else {
      const next: Record<string, boolean> = {};
      unpaidLines.forEach((l) => {
        next[l.id] = true;
      });
      setSelectedFolioIds(next);
    }
  };

  const openPaymentStep = () => {
    if (linesToCollect.length === 0) return;
    setPaymentError(null);
    setPaymentMethod('Cash');
    setCashAmountInput(selectedAmount.toFixed(2));
    setUpiAmountInput('0.00');
    setUpiTxnId('');
    setPaymentStepOpen(true);
  };

  const handlePaymentMethodChange = (method: 'Cash' | 'UPI' | 'Cash + UPI') => {
    setPaymentMethod(method);
    setPaymentError(null);
    if (method === 'Cash') {
      setCashAmountInput(selectedAmount.toFixed(2));
      setUpiAmountInput('0.00');
    } else if (method === 'UPI') {
      setCashAmountInput('0.00');
      setUpiAmountInput(selectedAmount.toFixed(2));
    } else {
      const half = Math.round((selectedAmount / 2) * 100) / 100;
      setCashAmountInput(half.toFixed(2));
      setUpiAmountInput((Math.round((selectedAmount - half) * 100) / 100).toFixed(2));
    }
  };

  const handleConfirmFolioPayment = async () => {
    if (linesToCollect.length === 0 || paymentSaving) return;
    setPaymentError(null);

    const trimmedTxn = upiTxnId.trim();
    let cashAmt: number | undefined;
    let upiAmt: number | undefined;

    if (paymentMethod === 'UPI') {
      if (!trimmedTxn) {
        setPaymentError('Enter the UPI Transaction ID to confirm this payment.');
        return;
      }
      upiAmt = selectedAmount;
    } else if (paymentMethod === 'Cash') {
      cashAmt = selectedAmount;
    } else {
      const parsedCash = Number(cashAmountInput);
      const parsedUpi = Number(upiAmountInput);
      if (!Number.isFinite(parsedCash) || !Number.isFinite(parsedUpi) || parsedCash <= 0 || parsedUpi <= 0) {
        setPaymentError('Enter valid positive amounts for both Cash and UPI.');
        return;
      }
      if (Math.abs(parsedCash + parsedUpi - selectedAmount) > 0.01) {
        setPaymentError(`Cash + UPI (${inr(parsedCash + parsedUpi)}) must equal the selected total (${inr(selectedAmount)}).`);
        return;
      }
      if (!trimmedTxn) {
        setPaymentError('Enter the UPI Transaction ID for the UPI portion of the split payment.');
        return;
      }
      cashAmt = Math.round(parsedCash * 100) / 100;
      upiAmt = Math.round(parsedUpi * 100) / 100;
    }

    const ids = linesToCollect.map((l) => l.id);
    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const nextBalanceLabel = projectedBalance > 0 ? inr(projectedBalance) : '₹0.00 (Settled)';

    setPaymentSaving(true);
    try {
      if (currentHotelSlug) {
        const savedRows = await recordFolioPayment(currentHotelSlug, stay.room, {
          stayRef: stay.bookingRef,
          items: linesToCollect.map((l) => ({ label: l.label, amount: l.amount })),
          paymentMethod,
          cashAmount: cashAmt,
          upiAmount: upiAmt,
          upiTransactionId: trimmedTxn || undefined,
          paidAtLabel: nowLabel,
          nextFolioBalance: nextBalanceLabel,
        });
        setDbPayments((prev) => [...prev, ...savedRows]);
      }

      fdAction((s) => {
        const currentLines = resolveStayFolioLines(
          s,
          stay.room,
          stay,
          Number.isFinite(customRoomBalance) ? customRoomBalance : undefined,
          serviceCharges,
        );
        const withExtra = extraLine ? [...currentLines, extraLine] : currentLines;
        const { result } = confirmFolioLinesPayment(
          s,
          stay.room,
          withExtra,
          ids,
          nowLabel,
          {
            method: paymentMethod,
            cashAmount: cashAmt,
            upiAmount: upiAmt,
            upiTransactionId: trimmedTxn || undefined,
          },
        );
        return result;
      });

      setSelectedFolioIds({});
      setExtraDesc('');
      setExtraAmountInput('');
      setPaymentStepOpen(false);
      setUpiTxnId('');
      setPaymentError(null);
    } catch (err: unknown) {
      setPaymentError(err instanceof Error ? err.message : 'Unable to save payment record.');
    } finally {
      setPaymentSaving(false);
    }
  };

  return (
    <Modal
      title={
        paymentStepOpen
          ? `Confirm Payment · Room ${stay.room}`
          : isCheckedOut
            ? `Settled Folio Record · Room ${stay.room}`
            : `Folio & checkout · Room ${stay.room}`
      }
      onClose={onClose}
      footer={
        paymentStepOpen ? (
          <div className="flex w-full flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
            <Button variant="subtle" onClick={() => setPaymentStepOpen(false)} disabled={busy || paymentSaving}>
              Back
            </Button>
            <Button
              variant="accent"
              iconLeft={CircleCheck}
              onClick={handleConfirmFolioPayment}
              disabled={busy || paymentSaving}
              className="w-full justify-center py-3 text-sm font-bold whitespace-nowrap"
            >
              {paymentSaving ? 'Saving...' : 'Confirm & Settle Payment'}
            </Button>
          </div>
        ) : (
          <div className="flex w-full flex-col gap-2">
            {!isCheckedOut && linesToCollect.length > 0 ? (
              <Button
                variant="accent"
                iconLeft={CircleCheck}
                onClick={openPaymentStep}
                disabled={busy}
                className="w-full justify-center py-3 text-sm font-bold whitespace-nowrap"
              >
                Confirm Payment ({inr(selectedAmount)})
              </Button>
            ) : !isCheckedOut ? (
              <Button
                variant="accent"
                iconLeft={LogOut}
                disabled={hasOutstanding || busy}
                onClick={onCheckout}
                className="w-full justify-center py-3 text-sm font-bold whitespace-nowrap"
              >
                {busy ? 'Checking out...' : 'Confirm Check Out'}
              </Button>
            ) : null}
            <Button variant="subtle" onClick={onClose} disabled={busy} className="w-full justify-center">
              Close
            </Button>
          </div>
        )
      }
    >
      {paymentStepOpen ? (
        <div className="space-y-4">
          <div className={cn(
            'rounded-2xl border p-3.5 flex items-center justify-between gap-3',
            isLight ? 'border-emerald-200 bg-emerald-50/70' : 'border-emerald-500/30 bg-emerald-500/10',
          )}>
            <div>
              <p className={cn('text-[11px] font-bold uppercase tracking-wider', isLight ? 'text-emerald-700' : 'text-emerald-300')}>
                Total to Collect
              </p>
              <p className={cn('text-xs mt-0.5', isLight ? 'text-slate-600' : 'text-mist-300')}>
                {linesToCollect.length} selected bill item{linesToCollect.length === 1 ? '' : 's'} · {stay.guest}
              </p>
            </div>
            <p className={cn('text-xl font-black tabular-nums', isLight ? 'text-emerald-800' : 'text-emerald-300')}>
              {inr(selectedAmount)}
            </p>
          </div>

          <div className="space-y-2">
            <FieldLabel>Select Payment Method</FieldLabel>
            <div className="grid grid-cols-3 gap-2">
              {(['Cash', 'UPI', 'Cash + UPI'] as const).map((method) => {
                const active = paymentMethod === method;
                return (
                  <button
                    key={method}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handlePaymentMethodChange(method)}
                    className={cn(
                      'rounded-xl border px-3 py-2.5 text-xs font-bold transition cursor-pointer text-center',
                      active
                        ? 'chip-accent border-amber-400 shadow-sm'
                        : isLight
                          ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                          : 'border-white/10 bg-white/[0.03] text-mist-200 hover:bg-white/[0.07]',
                    )}
                  >
                    {method}
                  </button>
                );
              })}
            </div>
          </div>

          {paymentMethod === 'Cash + UPI' && (
            <div className={cn(
              'grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border p-3.5',
              isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-white/[0.03]',
            )}>
              <div>
                <FieldLabel htmlFor="checkout-cash-amount">Cash Amount (₹) *</FieldLabel>
                <input
                  id="checkout-cash-amount"
                  type="number"
                  min={0.01}
                  step="0.01"
                  value={cashAmountInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCashAmountInput(val);
                    const n = Number(val);
                    if (Number.isFinite(n) && n >= 0 && n <= selectedAmount) {
                      setUpiAmountInput((Math.round((selectedAmount - n) * 100) / 100).toFixed(2));
                    }
                    setPaymentError(null);
                  }}
                  placeholder="0.00"
                  className="field w-full"
                />
              </div>
              <div>
                <FieldLabel htmlFor="checkout-upi-amount">UPI Amount (₹) *</FieldLabel>
                <input
                  id="checkout-upi-amount"
                  type="number"
                  min={0.01}
                  step="0.01"
                  value={upiAmountInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setUpiAmountInput(val);
                    const n = Number(val);
                    if (Number.isFinite(n) && n >= 0 && n <= selectedAmount) {
                      setCashAmountInput((Math.round((selectedAmount - n) * 100) / 100).toFixed(2));
                    }
                    setPaymentError(null);
                  }}
                  placeholder="0.00"
                  className="field w-full"
                />
              </div>
            </div>
          )}

          {(paymentMethod === 'UPI' || paymentMethod === 'Cash + UPI') && (
            <div className="space-y-1.5">
              <FieldLabel htmlFor="checkout-upi-txn">UPI Transaction ID *</FieldLabel>
              <input
                id="checkout-upi-txn"
                type="text"
                value={upiTxnId}
                onChange={(e) => {
                  setUpiTxnId(e.target.value);
                  setPaymentError(null);
                }}
                placeholder="e.g. 435612345678 / UPI Ref No."
                className="field w-full font-mono"
              />
            </div>
          )}

          {paymentError && (
            <p role="alert" className="text-xs font-semibold text-rose-400">
              {paymentError}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <dl className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-xl border border-white/10 px-2 py-2">
              <dt className="text-mist-400">Charges</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums text-white">{inr(totalCharges)}</dd>
            </div>
            <div className="rounded-xl border border-white/10 px-2 py-2">
              <dt className="text-mist-400">Paid</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums text-emerald-400">
                {inr(paidAmount)}
                {selectedAmount > 0 && (
                  <span className="block text-[10px] text-amber-300">+ {inr(selectedAmount)}</span>
                )}
              </dd>
            </div>
            <div className="rounded-xl border border-white/10 px-2 py-2">
              <dt className="text-mist-400">Balance</dt>
              <dd
                className={cn(
                  'mt-0.5 text-sm font-semibold tabular-nums',
                  (selectedAmount > 0 ? projectedBalance : outstanding) > 0 ? 'text-amber-300' : 'text-emerald-400',
                )}
              >
                {inr(selectedAmount > 0 ? projectedBalance : outstanding)}
              </dd>
            </div>
          </dl>

          {/* Single Unified Folio Bills List (Unpaid & Paid together with checkboxes) */}
          <div className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.02]">
            <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.02] px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-mist-400">
              <span>Folio Bills &amp; Charges</span>
              {unpaidLines.length > 0 ? (
                <button
                  type="button"
                  onClick={toggleSelectAllUnpaid}
                  className="cursor-pointer font-semibold normal-case text-amber-300 transition hover:text-amber-200"
                >
                  {unpaidLines.every((l) => selectedFolioIds[l.id]) ? 'Clear All' : 'Select All'}
                </button>
              ) : (
                <span>Amount</span>
              )}
            </div>

            {lines.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-mist-400">No charges on this folio.</div>
            ) : (
              <ul className="divide-y divide-white/[0.08] text-sm">
                {lines.map((l) => {
                  const isPaid = Boolean(l.paid);
                  const isChecked = isPaid || Boolean(selectedFolioIds[l.id]);
                  return (
                    <li key={l.id}>
                      <label
                        className={cn(
                          'flex items-center justify-between gap-3 px-3 py-2.5 transition',
                          isPaid
                            ? 'bg-emerald-500/[0.04] opacity-80 cursor-default'
                            : isChecked
                              ? 'bg-emerald-500/[0.08] cursor-pointer'
                              : 'hover:bg-white/[0.03] cursor-pointer',
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={isPaid}
                            onChange={() => {
                              if (!isPaid) toggleLine(l.id);
                            }}
                            className="h-4 w-4 shrink-0 rounded border-white/25 bg-white/5 accent-emerald-500 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-mist-200">
                              <span className="min-w-0">{l.label}</span>
                              {isPaid && <Badge tone="success">Paid</Badge>}
                              {!isPaid && l.disputed && <Badge tone="warning">Disputed</Badge>}
                              {isPaid && l.paymentMethod && <Badge tone="info">{l.paymentMethod}</Badge>}
                            </div>
                            {isPaid && (
                              <div className="text-[11px] text-mist-400 mt-0.5">
                                {l.paidAt ? `Confirmed at ${l.paidAt}` : 'Paid'}
                                {l.paymentMethod === 'Cash + UPI' && l.cashAmount !== undefined && l.upiAmount !== undefined && (
                                  <span> · Cash {inr(l.cashAmount)} + UPI {inr(l.upiAmount)}</span>
                                )}
                                {l.upiTransactionId && (
                                  <span className="font-mono"> · TXN: {l.upiTransactionId}</span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                        <span
                          className={cn(
                            'shrink-0 font-medium tabular-nums',
                            isPaid ? 'text-emerald-400 font-semibold' : 'text-white',
                          )}
                        >
                          {inr(l.amount)}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Optional Additional Payment / Extra Charge Row */}
          {!isCheckedOut && (
            <div className={cn(
              'rounded-xl border p-3 space-y-2',
              isLight ? 'border-slate-200 bg-slate-50/80' : 'border-white/10 bg-white/[0.03]',
            )}>
              <div className="flex items-center justify-between gap-2">
                <span className={cn('text-[10px] font-bold uppercase tracking-wider', isLight ? 'text-slate-600' : 'text-mist-400')}>
                  Additional Payment / Extra Charge (Optional)
                </span>
                {validExtraAmount > 0 && (
                  <span className="text-[11px] font-bold text-amber-500 tabular-nums">
                    + {inr(validExtraAmount)}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_8.5rem] gap-2">
                <input
                  type="text"
                  value={extraDesc}
                  onChange={(e) => setExtraDesc(e.target.value)}
                  placeholder="Description / Reason (optional)"
                  aria-label="Additional payment description"
                  className="field w-full text-xs"
                />
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={extraAmountInput}
                  onChange={(e) => setExtraAmountInput(e.target.value)}
                  placeholder="Amount (₹)"
                  aria-label="Additional payment amount"
                  className="field w-full text-xs tabular-nums"
                />
              </div>
            </div>
          )}

          <ul className="space-y-1.5 text-sm" aria-label="Checkout checklist">
            <li className="flex items-center gap-2 text-mist-200">
              {!hasOutstanding ? (
                <CircleCheck className="h-4 w-4 text-emerald-400" aria-hidden />
              ) : (
                <CircleAlert className="h-4 w-4 text-amber-400" aria-hidden />
              )}
              {!hasOutstanding
                ? 'Balance is ₹0 — ready to confirm departure'
                : `Balance of ${inr(outstanding)} outstanding — select & confirm payment before departure`}
            </li>
          </ul>
        </div>
      )}
    </Modal>
  );
}

function StayDetailDialog({
  stay,
  onClose,
  onEdit,
  onOpenFolio,
}: {
  stay: StayRecord;
  onClose: () => void;
  onEdit: () => void;
  onOpenFolio: () => void;
}) {
  const { state, fdAction, currentHotelSlug } = useDemo();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const customRoom = (state.customRooms ?? []).find((cr) => cr.no === stay.room);
  const phone = stay.guestPhone || customRoom?.guestPhone || '—';
  const email = stay.guestEmail || customRoom?.guestEmail || '—';
  const customBalance = parseFloat(String(customRoom?.folioBalance || '').replace(/[^0-9.]/g, ''));
  const lines = resolveStayFolioLines(
    state,
    stay.room,
    stay,
    Number.isFinite(customBalance) ? customBalance : undefined,
  );
  const totalCharges = lines.reduce((sum, l) => sum + (Number.isFinite(l.amount) ? l.amount : 0), 0);
  const paidLines = lines.filter((l) => l.paid).reduce((sum, l) => sum + (Number.isFinite(l.amount) ? l.amount : 0), 0);
  const paid = Math.max(paidLines, stay.paid ?? 0);
  const balance = Math.max(0, Math.round((totalCharges - paid) * 100) / 100);
  const statusLabel =
    stay.status === 'expected' ? 'Arriving' : stay.status === 'in_house' ? 'Checked-In' : 'Checked out';

  // Folio breakdown: split the night-wise room tariff line from every other add-on / service charge,
  // so Guest Detail shows "Rate × Nights = Room Total" instead of a single lump figure.
  const tariffLine = lines.find((l) => /room tariff/i.test(l.label));
  const addOnLines = lines.filter((l) => l !== tariffLine);
  const nights = Math.max(1, stay.nights || 1);
  const nightlyRate = tariffLine ? Math.round((tariffLine.amount / nights) * 100) / 100 : undefined;
  const addOnsTotal = addOnLines.reduce((sum, l) => sum + (Number.isFinite(l.amount) ? l.amount : 0), 0);

  async function handleDeleteGuestInfo() {
    if (deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      // Hotel workspace: purge the guest's records from the database first. If this fails, keep the
      // local record so the UI never shows a guest as deleted while the data still exists.
      if (currentHotelSlug && stay.bookingRef) {
        await deleteHotelCheckedOutStay(currentHotelSlug, stay.room, stay.bookingRef);
      }
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'Unable to delete guest records from the database.');
      setDeleteBusy(false);
      setConfirmingDelete(false);
      return;
    }
    const err = fdAction((s) => deleteCheckedOutStay(s, stay.id));
    if (err) {
      setDeleteError(err);
      setDeleteBusy(false);
    } else {
      onClose();
    }
  }

  return (
    <Modal
      title={stay.guest}
      onClose={onClose}
      headerAction={<>
        <StayReportButton stay={stay} />
        {stay.status === 'checked_out' ? (
          confirmingDelete ? (
            <span className="flex items-center gap-1">
              <button
                type="button"
                title="Confirm permanent delete"
                disabled={deleteBusy}
                onClick={handleDeleteGuestInfo}
                className="rounded-lg border border-rose-500/40 bg-rose-500/20 px-2 py-1.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/30 disabled:opacity-50"
              >
                {deleteBusy ? '...' : 'Confirm'}
              </button>
              <button
                type="button"
                title="Cancel"
                disabled={deleteBusy}
                onClick={() => setConfirmingDelete(false)}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5 text-[11px] text-mist-300 hover:text-white"
              >
                Cancel
              </button>
            </span>
          ) : (
            <button
              type="button"
              title="Permanently delete this guest's information"
              onClick={() => setConfirmingDelete(true)}
              className="grid h-8 w-8 place-items-center rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 transition-colors shrink-0"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          )
        ) : undefined}
      </>}
      footer={
        <>
          <Button variant="subtle" onClick={onClose}>
            Close
          </Button>
          {stay.status !== 'checked_out' && <Button variant="subtle" iconLeft={Pencil} onClick={onEdit}>Edit</Button>}
          <Button variant="accent" iconLeft={Receipt} onClick={onOpenFolio}>
            Folio
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-xs">
        {deleteError && (
          <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {deleteError}
          </p>
        )}
        <dl className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
            <dt className="text-mist-400">Booking Ref</dt>
            <dd className="mt-0.5 font-semibold text-white">{stay.bookingRef || '—'}</dd>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
            <dt className="text-mist-400">Duration &amp; Party</dt>
            <dd className="mt-0.5 font-semibold text-white">
              {stay.nights} Night{stay.nights === 1 ? '' : 's'} · 1 Guest
            </dd>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
            <dt className="text-mist-400">Check-In</dt>
            <dd className="mt-0.5 font-semibold text-emerald-300">{stay.arrival || customRoom?.checkInDate || '—'}</dd>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
            <dt className="text-mist-400">Check-Out</dt>
            <dd className="mt-0.5 font-semibold text-rose-300">{stay.departure || customRoom?.checkOutDate || '—'}</dd>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
            <dt className="text-mist-400">Contact Phone</dt>
            <dd className="mt-0.5 font-semibold text-white">{phone}</dd>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
            <dt className="text-mist-400">Email Address</dt>
            <dd className="mt-0.5 truncate font-semibold text-white" title={email}>
              {email}
            </dd>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 col-span-2">
            <dt className="text-mist-400">ID Document</dt>
            <dd className="mt-0.5 font-semibold text-white">
              {stay.idDocType
                ? `${stay.idDocType}${stay.idDocNumber ? ` · ${stay.idDocNumber}` : ''}`
                : 'Not submitted'}
            </dd>
          </div>
        </dl>

        {/* Folio Breakdown: Rate × Nights, add-on services, and a highlighted Grand Total */}
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 space-y-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-mist-400">Folio Breakdown</p>
          {tariffLine ? (
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="text-mist-300">
                Room Rate {nightlyRate !== undefined ? inr(nightlyRate) : '—'} × {nights} Night{nights === 1 ? '' : 's'}
              </span>
              <span className="font-semibold tabular-nums text-white">{inr(tariffLine.amount)}</span>
            </div>
          ) : (
            <p className="text-xs text-mist-400">No room tariff posted to this folio yet.</p>
          )}
          {addOnLines.length > 0 && (
            <div className="space-y-1 border-t border-white/10 pt-2">
              {addOnLines.map((l) => (
                <div key={l.id} className="flex items-center justify-between gap-3 text-xs">
                  <span className="min-w-0 truncate text-mist-300">{l.label}</span>
                  <span className="shrink-0 font-medium tabular-nums text-white">{inr(l.amount)}</span>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3 text-[11px] text-mist-400">
                <span>Add-ons Subtotal</span>
                <span className="font-semibold tabular-nums">{inr(addOnsTotal)}</span>
              </div>
            </div>
          )}
          <p className="text-[11px] text-mist-500">Taxes: not configured for this hotel.</p>
          <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-2">
            <span className="text-xs font-bold text-white">Grand Total</span>
            <span className="text-sm font-bold tabular-nums text-amber-300">{inr(totalCharges)}</span>
          </div>
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="text-mist-400">Balance Due</span>
            <span className={cn('font-semibold tabular-nums', balance > 0 ? 'text-amber-300' : 'text-emerald-300')}>
              {inr(balance)}
            </span>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function EditContactDialog({ stay, idTypes, onIdTypesChange, onRefreshIdTypes, onClose }: {
  stay: StayRecord; idTypes: GuestIdTypeDto[]; onIdTypesChange: (next: GuestIdTypeDto[]) => void; onRefreshIdTypes: () => Promise<void>; onClose: () => void;
}) {
  const { state, fdAction, currentHotelSlug } = useDemo();
  const customRoom = (state.customRooms ?? []).find((cr) => cr.no === stay.room);
  const initialPhone = stay.guestPhone || customRoom?.guestPhone || '';
  const initialEmail = stay.guestEmail || customRoom?.guestEmail || '';
  const [guestName, setGuestName] = useState(stay.guest);
  const [checkInDate, setCheckInDate] = useState(stay.arrivalDate || realTodayIso());
  const [checkOutDate, setCheckOutDate] = useState(stay.departureDate || addDays(realTodayIso(), 1));
  const [idDocType, setIdDocType] = useState(stay.idDocType || '');
  const [idDocNumber, setIdDocNumber] = useState(stay.idDocNumber || '');
  const [guestPhone, setGuestPhone] = useState(initialPhone);
  const [guestEmail, setGuestEmail] = useState(initialEmail);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setGuestPhone(initialPhone);
    setGuestEmail(initialEmail);
  }, [stay.id, initialPhone, initialEmail]);

  useEffect(() => { void onRefreshIdTypes(); }, [stay.id]);

  const contactValidation = validateStayContact(guestEmail, guestPhone);
  const contactOk = !contactValidation.error;

  async function save() {
    setTried(true);
    setError(null);
    if (!contactOk || !guestName.trim() || !checkInDate || !checkOutDate || checkOutDate <= checkInDate || busy) return;
    setBusy(true);
    try {
      if (currentHotelSlug) {
        const nights = Math.max(1, nightsBetween(checkInDate, checkOutDate));
        if (idDocType && !idTypes.some((item) => item.name === idDocType)) {
          throw new Error('That ID type is no longer available for this hotel. Refresh and choose an available type.');
        }
        await syncHotelStay(currentHotelSlug, {
          roomNumber: stay.room, guestName: guestName.trim(), guestEmail: contactValidation.email,
          guestPhone: contactValidation.phone, typeFull: stay.roomType,
          category: stay.status === 'expected' ? 'arriving' : 'in_house',
          checkInDate: fmtLong(checkInDate), checkOutDate: fmtLong(checkOutDate), nights,
          duration: `${nights} Night${nights === 1 ? '' : 's'} · 1 Guest`, bookingRef: stay.bookingRef,
          vip: Boolean(stay.vip), idDocType: idDocType || undefined, idDocNumber: idDocNumber || undefined,
        });
      }
      const tariffLine = stay.charges?.find((line) => /room tariff/i.test(line.label));
      const nightlyRate = tariffLine && stay.nights > 0 ? tariffLine.amount / stay.nights : undefined;
      const err = fdAction((s) => updateStayProfile(s, stay.id, {
        guest: guestName, guestEmail: contactValidation.email, guestPhone: contactValidation.phone,
        arrivalDate: checkInDate, departureDate: checkOutDate, idDocType, idDocNumber, nightlyRate,
      }));
      if (err) setError(err);
      else onClose();
    } catch (err: unknown) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Unable to update guest contact.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Edit Stay · ${stay.guest}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="subtle" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="accent" iconLeft={CircleCheck} onClick={save} disabled={busy}>
            {busy ? 'Saving...' : 'Save changes'}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><FieldLabel htmlFor="edit-guest-name">Guest name</FieldLabel><input id="edit-guest-name" value={guestName} onChange={(e) => setGuestName(e.target.value)} className="field w-full" /></div>
          <div><FieldLabel htmlFor="edit-checkin">Check-in date</FieldLabel><input id="edit-checkin" type="date" value={checkInDate} onChange={(e) => setCheckInDate(e.target.value)} className="field w-full" /></div>
          <div><FieldLabel htmlFor="edit-checkout">Check-out date</FieldLabel><input id="edit-checkout" type="date" value={checkOutDate} min={addDays(checkInDate, 1)} onChange={(e) => setCheckOutDate(e.target.value)} className="field w-full" /></div>
          <div>
            <FieldLabel htmlFor="edit-phone">Phone number</FieldLabel>
            <input
              id="edit-phone"
              type="tel"
              value={guestPhone}
              onChange={(e) => setGuestPhone(e.target.value)}
              placeholder="10-digit Indian mobile (e.g. 9876543210)"
              className="field w-full"
              aria-invalid={tried && !contactOk}
            />
          </div>
          <div>
            <FieldLabel htmlFor="edit-email">Email address</FieldLabel>
            <input
              id="edit-email"
              type="email"
              value={guestEmail}
              onChange={(e) => setGuestEmail(e.target.value)}
              placeholder="e.g. guest@example.com"
              className="field w-full"
              aria-invalid={tried && !contactOk}
            />
          </div>
          <div>
            <IdTypeSelector
              idPrefix="edit"
              hotelSlug={currentHotelSlug}
              idTypes={idTypes}
              selectedName={idDocType}
              onSelectName={setIdDocType}
              onIdTypesChange={onIdTypesChange}
              onError={setError}
            />
          </div>
          <div><FieldLabel htmlFor="edit-id-number">ID document number</FieldLabel><input id="edit-id-number" value={idDocNumber} onChange={(e) => setIdDocNumber(e.target.value)} className="field w-full" /></div>
        </div>
        {tried && contactValidation.error && (
          <p role="alert" className="text-xs text-rose-400">
            {contactValidation.error}
          </p>
        )}
        {tried && (!guestName.trim() || !checkInDate || !checkOutDate || checkOutDate <= checkInDate) && <p role="alert" className="text-xs text-rose-400">Enter a guest name and valid check-in/check-out dates.</p>}
        {error && (
          <p role="alert" className="text-xs text-rose-400">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

function MoveDialog({
  stay,
  busy = false,
  onClose,
  onConfirm,
}: {
  stay: StayRecord;
  busy?: boolean;
  onClose: () => void;
  onConfirm: (toRoom: string, reason: string, roomType: string, roomTypeTag?: string) => void;
}) {
  const { state, currentHotelSlug } = useDemo();
  const typed = Boolean(currentHotelSlug);
  const reserved = new Set((state.frontDesk?.stays ?? []).filter((st) => st.status === 'expected').map((st) => st.room));
  const candidates = useMemo(
    () =>
      (state.frontDesk?.rooms ?? [])
        .filter((r) => !r.occupied && r.readiness === 'ready' && !r.dnd && r.no !== stay.room && !reserved.has(r.no))
        .sort((a, b) => a.no.localeCompare(b.no, undefined, { numeric: true })),
    [state.frontDesk?.rooms, stay.room, reserved],
  );

  const computedRooms = useMemo(
    () => getComputedRoomsAndFloors(state, undefined, currentHotelSlug).allRooms,
    [state, currentHotelSlug],
  );
  const metaByRoom = useMemo(() => {
    const m = new Map<string, { typeTag: string; typeFull: string }>();
    computedRooms.forEach((r) => m.set(r.no, { typeTag: (r.typeTag || '').toUpperCase(), typeFull: r.typeFull || '' }));
    return m;
  }, [computedRooms]);

  const [hotelRoomTypes, setHotelRoomTypes] = useState<RoomTypeDto[]>([]);
  const [typesLoading, setTypesLoading] = useState(typed);
  const [typesError, setTypesError] = useState<string | null>(null);

  useEffect(() => {
    if (!currentHotelSlug) return;
    let cancelled = false;
    fetchHotelRoomTypes(currentHotelSlug)
      .then((t) => {
        if (!cancelled) setHotelRoomTypes(t);
      })
      .catch((err: unknown) => {
        if (!cancelled) setTypesError(err instanceof Error ? err.message : 'Unable to load room types.');
      })
      .finally(() => {
        if (!cancelled) setTypesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentHotelSlug]);

  const typeOptions: RoomTypeDto[] = useMemo(() => {
    if (typed) return hotelRoomTypes;
    return ROOM_TYPES.map((t) => ({ tag: t.name, name: t.name, price: 0, roomCount: 0 }));
  }, [typed, hotelRoomTypes]);

  const [typeTag, setTypeTag] = useState('');
  const [toRoom, setToRoom] = useState('');
  const [includeReason, setIncludeReason] = useState(true);
  const [reason, setReason] = useState(MOVE_REASONS[0]);

  const activeType = useMemo(() => {
    if (typeTag) {
      return typeOptions.find((t) => t.tag === typeTag) ?? typeOptions[0];
    }
    if (typed) {
      const firstWithVacant = typeOptions.find((t) =>
        candidates.some((r) => metaByRoom.get(r.no)?.typeTag === t.tag.toUpperCase()),
      );
      if (firstWithVacant) return firstWithVacant;
    }
    return typeOptions[0];
  }, [typeTag, typeOptions, typed, candidates, metaByRoom]);

  const roomsForType = useMemo(() => {
    if (!typed) return candidates;
    if (!activeType) return [];
    const targetTag = activeType.tag.toUpperCase();
    return candidates.filter((r) => {
      const meta = metaByRoom.get(r.no);
      return meta?.typeTag === targetTag || meta?.typeFull.toLowerCase() === activeType.name.toLowerCase();
    });
  }, [typed, candidates, activeType, metaByRoom]);

  const activeRoom = roomsForType.some((r) => r.no === toRoom) ? toRoom : (roomsForType[0]?.no ?? '');
  const resolvedTypeName = activeType?.name ?? stay.roomType;
  const resolvedTypeTag = typed ? activeType?.tag : undefined;

  return (
    <Modal
      title={`Move ${stay.guest}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="subtle" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="accent"
            iconLeft={ArrowRightLeft}
            disabled={!activeRoom || busy}
            onClick={() => onConfirm(activeRoom, includeReason ? reason : '', resolvedTypeName, resolvedTypeTag)}
          >
            {busy ? 'Moving...' : 'Confirm move'}
          </Button>
        </>
      }
    >
      {candidates.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/15 px-3 py-6 text-center text-sm text-mist-300">No vacant, inspected rooms are available right now. Check the Rooms tab.</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="move-type">Room type</FieldLabel>
              <select
                id="move-type"
                value={activeType?.tag ?? ''}
                onChange={(e) => {
                  setTypeTag(e.target.value);
                  setToRoom('');
                }}
                className="field w-full"
                disabled={typeOptions.length === 0}
              >
                {typeOptions.length === 0 && (
                  <option value="">{typesLoading ? 'Loading room types...' : 'No room types'}</option>
                )}
                {typeOptions.map((t) => (
                  <option key={t.tag} value={t.tag}>
                    {t.name}
                    {typed && t.price > 0 ? ` · ${inr(t.price)} / night` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="move-room">New room (vacant)</FieldLabel>
              <select
                id="move-room"
                value={activeRoom}
                onChange={(e) => setToRoom(e.target.value)}
                className="field w-full"
                disabled={roomsForType.length === 0}
              >
                {roomsForType.length === 0 && <option value="">No vacant room of this type</option>}
                {roomsForType.map((r) => (
                  <option key={r.no} value={r.no}>
                    Room {r.no} · Floor {r.floor}
                    {!typed && catalogTypeName(r.no) ? ` · ${catalogTypeName(r.no)}` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {typesError && (
            <p role="alert" className="text-xs text-rose-400">
              {typesError}
            </p>
          )}
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="move-reason" className="text-xs font-medium text-mist-300">
                Reason
              </label>
              <button
                type="button"
                role="switch"
                aria-checked={includeReason}
                onClick={() => setIncludeReason((v) => !v)}
                className="inline-flex items-center gap-2 text-[11px] font-medium text-mist-300 hover:text-white cursor-pointer"
              >
                <span>{includeReason ? 'Remove Reason' : 'Add Reason'}</span>
                <span
                  className={cn(
                    'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors',
                    includeReason
                      ? 'border-amber-400/50 bg-amber-400/25'
                      : 'border-white/15 bg-white/10',
                  )}
                >
                  <span
                    className={cn(
                      'inline-block h-3.5 w-3.5 rounded-full transition-transform',
                      includeReason ? 'translate-x-4 bg-amber-300' : 'translate-x-0.5 bg-mist-400',
                    )}
                  />
                </span>
              </button>
            </div>
            {includeReason ? (
              <select
                id="move-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="field h-10 w-full"
              >
                {MOVE_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-xs text-mist-400">
                Reason removed — room move will proceed without a reason note.
              </p>
            )}
          </div>
          <p className="text-xs text-mist-400">
            The old room&apos;s guest QR session is revoked immediately, the folio and open requests move with the guest, and Housekeeping receives a turnover task.
          </p>
        </>
      )}
    </Modal>
  );
}

