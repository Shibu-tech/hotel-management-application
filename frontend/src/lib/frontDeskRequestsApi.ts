import { apiFetch, getApiBaseUrl, parseApiJson } from '@/lib/authApi';

export interface RequestCategoryDto {
  id: number;
  name: string;
}

export interface FrontDeskAttachment {
  id?: string;
  name: string;
  size: string;
  sizeKb?: number;
  type: string;
  url: string;
  caption?: string;
}

export interface FrontDeskHistoryEntry {
  at: string;
  status: string;
  actor?: string;
  note?: string;
}

export interface FrontDeskReplyEntry {
  id: string;
  sender: 'guest' | 'front_desk';
  senderName: string;
  text: string;
  at: string;
}

export interface FrontDeskRequestDto {
  id: number;
  ref: string;
  hotelId: number;
  roomNumber?: string | null;
  stayRef?: string | null;
  guestName: string;
  guestPhone?: string | null;
  guestEmail?: string | null;
  source: string;
  category: string;
  preferredDateTime?: string | null;
  description: string;
  additionalInstructions?: string | null;
  attachments: FrontDeskAttachment[];
  status: string;
  routedTo?: string | null;
  assigneeName?: string | null;
  slaWindow?: string | null;
  routingInstructions?: string | null;
  resolutionNotes?: string | null;
  escalationReason?: string | null;
  history: FrontDeskHistoryEntry[];
  replies: FrontDeskReplyEntry[];
  lastReplySender?: string | null;
  fdUnread?: boolean;
  guestUnread?: boolean;
  vip?: boolean;
  priority?: 'HIGH' | 'NORMAL' | string;
  seen?: boolean;
  createdAt: string;
  updatedAt: string;
}

export function isVipRequest(item: Pick<FrontDeskRequestDto, 'vip' | 'priority'>): boolean {
  return Boolean(item.vip || String(item.priority || '').toUpperCase() === 'HIGH');
}

export function sortFrontDeskRequests(items: FrontDeskRequestDto[]): FrontDeskRequestDto[] {
  return [...items].sort((a, b) => {
    const aVip = isVipRequest(a);
    const bVip = isVipRequest(b);
    if (aVip !== bVip) return aVip ? -1 : 1;
    const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (aVip) {
      // Chronological among VIP requests
      return aTime !== bTime ? aTime - bTime : a.id - b.id;
    }
    // Most recent first among standard requests
    return bTime !== aTime ? bTime - aTime : b.id - a.id;
  });
}

export interface CreateGuestFrontDeskRequestPayload {
  category: string;
  preferredDateTime?: string;
  description: string;
  additionalInstructions?: string;
  attachments: FrontDeskAttachment[];
}

export interface CreateStaffFrontDeskCasePayload {
  roomNumber?: string;
  guestName?: string;
  channel?: string;
  category: string;
  preferredDateTime?: string;
  description: string;
  additionalInstructions?: string;
  attachments: FrontDeskAttachment[];
}

export type StaffFrontDeskActionType =
  | 'MARK_READ'
  | 'ACKNOWLEDGE'
  | 'COMPLETE'
  | 'RESOLVE'
  | 'ROUTE'
  | 'ESCALATE'
  | 'REPLY';

export interface RoutingStaffDto {
  id: number;
  fullName: string;
  employeeCode: string;
  role: string;
  departmentName: string;
}

export interface StaffFrontDeskActionPayload {
  action: StaffFrontDeskActionType;
  note?: string;
  routedTo?: string;
  assigneeId?: number;
  assigneeName?: string;
  slaWindow?: string;
  routingInstructions?: string;
  replyText?: string;
}

export async function fetchRoutingStaff(
  slug: string,
  department: string,
): Promise<RoutingStaffDto[]> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/front-desk-requests/routing-staff?department=${encodeURIComponent(department)}`,
    { method: 'GET' },
  );
  return parseApiJson<RoutingStaffDto[]>(res);
}

// ------------------------------------------------------------------
// Guest Portal APIs (Uses HttpOnly hotel_guest_token session cookie)
// ------------------------------------------------------------------

export async function fetchGuestRequestCategories(): Promise<RequestCategoryDto[]> {
  const res = await apiFetch('/guest-auth/request-categories', { method: 'GET' });
  return parseApiJson<RequestCategoryDto[]>(res);
}

export async function fetchPublicHotelRequestCategories(slug: string): Promise<RequestCategoryDto[]> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/public/request-categories`, {
    method: 'GET',
  });
  return parseApiJson<RequestCategoryDto[]>(res);
}

export async function fetchGuestFrontDeskRequests(): Promise<FrontDeskRequestDto[]> {
  const res = await apiFetch('/guest-auth/front-desk-requests', { method: 'GET' });
  return parseApiJson<FrontDeskRequestDto[]>(res);
}

