import type { RoomServiceCharge } from './roomServiceApi';
import { nextOperationalReference } from './operational-references.ts';
import { pruneFeedEntries } from '@/lib/activityRetention';
/**
 * Front Desk workflow logic (FRONTEND ONLY).
 *
 * Every function is a pure reducer over the shared in-browser demo state: it takes the current
 * state and returns the next state plus a toast message, or an error message. There is no
 * network, database or server code here; the store simply applies the result.
 *
 * Source of truth: backlog F04, F08, F09, F14, F21, F27, F32, F34 + RBAC sheet, the
 * "Front Desk and concierge" workflow, and Billing/folio workflow.
 */
import type {
  ComplaintCase,
  CustomRoomSpec,
  DemoState,
  FolioLine,
  FrontDeskState,
  Readiness,
  RoleId,
  RoomRecord,
  StayRecord,
  SyncIssue,
  WorkItem,
} from '@/types/demo';
import { DEMO_TODAY, addDays, fmtDay, nightsBetween, settleBookingFromSync } from '@/lib/bookings';
import { EARLY_CHECKIN_FEE, roomByNo, roomTypeById } from '@/lib/hotelCatalog';

export type FdResult = { next: DemoState; message: string } | { error: string };

/** Prototype default: backlog says Front Desk "cannot approve comps above front-desk limit" but gives no figure (DECISIONS P-06). */
export const FRONT_DESK_COMP_LIMIT = 50;

export const READINESS_LABEL: Record<Readiness, string> = {
  dirty: 'Dirty',
  cleaning: 'Cleaning',
  inspection_pending: 'Awaiting inspection',
  ready: 'Ready',
  inspection_failed: 'Inspection failed',
  out_of_order: 'Out of order',
};

export type RouteDept = 'housekeeping' | 'maintenance' | 'room_service' | 'spa';

export const ROUTE_LABEL: Record<RouteDept, string> = {
  housekeeping: 'Housekeeping',
  maintenance: 'Maintenance / Engineering',
  room_service: 'Food & Beverage',
  spa: 'Spa & Recreation',
};

const nowLabel = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
let counter = 0;
const uid = (prefix: string) => `${prefix}-${Date.now()}-${counter++}`;
const round = (n: number) => Math.round(n * 100) / 100;

