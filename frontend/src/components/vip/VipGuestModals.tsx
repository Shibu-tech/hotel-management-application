'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Clock,
  Crown,
  FileText,
  Mail,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { FieldLabel, Modal } from '@/components/frontdesk/Modal';
import { ApiError } from '@/lib/authApi';
import { addDays, fmtDay, fmtLong, nightsBetween } from '@/lib/bookings';
import {
  addStay,
  inr,
  realTodayIso,
  resolveStayFolioLines,
  validateStayContact,
  type StayCategory,
} from '@/lib/frontDesk';
import { ROOM_TYPES } from '@/lib/hotelCatalog';
import type { GuestIdTypeDto } from '@/lib/hotelIdTypesApi';
import { fetchHotelRoomTypes, type RoomTypeDto } from '@/lib/hotelRoomTypesApi';
import { getComputedRoomsAndFloors } from '@/lib/inventoryRooms';
import { useDemo } from '@/lib/store';
import { cn, money } from '@/lib/utils';
import { registerHotelVipGuest } from '@/lib/vipGuestsApi';
import type { DemoState, StayRecord, VipGuestRecord } from '@/types/demo';

export interface VipDetailedProfile {
  id: string;
  guestId: string;
  guest: string;
  room: string;
  roomType: string;
  vipTag: string;
  memberSince: string;
  phone: string;
  email: string;
  currentStay: {
    arrival: string;
    departure: string;
    nights: number;
    status: string;
    roomRatePerNight: number;
  };
  roomPreferences: string;
  foodPreferences: string;
  notes: string;
  gmProtocol?: string;
  verifiedBy?: string;
  totalCharged: number;
  totalPaid: number;
  outstandingBalance: number;
  timeline: Array<{
    at: string;
    action: string;
    staff: string;
  }>;
}

export interface RegisterVipPrefill {
  guestName?: string;
  contactPhone?: string;
  contactEmail?: string;
  typeTag?: string;
  roomNo?: string;
  checkInDate?: string;
  checkOutDate?: string;
  category?: StayCategory;
  roomStatus?: 'ready' | 'inspection_pending';
  idDocType?: string;
  idDocNumber?: string;
  earlyCheckIn?: boolean;
  bookingRef?: string;
}

export function buildVipProfileFromStay(
  stay: StayRecord,
  state: DemoState,
  vipRecord?: VipGuestRecord,
): VipDetailedProfile {
  const customRoom = (state.customRooms ?? []).find((cr) => cr.no === stay.room);
  const customBalance = parseFloat(
    String(customRoom?.folioBalance || vipRecord?.folioBalance || '').replace(/[^0-9.]/g, ''),
  );
  const lines = resolveStayFolioLines(
    state,
    stay.room,
    stay,
    Number.isFinite(customBalance) ? customBalance : undefined,
  );
  const totalCharged = lines.reduce((sum, l) => sum + (Number.isFinite(l.amount) ? l.amount : 0), 0);
  const paidFromLines = lines
    .filter((l) => l.paid)
    .reduce((sum, l) => sum + (Number.isFinite(l.amount) ? l.amount : 0), 0);
  const totalPaid =
    stay.status === 'checked_out' ? Math.max(totalCharged, stay.paid ?? 0) : Math.max(paidFromLines, stay.paid ?? 0);
  const outstandingBalance = Math.max(0, Math.round((totalCharged - totalPaid) * 100) / 100);
  const nights = Math.max(1, stay.nights || 1);

  return {
    id: stay.id,
    guestId: stay.memberCode || vipRecord?.memberCode || stay.bookingRef || `VIP-${stay.room}`,
    guest: stay.guest,
    room: stay.room,
    roomType: stay.roomType,
    vipTag: 'VIP',
    memberSince: vipRecord?.createdAt ? vipRecord.createdAt.slice(0, 10) : 'Current Stay',
    phone: stay.guestPhone || customRoom?.guestPhone || vipRecord?.guestPhone || '—',
    email: stay.guestEmail || customRoom?.guestEmail || vipRecord?.guestEmail || '—',
    currentStay: {
      arrival: stay.arrival || vipRecord?.checkInDate || '—',
      departure: stay.departure || vipRecord?.checkOutDate || '—',
      nights,
      status:
        stay.status === 'expected'
          ? 'Arriving'
          : stay.status === 'checked_out'
            ? 'Checked Out'
            : stay.departsToday
              ? 'In-House · Departing Today'
              : 'In-House',
      roomRatePerNight: totalCharged > 0 ? Math.round(totalCharged / nights) : 0,
    },
    roomPreferences:
      vipRecord?.roomPreferences ||
      stay.preferencesSummary ||
      customRoom?.preferences ||
      'No special room preferences recorded',
    foodPreferences: vipRecord?.foodPreferences || stay.dietarySummary || 'No special dietary notes recorded',
    notes: vipRecord?.notes || stay.milestone || 'VIP guest stay.',
    gmProtocol: vipRecord?.gmProtocol || stay.gmStatus || 'VIP Protocol Active',
    verifiedBy: vipRecord?.verifiedBy || stay.verifiedBy || 'Front Desk',
    totalCharged,
    totalPaid,
    outstandingBalance,
    timeline: [
      {
        at: stay.arrival || 'Check-In',
        action:
          stay.status === 'checked_out'
            ? 'VIP Stay Registered & Checked Out'
            : stay.status === 'expected'
              ? 'VIP Arrival Registered'
              : 'VIP Stay Active in Hotel',
        staff: vipRecord?.verifiedBy || stay.verifiedBy || 'Front Desk',
      },
    ],
  };
}

