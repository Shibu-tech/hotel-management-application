'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  ArrowRightLeft,
  BedDouble,
  CircleAlert,
  CircleCheck,
  LogIn,
  LogOut,
  Mail,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  User,
  UserCheck,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Panel';
import { FieldLabel, Modal } from '@/components/frontdesk/Modal';
import { READINESS_TONE } from '@/components/frontdesk/RoomsPanel';
import { ApiError } from '@/lib/authApi';
import {
  addHotelIdType,
  deleteHotelIdType,
  fetchHotelIdTypes,
  type GuestIdTypeDto,
} from '@/lib/hotelIdTypesApi';
import {
  checkInHotelStay,
  checkOutHotelStay,
  moveHotelStay,
  syncHotelStay,
  updateHotelFolioBalance,
  verifyHotelStayId,
} from '@/lib/hotelStaysApi';
import {
  READINESS_LABEL,
  addStay,
  checkIn,
  checkInBlocker,
  checkOut,
  checkoutBlockers,
  confirmFolioLinesPayment,
  decideEarlyCheckIn,
  inr,
  manualVerifyId,
  markRoomReady,
  moveRoom,
  resolveStayFolioLines,
  stayBalance,
  validateStayContact,
  type StayCategory,
} from '@/lib/frontDesk';
import { DEMO_TODAY, fmtDay, parseDemoDay } from '@/lib/bookings';
import { EARLY_CHECKIN_FEE, ROOM_TYPES, roomByNo, roomTypeById } from '@/lib/hotelCatalog';
import { useDemo } from '@/lib/store';
import { getComputedRoomsAndFloors } from '@/lib/inventoryRooms';
import { fetchHotelRoomTypes, type RoomTypeDto } from '@/lib/hotelRoomTypesApi';
import { cn } from '@/lib/utils';
import type { RoomRecord, StayRecord } from '@/types/demo';

type Filter = 'all' | 'arrivals' | 'inhouse' | 'departures';
type Dialog = { kind: 'verify' | 'checkout' | 'move'; stayId: string } | { kind: 'add' } | null;

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'All (Booked)' },
  { id: 'arrivals', label: 'Arrivals (Check In)' },
  { id: 'inhouse', label: 'In House' },
  { id: 'departures', label: 'Departures (Check Out)' },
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