/** Rupee formatting used by the Stays section (whole numbers stay clean, fractions keep two decimals). */
export const inr = (n: number) =>
  `₹${n.toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

function feedWith(s: DemoState, role: string, text: string): DemoState['feed'] {
  const nowMs = Date.now();
  return pruneFeedEntries(
    [{ id: uid('fd'), at: nowLabel(), createdAtMs: nowMs, role, text }, ...s.feed],
    nowMs,
  ).slice(0, 120);
}

function patchRoom(rooms: RoomRecord[], no: string, patch: Partial<RoomRecord>): RoomRecord[] {
  return rooms.map((r) => (r.no === no ? { ...r, ...patch } : r));
}

function patchCustomRoom(
  customRooms: CustomRoomSpec[] | undefined,
  no: string,
  patch: Partial<CustomRoomSpec>,
): CustomRoomSpec[] | undefined {
  if (!customRooms) return undefined;
  return customRooms.map((r) => (r.no === no ? { ...r, ...patch } : r));
}

function patchStay(stays: StayRecord[], id: string, patch: Partial<StayRecord>): StayRecord[] {
  return stays.map((st) => (st.id === id ? { ...st, ...patch } : st));
}

function addFolioLine(s: DemoState, room: string, label: string, amount: number): DemoState['folios'] {
  const line: FolioLine = { id: uid('fo'), label, amount: round(amount), date: nowLabel() };
  return { ...s.folios, [room]: [...(s.folios[room] ?? []), line] };
}

function turnoverItem(room: string): WorkItem {
  return {
    id: uid('turn'),
    title: `Checkout turnover · Room ${room}`,
    meta: `Housekeeping · Floor ${room[0]} · Checkout turnover`,
    status: 'Assigned',
    chip: 'Due in 30m',
    tone: 'warning',
    room,
  };
}

/* --------------------------------------------------------------------- */
/* Read helpers                                                          */
/* --------------------------------------------------------------------- */

export function folioTotal(s: DemoState, room: string): number {
  return round((s.folios[room] ?? []).reduce((sum, l) => sum + l.amount, 0));
}

export function stayBalance(s: DemoState, stay: StayRecord): number {
  return round(folioTotal(s, stay.room) - stay.paid);
}

export function openDisputeCount(_s: DemoState, _room: string): number {
  return 0;
}

/** F34: checkout needs balance == 0 and no open disputes. */
export function checkoutBlockers(s: DemoState, stay: StayRecord): string[] {
  const blockers: string[] = [];
  const balance = stayBalance(s, stay);
  if (balance > 0) blockers.push(`Outstanding balance of ₹${balance.toFixed(2)} must be settled first.`);
  const disputes = openDisputeCount(s, stay.room);
  if (disputes > 0) {
    blockers.push(`${disputes} open folio dispute${disputes === 1 ? '' : 's'} with Finance must be resolved first.`);
  }
  return blockers;
}

export function realTodayIso(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function effectiveTodayIso(): string {
  const real = realTodayIso();
  return real > DEMO_TODAY ? real : DEMO_TODAY;
}

/** F21: Front Desk may only check a guest into an inspected, ready, vacant room. */
export function checkInBlocker(s: DemoState, stay: StayRecord): string | null {
  if (!stay.idChecked) return 'Verify the guest ID and pre-check-in first (F08).';
  const room = s.frontDesk.rooms.find((r) => r.no === stay.room);
  if (!room) return `Room ${stay.room} is not in the room inventory.`;
  if (room.occupied) return `Room ${room.no} is still occupied.`;
  if (room.readiness !== 'ready') {
    return `Room ${room.no} is "${READINESS_LABEL[room.readiness]}". Only a supervisor can mark it Ready; Front Desk cannot check a guest into an uninspected room (F21).`;
  }
  return null;
}

export function isFrontDeskRequest(i: WorkItem): boolean {
  return i.category === 'concierge' || i.category === 'lost_found' || i.owner === 'Front Desk';
}

export const REQUEST_DONE = ['Completed', 'Closed', 'Cancelled'];

/* --------------------------------------------------------------------- */
/* Stays: pre-arrival verify (F08), check-in, early check-in (F09)       */
/* --------------------------------------------------------------------- */

export function verifyPreCheckIn(s: DemoState, stayId: string): FdResult {
  const stay = s.frontDesk.stays.find((x) => x.id === stayId);
  if (!stay) return { error: 'Stay not found.' };
  if (stay.idChecked) return { error: `${stay.guest} is already verified.` };
  return {
    next: {
      ...s,
      frontDesk: { ...s.frontDesk, stays: patchStay(s.frontDesk.stays, stayId, { preCheckIn: 'verified', idChecked: true, idVerificationStatus: 'verified' }) },
      feed: feedWith(s, 'Front Desk', `Pre-check-in verified · ${stay.guest} · Room ${stay.room}`),
    },
    message: `${stay.guest} verified. ID and consent recorded (simulated).`,
  };
}

export function manualVerifyId(
  s: DemoState,
  stayId: string,
  details: {
    docType: string;
    docNumber: string;
    status: 'verified' | 'pending' | 'failed';
    notes?: string;
    verifiedBy?: string;
  }
): FdResult {
  const stay = s.frontDesk.stays.find((x) => x.id === stayId);
  if (!stay) return { error: 'Stay not found.' };

  const isVerified = details.status === 'verified';
  const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return {
    next: {
      ...s,
      frontDesk: {
        ...s.frontDesk,
        stays: patchStay(s.frontDesk.stays, stayId, {
          idChecked: isVerified,
          preCheckIn: isVerified ? 'verified' : details.status === 'pending' ? 'pending_verify' : 'none',
          idDocType: details.docType,
          idDocNumber: details.docNumber,
          idVerificationStatus: details.status,
          idVerifiedAt: now,
          idVerifiedBy: details.verifiedBy || 'Front Desk Coordinator',
          idVerificationNotes: details.notes || '',
        }),
      },
      feed: feedWith(
        s,
        'Front Desk',
        `ID Verification ${details.status.toUpperCase()} · ${stay.guest} (${details.docType}: ${details.docNumber || 'N/A'})`
      ),
    },
    message: `ID status for ${stay.guest} updated to "${details.status}". Recorded in audit log.`,
  };
}

export function checkIn(s: DemoState, stayId: string): FdResult {
  const stay = s.frontDesk.stays.find((x) => x.id === stayId);
  if (!stay) return { error: 'Stay not found.' };
  if (stay.status !== 'expected') return { error: `${stay.guest} is not an expected arrival.` };
  const blocker = checkInBlocker(s, stay);
  if (blocker) return { error: blocker };
  const actualCheckInDate = realTodayIso();
  const actualNights = stay.departureDate && stay.departureDate > actualCheckInDate
    ? Math.max(1, Math.round((Date.parse(`${stay.departureDate}T00:00:00Z`) - Date.parse(`${actualCheckInDate}T00:00:00Z`)) / 86400000))
    : stay.nights;
  const roomRate = stay.charges?.find((charge) => /room|stay/i.test(charge.label))?.amount;
  const updatedCharges = stay.charges?.map((charge) =>
    /room|stay/i.test(charge.label) && roomRate && stay.nights > 0
      ? {
          ...charge,
          label: `${stay.roomType} (${actualNights} night${actualNights === 1 ? '' : 's'}) · Room Tariff`,
          amount: round((roomRate / stay.nights) * actualNights),
        }
      : charge,
  );
  const effectiveCharges = updatedCharges ?? stay.charges;
  return {
    next: {
      ...s,
      folios:
        effectiveCharges && effectiveCharges.length > 0
          ? {
              ...s.folios,
              [stay.room]: effectiveCharges.map((c) => ({ id: uid('fo'), label: c.label, amount: c.amount, date: nowLabel() })),
            }
          : s.folios,
      frontDesk: {
        ...s.frontDesk,
        stays: patchStay(s.frontDesk.stays, stayId, {
          status: 'in_house', arrivalDate: actualCheckInDate, arrival: fmtDay(actualCheckInDate), nights: actualNights,
          ...(updatedCharges ? { charges: updatedCharges } : {}), ...(stay.prepaid ? { paid: stay.prepaid } : {}),
        }),
        rooms: patchRoom(s.frontDesk.rooms, stay.room, { occupied: true }),
      },
      customRooms: patchCustomRoom(s.customRooms, stay.room, {
        occupied: true,
        badgeStatus: 'OCCUPIED',
        guestName: stay.guest,
        guestPhone: stay.guestPhone,
        guestEmail: stay.guestEmail,
        bookingRef: stay.bookingRef,
        checkInDate: fmtDay(actualCheckInDate),
        checkOutDate: stay.departure,
        vip: Boolean(stay.vip),
        vipTier: stay.vipTier,
      }),
      revokedRooms: s.revokedRooms.filter((r) => r !== stay.room),
      feed: feedWith(s, 'Front Desk', `Checked in · ${stay.guest} · Room ${stay.room} · QR session active`),
    },
    message: `${stay.guest} checked in to Room ${stay.room}. Guest QR session is now active.`,
  };
}

export function decideEarlyCheckIn(s: DemoState, stayId: string, approve: boolean): FdResult {
  const stay = s.frontDesk.stays.find((x) => x.id === stayId);
  if (!stay || !stay.earlyCheckIn || stay.earlyCheckIn.status !== 'pending') return { error: 'No pending early check-in request.' };
  const early = stay.earlyCheckIn;
  if (!approve) {
    return {
      next: {
        ...s,
        frontDesk: { ...s.frontDesk, stays: patchStay(s.frontDesk.stays, stayId, { earlyCheckIn: { ...early, status: 'declined' } }) },
        feed: feedWith(s, 'Front Desk', `Early check-in declined · ${stay.guest} · luggage hold offered`),
      },
      message: 'Early check-in declined. Offer a luggage hold or lounge access.',
    };
  }
  const room = s.frontDesk.rooms.find((r) => r.no === stay.room);
  if (!room || room.readiness !== 'ready' || room.occupied) {
    return { error: `Room ${stay.room} is not inspected and ready yet, so early check-in cannot be promised (F09 checks housekeeping status).` };
  }
  return {
    next: {
      ...s,
      folios: addFolioLine(s, stay.room, 'Early check-in fee', early.fee),
      frontDesk: { ...s.frontDesk, stays: patchStay(s.frontDesk.stays, stayId, { earlyCheckIn: { ...early, status: 'approved' } }) },
      feed: feedWith(s, 'Front Desk', `Early check-in approved · ${stay.guest} · ₹${early.fee} posted to folio`),
    },
    message: `Early check-in approved. ₹${early.fee.toFixed(2)} posted to the folio.`,
  };
}

/* --------------------------------------------------------------------- */
/* Billing and checkout (F34)                                            */
/* --------------------------------------------------------------------- */

export function settleBalance(s: DemoState, stayId: string): FdResult {
  const stay = s.frontDesk.stays.find((x) => x.id === stayId);
  if (!stay) return { error: 'Stay not found.' };
  const balance = stayBalance(s, stay);
  if (balance <= 0) return { error: 'Nothing to collect: the balance is already ₹0.' };
  return {
    next: {
      ...s,
      frontDesk: { ...s.frontDesk, stays: patchStay(s.frontDesk.stays, stayId, { paid: round(stay.paid + balance) }) },
      feed: feedWith(s, 'Front Desk', `Balance settled · Room ${stay.room} · card ${stay.cardMask}`),
    },
    message: `₹${balance.toFixed(2)} collected on card ${stay.cardMask} (simulated, tokenised).`,
  };
}

export function resolveStayFolioLines(
  s: DemoState,
  roomNo: string,
  stay?: StayRecord,
  fallbackNumericBalance?: number,
  charges: RoomServiceCharge[] = [],
): FolioLine[] {
  if (stay?.status === 'checked_out' && stay.folioHistory && stay.folioHistory.length > 0) {
    return stay.folioHistory;
  }
  const storeLines = s.folios?.[roomNo] ?? [];
  // Inventory initially represents the full backend balance as a tariff.
  // Split only new service lines, preserving the balance and any recorded payments.
  const tariff = storeLines.find(line => line.id === `be-folio-${roomNo}` && !line.paid);
  if (tariff && charges.length) {
    const existing = new Set(storeLines.map(line => line.id));
    const extra = charges.filter(charge => !existing.has(`catalog-${charge.id}`));
    const remaining = round(tariff.amount - extra.reduce((sum, c) => sum + c.amountMinor, 0) / 100);
    if (remaining >= 0 && extra.length) {
      return [
        ...storeLines.filter(line => line !== tariff),
        ...(remaining ? [{ ...tariff, amount: remaining }] : []),
        ...extra.map(c => ({ id: `catalog-${c.id}`, label: c.title, amount: c.amountMinor / 100, date: c.date })),
      ];
    }
  }
  if (storeLines.length > 0) return storeLines;
  const arrivalCharges: FolioLine[] = (stay?.charges ?? []).map((c, idx) => ({
    id: `stay-charge-${stay?.id ?? roomNo}-${idx}`,
    label: c.label,
    amount: c.amount,
    date: stay?.arrival || 'Current Stay',
  }));
  if (arrivalCharges.length > 0) return arrivalCharges;
  if (fallbackNumericBalance !== undefined && Number.isFinite(fallbackNumericBalance) && fallbackNumericBalance > 0) {
    return [
      {
        id: `summary-${roomNo}`,
        label: `Room Stay & Suite Folio · ${stay?.roomType || 'Room'}`,
        amount: round(fallbackNumericBalance),
        date: stay?.arrival || 'Current Stay',
        disputed: false,
      },
    ];
  }
  return [];
}

export interface FolioPaymentDetails {
  method: 'Cash' | 'UPI' | 'Cash + UPI';
  cashAmount?: number;
  upiAmount?: number;
  upiTransactionId?: string;
}

export function confirmFolioLinesPayment(
  s: DemoState,
  roomNo: string,
  baseLines: FolioLine[],
  selectedIds: string[],
  paidAtLabel = nowLabel(),
  paymentDetails?: FolioPaymentDetails,
): { result: FdResult; selectedAmount: number; nextBalanceLabel: string } {
  const paidSet = new Set(selectedIds);
  const selectedLines = baseLines.filter((l) => paidSet.has(l.id) && !l.paid);
  if (selectedLines.length === 0) {
    return {
      result: { error: 'Select at least one unpaid bill item to confirm payment.' },
      selectedAmount: 0,
      nextBalanceLabel: '',
    };
  }

  const nextLines = baseLines.map((l) =>
    paidSet.has(l.id) && !l.paid
      ? {
          ...l,
          paid: true,
          paidAt: paidAtLabel,
          ...(paymentDetails
            ? {
                paymentMethod: paymentDetails.method,
                cashAmount: paymentDetails.cashAmount,
                upiAmount: paymentDetails.upiAmount,
                upiTransactionId: paymentDetails.upiTransactionId,
              }
            : {}),
        }
      : l,
  );
  const totalCharges = round(nextLines.reduce((sum, l) => sum + (Number.isFinite(l.amount) ? l.amount : 0), 0));
  const selectedAmount = round(selectedLines.reduce((sum, l) => sum + (Number.isFinite(l.amount) ? l.amount : 0), 0));
  const paidFromLines = round(
    nextLines.filter((l) => l.paid).reduce((sum, l) => sum + (Number.isFinite(l.amount) ? l.amount : 0), 0),
  );
  const existingStay = s.frontDesk.stays.find(
    (st) => st.room === roomNo && (st.status === 'in_house' || st.status === 'expected'),
  );
  const priorPaid = existingStay?.paid ?? 0;
  const nextPaidTotal = Math.min(totalCharges, round(Math.max(paidFromLines, priorPaid + selectedAmount)));
  const nextOutstanding = Math.max(0, round(totalCharges - nextPaidTotal));
  const formattedInr = (n: number) =>
    `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const nextBalanceLabel = nextOutstanding > 0 ? formattedInr(nextOutstanding) : '₹0.00 (Settled)';
  const methodSummary = paymentDetails
    ? paymentDetails.method === 'Cash + UPI'
      ? ` · Cash ${formattedInr(paymentDetails.cashAmount ?? 0)} + UPI ${formattedInr(paymentDetails.upiAmount ?? 0)}${paymentDetails.upiTransactionId ? ` (TXN: ${paymentDetails.upiTransactionId})` : ''}`
      : paymentDetails.method === 'UPI'
        ? ` · UPI${paymentDetails.upiTransactionId ? ` (TXN: ${paymentDetails.upiTransactionId})` : ''}`
        : ' · Cash'
    : '';

  return {
    selectedAmount,
    nextBalanceLabel,
    result: {
      next: {
        ...s,
        folios: { ...(s.folios ?? {}), [roomNo]: nextLines },
        frontDesk: {
          ...s.frontDesk,
          stays: s.frontDesk.stays.map((st) =>
            st.room === roomNo && (st.status === 'in_house' || st.status === 'expected')
              ? { ...st, paid: nextPaidTotal }
              : st,
          ),
        },
        customRooms: patchCustomRoom(s.customRooms, roomNo, { folioBalance: nextBalanceLabel }),
        feed: feedWith(
          s,
          'Front Desk',
          `Folio payment confirmed · Room ${roomNo} · ${formattedInr(selectedAmount)}${methodSummary} (${selectedLines.length} item${selectedLines.length === 1 ? '' : 's'})`,
        ),
      },
      message: `Confirmed ${formattedInr(selectedAmount)} payment${methodSummary} for Room ${roomNo}.`,
    },
  };
}