export async function createGuestFrontDeskRequest(
  payload: CreateGuestFrontDeskRequestPayload,
): Promise<FrontDeskRequestDto> {
  const res = await apiFetch('/guest-auth/front-desk-requests', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseApiJson<FrontDeskRequestDto>(res);
}

export async function replyToGuestFrontDeskRequest(
  id: number,
  text: string,
): Promise<FrontDeskRequestDto> {
  const res = await apiFetch(`/guest-auth/front-desk-requests/${id}/reply`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
  return parseApiJson<FrontDeskRequestDto>(res);
}

export async function markGuestFrontDeskRequestRead(id: number): Promise<FrontDeskRequestDto> {
  const res = await apiFetch(`/guest-auth/front-desk-requests/${id}/read`, {
    method: 'POST',
  });
  return parseApiJson<FrontDeskRequestDto>(res);
}

// ------------------------------------------------------------------
// Front Desk / Hotel Staff APIs
// ------------------------------------------------------------------

export async function fetchHotelRequestCategories(slug: string): Promise<RequestCategoryDto[]> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/request-categories`, {
    method: 'GET',
  });
  return parseApiJson<RequestCategoryDto[]>(res);
}

export async function addHotelRequestCategory(
  slug: string,
  name: string,
): Promise<RequestCategoryDto> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/request-categories`, {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  return parseApiJson<RequestCategoryDto>(res);
}

export async function deleteHotelRequestCategory(slug: string, id: number): Promise<void> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/request-categories/${id}`, {
    method: 'DELETE',
  });
  await parseApiJson<unknown>(res);
}

export async function fetchHotelFrontDeskRequests(slug: string): Promise<FrontDeskRequestDto[]> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/front-desk-requests`, {
    method: 'GET',
  });
  return parseApiJson<FrontDeskRequestDto[]>(res);
}

export async function createStaffFrontDeskCase(
  slug: string,
  payload: CreateStaffFrontDeskCasePayload,
): Promise<FrontDeskRequestDto> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/front-desk-requests`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseApiJson<FrontDeskRequestDto>(res);
}

export async function actOnFrontDeskRequest(
  slug: string,
  id: number,
  payload: StaffFrontDeskActionPayload,
): Promise<FrontDeskRequestDto> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/front-desk-requests/${id}/action`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseApiJson<FrontDeskRequestDto>(res);
}

export function isFrontDeskRequestDone(status?: string | null): boolean {
  const norm = (status || '').trim();
  return norm === 'Completed' || norm === 'Resolved' || norm === 'Closed' || norm === 'Finished';
}

export interface HotelNotificationDto {
  id: number;
  hotelId: number;
  requestId?: number | null;
  category: string;
  title: string;
  message: string;
  roomNumber?: string | null;
  guestName?: string | null;
  actionTab: string;
  createdAt: string;
}

export async function fetchHotelNotifications(slug: string): Promise<HotelNotificationDto[]> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/notifications`, {
    method: 'GET',
  });
  return parseApiJson<HotelNotificationDto[]>(res);
}

export async function markHotelNotificationRead(slug: string, id: number): Promise<void> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/notifications/${id}/read`, {
    method: 'POST',
  });
  await parseApiJson<unknown>(res);
}

export async function markAllHotelNotificationsRead(slug: string): Promise<void> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/notifications/read-all`, {
    method: 'POST',
  });
  await parseApiJson<unknown>(res);
}

/**
 * Real-time Server-Sent Events (SSE) subscription for hotel Front Desk / GM updates.
 * Automatically notifies callbacks on guest requests, guest replies, escalations, and read ticks.
 */
export function subscribeHotelFrontDeskStream(
  slug: string,
  onUpdate: () => void,
): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }
  const url = `${getApiBaseUrl()}/hotels/${encodeURIComponent(slug)}/front-desk-stream`;
  let es: EventSource | null = null;
  try {
    es = new EventSource(url, { withCredentials: true });
    es.addEventListener('front-desk-update', onUpdate);
  } catch {
    // Polling fallback stays active
  }
  return () => {
    es?.removeEventListener('front-desk-update', onUpdate);
    es?.close();
  };
}

/**
 * Real-time SSE subscription for Guest QR Portal (notifies when Front Desk replies or closes a request).
 */
export function subscribeGuestFrontDeskStream(onUpdate: () => void): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }
  const url = `${getApiBaseUrl()}/guest-auth/front-desk-stream`;
  let es: EventSource | null = null;
  try {
    es = new EventSource(url, { withCredentials: true });
    es.addEventListener('front-desk-update', onUpdate);
  } catch {
    // Polling fallback stays active
  }
  return () => {
    es?.removeEventListener('front-desk-update', onUpdate);
    es?.close();
  };
}
