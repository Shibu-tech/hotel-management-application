import { apiFetch, parseApiJson } from './authApi';

export type RoomServiceStatus =
  | 'QUEUED' | 'ASSIGNED' | 'IN_PROGRESS' | 'ESCALATED' | 'UNDER_REVIEW' | 'COMPLETED' | 'CANCELLED';
export type RoomServiceAction =
  | 'CLAIM' | 'ASSIGN' | 'START' | 'SUBMIT_REVIEW' | 'COMPLETE' | 'ESCALATE' | 'ACKNOWLEDGE' | 'REQUEUE' | 'RESOLVE' | 'CANCEL';

export interface RoomServiceRequest {
  id: string;
  reference: string;
  roomNumber: string;
  title: string;
  description: string;
  requestedFor: string;
  status: RoomServiceStatus;
  assignee: string | null;
  createdAt: string;
  version: number;
  history: { status: RoomServiceStatus; at: string; actor: string | null; note: string | null }[];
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
): Promise<RoomServiceRequest> {
  return parseApiJson(await apiFetch(`${requestPath(hotelSlug)}/${request.id}/actions`, {
    method: 'POST',
    body: JSON.stringify({
      action,
      version: request.version,
      note: note || undefined,
      assigneeId: assigneeId ?? undefined,
    }),
  }));
}

export interface RoomServiceSettings {
  category: 'SERVICE' | 'CLEANING';
  name: string;
  description: string;
  specs: string;
  photos: string[];
  mode: 'FREE' | 'QUOTA' | 'PAID';
  cycle: 'STAY' | 'DAY';
  priceMinor: number;
  freeUses: number;
  active: boolean;
}

export interface RoomServiceItem { id: string; settings: RoomServiceSettings }
export interface RoomServiceOffer { item: RoomServiceItem; freeRemaining: number; nextPriceMinor: number }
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
