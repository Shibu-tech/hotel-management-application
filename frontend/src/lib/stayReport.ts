import { parseFlexibleDateIso } from './bookings';
import { resolveStayFolioLines } from './frontDesk';
import { fetchFolioPayments, type FolioPaymentDto } from './hotelStaysApi';
import { hotelRoomServiceFolio } from './roomServiceApi';
import type { DemoState, FolioLine, StayRecord } from '@/types/demo';

export function summarizeStayFolio(rawLines: FolioLine[], dbPayments: FolioPaymentDto[], recordedPaid: number) {
  // Merge persistent DB-backed payment records so paid bills (Cash / UPI / Split + TXN ID)
  // always remain visible across refreshes/SSE, and new mid-stay charges stay unpaid.
  const dbPaidLines: FolioLine[] = dbPayments.map((p) => ({
    id: `db-pay-${p.id}`,
    label: p.itemLabel,
    amount: Number(p.amount) || 0,
    date: p.paidAtLabel || 'Paid',
    paid: true,
    paidAt: p.paidAtLabel || undefined,
    paymentMethod: p.paymentMethod,
    cashAmount: p.cashAmount != null ? Number(p.cashAmount) : undefined,
    upiAmount: p.upiAmount != null ? Number(p.upiAmount) : undefined,
    upiTransactionId: p.upiTransactionId || undefined,
  }));

  const dbPaidKeys = new Map<string, number>();
  for (const pl of dbPaidLines) {
    const key = `${pl.label.trim().toLowerCase()}|${pl.amount.toFixed(2)}`;
    dbPaidKeys.set(key, (dbPaidKeys.get(key) ?? 0) + 1);
  }

  const mergedPaidLines: FolioLine[] = [...dbPaidLines];
  const mergedUnpaidLines: FolioLine[] = [];
  const consumedPaidKeys = new Map(dbPaidKeys);
  for (const l of rawLines) {
    const key = `${l.label.trim().toLowerCase()}|${(Number(l.amount) || 0).toFixed(2)}`;
    if (l.paid) {
      const count = consumedPaidKeys.get(key) ?? 0;
      if (count > 0) {
        consumedPaidKeys.set(key, count - 1);
      } else {
        mergedPaidLines.push(l);
      }
    } else {
      const count = consumedPaidKeys.get(key) ?? 0;
      if (count > 0) {
        consumedPaidKeys.set(key, count - 1);
      } else {
        mergedUnpaidLines.push(l);
      }
    }
  }

  const lines = [...mergedPaidLines, ...mergedUnpaidLines];
  const totalCharges = Math.round(lines.reduce((sum, l) => sum + (Number.isFinite(l.amount) ? l.amount : 0), 0) * 100) / 100;
  const paidFromLines = Math.round(
    mergedPaidLines.reduce((sum, l) => sum + (Number.isFinite(l.amount) ? l.amount : 0), 0) * 100,
  ) / 100;
  const paidAmount = Math.max(paidFromLines, recordedPaid);
  const balance = Math.max(0, Math.round((totalCharges - paidAmount) * 100) / 100);
  return { lines, totalCharges, paidAmount, balance, paidLines: mergedPaidLines, unpaidLines: mergedUnpaidLines };
}

export function checkInDate(stay: StayRecord): string | null {
  return parseFlexibleDateIso(stay.arrivalDate) ?? parseFlexibleDateIso(stay.arrival);
}

/**
 * Checks whether a stay's normalized Check-In calendar date (YYYY-MM-DD) falls
 * inclusively within [fromDate, toDate] (start-of-day to end-of-day, no TZ drift).
 * Applies across all stay statuses (Arriving, In-House, Checked-Out).
 */
export function isStayCheckInInRange(stay: StayRecord, fromRaw: string, toRaw: string): boolean {
  const fromIso = parseFlexibleDateIso(fromRaw);
  const toIso = parseFlexibleDateIso(toRaw);
  const dateIso = checkInDate(stay);
  if (!fromIso || !toIso || !dateIso) return false;
  return dateIso >= fromIso && dateIso <= toIso;
}

export async function loadStayReport(state: DemoState, slug: string, stay: StayRecord) {
  const active = stay.status === 'in_house';
  const room = active ? state.customRooms?.find(r => r.no === stay.room) : undefined;
  const [payments, services] = await Promise.all([
    slug && stay.bookingRef ? fetchFolioPayments(slug, stay.room, stay.bookingRef) : [],
    slug && active ? hotelRoomServiceFolio(slug, stay.room) : [],
  ]);
  // Room-level balances belong to the current occupant. Reservations and past stays
  // can use only their own saved charges, history, and booking-specific payments.
  const raw = resolveStayFolioLines(active ? state : { ...state, folios: {} }, stay.room, stay,
    Number.parseFloat(String(room?.folioBalance ?? '').replace(/[^0-9.]/g, '')), services);
  const folio = summarizeStayFolio(raw, payments, stay.paid ?? 0);
  return {
    ...folio, stay, phone: stay.guestPhone || room?.guestPhone || '', email: stay.guestEmail || room?.guestEmail || '',
    arrival: checkInDate(stay) ?? stay.arrival,
    departure: parseFlexibleDateIso(stay.departureDate) ?? parseFlexibleDateIso(stay.departure) ?? stay.departure,
    status: { expected: 'Arriving', in_house: 'In-House', checked_out: 'Checked-Out' }[stay.status],
    methods: [...new Set(folio.paidLines.map(line => line.paymentMethod).filter(Boolean))].join(', '),
  };
}

export type StayReport = Awaited<ReturnType<typeof loadStayReport>>;
export const reportColumns = ['Stay ID', 'Booking ID', 'Guest name', 'Phone', 'Email', 'Room type', 'Room number',
  'Persons', 'Stay status', 'Check-in', 'Check-out', 'Payment methods', 'Paid (INR)', 'Balance due (INR)', 'Total folio (INR)'];

export function reportRow(r: StayReport) {
  const s = r.stay;
  return [s.id, s.bookingRef ?? '', s.guest, r.phone, r.email, s.roomType, s.room, s.guests ?? '', r.status,
  r.arrival, r.departure, r.methods, r.paidAmount.toFixed(2), r.balance.toFixed(2), r.totalCharges.toFixed(2)];
}

export function downloadStayCsv(reports: StayReport[], filename: string) {
  const csv = [reportColumns, ...reports.map(reportRow)].map(row => row.map(value => {
    const text = String(value);
    const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
    return '"' + safe.replace(/"/g, '""') + '"';
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