export function RegisterVipMemberModal({
  prefill,
  verifiedByLabel = 'Front Desk',
  idTypes,
  onIdTypesChange,
  onClose,
  onSuccess,
  renderIdTypeSelector,
}: {
  prefill?: RegisterVipPrefill;
  verifiedByLabel?: string;
  idTypes: GuestIdTypeDto[];
  onIdTypesChange?: (next: GuestIdTypeDto[]) => void;
  onClose: () => void;
  onSuccess?: () => void;
  renderIdTypeSelector?: (args: {
    selectedName: string;
    onSelectName: (name: string) => void;
    onError: (msg: string | null) => void;
  }) => ReactNode;
}) {
  const { state, fdAction, currentHotelSlug } = useDemo();
  const typed = Boolean(currentHotelSlug);

  const reserved = useMemo(
    () =>
      new Set(
        (state.frontDesk?.stays ?? [])
          .filter((st) => st.status === 'expected')
          .map((st) => st.room),
      ),
    [state.frontDesk?.stays],
  );
  const rooms = state.frontDesk?.rooms ?? [];
  const eligible = useMemo(
    () =>
      rooms
        .filter((r) => !r.occupied && r.readiness !== 'out_of_order' && !reserved.has(r.no))
        .sort((a, b) => a.no.localeCompare(b.no, undefined, { numeric: true })),
    [rooms, reserved],
  );

  const computedRooms = useMemo(
    () => getComputedRoomsAndFloors(state, undefined, currentHotelSlug).allRooms,
    [state, currentHotelSlug],
  );
  const tagByRoom = useMemo(() => {
    const m = new Map<string, string>();
    computedRooms.forEach((r) => m.set(r.no, (r.typeTag || '').toUpperCase()));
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

  const typeOptions: RoomTypeDto[] = typed
    ? hotelRoomTypes
    : ROOM_TYPES.map((t) => ({ tag: t.name, name: t.name, price: 0, roomCount: 0 }));

  const [guestName, setGuestName] = useState(prefill?.guestName ?? '');
  const [contactPhone, setContactPhone] = useState(prefill?.contactPhone ?? '');
  const [contactEmail, setContactEmail] = useState(prefill?.contactEmail ?? '');
  const [checkInDate, setCheckInDate] = useState(() => prefill?.checkInDate || realTodayIso());
  const [checkOutDate, setCheckOutDate] = useState(() =>
    prefill?.checkOutDate && (!prefill?.checkInDate || prefill.checkOutDate > prefill.checkInDate)
      ? prefill.checkOutDate
      : addDays(prefill?.checkInDate || realTodayIso(), 1),
  );
  const [typeTag, setTypeTag] = useState(prefill?.typeTag ?? '');
  const [roomNo, setRoomNo] = useState(prefill?.roomNo ?? '');
  const [category, setCategory] = useState<StayCategory>(prefill?.category ?? 'in_house');
  const [roomStatus, setRoomStatus] = useState<'ready' | 'inspection_pending'>(prefill?.roomStatus ?? 'ready');
  const [idDocType, setIdDocType] = useState(prefill?.idDocType ?? '');
  const [idDocNumber, setIdDocNumber] = useState(prefill?.idDocNumber ?? '');
  const [roomPreferences, setRoomPreferences] = useState('');
  const [foodPreferences, setFoodPreferences] = useState('');
  const [note, setNote] = useState('');
  const [confirmStep, setConfirmStep] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedIdTypeObj = idTypes.find((t) => t.name === idDocType) ?? idTypes[0];
  const activeIdTypeName = selectedIdTypeObj?.name ?? idDocType;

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
  const roomsForType = typed
    ? eligible.filter((r) => tagByRoom.get(r.no) === (activeType?.tag ?? '').toUpperCase())
    : eligible;
  const activeRoom = roomsForType.some((r) => r.no === roomNo) ? roomNo : (roomsForType[0]?.no ?? '');
  const dateRangeOk = Boolean(checkInDate && checkOutDate && checkOutDate > checkInDate);
  const stayNights = dateRangeOk ? Math.max(1, nightsBetween(checkInDate, checkOutDate)) : 1;
  const price = typed ? (activeType?.price ?? 0) : 0;
  const priceMissing = typed && price <= 0;
  const roomChargeForNights = price * stayNights;
  const totalRoomFolioCharge = roomChargeForNights;

  const isArriving = category === 'arriving';
  const contactValidation = validateStayContact(contactEmail, contactPhone);
  const idNumberTrimmed = idDocNumber.trim();

  const handleContinue = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (guestName.trim().length < 2) {
      setError('Guest name must be at least 2 characters.');
      return;
    }
    if (contactValidation.error) {
      setError(contactValidation.error);
      return;
    }
    if (!activeType || !activeRoom) {
      setError('Select a room type and a vacant room number.');
      return;
    }
    if (priceMissing) {
      setError(`Set a nightly price for ${activeType.name} under Manage Rooms → Room Types first.`);
      return;
    }
    if (!dateRangeOk) {
      setError('Check-Out date must be after Check-In date.');
      return;
    }
    if (!isArriving && (!activeIdTypeName || idNumberTrimmed.length < 4)) {
      setError('Select an ID type and enter a valid ID number (min 4 characters) for an Arrived VIP guest.');
      return;
    }
    if (isArriving && idNumberTrimmed.length > 0 && idNumberTrimmed.length < 4) {
      setError('Enter at least 4 characters for the ID number, or leave it blank to verify later.');
      return;
    }
    setConfirmStep(true);
  };

  const handleConfirmRegister = async () => {
    if (!activeRoom || !activeType || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const roomObj = rooms.find((r) => r.no === activeRoom);
      let backendBookingRef = prefill?.bookingRef;
      let memberCode: string | undefined;

      if (currentHotelSlug) {
        const created = await registerHotelVipGuest(currentHotelSlug, {
          guestName: guestName.trim(),
          guestEmail: contactValidation.email,
          guestPhone: contactValidation.phone,
          roomNumber: activeRoom,
          floor: roomObj?.floor,
          typeTag: activeType.tag,
          typeFull: roomType,
          category: category === 'arriving' ? 'arriving' : 'in_house',
          readiness: category === 'arriving' ? roomStatus : 'ready',
          checkInDate: fmtLong(checkInDate),
          checkOutDate: fmtLong(checkOutDate),
          duration: `${stayNights} Night${stayNights === 1 ? '' : 's'} · 1 Guest`,
          nights: stayNights,
          bookingRef: prefill?.bookingRef,
          idDocType: activeIdTypeName || undefined,
          idDocNumber: idNumberTrimmed || undefined,
          roomPreferences: roomPreferences.trim() || undefined,
          foodPreferences: foodPreferences.trim() || undefined,
          notes: note.trim() || undefined,
          verifiedBy: verifiedByLabel,
        });
        backendBookingRef = created.stayRef || backendBookingRef;
        memberCode = created.memberCode;
      }

      const fdErr = fdAction((s) =>
        addStay(s, {
          guest: guestName.trim(),
          guestEmail: contactValidation.email,
          guestPhone: contactValidation.phone,
          bookingRef: backendBookingRef,
          room: activeRoom,
          roomType,
          arrivalDate: checkInDate,
          departureDate: checkOutDate,
          nights: stayNights,
          category,
          roomStatus,
          idDocType: activeIdTypeName || undefined,
          idDocNumber: idNumberTrimmed || undefined,
          earlyCheckIn: false,
          folioBalance: roomChargeForNights,
          vip: true,
          vipTier: 'VIP',
          roomPreferences: roomPreferences.trim() || undefined,
          foodPreferences: foodPreferences.trim() || undefined,
          notes: note.trim() || undefined,
          verifiedBy: verifiedByLabel,
          memberCode,
        }),
      );
      if (fdErr) {
        setError(fdErr);
        return;
      }
      onSuccess?.();
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'Unable to register VIP guest on server.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={confirmStep ? 'Confirm VIP Registration' : 'Register New VIP Member'}
      onClose={onClose}
      backdropClassName="bg-black/65 backdrop-blur-xs"
      footer={
        confirmStep ? (
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between w-full gap-2.5">
            <Button
              variant="ghost"
              type="button"
              onClick={() => setConfirmStep(false)}
              disabled={submitting}
              className="h-10 w-full justify-center rounded-xl px-4 text-xs sm:w-auto sm:text-sm whitespace-nowrap"
            >
              Back to Edit
            </Button>
            <Button
              variant="accent"
              type="button"
              iconLeft={Check}
              onClick={handleConfirmRegister}
              disabled={submitting}
              className="h-10 w-full justify-center rounded-xl px-5 text-xs sm:w-auto sm:text-sm whitespace-nowrap"
            >
              {submitting ? 'Registering...' : 'Confirm & Register VIP'}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between w-full gap-2.5">
            <Button
              variant="ghost"
              type="button"
              onClick={onClose}
              className="h-10 w-full justify-center rounded-xl px-4 text-xs sm:w-auto sm:text-sm whitespace-nowrap"
            >
              Cancel
            </Button>
            <Button
              variant="accent"
              type="button"
              iconRight={ArrowRight}
              onClick={handleContinue}
              disabled={eligible.length === 0 || priceMissing}
              className="h-10 w-full justify-center rounded-xl px-5 text-xs sm:w-auto sm:text-sm whitespace-nowrap"
            >
              Continue to Confirmation
            </Button>
          </div>
        )
      }
    >
      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!confirmStep ? (
        <form onSubmit={handleContinue} className="space-y-4 text-xs">
          <div>
            <FieldLabel htmlFor="vip-guest-name">Guest Name *</FieldLabel>
            <input
              id="vip-guest-name"
              type="text"
              placeholder="e.g. Priya Nair"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              className="field h-10 w-full"
              required
            />
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <FieldLabel htmlFor="vip-contact-phone">Phone number</FieldLabel>
                <input
                  id="vip-contact-phone"
                  type="tel"
                  placeholder="10-digit mobile (e.g. 9876543210)"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="field h-10 w-full"
                />
              </div>
              <div>
                <FieldLabel htmlFor="vip-contact-email">Email address</FieldLabel>
                <input
                  id="vip-contact-email"
                  type="email"
                  placeholder="priya.nair@domain.com"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="field h-10 w-full"
                />
              </div>
            </div>
          </div>

          {/* Room Type & Vacant Room Number (Identical to Add Stay) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <FieldLabel htmlFor="vip-room-type">Room type *</FieldLabel>
              <select
                id="vip-room-type"
                value={activeType?.tag ?? ''}
                onChange={(e) => {
                  setTypeTag(e.target.value);
                  setRoomNo('');
                }}
                className="field h-10 w-full"
                disabled={typeOptions.length === 0}
              >
                {typeOptions.length === 0 && (
                  <option value="">{typesLoading ? 'Loading room types...' : 'No room types'}</option>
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
              <FieldLabel htmlFor="vip-room-number">Room number (vacant) *</FieldLabel>
              <select
                id="vip-room-number"
                value={activeRoom}
                onChange={(e) => setRoomNo(e.target.value)}
                className="field h-10 w-full"
                disabled={roomsForType.length === 0}
              >
                {roomsForType.length === 0 && <option value="">No vacant room of this type</option>}
                {roomsForType.map((r) => (
                  <option key={r.no} value={r.no}>
                    Room {r.no} · Floor {r.floor}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {typesError && <p className="text-xs text-rose-400">{typesError}</p>}

          {/* Dates & Duration */}
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">Stay Dates &amp; Duration</span>
              <span className="text-[11px] font-semibold text-amber-300">
                {dateRangeOk ? `${stayNights} Night${stayNights === 1 ? '' : 's'} · 1 Guest` : 'Select valid dates'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <FieldLabel htmlFor="vip-checkin-date">Check-In Date *</FieldLabel>
                <input
                  id="vip-checkin-date"
                  type="date"
                  value={checkInDate}
                  onChange={(e) => {
                    const nextIn = e.target.value;
                    setCheckInDate(nextIn);
                    if (nextIn && (!checkOutDate || checkOutDate <= nextIn)) {
                      setCheckOutDate(addDays(nextIn, 1));
                    }
                  }}
                  className="field h-10 w-full"
                />
              </div>
              <div>
                <FieldLabel htmlFor="vip-checkout-date">Check-Out Date *</FieldLabel>
                <input
                  id="vip-checkout-date"
                  type="date"
                  value={checkOutDate}
                  min={checkInDate ? addDays(checkInDate, 1) : undefined}
                  onChange={(e) => setCheckOutDate(e.target.value)}
                  className="field h-10 w-full"
                />
              </div>
            </div>
          </div>

          {/* Stay Category + Early Check-In + Room Charge */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
            <div>
              <FieldLabel>Stay category</FieldLabel>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'arriving', label: 'Arriving' },
                  { id: 'in_house', label: 'Arrived' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={category === opt.id}
                    onClick={() => setCategory(opt.id as StayCategory)}
                    className={cn(
                      'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer',
                      category === opt.id ? 'chip-accent' : 'border-white/10 text-mist-300 hover:bg-white/5',
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {isArriving && (
            <div>
              <FieldLabel>Initial room status</FieldLabel>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'ready', label: 'Ready' },
                  { id: 'inspection_pending', label: 'Awaiting Inspection' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={roomStatus === opt.id}
                    onClick={() => setRoomStatus(opt.id as typeof roomStatus)}
                    className={cn(
                      'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer',
                      roomStatus === opt.id ? 'chip-accent' : 'border-white/10 text-mist-300 hover:bg-white/5',
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Guest ID Verification */}
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">Guest ID Verification</span>
              <span className="text-[11px] text-amber-300">
                {isArriving ? 'Optional while arriving' : 'Required for Arrived VIP'}
              </span>
            </div>
            <div className="grid grid-cols-1 items-start gap-3.5 sm:grid-cols-2">
              {renderIdTypeSelector ? (
                renderIdTypeSelector({
                  selectedName: activeIdTypeName,
                  onSelectName: setIdDocType,
                  onError: setError,
                })
              ) : (
                <div>
                  <div className="mb-1.5 flex min-h-5 items-center justify-between gap-2">
                    <label htmlFor="vip-id-type" className="text-xs font-medium text-mist-300">
                      ID type
                    </label>
                  </div>
                  <select
                    id="vip-id-type"
                    value={activeIdTypeName}
                    onChange={(e) => {
                      setIdDocType(e.target.value);
                      onIdTypesChange?.(idTypes);
                    }}
                    className="field h-10 w-full"
                  >
                    {idTypes.length === 0 && <option value="">Loading...</option>}
                    {idTypes.map((opt) => (
                      <option key={opt.id} value={opt.name}>
                        {opt.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <div className="mb-1.5 flex min-h-5 items-center justify-between gap-2">
                  <label htmlFor="vip-id-number" className="text-xs font-medium text-mist-300">
                    ID number {isArriving ? '(optional)' : '*'}
                  </label>
                </div>
                <input
                  id="vip-id-number"
                  value={idDocNumber}
                  onChange={(e) => setIdDocNumber(e.target.value)}
                  placeholder="e.g. XXXX-XXXX-1234"
                  className="field h-10 w-full"
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-mist-300">Room charge (added to folio)</span>
            <div className="text-right">
              <span className="text-sm font-bold tabular-nums text-white">
                {totalRoomFolioCharge > 0 ? inr(totalRoomFolioCharge) : '—'}
              </span>
              <span className="block text-[11px] text-mist-400">
                {price > 0
                  ? `${inr(price)} × ${stayNights} night${stayNights === 1 ? '' : 's'}`
                  : 'fixed by room type'}
              </span>
            </div>
          </div>

          {/* Special Preferences & Requirements */}
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
            <span className="text-xs font-semibold text-white block">
              Special Preferences &amp; Requirements
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <FieldLabel htmlFor="vip-room-pref">Room Preferences</FieldLabel>
                <input
                  id="vip-room-pref"
                  type="text"
                  placeholder="Hypoallergenic Pillows"
                  value={roomPreferences}
                  onChange={(e) => setRoomPreferences(e.target.value)}
                  className="field h-10 w-full"
                />
              </div>
              <div>
                <FieldLabel htmlFor="vip-food-pref">Food Preferences</FieldLabel>
                <input
                  id="vip-food-pref"
                  type="text"
                  placeholder="Nut-Free / Jain Vegetarian"
                  value={foodPreferences}
                  onChange={(e) => setFoodPreferences(e.target.value)}
                  className="field h-10 w-full"
                />
              </div>
            </div>
            <div>
              <FieldLabel htmlFor="vip-note">Note (Add any note about the guest)</FieldLabel>
              <textarea
                id="vip-note"
                rows={2}
                placeholder="Executive delegate — coordinate airport arrival and welcome amenities."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="field w-full resize-none"
              />
            </div>
          </div>
        </form>
      ) : (
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-white">{guestName.trim()}</span>
              <Badge tone="accent">VIP</Badge>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-mist-200">
              <p>
                <strong>Assigned Room:</strong> Room {activeRoom} · {roomType}
              </p>
              <p>
                <strong>Stay:</strong> {fmtDay(checkInDate)} → {fmtDay(checkOutDate)} ({stayNights} night
                {stayNights === 1 ? '' : 's'})
              </p>
              <p>
                <strong>Phone:</strong> {contactValidation.phone || '—'}
              </p>
              <p>
                <strong>Email:</strong> {contactValidation.email || '—'}
              </p>
              <p>
                <strong>Folio Charge:</strong>{' '}
                {totalRoomFolioCharge > 0 ? inr(totalRoomFolioCharge) : '₹0.00'}
              </p>
              <p>
                <strong>Status:</strong> {isArriving ? 'Arriving' : 'Arrived (In-House)'}
              </p>
            </div>
            <div className="border-t border-amber-400/20 pt-2.5 space-y-1 text-[11px] text-mist-300">
              <p>
                <strong className="text-amber-300">Room Preferences:</strong>{' '}
                {roomPreferences.trim() || 'None specified'}
              </p>
              <p>
                <strong className="text-amber-300">Food Preferences:</strong>{' '}
                {foodPreferences.trim() || 'None specified'}
              </p>
              <p>
                <strong className="text-amber-300">Note:</strong> {note.trim() || 'None'}
              </p>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function VipMemberProfileModal({
  profile,
  onClose,
  onOpenFolio,
}: {
  profile: VipDetailedProfile;
  onClose: () => void;
  onOpenFolio: () => void;
}) {
  const initials = profile.guest
    .split(' ')
    .map((n) => n[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <Modal
      title={`VIP Member Profile · ${profile.guest}`}
      onClose={onClose}
      footer={
        <div className="flex items-center justify-between w-full gap-2">
          <span className="text-xs text-mist-400">
            Verified by {profile.verifiedBy || 'Front Desk'}
          </span>
          <Button variant="accent" onClick={onClose}>
            Close Profile
          </Button>
        </div>
      }
    >
      <div className="space-y-4 text-xs">
        <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-amber-400/40 bg-amber-500/20 text-sm font-bold text-amber-300">
              {initials || <User className="h-5 w-5" />}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-white">{profile.guest}</h3>
                <Badge tone="accent">{profile.vipTag || 'VIP'}</Badge>
              </div>
              <p className="mt-0.5 text-[11px] text-mist-300">
                Room {profile.room} · {profile.roomType}
              </p>
            </div>
          </div>
          <div className="text-right">
            <Badge tone={profile.currentStay.status === 'Checked Out' ? 'neutral' : 'success'}>
              {profile.currentStay.status}
            </Badge>
            {profile.currentStay.roomRatePerNight > 0 && (
              <p className="mt-1 text-[10px] text-mist-400">
                {inr(profile.currentStay.roomRatePerNight)} / night avg
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
          <div className="flex items-center gap-2.5">
            <Phone className="h-3.5 w-3.5 text-sky-400 shrink-0" />
            <div className="min-w-0">
              <span className="text-[10px] text-mist-400 block">Phone</span>
              <span className="font-semibold text-white">{profile.phone}</span>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <Mail className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <span className="text-[10px] text-mist-400 block">Email</span>
              <span className="font-semibold text-white truncate block" title={profile.email}>
                {profile.email}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            <span>Special Preferences &amp; Requirements</span>
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 block">
                Room Preferences
              </span>
              <p className="text-mist-100 leading-relaxed">{profile.roomPreferences}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 block">
                Food Preferences
              </span>
              <p className="text-mist-100 leading-relaxed">{profile.foodPreferences}</p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-amber-400/20 bg-amber-500/[0.06] p-3.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-amber-400" />
              <span>Note</span>
            </span>
            {profile.gmProtocol && (
              <span className="text-[11px] text-emerald-300 font-medium flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5" />
                {profile.gmProtocol}
              </span>
            )}
          </div>
          <p className="text-mist-100 leading-relaxed whitespace-pre-wrap">{profile.notes}</p>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
            <Crown className="h-3.5 w-3.5 text-amber-400" />
            <span>Stay &amp; Folio</span>
          </h4>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-white text-sm">
                  Room {profile.room} · {profile.roomType}
                </span>
                <Badge tone="accent">
                  {profile.currentStay.nights} Night{profile.currentStay.nights === 1 ? '' : 's'}
                </Badge>
              </div>
              <p className="text-[11px] text-mist-400">
                Duration: {profile.currentStay.arrival} → {profile.currentStay.departure}
              </p>
              <p
                className={cn(
                  'text-xs font-semibold',
                  profile.outstandingBalance > 0 ? 'text-amber-300' : 'text-emerald-300',
                )}
              >
                {profile.totalCharged > 0
                  ? profile.outstandingBalance > 0
                    ? `Balance Due: ${money(profile.outstandingBalance)} of ${money(profile.totalCharged)}`
                    : `Settled · ${money(profile.totalCharged)}`
                  : 'No folio charges posted'}
              </p>
            </div>
            <Button size="sm" variant="accent" iconLeft={FileText} onClick={onOpenFolio} className="shrink-0">
              Open Full Folio
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-mist-300 flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-emerald-400" />
            <span>VIP Service Activity Timeline</span>
          </h4>
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 space-y-2">
            {profile.timeline.map((entry, idx) => (
              <div key={idx} className="flex items-start gap-2 text-xs">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400 mt-1.5 shrink-0" />
                <div>
                  <span className="text-white font-medium">{entry.action}</span>
                  <p className="text-[10px] text-mist-400">
                    {entry.at} · {entry.staff}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
