import { apiFetch, getApiBaseUrl, parseApiJson } from './authApi';

export type RoomServiceStatus =
  | 'QUEUED' | 'ASSIGNED' | 'IN_PROGRESS' | 'ESCALATED' | 'UNDER_REVIEW' | 'AWAITING_INSPECTION' | 'COMPLETED' | 'CANCELLED';
export type RoomServiceAction =
  | 'CLAIM' | 'ASSIGN' | 'START' | 'SUBMIT_REVIEW' | 'SUBMIT_INSPECTION' | 'COMPLETE' | 'RETURN_FOR_REWORK' | 'ESCALATE' | 'ACKNOWLEDGE' | 'REQUEUE' | 'RESOLVE' | 'CANCEL';

export interface RoomServiceRequest {
  id: string;
  reference: string;
  roomNumber: string;
  title: string;
  description: string;
  requestedFor: string;
  quantity: number;
  status: RoomServiceStatus;
  assignee: string | null;
  guestName?: string | null;
  createdAt: string;
  version: number;
  history: { status: RoomServiceStatus; at: string; actor: string | null; note: string | null; inspectionPhotoCount?: number }[];
  availableActions: RoomServiceAction[];
  chargeMinor: number;
  departmentName?: string | null;
  assigneeId?: number | null;
}

interface RoomServiceInput {
  requestId: string;
  serviceId: string;
  expectedPriceMinor: number;
  note?: string;
  requestedFor: string;
  quantity?: number;
  department?: string;
}

function requestPath(hotelSlug?: string) {
  return hotelSlug ? `/hotels/${encodeURIComponent(hotelSlug)}/room-service` : '/guest-auth/room-service';
}

export async function submitRoomService(input: RoomServiceInput): Promise<RoomServiceRequest> {
  return parseApiJson(await apiFetch(requestPath(), { method: 'POST', body: JSON.stringify(input) }));
}

export async function listRoomService(hotelSlug: string | undefined, signal: AbortSignal): Promise<RoomServiceRequest[]> {
  return parseApiJson(await apiFetch(requestPath(hotelSlug), { cache: 'no-store', signal }));
}

export async function actOnRoomService(
  request: RoomServiceRequest,
  action: RoomServiceAction,
  note: string,
  hotelSlug?: string,
  assigneeId?: number,
  inspectionPhotos?: string[],
): Promise<RoomServiceRequest> {
  return parseApiJson(await apiFetch(`${requestPath(hotelSlug)}/${request.id}/actions`, {
    method: 'POST',
    body: JSON.stringify({
      action,
      version: request.version,
      note: note || undefined,
      assigneeId: assigneeId ?? undefined,
      inspectionPhotos,
    }),
  }));
}

export function inspectionPhotoUrl(hotelSlug: string, requestId: string, event: number, photo: number) {
  return `${getApiBaseUrl()}${requestPath(hotelSlug)}/${requestId}/inspection-photos/${event}/${photo}`;
}

export interface RoomServiceSettings {
  category: string;
  name: string;
  description: string;
  photos: string[];
  mode: 'FREE' | 'QUOTA' | 'PAID';
  cycle: 'STAY' | 'DAY';
  priceMinor: number;
  freeUses: number;
  active: boolean;
  quantifiable?: boolean;
}

export interface RoomServiceItem { id: string; settings: RoomServiceSettings }
export interface ServiceCategory { code: string; name: string; kind: 'SERVICE' | 'CLEANING' }
export interface RoomServiceOffer { category: ServiceCategory; checkoutAt: string | null; checkInDate: string | null; item: RoomServiceItem; freeRemaining: number; nextPriceMinor: number }
export interface RoomServiceCharge { id: string; title: string; amountMinor: number; date: string }

export async function manageRoomServices(slug: string, signal?: AbortSignal): Promise<RoomServiceItem[]> {
  return parseApiJson(await apiFetch(requestPath(slug) + '/catalog', { signal }));
}

export async function changeRoomService(slug: string, item: RoomServiceItem, remove: boolean): Promise<void> {
  const target = requestPath(slug) + '/catalog' + (item.id ? '/' + item.id : '');
  const response = await apiFetch(target, {
    method: remove ? 'DELETE' : item.id ? 'PUT' : 'POST',
    body: remove ? undefined : JSON.stringify(item.settings),
  });
  if (!remove || !response.ok) await parseApiJson(response);
}

export async function guestRoomServices(signal?: AbortSignal): Promise<RoomServiceOffer[]> {
  return parseApiJson(await apiFetch(requestPath() + '/catalog', { signal }));
}

export async function hotelRoomServiceFolio(slug: string, room: string): Promise<RoomServiceCharge[]> {
  const path = `/hotels/${encodeURIComponent(slug)}/rooms/${encodeURIComponent(room)}/room-service-folio`;
  return parseApiJson(await apiFetch(path));
}

export async function guestRoomServiceFolio(signal: AbortSignal): Promise<RoomServiceCharge[]> {
  return parseApiJson(await apiFetch(requestPath() + '/folio', { signal }));
}

export async function listCategories(slug: string, signal?: AbortSignal): Promise<ServiceCategory[]> {
  return parseApiJson(await apiFetch(requestPath(slug) + '/categories', { signal, cache: 'no-store' }));
}

export async function saveCategory(slug: string, { code, name, kind }: ServiceCategory): Promise<ServiceCategory> {
  return parseApiJson(await apiFetch(requestPath(slug) + '/categories' + (code ? '/' + code : ''), {
    method: code ? 'PUT' : 'POST', body: JSON.stringify({ name, kind }),
  }));
}

export async function removeCategory(slug: string, code: string) {
  const response = await apiFetch(requestPath(slug) + '/categories/' + code, { method: 'DELETE' });
  if (!response.ok) await parseApiJson(response);
}
