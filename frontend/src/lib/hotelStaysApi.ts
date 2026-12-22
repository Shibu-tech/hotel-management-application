import { apiFetch, parseApiJson } from './authApi.ts';

export interface UpsertStayPayload {
  roomNumber: string;
  floor?: number;
  typeTag?: string;
  typeFull?: string;
  guestName: string;
  guestEmail?: string;
  guestPhone?: string;
  category: 'arriving' | 'in_house' | 'departing';
  readiness?: string;
  checkInDate?: string;
  checkOutDate?: string;
  duration?: string;
  nights?: number;
  guestsCount?: number;
  bookingRef?: string;
  folioBalance?: string;
  vip?: boolean;
  idDocType?: string;
  idDocNumber?: string;
  earlyCheckIn?: boolean;
  earlyCheckInFee?: number;
}

export interface MoveStayPayload {
  fromRoomNumber: string;
  toRoomNumber: string;
  toFloor?: number;
  toTypeTag?: string;
  toTypeFull?: string;
  guestName?: string;
  guestEmail?: string;
  guestPhone?: string;
  checkInDate?: string;
  checkOutDate?: string;
  duration?: string;
  vip?: boolean;
}

export async function syncHotelStay(slug: string, payload: UpsertStayPayload): Promise<unknown> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/stays`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseApiJson(res);
}

export interface RoomReservationDto {
  id: number;
  roomNumber: string;
  bookingRef: string;
  guestName: string;
  guestEmail?: string | null;
  guestPhone?: string | null;
  typeTag?: string | null;
  typeFull?: string | null;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  duration?: string | null;
  folioBalance?: string | null;
  idDocType?: string | null;
  idDocNumber?: string | null;
  idVerified?: boolean;
  vip?: boolean;
  vipTier?: string | null;
  status: string;
}

export interface RoomAvailabilityResponse {
  checkIn: string;
  checkOut: string;
  availableRoomNumbers: string[];
  availableTypeTags: string[];
}

export async function fetchHotelReservations(slug: string): Promise<RoomReservationDto[]> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/stays/reservations`);
  return parseApiJson<RoomReservationDto[]>(res);
}

export async function fetchRoomAvailability(
  slug: string,
  checkIn: string,
  checkOut: string,
): Promise<RoomAvailabilityResponse> {
  const q = new URLSearchParams({ checkIn, checkOut });
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/stays/availability?${q.toString()}`);
  return parseApiJson<RoomAvailabilityResponse>(res);
}

export async function checkInHotelStay(
  slug: string,
  roomNumber: string,
  stayRef?: string,
): Promise<unknown> {
  const qs = stayRef ? `?stayRef=${encodeURIComponent(stayRef)}` : '';
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/stays/${encodeURIComponent(roomNumber)}/check-in${qs}`,
    { method: 'POST' },
  );
  return parseApiJson(res);
}

export async function checkOutHotelStay(slug: string, roomNumber: string): Promise<unknown> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/stays/${encodeURIComponent(roomNumber)}/check-out`,
    { method: 'POST' },
  );
  return parseApiJson(res);
}

export async function moveHotelStay(slug: string, payload: MoveStayPayload): Promise<unknown> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/stays/move`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseApiJson(res);
}

export async function verifyHotelStayId(
  slug: string,
  roomNumber: string,
  payload: { idDocType: string; idDocNumber: string },
): Promise<unknown> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/stays/${encodeURIComponent(roomNumber)}/verify-id`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
  return parseApiJson(res);
}

export interface FolioPaymentDto {
  id: number;
  roomNumber: string;
  stayRef?: string | null;
  itemLabel: string;
  amount: number;
  paymentMethod: 'Cash' | 'UPI' | 'Cash + UPI';
  cashAmount?: number | null;
  upiAmount?: number | null;
  upiTransactionId?: string | null;
  paidAtLabel?: string | null;
  createdAt?: string | null;
}

export interface RecordFolioPaymentPayload {
  stayRef?: string;
  items: Array<{ label: string; amount: number }>;
  paymentMethod: 'Cash' | 'UPI' | 'Cash + UPI';
  cashAmount?: number;
  upiAmount?: number;
  upiTransactionId?: string;
  paidAtLabel?: string;
  nextFolioBalance?: string;
}

export async function fetchFolioPayments(
  slug: string,
  roomNumber: string,
  stayRef?: string,
): Promise<FolioPaymentDto[]> {
  const qs = stayRef ? `?stayRef=${encodeURIComponent(stayRef)}` : '';
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/stays/${encodeURIComponent(roomNumber)}/payments${qs}`,
  );
  return parseApiJson<FolioPaymentDto[]>(res);
}

export async function recordFolioPayment(
  slug: string,
  roomNumber: string,
  payload: RecordFolioPaymentPayload,
): Promise<FolioPaymentDto[]> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/stays/${encodeURIComponent(roomNumber)}/payments`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
  return parseApiJson<FolioPaymentDto[]>(res);
}

export async function updateHotelFolioBalance(
  slug: string,
  roomNumber: string,
  folioBalance: string,
): Promise<unknown> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/stays/${encodeURIComponent(roomNumber)}/folio-balance`,
    {
      method: 'PATCH',
      body: JSON.stringify({ folioBalance }),
    },
  );
  return parseApiJson(res);
}

export async function updateHotelStayContact(
  slug: string,
  roomNumber: string,
  payload: { guestEmail?: string; guestPhone?: string },
): Promise<unknown> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/stays/${encodeURIComponent(roomNumber)}/contact`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
  return parseApiJson(res);
}

/**
 * Permanently deletes every database record of one CHECKED-OUT stay (orders, issues, VIP records,
 * portal sessions, closed service requests). The backend refuses if the guest is still checked in.
 */
export async function deleteHotelCheckedOutStay(
  slug: string,
  roomNumber: string,
  stayRef: string,
): Promise<void> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/stays/${encodeURIComponent(roomNumber)}/history?stayRef=${encodeURIComponent(stayRef)}`,
    { method: 'DELETE' },
  );
  await parseApiJson<null>(res);
}
