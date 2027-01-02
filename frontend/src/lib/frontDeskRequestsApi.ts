import { apiFetch, getApiBaseUrl, parseApiJson } from '@/lib/authApi';
import { shouldRunRealtimeWhileHidden } from '@/lib/desktopNotifications';
import { invalidatePendingDataRequests, sharePendingDataRequest } from '@/lib/sharedDataRequest';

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
  dutyStatus?: 'ON_DUTY' | 'ON_BREAK' | 'OFF_DUTY' | string;
  onDuty?: boolean;
  activeTasks?: number;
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
  maintenanceCategory?: string;
  maintenanceSubcategory?: string;
  maintenanceDescription?: string;
  maintenancePriority?: 'normal' | 'urgent';
  maintenancePhotoUrl?: string;
  maintenanceVisitTime?: string;
  maintenanceRoomAccess?: string;
  diningItems?: { dishId?: string; name: string; qty: number; price: number }[];
  diningTaxAmount?: number;
  diningNotes?: string;
  diningRequestedServiceAt?: string;
}

export async function deleteFrontDeskRequest(
  slug: string,
  requestId: number,
): Promise<void> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/front-desk-requests/${requestId}`,
    { method: 'DELETE' },
  );
  if (!res.ok) {
    await parseApiJson(res);
  }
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
  return sharePendingDataRequest('guest-request-categories', async () => {
    const res = await apiFetch('/guest-auth/request-categories', { method: 'GET' });
    return parseApiJson<RequestCategoryDto[]>(res);
  });
}

export async function fetchPublicHotelRequestCategories(slug: string): Promise<RequestCategoryDto[]> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/public/request-categories`, {
    method: 'GET',
  });
  return parseApiJson<RequestCategoryDto[]>(res);
}

export async function fetchGuestFrontDeskRequests(): Promise<FrontDeskRequestDto[]> {
  return sharePendingDataRequest('guest-front-desk-requests', async () => {
    const res = await apiFetch('/guest-auth/front-desk-requests', { method: 'GET' });
    return parseApiJson<FrontDeskRequestDto[]>(res);
  });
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
  return sharePendingDataRequest(`hotel-request-categories:${slug}`, async () => {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/request-categories`, {
      method: 'GET',
    });
    return parseApiJson<RequestCategoryDto[]>(res);
  });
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
  return sharePendingDataRequest(`hotel-front-desk-requests:${slug}`, async () => {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/front-desk-requests`, {
      method: 'GET',
    });
    return parseApiJson<FrontDeskRequestDto[]>(res);
  });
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
  return sharePendingDataRequest(`hotel-notifications:${slug}`, async () => {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/notifications`, {
      method: 'GET',
    });
    return parseApiJson<HotelNotificationDto[]>(res);
  });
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

export async function markHotelSectionNotificationsRead(slug: string, tab: string): Promise<void> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/notifications/read-section?tab=${encodeURIComponent(tab)}`,
    { method: 'POST' },
  );
  await parseApiJson<unknown>(res);
}

export interface RealtimeEvent {
  type?: string;
  hotelId?: number;
  requestId?: number;
}

function requestKeyPrefixesForEvent(type?: string): string[] | undefined {
  if (!type) return undefined;
  const upper = type.toUpperCase();
  if (upper.startsWith('ORDER_')) return ['guest-active-orders', 'hotel-orders:'];
  if (upper.startsWith('DISH_')) return ['hotel-dishes:'];
  if (upper.startsWith('SPA_')) return ['manager-spa-catalog:'];
  if (upper.startsWith('MAINTENANCE_')) return ['guest-active-maintenance', 'hotel-maintenance:'];
  if (upper.startsWith('ROOM_') || upper.startsWith('STAY_') || upper.startsWith('DND_') || upper.startsWith('CLEANING_')) {
    return ['hotel-inventory:'];
  }
  if (upper.startsWith('CATEGORIES_')) return ['guest-request-categories', 'hotel-request-categories:'];
  if (upper.startsWith('NOTIFICATIONS_')) return ['hotel-notifications:'];
  if (upper.startsWith('REQUEST_') || upper.startsWith('GUEST_')) {
    return ['guest-front-desk-requests', 'hotel-front-desk-requests:'];
  }
  if (upper.startsWith('SERVICE_') || upper.startsWith('SERVICES_')) return ['service-visibility:'];
  return undefined;
}

// One stream per endpoint keeps parallel dashboard widgets from exhausting HTTP/1.1 connections.
const streams = new Map<
  string,
  {
    source: EventSource;
    users: number;
    listeners: Set<(ev: Event) => void>;
    reconnectTimer?: ReturnType<typeof setTimeout>;
    closedByClient?: boolean;
  }
