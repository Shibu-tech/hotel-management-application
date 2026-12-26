import { apiFetch, parseApiJson } from './authApi.ts';
import type {
  GuestLostItemRecord,
  LostFoundClaim,
  LostFoundItem,
  LostItemLifecycleStatus,
  LostItemStatus,
} from '../types/demo.ts';

export interface LostFoundOverviewPayload {
  foundItems: LostFoundItem[];
  claims: LostFoundClaim[];
  lostReports: GuestLostItemRecord[];
  restrictedCount: number;
}

export interface CreateFoundItemPayload {
  name: string;
  category?: string;
  foundLocation: string;
  foundDate?: string;
  sensitive?: boolean;
  photo?: string;
  loggedBy?: string;
}

export interface CreateGuestLostReportPayload {
  itemName: string;
  category?: string;
  description: string;
  dateLost?: string;
  timeLost?: string;
  lastLocation?: string;
  photoUrl?: string;
  additionalInfo?: string;
  guestPhone?: string;
}

export interface CreateHotelLostReportPayload {
  roomNumber: string;
  guestName: string;
  bookingRef?: string;
  guestPhone?: string;
  itemName: string;
  category?: string;
  description?: string;
  dateLost?: string;
  timeLost?: string;
  lastLocation?: string;
  photoUrl?: string;
}

export interface UpdateGuestLostReportPayload {
  status?: LostItemStatus;
  staffNotes?: string;
  matchedFoundItemId?: number;
}

// ---------------------------------------------------------------------------
// Guest Portal API (authenticated via HttpOnly hotel_guest_token cookie)
// ---------------------------------------------------------------------------

export async function fetchMyGuestLostFound(): Promise<LostFoundOverviewPayload | null> {
  try {
    const res = await apiFetch('/guest-lost-found', { method: 'GET' });
    if (!res.ok) {
      return null;
    }
    return await parseApiJson<LostFoundOverviewPayload>(res);
  } catch {
    return null;
  }
}

export async function claimMyGuestFoundItem(
  itemId: string,
  message?: string,
): Promise<LostFoundClaim> {
  const res = await apiFetch(`/guest-lost-found/items/${encodeURIComponent(itemId)}/claim`, {
    method: 'POST',
    body: JSON.stringify({ message }),
  });
  return parseApiJson<LostFoundClaim>(res);
}

export async function createMyGuestLostReport(
  payload: CreateGuestLostReportPayload,
): Promise<GuestLostItemRecord> {
  const res = await apiFetch('/guest-lost-found/reports', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseApiJson<GuestLostItemRecord>(res);
}

// ---------------------------------------------------------------------------
// Front Desk / Hotel Staff API (authenticated via HttpOnly hotel_auth_token)
// ---------------------------------------------------------------------------

export async function fetchHotelLostFound(slug: string): Promise<LostFoundOverviewPayload | null> {
  try {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/lost-found`, {
      method: 'GET',
    });
    if (!res.ok) {
      return null;
    }
    return await parseApiJson<LostFoundOverviewPayload>(res);
  } catch {
    return null;
  }
}

export async function createHotelFoundItem(
  slug: string,
  payload: CreateFoundItemPayload,
): Promise<LostFoundItem> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/lost-found/items`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseApiJson<LostFoundItem>(res);
}

export async function updateHotelFoundItemStatus(
  slug: string,
  itemId: string,
  lifecycleStatus: LostItemLifecycleStatus,
): Promise<LostFoundItem> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/lost-found/items/${encodeURIComponent(itemId)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ lifecycleStatus }),
    },
  );
  return parseApiJson<LostFoundItem>(res);
}

export async function deleteHotelFoundItem(slug: string, itemId: string): Promise<void> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/lost-found/items/${encodeURIComponent(itemId)}`,
    {
      method: 'DELETE',
    },
  );
  if (!res.ok) {
    await parseApiJson(res);
  }
}

export async function releaseHotelLostFoundClaim(
  slug: string,
  claimId: string,
): Promise<LostFoundClaim> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/lost-found/claims/${encodeURIComponent(claimId)}/release`,
    {
      method: 'POST',
    },
  );
  return parseApiJson<LostFoundClaim>(res);
}

export async function createHotelGuestLostReport(
  slug: string,
  payload: CreateHotelLostReportPayload,
): Promise<GuestLostItemRecord> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/lost-found/reports`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseApiJson<GuestLostItemRecord>(res);
}

export async function updateHotelGuestLostReport(
  slug: string,
  reportId: string,
  payload: UpdateGuestLostReportPayload,
): Promise<GuestLostItemRecord> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/lost-found/reports/${encodeURIComponent(reportId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
  return parseApiJson<GuestLostItemRecord>(res);
}

export async function deleteHotelGuestLostReport(
  slug: string,
  reportId: string,
): Promise<void> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/lost-found/reports/${encodeURIComponent(reportId)}`,
    {
      method: 'DELETE',
    },
  );
  if (!res.ok) {
    await parseApiJson(res);
  }
}