/** Marks the stay checked out and the room dirty. Shared with the Guest Portal express checkout. */
export function markCheckedOut(fd: FrontDeskState, room: string): FrontDeskState {
  return {
    ...fd,
    stays: fd.stays.map((st) =>
      st.room === room && st.status === 'in_house'
        ? {
            ...st,
            status: 'checked_out' as const,
            checkedOutAtMs: Date.now(),
            guestEmail: undefined,
            guestPhone: undefined,
            accessPin: undefined,
          }
        : st,
    ),
    rooms: patchRoom(fd.rooms, room, { occupied: false, readiness: 'dirty', dnd: false }),
  };
}

export function checkOut(s: DemoState, stayId: string): FdResult {
  const stay = s.frontDesk.stays.find((x) => x.id === stayId);
  if (!stay) return { error: 'Stay not found.' };
  if (stay.status !== 'in_house') return { error: `${stay.guest} is not in house.` };
  const blockers = checkoutBlockers(s, stay);
  if (blockers.length > 0) return { error: blockers[0] };
  const folioHistory = resolveStayFolioLines(s, stay.room, stay).map((l) => ({
    ...l,
    paid: true,
    paidAt: l.paidAt ?? nowLabel(),
  }));
  const nextFolios = { ...s.folios };
  delete nextFolios[stay.room];
  const checkedOutFd = markCheckedOut(s.frontDesk, stay.room);
  return {
    next: {
      ...s,
      folios: nextFolios,
      frontDesk: {
        ...checkedOutFd,
        stays: checkedOutFd.stays.map((st) =>
          st.id === stayId && folioHistory.length > 0 ? { ...st, folioHistory } : st,
        ),
      },
      vipGuests: (s.vipGuests ?? []).map((vg) =>
        (stay.bookingRef && vg.stayRef === stay.bookingRef) ||
        (vg.roomNumber === stay.room && vg.status !== 'CHECKED_OUT')
          ? {
              ...vg,
              status: 'CHECKED_OUT',
              checkOutDate: stay.departure,
              folioBalance: '₹0.00 (Settled)',
            }
          : vg,
      ),
      customRooms: patchCustomRoom(s.customRooms, stay.room, {
        occupied: false,
        readiness: 'dirty',
        dnd: false,
        badgeStatus: 'CLEANING',
        guestName: undefined,
        guestPhone: undefined,
        guestEmail: undefined,
        bookingRef: undefined,
        checkInDate: undefined,
        checkOutDate: undefined,
        duration: undefined,
        folioBalance: undefined,
        idDocType: undefined,
        idDocNumber: undefined,
        idVerified: false,
        earlyCheckIn: false,
        earlyCheckInFee: 0,
        vip: false,
        vipTier: undefined,
      }),
      revokedRooms: s.revokedRooms.includes(stay.room) ? s.revokedRooms : [...s.revokedRooms, stay.room],
      items: { ...s.items, task_fulfiller: [turnoverItem(stay.room), ...s.items.task_fulfiller] },
      feed: feedWith(s, 'Front Desk', `Checked out · ${stay.guest} · Room ${stay.room} · QR session revoked · turnover dispatched`),
    },
    message: `${stay.guest} checked out. Room ${stay.room} session revoked and turnover sent to Housekeeping.`,
  };
}

/** Permanently removes a checked-out stay's guest information from the Stays list (Front Desk only; never for an active stay). */
export function deleteCheckedOutStay(s: DemoState, stayId: string): FdResult {
  const stay = s.frontDesk.stays.find((x) => x.id === stayId);
  if (!stay) return { error: 'Stay not found.' };
  if (stay.status !== 'checked_out') return { error: 'Only a checked-out guest record can be deleted.' };
  const nextFolios = { ...s.folios };
  delete nextFolios[stay.room];
  return {
    next: {
      ...s,
      folios: nextFolios,
      frontDesk: {
        ...s.frontDesk,
        stays: s.frontDesk.stays.filter((x) => x.id !== stayId),
      },
      feed: feedWith(s, 'Front Desk', `Guest information permanently deleted · ${stay.guest} · Room ${stay.room}`),
    },
    message: `${stay.guest}'s guest information has been permanently deleted.`,
  };
}

