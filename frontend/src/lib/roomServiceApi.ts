import { apiFetch, parseApiJson } from './authApi';

export type RoomServiceStatus =
  | 'QUEUED' | 'ASSIGNED' | 'IN_PROGRESS' | 'ESCALATED' | 'UNDER_REVIEW' | 'COMPLETED' | 'CANCELLED';
export type RoomServiceAction =
  | 'CLAIM' | 'ASSIGN' | 'START' | 'COMPLETE' | 'ESCALATE' | 'ACKNOWLEDGE' | 'REQUEUE' | 'RESOLVE' | 'CANCEL';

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
  departmentName?: string | null;
  assigneeId?: number | null;
}

interface RoomServiceInput {
  requestId: string;
  title: string;
  description: string;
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
