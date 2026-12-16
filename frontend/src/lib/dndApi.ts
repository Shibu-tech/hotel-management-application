import { apiFetch, parseApiJson } from '@/lib/authApi';

export interface DndLogDto {
  id: number;
  room: string;
  action: 'activated' | 'deactivated';
  duration?: string | null;
  instructions?: string | null;
  updatedBy: string;
  createdAt: string;
}

export interface GuestDndStateResponse {
  roomNumber: string;
  dnd: boolean;
  duration: string;
  instructions: string;
  history: DndLogDto[];
}

export async function fetchGuestDndState(): Promise<GuestDndStateResponse> {
  const res = await apiFetch('/guest-auth/dnd', { method: 'GET' });
  return parseApiJson<GuestDndStateResponse>(res);
}

export async function updateGuestDndState(payload: {
  active: boolean;
  duration?: string;
  instructions?: string;
}): Promise<GuestDndStateResponse> {
  const res = await apiFetch('/guest-auth/dnd', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseApiJson<GuestDndStateResponse>(res);
}

export async function fetchHotelRoomDndHistory(
  slug: string,
  roomNo: string,
): Promise<DndLogDto[]> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/rooms/${encodeURIComponent(roomNo)}/dnd`,
    { method: 'GET' },
  );
  return parseApiJson<DndLogDto[]>(res);
}