export function updateStayContact(
  s: DemoState,
  stayId: string,
  rawEmail?: string,
  rawPhone?: string,
): FdResult {
  const stay = s.frontDesk.stays.find((x) => x.id === stayId);
  if (!stay) return { error: 'Stay not found.' };
  if (stay.status === 'checked_out') return { error: 'Cannot edit contact for a checked-out stay.' };
  const contact = validateStayContact(rawEmail, rawPhone);
  if (contact.error) return { error: contact.error };

  const contactClash = s.frontDesk.stays.find(
    (st) =>
      st.id !== stayId &&
      st.status !== 'checked_out' &&
      ((contact.email && stayEmailsMatch(st.guestEmail, contact.email)) ||
        (contact.phone && stayPhonesMatch(st.guestPhone, contact.phone))),
  );
  if (contactClash) {
    return {
      error: `This email or phone number is already registered to Room ${contactClash.room} (${contactClash.guest}).`,
    };
  }

  return {
    next: {
      ...s,
      frontDesk: {
        ...s.frontDesk,
        stays: patchStay(s.frontDesk.stays, stayId, {
          guestEmail: contact.email,
          guestPhone: contact.phone,
        }),
      },
      customRooms: patchCustomRoom(s.customRooms, stay.room, {
        guestEmail: contact.email,
        guestPhone: contact.phone,
      }),
      feed: feedWith(s, 'Front Desk', `Updated guest contact · ${stay.guest} · Room ${stay.room}`),
    },
    message: `Contact details updated for ${stay.guest} (Room ${stay.room}).`,
  };
}

export function updateStayProfile(s: DemoState, stayId: string, updates: {
  guest: string; guestEmail?: string; guestPhone?: string; arrivalDate: string; departureDate: string;
  idDocType?: string; idDocNumber?: string; nightlyRate?: number;
}): FdResult {
  const stay = s.frontDesk.stays.find((item) => item.id === stayId);
  if (!stay || stay.status === 'checked_out') return { error: 'This stay cannot be edited.' };
  if (!updates.guest.trim() || !updates.arrivalDate || !updates.departureDate || updates.departureDate <= updates.arrivalDate) {
    return { error: 'Enter a guest name and a valid stay date range.' };
  }
  const contact = validateStayContact(updates.guestEmail, updates.guestPhone);
  if (contact.error) return { error: contact.error };
  const nights = nightsBetween(updates.arrivalDate, updates.departureDate);
  const charges = (stay.charges ?? []).map((line) => /room tariff/i.test(line.label)
    ? { ...line, label: `${stay.roomType} (${nights} night${nights === 1 ? '' : 's'}) · Room Tariff`, amount: (updates.nightlyRate ?? line.amount / Math.max(stay.nights, 1)) * nights }
    : line);
  const folioLines = (s.folios?.[stay.room] ?? []).map((line) => /room tariff/i.test(line.label)
    ? { ...line, amount: (updates.nightlyRate ?? line.amount / Math.max(stay.nights, 1)) * nights }
    : line);
  return { next: {
    ...s,
    frontDesk: { ...s.frontDesk, stays: patchStay(s.frontDesk.stays, stayId, {
      guest: updates.guest.trim(), guestEmail: contact.email, guestPhone: contact.phone,
      arrivalDate: updates.arrivalDate, departureDate: updates.departureDate,
      arrival: `${fmtDay(updates.arrivalDate)} · 14:00`, departure: `${fmtDay(updates.departureDate)} · 11:00`, nights,
      idDocType: updates.idDocType, idDocNumber: updates.idDocNumber, charges,
    }) },
    customRooms: patchCustomRoom(s.customRooms, stay.room, { guestName: updates.guest.trim(), guestEmail: contact.email, guestPhone: contact.phone,
      checkInDate: fmtDay(updates.arrivalDate), checkOutDate: fmtDay(updates.departureDate) }),
    folios: { ...s.folios, [stay.room]: folioLines },
    feed: feedWith(s, 'Front Desk', `Updated guest stay · ${updates.guest.trim()} · Room ${stay.room}`),
  }, message: `Guest stay updated for Room ${stay.room}.` };
}

/* --------------------------------------------------------------------- */
/* Room move                                                             */
/* --------------------------------------------------------------------- */

export function moveRoom(
  s: DemoState,
  stayId: string,
  toRoom: string,
  reason = '',
  roomType?: string,
  roomTypeTag?: string,
): FdResult {
  const stay = s.frontDesk.stays.find((x) => x.id === stayId);
  if (!stay) return { error: 'Stay not found.' };
  if (stay.status !== 'in_house') return { error: 'Only in-house guests can be moved.' };
  const cleanReason = reason.trim();
  const target = s.frontDesk.rooms.find((r) => r.no === toRoom);
  if (!target) return { error: 'Choose a destination room.' };
  if (target.occupied || target.readiness !== 'ready' || target.dnd) {
    return { error: `Room ${toRoom} is not vacant and inspected, so it cannot be assigned.` };
  }
  const from = stay.room;
  const fromCustom = (s.customRooms ?? []).find((cr) => cr.no === from);

  const items = { ...s.items };
  (Object.keys(items) as RoleId[]).forEach((roleId) => {
    items[roleId] = items[roleId].map((i) => (i.guest && i.room === from ? { ...i, room: toRoom } : i));
  });
  items.task_fulfiller = [turnoverItem(from), ...items.task_fulfiller];

  const folios = { ...s.folios };
  folios[toRoom] = folios[from] ?? [];
  delete folios[from];

  return {
    next: {
      ...s,
      items,
      folios,
      frontDesk: {
        ...s.frontDesk,
        stays: patchStay(s.frontDesk.stays, stayId, {
          room: toRoom,
          movedFrom: from,
          roomType: roomType?.trim() || roomTypeById[roomByNo[toRoom]?.typeId ?? '']?.name || stay.roomType,
        }),
        rooms: patchRoom(patchRoom(s.frontDesk.rooms, from, { occupied: false, readiness: 'inspection_pending', dnd: false }), toRoom, { occupied: true }),
      },
      customRooms: patchCustomRoom(
        patchCustomRoom(s.customRooms, from, {
          occupied: false,
          readiness: 'inspection_pending',
          dnd: false,
          badgeStatus: 'REQUIRED INSPECTION',
          guestName: undefined,
          guestPhone: undefined,
          guestEmail: undefined,
          bookingRef: undefined,
          checkInDate: undefined,
          checkOutDate: undefined,
          duration: undefined,
          folioBalance: undefined,
          idDocType: undefined,
          idDocNumber: undefined,
          idVerified: false,
          earlyCheckIn: false,
          earlyCheckInFee: 0,
          vip: false,
          vipTier: undefined,
        }),
        toRoom,
        {
          occupied: true,
          badgeStatus: 'OCCUPIED',
          ...(roomTypeTag ? { typeTag: roomTypeTag } : {}),
          ...(roomType ? { typeFull: roomType.trim() } : {}),
          guestName: stay.guest,
          guestPhone: stay.guestPhone,
          guestEmail: stay.guestEmail,
          bookingRef: stay.bookingRef,
          checkInDate: stay.arrival,
          checkOutDate: stay.departure,
          folioBalance: fromCustom?.folioBalance,
          idDocType: stay.idDocType,
          idDocNumber: stay.idDocNumber,
          idVerified: stay.idChecked,
          vip: Boolean(stay.vip),
          vipTier: stay.vipTier,
        },
      ),
      revokedRooms: [...s.revokedRooms.filter((r) => r !== toRoom), ...(s.revokedRooms.includes(from) ? [] : [from])],
      feed: feedWith(
        s,
        'Front Desk',
        `Room move · ${stay.guest} · ${from} → ${toRoom}${cleanReason ? ` · ${cleanReason}` : ''} · old session revoked`,
      ),
    },
    message: `${stay.guest} moved ${from} → ${toRoom}. Room ${from} session revoked, folio carried over.`,
  };
}

/* --------------------------------------------------------------------- */
/* Stays: demo shortcuts and Add Stay                                  */
/* --------------------------------------------------------------------- */

/**
 * Demo shortcut used from the Stays list: marks a room that is awaiting inspection as Ready and
 * closes its pending supervisor inspection. In the real workflow a supervisor approves this (F21).
 */