export function StaysPanel({ initialFilter = 'all' }: { initialFilter?: Filter }) {
  const { state, fdAction, currentHotelSlug, notify } = useDemo();
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busyStayAction, setBusyStayAction] = useState(false);
  const [idTypes, setIdTypes] = useState<GuestIdTypeDto[]>(() => (currentHotelSlug ? [] : DEFAULT_FALLBACK_ID_TYPES));
  const [idTypesError, setIdTypesError] = useState<string | null>(null);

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

  const stays = state.frontDesk?.stays ?? [];
  const term = query.trim().toLowerCase();

  const matches = (st: StayRecord, f: Filter) => {
    if (f === 'arrivals') return st.status === 'expected';
    if (f === 'inhouse') return st.status === 'in_house';
    if (f === 'departures') return isDepartingToday(st);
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
      title="Stays"
      hint="Arrivals, in-house guests and departures"
      icon={UserCheck}
      action={
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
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
      <div role="group" aria-label="Filter stays" className="mb-4 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cn('rounded-full border px-3 py-1.5 text-xs font-semibold transition', filter === f.id ? 'chip-accent' : 'border-white/10 text-mist-300 hover:bg-white/5')}
          >
            {f.label} <span className="ml-0.5 tabular-nums opacity-70">{counts[f.id]}</span>
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-white/10 py-12 text-center">
          <BedDouble className="h-6 w-6 text-mist-500" aria-hidden />
          <p className="text-sm text-mist-300">{term ? `No stays match “${query}”.` : 'No stays in this view.'}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((st) => (
            <StayRow key={st.id} stay={st} onDialog={(kind) => setDialog({ kind, stayId: st.id })} />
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
          onConfirm={async (toRoom, reason, roomType) => {
            if (reason.trim().length < 3 || !toRoom) return;
            setBusyStayAction(true);
            try {
              if (currentHotelSlug) {
                const targetRoomObj = (state.frontDesk?.rooms ?? []).find((r) => r.no === toRoom);
                await moveHotelStay(currentHotelSlug, {
                  fromRoomNumber: dialogStay.room,
                  toRoomNumber: toRoom,
                  toFloor: targetRoomObj?.floor,
                  toTypeFull: roomType,
                  guestName: dialogStay.guest,
                  guestEmail: dialogStay.guestEmail,
                  guestPhone: dialogStay.guestPhone,
                  checkInDate: dialogStay.arrival,
                  checkOutDate: dialogStay.departure,
                  vip: Boolean(dialogStay.vip),
                });
              }
              if (!fdAction((s) => moveRoom(s, dialogStay.id, toRoom, reason, roomType))) setDialog(null);
            } catch (err: unknown) {
              notify(err instanceof ApiError || err instanceof Error ? err.message : 'Room move failed on server.');
            } finally {
              setBusyStayAction(false);
            }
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
  if (stay.arrivalDate && stay.arrivalDate > DEMO_TODAY) return `Arrives ${fmtDay(stay.arrivalDate)}`;
  if (!idIsVerified(stay)) return 'Verify ID first';
  if (!room) return `Room ${stay.room} not found`;
  if (room.occupied) return `Room ${room.no} is occupied`;
  if (room.readiness !== 'ready') return `Room ${room.no} must be Ready`;
  return 'Not ready yet';
}

function StayRow({ stay, onDialog }: { stay: StayRecord; onDialog: (kind: 'verify' | 'checkout' | 'move') => void }) {
  const { state, fdAction, currentHotelSlug, notify } = useDemo();
  const [cleanerAssigned, setCleanerAssigned] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const room = (state.frontDesk?.rooms ?? []).find((r) => r.no === stay.room);
  const arriving = stay.status === 'expected';
  const blocker = arriving ? checkInBlocker(state, stay) : null;
  const hint = checkInHint(stay, room, blocker);
  const roomReady = Boolean(room && room.readiness === 'ready' && !room.occupied);
  const balance = stayBalance(state, stay);
  const early = stay.earlyCheckIn && stay.earlyCheckIn.status !== 'declined' ? stay.earlyCheckIn : undefined;
  const verified = idIsVerified(stay);

  async function handleCheckInClick() {
    if (blocker !== null || checkingIn) return;
    setCheckingIn(true);
    try {
      if (currentHotelSlug) {
        if (!stay.guestEmail && !stay.guestPhone) {
          await checkInHotelStay(currentHotelSlug, stay.room);
        } else {
          // Ensure room & contact exist on backend before checking in
          await syncHotelStay(currentHotelSlug, {
            roomNumber: stay.room,
            floor: room?.floor,
            typeFull: stay.roomType,
            guestName: stay.guest,
            guestEmail: stay.guestEmail,
            guestPhone: stay.guestPhone,
            category: 'in_house',
            bookingRef: stay.bookingRef,
            vip: Boolean(stay.vip),
            idDocType: stay.idDocType,
            idDocNumber: stay.idDocNumber,
            earlyCheckIn: Boolean(stay.earlyCheckIn),
            earlyCheckInFee: stay.earlyCheckIn?.fee,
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
    <li className="work-row" data-priority={stay.vip ? 'vip' : 'normal'}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white">
            {stay.guest}
            {stay.vip && <Badge tone="accent">VIP</Badge>}
          </h3>
          <p className="mt-0.5 text-xs text-mist-400">
            Room {stay.room} · {stay.roomType} · {stay.nights} night{stay.nights === 1 ? '' : 's'} ·{' '}
            {arriving ? `Arrives ${stay.arrival}` : stay.status === 'in_house' ? `Departs ${stay.departure}` : `Left ${stay.departure}`}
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
                {early && (
                  <Badge tone="info">Early check-in · {inr(early.fee)}</Badge>
                )}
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
              {early?.status === 'pending' && (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!roomReady}
                    title={roomReady ? undefined : `Room ${stay.room} must be Ready before early check-in can be approved`}
                    onClick={() => fdAction((s) => decideEarlyCheckIn(s, stay.id, true))}
                  >
                    Approve early · {inr(early.fee)}
                  </Button>
                  <Button size="sm" variant="subtle" onClick={() => fdAction((s) => decideEarlyCheckIn(s, stay.id, false))}>
                    Decline early
                  </Button>
                </>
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

function IdTypeSelector({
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
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);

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
    onError(null);
    try {
      const created = await addHotelIdType(hotelSlug, clean);
      const next = [...idTypes.filter((t) => t.id !== created.id), created].sort((a, b) => a.name.localeCompare(b.name));
      onIdTypesChange(next);
      onSelectName(created.name);
      setNewName('');
      setShowAdd(false);
    } catch (err: unknown) {
      onError(err instanceof ApiError || err instanceof Error ? err.message : 'Unable to add ID type.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!hotelSlug || !selectedObj || selectedObj.id <= 0 || busy) return;
    setBusy(true);
    onError(null);
    try {
      await deleteHotelIdType(hotelSlug, selectedObj.id);
      const next = idTypes.filter((t) => t.id !== selectedObj.id);
      onIdTypesChange(next);
      onSelectName(next[0]?.name ?? '');
    } catch (err: unknown) {
      onError(err instanceof ApiError || err instanceof Error ? err.message : 'Unable to delete ID type.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between mb-1">
        <FieldLabel htmlFor={`${idPrefix}-id-type`}>ID type</FieldLabel>
        {hotelSlug && (
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="text-amber-300 hover:text-amber-200 font-semibold cursor-pointer"
            >
              {showAdd ? 'Cancel' : '+ Add ID type'}
            </button>
            {selectedObj && selectedObj.id > 0 && idTypes.length > 1 && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={busy}
                title={`Delete ${selectedObj.name}`}
                className="text-rose-400 hover:text-rose-300 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
      </div>
      <select
        id={`${idPrefix}-id-type`}
        value={activeName}
        onChange={(e) => onSelectName(e.target.value)}
        className="field w-full"
      >
        {mergedOptions.length === 0 && <option value="">Loading...</option>}
        {mergedOptions.map((opt) => (
          <option key={opt.id} value={opt.name}>
            {opt.name}
          </option>
        ))}
      </select>
      {showAdd && (
        <div className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New ID type (e.g. PAN Card)"
            className="field flex-1 text-xs"
          />
          <Button size="sm" variant="accent" onClick={handleAdd} disabled={busy || newName.trim().length < 2}>
            {busy ? 'Saving...' : 'Save'}
          </Button>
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
      description="Record the guest's government ID details on arrival to mark them ID Verified."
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
            <FieldLabel htmlFor="id-number">ID number</FieldLabel>
            <input
              id="id-number"
              value={docNumber}
              onChange={(e) => setDocNumber(e.target.value)}
              placeholder="Enter document number"
              className="field w-full"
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
  const stays = state.frontDesk?.stays ?? [];
  const typed = Boolean(currentHotelSlug);
  const eligible = useMemo(
    () =>
      rooms
        .filter((r) => !r.occupied && r.readiness !== 'out_of_order' && !stays.some((st) => st.room === r.no && st.status !== 'checked_out'))
        .sort((a, b) => a.no.localeCompare(b.no, undefined, { numeric: true })),
    [rooms, stays],
  );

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
  const typeOptions: RoomTypeDto[] = typed ? hotelRoomTypes : ROOM_TYPES.map((t) => ({ tag: t.name, name: t.name, price: 0, roomCount: 0 }));

  // Guest ID types shared with StaysPanel
  const [idDocType, setIdDocType] = useState('');
  const [idDocNumber, setIdDocNumber] = useState('');

  useEffect(() => {
    void onOpenRefreshIdTypes();
  }, []);

  const [guest, setGuest] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [typeTag, setTypeTag] = useState('');
  const [room, setRoom] = useState('');
  const [category, setCategory] = useState<StayCategory>('in_house');
  const [roomStatus, setRoomStatus] = useState<'ready' | 'inspection_pending'>('ready');
  const [earlyCheckIn, setEarlyCheckIn] = useState(false);
  const [vip, setVip] = useState(false);
  const [tried, setTried] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedIdTypeObj = idTypes.find((t) => t.name === idDocType) ?? idTypes[0];
  const activeIdTypeName = selectedIdTypeObj?.name ?? '';

  const activeType = useMemo(() => {
    if (typeTag) {
      return typeOptions.find((t) => t.tag === typeTag) ?? typeOptions[0];
    }
    if (typed) {
      const firstAvailable = typeOptions.find(
        (t) => t.price > 0 && eligible.some((r) => tagByRoom.get(r.no) === t.tag.toUpperCase()),
      );
      if (firstAvailable) return firstAvailable;
    }
    return typeOptions[0];
  }, [typeTag, typeOptions, typed, eligible, tagByRoom]);
  const roomType = activeType?.name ?? '';
  const roomsForType = typed ? eligible.filter((r) => tagByRoom.get(r.no) === (activeType?.tag ?? '').toUpperCase()) : eligible;
  const activeRoom = roomsForType.some((r) => r.no === room) ? room : (roomsForType[0]?.no ?? '');
  const price = typed ? (activeType?.price ?? 0) : 0;
  const priceMissing = typed && price <= 0;
  const earlyFeeAmount = earlyCheckIn ? EARLY_CHECKIN_FEE : 0;
  const totalRoomFolioCharge = price + earlyFeeAmount;

  const isArriving = category === 'arriving';
  const guestOk = guest.trim().length >= 2;
  const contactValidation = validateStayContact(guestEmail, guestPhone);
  const contactOk = !contactValidation.error;
  const idNumberTrimmed = idDocNumber.trim();
  const idRequiredAndMissing = !isArriving && (!activeIdTypeName || idNumberTrimmed.length < 4);
  const idPartialMissing = isArriving && idNumberTrimmed.length > 0 && idNumberTrimmed.length < 4;

  async function submit() {
    setTried(true);
    setError(null);
    if (!guestOk || !contactOk || idRequiredAndMissing || idPartialMissing || !activeRoom || !activeType || priceMissing || submitting) return;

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
          category,
          readiness: category === 'arriving' ? roomStatus : 'ready',
          vip,
          idDocType: activeIdTypeName || undefined,
          idDocNumber: idNumberTrimmed || undefined,
          earlyCheckIn,
          earlyCheckInFee: earlyCheckIn ? EARLY_CHECKIN_FEE : undefined,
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
          category,
          roomStatus,
          idDocType: activeIdTypeName || undefined,
          idDocNumber: idNumberTrimmed || undefined,
          earlyCheckIn,
          folioBalance: price,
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

  return (
    <Modal
      title="Add Stay"
      description="Register guest details for their assigned room. Phone number or email (either or both) enables passwordless QR Guest Portal login."
      onClose={onClose}
      footer={
        <>
          <Button variant="subtle" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="accent" iconLeft={Plus} disabled={eligible.length === 0 || !activeRoom || !activeType || priceMissing || submitting} onClick={submit}>
            {submitting ? 'Registering...' : 'Add stay'}
          </Button>
        </>
      }
    >
      {eligible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/15 px-3 py-6 text-center text-sm text-mist-300">No vacant rooms are free to assign right now. Check out a guest or add rooms in the Rooms tab.</p>
      ) : (
        <div className="space-y-4 text-sm">
          <div>
            <FieldLabel htmlFor="add-guest">Guest name</FieldLabel>
            <input id="add-guest" value={guest} onChange={(e) => setGuest(e.target.value)} placeholder="e.g. Anya Sharma" className="field w-full" aria-invalid={tried && !guestOk} />
            {tried && !guestOk && <p className="mt-1 text-xs text-rose-400">Enter the guest name.</p>}
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">Room QR Login Contact</span>
              <span className="text-[11px] text-amber-300">Phone OR Email required (one or both)</span>
            </div>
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
                disabled={typeOptions.length === 0}
              >
                {typeOptions.length === 0 && <option value="">{typesLoading ? 'Loading room types...' : 'No room types'}</option>}
                {typeOptions.map((t) => (
                  <option key={t.tag} value={t.tag}>
                    {t.name}
                    {typed ? (t.price > 0 ? ` · ${inr(t.price)} / night` : ' · price not set') : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="add-room">Room number (vacant)</FieldLabel>
              <select id="add-room" value={activeRoom} onChange={(e) => setRoom(e.target.value)} className="field w-full" disabled={roomsForType.length === 0}>
                {roomsForType.length === 0 && <option value="">No vacant room of this type</option>}
                {roomsForType.map((r) => (
                  <option key={r.no} value={r.no}>
                    Room {r.no} · Floor {r.floor}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {typed && !typesLoading && typeOptions.length === 0 && (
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

          <div>
            <FieldLabel>Stay category</FieldLabel>
            <Seg
              value={category}
              onChange={(id) => setCategory(id as StayCategory)}
              options={[
                { id: 'arriving', label: 'Arriving' },
                { id: 'in_house', label: 'Arrived' },
              ]}
            />
          </div>

          {/* Guest ID Document Box */}
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">Guest ID Verification</span>
              <span className={cn('text-[11px]', isArriving ? 'text-mist-400' : 'text-amber-300')}>
                {isArriving ? 'Optional while arriving (shows ID Check Needed if skipped)' : 'Required for Arrived guest'}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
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
                <FieldLabel htmlFor="add-id-number">
                  ID number {isArriving ? '(optional)' : '*'}
                </FieldLabel>
                <input
                  id="add-id-number"
                  value={idDocNumber}
                  onChange={(e) => setIdDocNumber(e.target.value)}
                  placeholder="e.g. XXXX-XXXX-1234"
                  className="field w-full"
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

          {isArriving && (
            <div>
              <FieldLabel>Initial room status</FieldLabel>
              <Seg
                value={roomStatus}
                onChange={(id) => setRoomStatus(id as typeof roomStatus)}
                options={[
                  { id: 'ready', label: 'Ready' },
                  { id: 'inspection_pending', label: 'Awaiting Inspection' },
                ]}
              />
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel>Room charge (added to folio)</FieldLabel>
              <div className="field flex w-full items-center justify-between">
                <span className="font-semibold tabular-nums text-white">
                  {totalRoomFolioCharge > 0 ? inr(totalRoomFolioCharge) : '—'}
                </span>
                <span className="text-[11px] text-mist-400">
                  {earlyCheckIn && price > 0 ? `${inr(price)} + ${inr(EARLY_CHECKIN_FEE)} early` : 'fixed by room type'}
                </span>
              </div>
            </div>
            <div className="flex flex-col justify-end gap-2.5 pb-1">
              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-mist-200">
                <input
                  type="checkbox"
                  checked={earlyCheckIn}
                  onChange={(e) => setEarlyCheckIn(e.target.checked)}
                  className="h-4 w-4"
                />
                <span>Early Check-In (+{inr(EARLY_CHECKIN_FEE)} added to folio)</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-mist-200">
                <input type="checkbox" checked={vip} onChange={(e) => setVip(e.target.checked)} className="h-4 w-4" />
                <span>VIP guest</span>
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

function CheckoutDialog({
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
  const [selectedFolioIds, setSelectedFolioIds] = useState<Record<string, boolean>>({});

  const customRoomBalance = parseFloat(
    String((state.customRooms ?? []).find((cr) => cr.no === stay.room)?.folioBalance || '').replace(/[^0-9.]/g, ''),
  );
  const lines = resolveStayFolioLines(
    state,
    stay.room,
    stay,
    Number.isFinite(customRoomBalance) ? customRoomBalance : undefined,
  );
  const totalCharges = lines.reduce((sum, l) => sum + (Number.isFinite(l.amount) ? l.amount : 0), 0);
  const paidFromLines = lines
    .filter((l) => l.paid)
    .reduce((sum, l) => sum + (Number.isFinite(l.amount) ? l.amount : 0), 0);
  const paidAmount = Math.max(paidFromLines, stay.paid ?? 0);
  const allSettled = totalCharges > 0 && paidAmount >= totalCharges;
  const unpaidLines = allSettled ? [] : lines.filter((l) => !l.paid);
  const paidLines = allSettled ? lines : lines.filter((l) => l.paid);
  const selectedLines = unpaidLines.filter((l) => selectedFolioIds[l.id]);
  const selectedAmount = Math.round(selectedLines.reduce((sum, l) => sum + l.amount, 0) * 100) / 100;
  const outstanding = Math.max(0, Math.round((totalCharges - paidAmount) * 100) / 100);
  const projectedPaid = Math.min(totalCharges, Math.round((paidAmount + selectedAmount) * 100) / 100);
  const projectedBalance = Math.max(0, Math.round((totalCharges - projectedPaid) * 100) / 100);

  const blockers = checkoutBlockers(state, stay);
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

  const handleConfirmFolioPayment = () => {
    if (selectedLines.length === 0) return;
    const ids = selectedLines.map((l) => l.id);
    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    let balanceForBackend = '';

    fdAction((s) => {
      const currentLines = resolveStayFolioLines(
        s,
        stay.room,
        stay,
        Number.isFinite(customRoomBalance) ? customRoomBalance : undefined,
      );
      const { result, nextBalanceLabel } = confirmFolioLinesPayment(
        s,
        stay.room,
        currentLines,
        ids,
        nowLabel,
      );
      balanceForBackend = nextBalanceLabel;
      return result;
    });

    setSelectedFolioIds({});

    if (currentHotelSlug && balanceForBackend) {
      updateHotelFolioBalance(currentHotelSlug, stay.room, balanceForBackend).catch(() => {
        // Local state already updated; backend sync is best-effort
      });
    }
  };

  return (
    <Modal
      title={`Folio & checkout · Room ${stay.room}`}
      description={`${stay.guest}. Check bills one by one or all at once, confirm payment, then confirm departure.`}
      onClose={onClose}
      footer={
        <>
          <Button variant="subtle" onClick={onClose} disabled={busy}>
            Close
          </Button>
          <Button variant="accent" iconLeft={LogOut} disabled={hasOutstanding || busy} onClick={onCheckout}>
            {busy ? 'Checking out...' : 'Confirm Departure & Check Out'}
          </Button>
        </>
      }
    >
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

        {/* Unpaid Itemized Bills (check one-by-one or all at once) */}
        <div className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.02]">
          <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.02] px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-mist-400">
            <span>Unpaid Bills (Check to Collect)</span>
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
          ) : unpaidLines.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs font-semibold text-emerald-400">
              All folio bills are paid and settled.
            </div>
          ) : (
            <ul className="divide-y divide-white/[0.08] text-sm">
              {unpaidLines.map((l) => {
                const isChecked = Boolean(selectedFolioIds[l.id]);
                return (
                  <li key={l.id}>
                    <label
                      className={cn(
                        'flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 transition',
                        isChecked ? 'bg-emerald-500/[0.08]' : 'hover:bg-white/[0.03]',
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleLine(l.id)}
                          className="h-4 w-4 cursor-pointer rounded border-white/25 bg-white/5 accent-emerald-500"
                        />
                        <span className="min-w-0 text-mist-200">
                          {l.label}
                          {l.disputed && (
                            <span className="ml-2 align-middle">
                              <Badge tone="warning">Disputed</Badge>
                            </span>
                          )}
                        </span>
                      </div>
                      <span className="shrink-0 font-medium tabular-nums text-white">{inr(l.amount)}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Paid Section & Confirm Payment */}
        {(paidLines.length > 0 || selectedLines.length > 0) && (
          <div className="overflow-hidden rounded-xl border border-emerald-500/25 bg-emerald-500/[0.04]">
            <div className="flex items-center justify-between border-b border-emerald-500/20 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              <span>Paid Section</span>
              <span>
                {inr(projectedPaid)} / {inr(totalCharges)}
              </span>
            </div>
            <ul className="divide-y divide-emerald-500/15 text-xs">
              {selectedLines.map((l) => (
                <li key={`sel-${l.id}`} className="flex items-center justify-between gap-3 bg-amber-500/[0.06] px-3 py-2">
                  <span className="flex min-w-0 items-center gap-1.5 font-semibold text-white">
                    <span className="truncate">{l.label}</span>
                    <Badge tone="warning">Selected</Badge>
                  </span>
                  <span className="shrink-0 font-bold tabular-nums text-amber-300">+{inr(l.amount)}</span>
                </li>
              ))}
              {paidLines.map((l) => (
                <li key={`paid-${l.id}`} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-mist-200">
                      <span className="truncate">{l.label}</span>
                      <Badge tone="success">Paid</Badge>
                    </div>
                    {l.paidAt && <div className="text-[11px] text-mist-400">Confirmed at {l.paidAt}</div>}
                  </div>
                  <span className="shrink-0 font-bold tabular-nums text-emerald-300">{inr(l.amount)}</span>
                </li>
              ))}
            </ul>

            {selectedLines.length > 0 && (
              <div className="flex items-center justify-between gap-3 border-t border-emerald-500/20 bg-white/[0.02] p-3">
                <div className="text-xs text-mist-200">
                  Collect <strong className="text-emerald-300">{inr(selectedAmount)}</strong> ({selectedLines.length} item{selectedLines.length === 1 ? '' : 's'})
                </div>
                <Button variant="accent" size="sm" iconLeft={CircleCheck} onClick={handleConfirmFolioPayment} disabled={busy}>
                  Confirm Payment
                </Button>
              </div>
            )}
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
    </Modal>
  );
}

function MoveDialog({ stay, busy = false, onClose, onConfirm }: { stay: StayRecord; busy?: boolean; onClose: () => void; onConfirm: (toRoom: string, reason: string, roomType: string) => void }) {
  const { state } = useDemo();
  const reserved = new Set((state.frontDesk?.stays ?? []).filter((st) => st.status === 'expected').map((st) => st.room));
  const candidates = (state.frontDesk?.rooms ?? []).filter((r) => !r.occupied && r.readiness === 'ready' && !r.dnd && r.no !== stay.room && !reserved.has(r.no));
  const [toRoom, setToRoom] = useState(candidates[0]?.no ?? '');
  const [roomType, setRoomType] = useState(candidates[0] ? (catalogTypeName(candidates[0].no) ?? stay.roomType) : stay.roomType);
  const [reason, setReason] = useState(MOVE_REASONS[0]);
  const typeNames = ROOM_TYPES.map((t) => t.name);
  const typeOptions = typeNames.includes(roomType) ? typeNames : [roomType, ...typeNames];

  function pickRoom(no: string) {
    setToRoom(no);
    const t = catalogTypeName(no);
    if (t) setRoomType(t);
  }

  return (
    <Modal
      title={`Move ${stay.guest}`}
      description={`Currently in Room ${stay.room} (${stay.roomType}). Only vacant, inspected rooms can be assigned.`}
      onClose={onClose}
      footer={
        <>
          <Button variant="subtle" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="accent" iconLeft={ArrowRightLeft} disabled={!toRoom || busy} onClick={() => onConfirm(toRoom, reason, roomType)}>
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
              <FieldLabel htmlFor="move-room">New room</FieldLabel>
              <select id="move-room" value={toRoom} onChange={(e) => pickRoom(e.target.value)} className="field w-full">
                {candidates.map((r) => (
                  <option key={r.no} value={r.no}>
                    Room {r.no} · Floor {r.floor}
                    {catalogTypeName(r.no) ? ` · ${catalogTypeName(r.no)}` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="move-type">Room type</FieldLabel>
              <select id="move-type" value={roomType} onChange={(e) => setRoomType(e.target.value)} className="field w-full">
                {typeOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <FieldLabel htmlFor="move-reason">Reason</FieldLabel>
            <select id="move-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="field w-full">
              {MOVE_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <p className="text-xs text-mist-400">
            The old room&apos;s guest QR session is revoked immediately, the folio and open requests move with the guest, and Housekeeping receives a turnover task.
          </p>
        </>
      )}
    </Modal>
  );
}