>();

function subscribe(url: string, onUpdate: (event?: RealtimeEvent) => void): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') return () => {};
  let stream = streams.get(url);
  if (!stream) {
    const entry: {
      source: EventSource;
      users: number;
      listeners: Set<(ev: Event) => void>;
      reconnectTimer?: ReturnType<typeof setTimeout>;
      closedByClient?: boolean;
    } = {
      source: null as unknown as EventSource,
      users: 0,
      listeners: new Set(),
      closedByClient: false,
    };

    let errorCount = 0;
    let lastOpenSyncAt = 0;

    const connect = () => {
      if (entry.closedByClient) return;
      try {
        const source = new EventSource(url, { withCredentials: true });
        entry.source = source;

        const handleUpdate = (ev: Event) => {
          let type: string | undefined;
          try {
            const data = (ev as MessageEvent).data;
            if (typeof data === 'string' && data.trim()) {
              const parsed = JSON.parse(data) as RealtimeEvent;
              type = parsed?.type;
            }
          } catch {
            type = undefined;
          }
          invalidatePendingDataRequests(requestKeyPrefixesForEvent(type));
          entry.listeners.forEach((fn) => fn(ev));
        };

        source.addEventListener('front-desk-update', handleUpdate);
        source.addEventListener('open', () => {
          errorCount = 0;
          const now = Date.now();
          if (lastOpenSyncAt > 0 && now - lastOpenSyncAt > 30_000) {
            handleUpdate(new Event('front-desk-update'));
          }
          lastOpenSyncAt = now;
        });
        source.onerror = () => {
          source.close();
          if (entry.closedByClient || entry.users <= 0) return;
          if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer);
          const backoffMs = Math.min(60_000, 15_000 * Math.pow(2, Math.min(errorCount, 2)));
          errorCount++;
          entry.reconnectTimer = setTimeout(() => {
            if (!entry.closedByClient && entry.users > 0) {
              if (
                typeof document === 'undefined' ||
                document.visibilityState === 'visible' ||
                shouldRunRealtimeWhileHidden()
              ) {
                connect();
              } else {
                const onVisible = () => {
                  if (document.visibilityState === 'visible') {
                    document.removeEventListener('visibilitychange', onVisible);
                    connect();
                  }
                };
                document.addEventListener('visibilitychange', onVisible);
              }
            }
          }, backoffMs);
        };
      } catch {
        // Visibility/focus resume remains active.
      }
    };

    connect();
    stream = entry;
    streams.set(url, stream);
  }
  const listener = (ev: Event) => {
    let parsed: RealtimeEvent | undefined;
    try {
      const data = (ev as MessageEvent).data;
      if (typeof data === 'string' && data.trim()) {
        parsed = JSON.parse(data) as RealtimeEvent;
      }
    } catch {
      parsed = undefined;
    }
    onUpdate(parsed);
  };
  stream.users++;
  stream.listeners.add(listener);
  return () => {
    stream!.listeners.delete(listener);
    if (--stream!.users === 0) {
      stream!.closedByClient = true;
      if (stream!.reconnectTimer) clearTimeout(stream!.reconnectTimer);
      stream!.source?.close();
      streams.delete(url);
    }
  };
}

export function matchesRealtimeEvent(event: RealtimeEvent | undefined, prefixes: string[]): boolean {
  if (!event?.type) return true;
  const type = event.type.toUpperCase();
  return prefixes.some((p) => type.startsWith(p.toUpperCase()));
}

export function subscribeHotelFrontDeskStream(
  slug: string,
  onUpdate: (event?: RealtimeEvent) => void,
) {
  const base = getApiBaseUrl();
  // Avoid opening long-lived SSE streams through Vercel's short-lived /api serverless proxy
  if (base === '/api') {
    return subscribeViaPolling(onUpdate);
  }
  return subscribe(`${base}/hotels/${encodeURIComponent(slug)}/front-desk-stream`, onUpdate);
}

export function subscribeGuestFrontDeskStream(onUpdate: (event?: RealtimeEvent) => void) {
  const base = getApiBaseUrl();
  if (base === '/api') {
    return subscribeViaPolling(onUpdate);
  }
  return subscribe(`${base}/guest-auth/front-desk-stream`, onUpdate);
}

function subscribeViaPolling(onUpdate: (event?: RealtimeEvent) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const timer = window.setInterval(() => {
    if (document.visibilityState === 'visible' || shouldRunRealtimeWhileHidden()) {
      onUpdate(undefined);
    }
  }, 25_000);
  return () => {
    window.clearInterval(timer);
  };
}