export function markRoomReady(s: DemoState, roomNo: string): FdResult {
  const rec = s.frontDesk.rooms.find((r) => r.no === roomNo);
  if (!rec) return { error: 'Room not found.' };
  if (rec.occupied) return { error: `Room ${roomNo} is occupied.` };
  if (rec.readiness === 'ready') return { error: `Room ${roomNo} is already Ready.` };
  if (rec.readiness !== 'inspection_pending') {
    return { error: `Room ${roomNo} is "${READINESS_LABEL[rec.readiness]}". Housekeeping has to finish it before it can be marked Ready.` };
  }
  return {
    next: {
      ...s,
      items: {
        ...s.items,
        department_supervisor: (s.items.department_supervisor ?? []).map((i) =>
          i.room === roomNo && i.status === 'Awaiting inspection' ? { ...i, status: 'Closed' } : i,
        ),
      },
      frontDesk: { ...s.frontDesk, rooms: patchRoom(s.frontDesk.rooms, roomNo, { readiness: 'ready', note: undefined }) },
      feed: feedWith(s, 'Front Desk', `Room ${roomNo} marked Ready from Stays (demo shortcut for supervisor inspection)`),
    },
    message: `Room ${roomNo} marked Ready. Arrivals for this room can now be checked in.`,
  };
}

export type StayCategory = 'arriving' | 'in_house' | 'departing';

export interface ValidatedStayContact {
  email?: string;
  phone?: string;
  error?: string;
}

export function extractPhoneDigits(raw?: string): string {
  return (raw ?? '').replace(/\D/g, '');
}

export function stayEmailsMatch(a?: string, b?: string): boolean {
  const ca = (a ?? '').trim().toLowerCase();
  const cb = (b ?? '').trim().toLowerCase();
  return Boolean(ca && cb && ca === cb);
}

export function stayPhonesMatch(a?: string, b?: string): boolean {
  const da = extractPhoneDigits(a);
  const db = extractPhoneDigits(b);
  if (da.length < 7 || db.length < 7) return false;
  if (da === db) return true;
  if (da.length >= 10 && db.length >= 10) {
    return da.slice(-10) === db.slice(-10);
  }
  return false;
}

/**
 * Validates Add Stay contact details: at least one of email or phone number is compulsory,
 * both may be provided, or only one may be provided.
 */
export function validateStayContact(rawEmail?: string, rawPhone?: string): ValidatedStayContact {
  const email = (rawEmail ?? '').trim().toLowerCase();
  const phone = (rawPhone ?? '').trim();

  if (!email && !phone) {
    return { error: 'Enter a phone number or an email address (at least one is required).' };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { error: 'Enter a valid email address.' };
  }
  if (phone) {
    const digits = extractPhoneDigits(phone);
    const national =
      digits.length === 12 && digits.startsWith('91')
        ? digits.slice(2)
        : digits.length === 11 && digits.startsWith('0')
          ? digits.slice(1)
          : digits;
    if (!/^[6-9]\d{9}$/.test(national)) {
      return { error: 'Enter a valid 10-digit Indian mobile number starting with 6–9.' };
    }
  }
  return {
    email: email || undefined,
    phone: phone || undefined,
  };
}

export interface AddStayInput {
  guest: string;
  guestEmail?: string;
  guestPhone?: string;
  bookingRef?: string;
  room: string;
  roomType: string;
  category: StayCategory;
  /** arrivals only */
  roomStatus: 'ready' | 'inspection_pending';
  arrivalDate?: string;
  departureDate?: string;
  nights?: number;
  guestsCount?: number;
  idDocType?: string;
  idDocNumber?: string;
  earlyCheckIn: boolean;
  folioBalance: number;
  vip: boolean;
  vipTier?: string;
  roomPreferences?: string;
  foodPreferences?: string;
  notes?: string;
  verifiedBy?: string;
  memberCode?: string;
}

/** Frontend test helper: creates a stay in the shared store so every Front Desk view updates at once. */
const MONTH_INDEX: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

/** Parses ISO (YYYY-MM-DD) or display date labels ("25 Dec", "Dec 25, 2026") to YYYY-MM-DD. */
export function parseStayDateIso(raw?: string | null): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  const isoMatch = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const todayYear = new Date().getFullYear();
  const dm = s.match(/(?:^|\s)(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?:\s+(\d{4}))?/i);
  if (dm) {
    const day = Number(dm[1]);
    const month = MONTH_INDEX[dm[2].toLowerCase()];
    const year = dm[3] ? Number(dm[3]) : todayYear;
    if (Number.isFinite(day) && month !== undefined) {
      return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  const mdy = s.match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})(?:,\s*(\d{4}))?/i);
  if (mdy) {
    const month = MONTH_INDEX[mdy[1].toLowerCase()];
    const day = Number(mdy[2]);
    const year = mdy[3] ? Number(mdy[3]) : todayYear;
    if (Number.isFinite(day) && month !== undefined) {
      return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return null;
}

/** Half-open interval [start, end): Dec 22-25 and Dec 25-30 do NOT overlap. */
export function stayDateRangesOverlap(
  aStart: string | null | undefined,
  aEnd: string | null | undefined,
  bStart: string | null | undefined,
  bEnd: string | null | undefined,
): boolean {
  if (!aStart || !aEnd || !bStart || !bEnd) return true;
  return aStart < bEnd && bStart < aEnd;
}

export function resolveStayBoundsIso(st: Pick<StayRecord, 'arrivalDate' | 'departureDate' | 'arrival' | 'departure' | 'nights'>): { start: string | null; end: string | null } {
  const start = parseStayDateIso(st.arrivalDate) || parseStayDateIso(st.arrival);
  let end = parseStayDateIso(st.departureDate) || parseStayDateIso(st.departure);
  if (start && end && end < start) {
    const [y, m, d] = end.split('-').map(Number);
    end = `${y + 1}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  } else if (start && !end && st.nights > 0) {
    end = addDays(start, st.nights);
  }
  return { start, end };
}

export function addStay(s: DemoState, input: AddStayInput): FdResult {
  const guest = input.guest.trim();
  if (guest.length < 2) return { error: 'Enter the guest name.' };
  const contact = validateStayContact(input.guestEmail, input.guestPhone);
  if (contact.error) return { error: contact.error };
  if (!input.roomType.trim()) return { error: 'Choose a room type.' };
  const rec = s.frontDesk.rooms.find((r) => r.no === input.room);
  if (!rec) return { error: 'Choose a room from the inventory.' };
  if (rec.readiness === 'out_of_order') return { error: `Room ${rec.no} is out of order and cannot be assigned.` };

  const arriving = input.category === 'arriving';
  const departing = input.category === 'departing';
  const todayIso = realTodayIso();
  const arrivalIso = input.arrivalDate || (arriving ? todayIso : addDays(todayIso, departing ? -2 : -1));
  const departureIso = input.departureDate || (departing ? todayIso : addDays(arrivalIso, 2));

  const clash = s.frontDesk.stays.find((st) => {
    if (st.room !== rec.no || st.status === 'checked_out') return false;
    if (input.bookingRef && st.bookingRef === input.bookingRef) return false;
    const bounds = resolveStayBoundsIso(st);
    return stayDateRangesOverlap(arrivalIso, departureIso, bounds.start, bounds.end);
  });
  if (clash) {
    return {
      error: `Room ${rec.no} is already booked for overlapping dates (${clash.guest}: ${clash.arrival} to ${clash.departure}).`,
    };
  }
  if (!arriving && rec.occupied) return { error: `Room ${rec.no} is occupied right now. Choose a vacant room.` };

  const contactClash = s.frontDesk.stays.find(
    (st) =>
      st.status !== 'checked_out' &&
      (!input.bookingRef || st.bookingRef !== input.bookingRef) &&
      ((contact.email && stayEmailsMatch(st.guestEmail, contact.email)) ||
        (contact.phone && stayPhonesMatch(st.guestPhone, contact.phone))),
  );
  if (contactClash) {
    return { error: `This email or phone number is already registered to Room ${contactClash.room} (${contactClash.guest}).` };
  }

  if (!Number.isFinite(input.folioBalance) || input.folioBalance < 0) return { error: 'Folio balance must be 0 or more.' };

  const computedNights = nightsBetween(arrivalIso, departureIso);
  const nights =
    input.nights && input.nights > 0
      ? input.nights
      : Number.isFinite(computedNights) && computedNights > 0
        ? computedNights
        : 1;
  const docType = (input.idDocType ?? '').trim();
  const docNumber = (input.idDocNumber ?? '').trim();
  if (!arriving && (!docType || !docNumber)) {
    return { error: 'Select an ID type and enter the ID number for an Arrived guest.' };
  }
  const verified = Boolean(docType && docNumber);
  const baseBalance = round(input.folioBalance);
  const totalBalance = baseBalance;

  const chargeItems: Array<{ label: string; amount: number }> = [];
  if (baseBalance > 0) {
    chargeItems.push({
      label: `${input.roomType.trim()} (${nights} night${nights === 1 ? '' : 's'}) · Room Tariff`,
      amount: baseBalance,
    });
  }

  const stay: StayRecord = {
    id: uid('stay'),
    room: rec.no,
    guest,
    guestEmail: contact.email,
    guestPhone: contact.phone,
    bookingRef: input.bookingRef || `STAY-${Date.now().toString(36).toUpperCase()}`,
    vip: input.vip || undefined,
    vipTier: input.vip ? (input.vipTier?.trim() || 'VIP') : undefined,
    preferencesSummary: input.roomPreferences?.trim() || undefined,
    dietarySummary: input.foodPreferences?.trim() || undefined,
    milestone: input.notes?.trim() || undefined,
    gmStatus: input.vip ? 'VIP Protocol Active' : undefined,
    verifiedBy: input.vip ? (input.verifiedBy?.trim() || 'Front Desk') : undefined,
    memberCode: input.memberCode,
    roomType: input.roomType.trim(),
    arrival: `${fmtDay(arrivalIso)} · 14:00`,
    departure: `${fmtDay(departureIso)} · 11:00`,
    nights,
    guests: input.guestsCount && input.guestsCount > 0 ? input.guestsCount : 1,
    status: arriving ? 'expected' : 'in_house',
    departsToday: departing || undefined,
    preCheckIn: verified ? 'verified' : 'none',
    idChecked: verified,
    idVerificationStatus: verified ? 'verified' : 'pending',
    ...(docType ? { idDocType: docType } : {}),
    ...(docNumber ? { idDocNumber: docNumber } : {}),
    paid: 0,
    cardMask: '•••• 4242',
    arrivalDate: arrivalIso,
    departureDate: departureIso,
    // arrivals post their balance to the folio at check-in; in-house guests get it immediately
    charges: arriving && chargeItems.length > 0 ? chargeItems : undefined,
  };

  const hasOtherActiveStay = s.frontDesk.stays.some(
    (st) => st.room === rec.no && st.status !== 'checked_out',
  );
  const preserveInlineRoom = arriving && hasOtherActiveStay;
  const folioLines: FolioLine[] = !arriving ? chargeItems.map((c) => ({ id: uid('fo'), label: c.label, amount: c.amount, date: nowLabel() })) : [];
  const needsInspection = arriving && !preserveInlineRoom && input.roomStatus === 'inspection_pending';
  const queued = (s.items.department_supervisor ?? []).some((i) => i.room === rec.no && i.status === 'Awaiting inspection');
  const inspection: WorkItem = {
    id: uid('insp'),
    title: `Turnover inspection · Room ${rec.no}`,
    meta: 'Housekeeping · Completed just now',
    status: 'Awaiting inspection',
    room: rec.no,
  };

  return {
    next: {
      ...s,
      folios: preserveInlineRoom ? s.folios : { ...s.folios, [rec.no]: folioLines },
      items: needsInspection && !queued ? { ...s.items, department_supervisor: [inspection, ...(s.items.department_supervisor ?? [])] } : s.items,
      frontDesk: {
        ...s.frontDesk,
        stays: [...s.frontDesk.stays, stay],
        rooms: preserveInlineRoom
          ? s.frontDesk.rooms
          : patchRoom(s.frontDesk.rooms, rec.no, arriving ? { readiness: input.roomStatus, occupied: false, note: undefined } : { occupied: true }),
      },
      customRooms: preserveInlineRoom
        ? s.customRooms
        : patchCustomRoom(s.customRooms, rec.no, {
            occupied: !arriving,
            readiness: arriving ? input.roomStatus : 'ready',
            badgeStatus: arriving
              ? (input.roomStatus === 'inspection_pending' ? 'INSPECTION PENDING' : 'READY')
              : 'OCCUPIED',
            typeFull: input.roomType.trim(),
            folioBalance: totalBalance > 0
              ? `₹${totalBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
              : undefined,
            guestName: guest,
            guestPhone: contact.phone,
            guestEmail: contact.email,
            bookingRef: stay.bookingRef,
            checkInDate: stay.arrival,
            checkOutDate: stay.departure,
            duration: `${nights} Night${nights === 1 ? '' : 's'} · ${stay.guests ?? 1} Guest${(stay.guests ?? 1) === 1 ? '' : 's'}`,
            guestsCount: stay.guests ?? 1,
            vip: Boolean(input.vip),
            vipTier: input.vip ? (input.vipTier?.trim() || 'VIP') : undefined,
            ...(input.roomPreferences?.trim() ? { preferences: input.roomPreferences.trim() } : {}),
          }),
      ...(input.vip
        ? {
            vipGuests: [
              {
                memberCode: input.memberCode || `VIP-${rec.no}-${Date.now().toString().slice(-4)}`,
                guestName: guest,
                guestEmail: contact.email,
                guestPhone: contact.phone,
                roomNumber: rec.no,
                typeFull: input.roomType.trim(),
                stayRef: stay.bookingRef,
                vipTag: 'VIP',
                roomPreferences: input.roomPreferences?.trim() || undefined,
                foodPreferences: input.foodPreferences?.trim() || undefined,
                notes: input.notes?.trim() || undefined,
                verifiedBy: input.verifiedBy?.trim() || 'Front Desk',
                gmProtocol: 'VIP Protocol Active',
                status: arriving ? 'EXPECTED' : 'ACTIVE',
                checkInDate: stay.arrival,
                checkOutDate: stay.departure,
                duration: `${nights} Night${nights === 1 ? '' : 's'} · ${stay.guests ?? 1} Guest${(stay.guests ?? 1) === 1 ? '' : 's'}`,
                folioBalance:
                  totalBalance > 0
                    ? `₹${totalBalance.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                    : undefined,
                earlyCheckIn: false,
                earlyCheckInFee: 0,
              },
              ...(s.vipGuests ?? []).filter(
                (vg) => vg.stayRef !== stay.bookingRef && vg.roomNumber !== rec.no,
              ),
            ],
          }
        : {}),
      revokedRooms: arriving ? s.revokedRooms : s.revokedRooms.filter((r) => r !== rec.no),
      feed: feedWith(s, 'Front Desk', `Stay added (demo) · ${guest} · Room ${rec.no} · ${arriving ? 'arriving' : departing ? 'departing today' : 'in house'}`),
    },
    message: `${guest} added to Room ${rec.no} as ${arriving ? 'an arrival' : departing ? 'a departure today' : 'an in-house guest'}.`,
  };
}

/* --------------------------------------------------------------------- */
/* Request queue (Front Desk and concierge workflow)                     */
/* --------------------------------------------------------------------- */

export type RequestStep =
  | { kind: 'review' }
  | { kind: 'confirm' }
  | { kind: 'quote'; fee: number; terms: string }
  | { kind: 'accepted' }
  | { kind: 'declined' }
  | { kind: 'complete' }
  | { kind: 'cancel'; reason: string }
  | { kind: 'close'; idVerified?: boolean };

export function requestStep(s: DemoState, itemId: string, step: RequestStep): FdResult {
  const item = (s.items.front_desk_coordinator ?? []).find((i) => i.id === itemId);
  if (!item) return { error: 'That request is no longer in the Front Desk queue.' };

  let status: string;
  let chip: string;
  let tone: WorkItem['tone'];
  let note: string | undefined;
  let message: string;
  let fee = item.fee;
  let folios = s.folios;

  switch (step.kind) {
    case 'review':
      status = 'Acknowledged';
      chip = 'Front Desk reviewing';
      tone = 'info';
      message = `${item.title}: review started, guest notified.`;
      break;
    case 'confirm':
      status = 'In progress';
      chip = 'Confirmed';
      tone = 'success';
      message = `${item.title}: confirmed, no approval or payment needed.`;
      break;
    case 'quote': {
      if (!Number.isFinite(step.fee) || step.fee < 0) return { error: 'Enter a valid price (0 or more).' };
      if (step.terms.trim().length < 3) return { error: 'Add the terms the guest is agreeing to.' };
      status = 'Awaiting guest';
      chip = step.fee > 0 ? `Quote $${step.fee.toFixed(2)}` : 'Terms sent';
      tone = 'warning';
      note = `${step.fee > 0 ? `Price $${step.fee.toFixed(2)}. ` : ''}${step.terms.trim()}`;
      fee = step.fee;
      message = `${item.title}: price and terms sent, waiting for the guest.`;
      break;
    }
    case 'accepted':
      status = 'In progress';
      chip = 'Confirmed';
      tone = 'success';
      note = 'Guest accepted the price and terms';
      message = `${item.title}: guest accepted, booking confirmed.`;
      if (item.fee && item.fee > 0 && item.room) {
        const line: FolioLine = { id: uid('fo'), label: `${item.title.split(' · ')[0]} fee`, amount: item.fee, date: nowLabel() };
        folios = { ...s.folios, [item.room]: [...(s.folios[item.room] ?? []), line] };
        message = `${item.title}: guest accepted. $${item.fee.toFixed(2)} posted to the folio.`;
      }
      break;
    case 'declined':
      status = 'Cancelled';
      chip = 'Guest declined';
      tone = 'neutral';
      note = 'Guest declined; alternatives offered';
      message = `${item.title}: guest declined, alternatives offered.`;
      break;
    case 'complete':
      status = 'Completed';
      chip = 'Completed';
      tone = 'success';
      message = `${item.title}: completed and recorded.`;
      break;
    case 'cancel':
      if (step.reason.trim().length < 3) return { error: 'Choose a reason so the guest hears why.' };
      status = 'Cancelled';
      chip = 'Not available';
      tone = 'neutral';
      note = step.reason.trim();
      message = `${item.title}: cancelled with a reason, alternatives to be offered.`;
      break;
    case 'close':
      if (item.category === 'lost_found' && !step.idVerified) return { error: 'Verify the guest ID in person before releasing a found item.' };
      status = 'Closed';
      chip = 'Closed';
      tone = 'success';
      note = item.category === 'lost_found' ? 'Released after in-person ID check' : undefined;
      message = `${item.title}: case closed.`;
      break;
  }

  const entry = { at: nowLabel(), status, note };
  const items = {
    ...s.items,
    front_desk_coordinator: s.items.front_desk_coordinator.map((i) =>
      i.id === itemId ? { ...i, status, chip, tone, fee, history: [...(i.history ?? []), entry] } : i,
    ),
  };
  return { next: { ...s, items, folios, feed: feedWith(s, 'Front Desk', `${item.ref ?? 'Case'} → ${status} · ${item.title}`) }, message };
}

/** Routes the guest case to a department. The case stays owned by Front Desk; the original timestamp and SLA clock are kept. */
export function routeRequest(s: DemoState, itemId: string, dept: RouteDept): FdResult {
  const item = (s.items.front_desk_coordinator ?? []).find((i) => i.id === itemId);
  if (!item) return { error: 'That request is no longer in the Front Desk queue.' };
  if (item.routedTo) return { error: `Already routed to ${item.routedTo}.` };
  const task: WorkItem = {
    id: uid('route'),
    title: `${item.title} · from Front Desk`,
    meta: `${ROUTE_LABEL[dept]} · Routed from ${item.ref ?? 'Front Desk case'}${item.room ? ` · Room ${item.room}` : ''}`,
    status: 'Unassigned',
    chip: 'Routed by Front Desk',
    tone: 'info',
    room: item.room,
    category: dept,
    priority: item.priority,
    description: item.description,
    linkedRef: item.ref,
    createdAt: item.createdAt,
    history: [{ at: nowLabel(), status: 'Unassigned', note: 'Routed by Front Desk, original timestamp kept' }],
  };
  const items = {
    ...s.items,
    department_dispatcher_supervisor: [task, ...(s.items.department_dispatcher_supervisor ?? [])],
    department_dispatcher: [task, ...(s.items.department_dispatcher ?? [])],
    front_desk_coordinator: (s.items.front_desk_coordinator ?? []).map((i) =>
      i.id === itemId
        ? { ...i, routedTo: ROUTE_LABEL[dept], history: [...(i.history ?? []), { at: nowLabel(), status: i.status, note: `Routed to ${ROUTE_LABEL[dept]}` }] }
        : i,
    ),
  };
  return {
    next: { ...s, items, feed: feedWith(s, 'Front Desk', `${item.ref ?? 'Case'} routed to ${ROUTE_LABEL[dept]} · original timestamp kept`) },
    message: `Routed to ${ROUTE_LABEL[dept]}. Front Desk remains the case owner.`,
  };
}

export function escalateRequest(s: DemoState, itemId: string): FdResult {
  const item = (s.items.front_desk_coordinator ?? []).find((i) => i.id === itemId);
  if (!item) return { error: 'That request is no longer in the Front Desk queue.' };
  if (item.chip === 'Escalated to Duty Manager') return { error: 'Already escalated to the Duty Manager.' };
  const alert: WorkItem = {
    id: uid('esc'),
    title: `Escalated by Front Desk · ${item.title}`,
    meta: `${item.meta}${item.ref ? ` · ${item.ref}` : ''}`,
    status: 'Escalated',
    chip: 'From Front Desk',
    tone: 'warning',
    room: item.room,
    priority: item.priority === 'vip' ? 'vip' : 'normal',
    amount: item.fee,
  };
  const items = {
    ...s.items,
    general_manager: [alert, ...s.items.general_manager],
    front_desk_coordinator: s.items.front_desk_coordinator.map((i) =>
      i.id === itemId
        ? { ...i, chip: 'Escalated to General Manager', tone: 'warning' as const, history: [...(i.history ?? []), { at: nowLabel(), status: i.status, note: 'Escalated to General Manager' }] }
        : i,
    ),
  };
  return {
    next: { ...s, items, feed: feedWith(s, 'Front Desk', `Escalated to General Manager · ${item.title}`) },
    message: 'Escalated to the General Manager.',
  };
}

export interface CaptureInput {
  guest: string;
  room?: string;
  title: string;
  channel: 'Phone' | 'Walk-in' | 'Email';
  note?: string;
}

/** Front Desk captures a case itself (phone, walk-in). Front Desk is the accountable owner. */
export function captureCase(s: DemoState, input: CaptureInput): FdResult {
  if (input.guest.trim().length < 2) return { error: 'Enter the guest name.' };
  if (input.title.trim().length < 3) return { error: 'Describe the case in a few words.' };
  const seq = 2040 + s.items.front_desk_coordinator.length + 1;
  const created = nowLabel();
  const item: WorkItem = {
    id: uid('case'),
    title: `Guest case · ${input.title.trim()}`,
    meta: `${input.channel} · ${input.guest.trim()}${input.room ? ` · Room ${input.room}` : ''} · Owner: Front Desk`,
    status: 'Open',
    chip: `Case #${seq}`,
    tone: 'warning',
    room: input.room || undefined,
    owner: 'Front Desk',
    channel: input.channel,
    ref: nextOperationalReference(s, 'TSK', input.room),
    description: input.note?.trim() || undefined,
    createdAt: created,
    history: [{ at: created, status: 'Open', note: `Captured by ${input.channel.toLowerCase()}` }],
  };
  return {
    next: {
      ...s,
      items: { ...s.items, front_desk_coordinator: [item, ...s.items.front_desk_coordinator] },
      feed: feedWith(s, 'Front Desk', `Guest case opened · ${input.title.trim()} · ${input.channel}`),
    },
    message: `Case FD-${seq} opened. Front Desk is the owner.`,
  };
}

/* --------------------------------------------------------------------- */
/* Complaint & recovery (F32)                                            */
/* --------------------------------------------------------------------- */

export interface ComplaintInput {
  room: string;
  summary: string;
  severity: ComplaintCase['severity'];
  comp: number;
}

export function logComplaint(s: DemoState, input: ComplaintInput): FdResult {
  const stay = s.frontDesk.stays.find((x) => x.room === input.room && x.status === 'in_house');
  if (!stay) return { error: 'Choose an in-house guest.' };
  if (input.summary.trim().length < 5) return { error: 'Describe the complaint (5+ characters).' };
  if (!Number.isFinite(input.comp) || input.comp < 0) return { error: 'Compensation must be 0 or more.' };

  const prior = s.frontDesk.complaints.find((c) => c.room === input.room);
  const severity: ComplaintCase['severity'] = stay.vip || prior ? (input.severity === 'critical' ? 'critical' : 'vip') : input.severity;
  const withinLimit = input.comp <= FRONT_DESK_COMP_LIMIT;
  const applied = withinLimit && input.comp > 0;
  const created = nowLabel();
  const ref = nextOperationalReference(s, 'GC', input.room);

  const alert: WorkItem = {
    id: uid('cmp-alert'),
    title: `Guest complaint · Room ${input.room}`,
    meta: `${stay.guest} · ${input.summary.trim()}${prior ? ` · Repeat complaint (see ${prior.ref})` : ''}`,
    status: 'Escalated',
    chip: withinLimit ? 'Alert from Front Desk' : 'Above Front Desk limit',
    tone: withinLimit ? 'info' : 'warning',
    room: input.room,
    priority: severity === 'normal' ? 'normal' : severity,
    amount: input.comp > 0 ? input.comp : undefined,
  };
  const complaint: ComplaintCase = {
    id: uid('cmp'),
    ref,
    room: input.room,
    guest: stay.guest,
    summary: input.summary.trim(),
    severity,
    comp: input.comp,
    compApplied: applied,
    createdAt: created,
    managerItemId: alert.id,
    repeatOf: prior?.ref,
  };
  return {
    next: {
      ...s,
      folios: applied ? addFolioLine(s, input.room, 'Service recovery credit', -input.comp) : s.folios,
      items: { ...s.items, general_manager: [alert, ...s.items.general_manager] },
      frontDesk: { ...s.frontDesk, complaints: [complaint, ...s.frontDesk.complaints] },
      feed: feedWith(s, 'Front Desk', `Complaint ${ref} logged · Room ${input.room} · General Manager alerted`),
    },
    message: applied
      ? `Complaint logged and General Manager alerted. $${input.comp.toFixed(2)} credit applied within your $${FRONT_DESK_COMP_LIMIT} limit.`
      : withinLimit
        ? 'Complaint logged and General Manager alerted.'
        : `Complaint logged. $${input.comp.toFixed(2)} is above your $${FRONT_DESK_COMP_LIMIT} limit, so it waits for General Manager approval.`,
  };
}

/** Posts a credit the General Manager has approved. Front Desk never approves above its own limit. */
export function applyApprovedComp(s: DemoState, complaintId: string): FdResult {
  const c = s.frontDesk.complaints.find((x) => x.id === complaintId);
  if (!c) return { error: 'Complaint not found.' };
  if (c.compApplied) return { error: 'This credit is already applied.' };
  const alert = s.items.general_manager.find((i) => i.id === c.managerItemId);
  if (!alert || alert.status !== 'Resolved') return { error: 'The General Manager has not approved this credit yet.' };
  return {
    next: {
      ...s,
      folios: addFolioLine(s, c.room, 'Service recovery credit (approved)', -c.comp),
      frontDesk: { ...s.frontDesk, complaints: s.frontDesk.complaints.map((x) => (x.id === c.id ? { ...x, compApplied: true } : x)) },
      feed: feedWith(s, 'Front Desk', `Approved credit applied · ${c.ref} · $${c.comp}`),
    },
    message: `Approved credit of $${c.comp.toFixed(2)} posted to the folio.`,
  };
}

/* --------------------------------------------------------------------- */
/* Booking-payment reconciliation (F14)                                  */
/* --------------------------------------------------------------------- */

export function syncAction(s: DemoState, issueId: string, action: 'retry' | 'confirm' | 'refund'): FdResult {
  const issue = s.frontDesk.sync.find((x) => x.id === issueId);
  if (!issue) return { error: 'Reconciliation item not found.' };
  if (issue.bookingState !== 'PMS_Sync_Failed') return { error: 'This booking is already resolved.' };

  const withState = (bookingState: SyncIssue['bookingState']): FrontDeskState => ({
    ...s.frontDesk,
    sync: s.frontDesk.sync.map((x) => (x.id === issueId ? { ...x, bookingState } : x)),
  });

  if (action === 'retry') {
    const pms = s.integrations.pms ?? 'healthy';
    if (pms !== 'healthy') return { error: `PMS is ${pms} (simulated), so the retry failed again. Retry after it recovers or confirm manually.` };
    return {
      next: settleBookingFromSync(
        { ...s, frontDesk: withState('PMS_Confirmed'), feed: feedWith(s, 'Front Desk', `PMS sync recovered · ${issue.bookingRef}`) },
        issue.bookingRef,
        'confirmed',
      ),
      message: `${issue.bookingRef} confirmed in the PMS. Payment was never duplicated.`,
    };
  }
  if (action === 'confirm') {
    return {
      next: settleBookingFromSync(
        { ...s, frontDesk: withState('Manual_Confirm'), feed: feedWith(s, 'Front Desk', `Booking manually confirmed · ${issue.bookingRef}`) },
        issue.bookingRef,
        'confirmed',
      ),
      message: `${issue.bookingRef} manually confirmed and audited.`,
    };
  }
  const request: WorkItem = {
    id: uid('refund'),
    title: `Authorized refund · booking ${issue.bookingRef}`,
    meta: `Requested by Front Desk · ${issue.guest} · Card ${issue.cardMask}`,
    status: 'Pending approval',
    chip: 'Booking not confirmed',
    tone: 'warning',
    amount: issue.amount,
  };
  return {
    next: settleBookingFromSync(
      {
        ...s,
        frontDesk: withState('Refund_Requested'),
        items: s.items,
        feed: feedWith(s, 'Front Desk', `Refund requested · ${issue.bookingRef} · $${issue.amount}`),
      },
      issue.bookingRef,
      'cancelled',
    ),
    message: `Refund of $${issue.amount.toFixed(2)} recorded.`,
  };
}

/* --------------------------------------------------------------------- */
/* Housekeeping link (F21): other roles' actions update room readiness   */
/* --------------------------------------------------------------------- */

/**
 * Called by the store after another role advances an item. Keeps the Front Desk room board in step:
 * a fulfiller starting/finishing a vacant-room turnover moves it through Cleaning → Awaiting inspection,
 * and only a supervisor's approval makes it Ready.
 */
export function afterAdvance(s: DemoState, roleId: RoleId, next: string, room?: string): DemoState {
  if (!room) return s;
  const rec = s.frontDesk.rooms.find((r) => r.no === room);
  if (!rec || rec.occupied) return s;

  let readiness: Readiness | null = null;
  let items = s.items;
  let text = '';

  if (roleId === 'task_fulfiller') {
    if (next === 'In progress') {
      readiness = 'cleaning';
      text = `Room ${room} cleaning started`;
    }
    if (next === 'Completed' || next === 'Awaiting inspection') {
      readiness = 'inspection_pending';
      text = `Room ${room} cleaned, awaiting supervisor inspection`;
      const queued = items.department_supervisor.some((i) => i.room === room && i.status === 'Awaiting inspection');
      if (!queued) {
        const inspection: WorkItem = {
          id: uid('insp'),
          title: `Turnover inspection · Room ${room}`,
          meta: 'Housekeeping · Completed just now',
          status: 'Awaiting inspection',
          room,
        };
        items = { ...items, department_supervisor: [inspection, ...items.department_supervisor] };
      }
    }
  }
  if (roleId === 'department_supervisor') {
    if (next === 'Closed' || next === 'Completed') {
      readiness = 'ready';
      text = `Room ${room} inspected and Ready`;
    }
    if (next === 'Reopened') {
      readiness = 'inspection_failed';
      text = `Room ${room} failed inspection`;
    }
  }
  if (!readiness) return s;
  return {
    ...s,
    items,
    frontDesk: { ...s.frontDesk, rooms: patchRoom(s.frontDesk.rooms, room, { readiness, note: undefined }) },
    feed: feedWith(s, 'Housekeeping', text),
  };
}
