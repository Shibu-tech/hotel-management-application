import type { RoomTileData } from '@/lib/inventoryRooms';
import { apiFetch, parseApiJson } from '@/lib/authApi';
import { sharePendingDataRequest } from '@/lib/sharedDataRequest';
import type { RoomTypeDto } from '@/lib/hotelRoomTypesApi';

export interface BackendFloorDto {
  floor: number;
  name: string;
  wing: string;
}

export interface BackendInventoryResponse {
  hotelSlug: string;
  hotelName: string;
  allRooms: RoomTileData[];
  floors: number[];
  floorInfo: Record<number, BackendFloorDto>;
  roomTypes?: RoomTypeDto[];
}

export interface CreateRoomPayload {
  roomNumber: string;
  floor: number;
  typeTag?: string;
  typeFull?: string;
  readiness?: string;
  occupied?: boolean;
  guestName?: string;
  guestPhone?: string;
  guestEmail?: string;
  pin?: string;
}

export interface UpdateRoomStatusPayload {
  readiness?: 'ready' | 'cleaning' | 'dirty' | 'inspection_pending' | 'inspection_failed' | 'out_of_order';
  maintenanceReadiness?: 'ready' | 'need_to_repair' | 'repairing';
  cleaningCategory?: 'guest_request' | 'checkout' | 'cycle' | '';
  cleanerAssigned?: string;
  dnd?: boolean;
  dndDuration?: string;
  dndInstructions?: string;
  /** Only used when the room was never saved in the database (seeded demo rooms). */
  floor?: number;
  typeTag?: string;
  typeFull?: string;
}

/** Saves a Rooms-section status change. Throws ApiError (with a readable message) on failure. */
export async function updateHotelRoomStatus(
  slug: string,
  roomNo: string,
  payload: UpdateRoomStatusPayload,
): Promise<void> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/rooms/${encodeURIComponent(roomNo)}/status`,
    { method: 'PATCH', body: JSON.stringify(payload) },
  );
  await parseApiJson<unknown>(res);
}

export interface CreateFloorPayload {
  floor: number;
  name?: string;
  wing?: string;
}

/**
 * Fetch inventory (rooms and floors) from authenticated backend endpoint.
 */
export async function fetchHotelInventory(slug: string): Promise<BackendInventoryResponse | null> {
  return sharePendingDataRequest(`hotel-inventory:${slug}`, async () => {
    try {
      const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/rooms`, {
        method: 'GET',
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  });
}

export async function addHotelRoomWithResult(
  slug: string,
  payload: CreateRoomPayload,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/rooms`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.ok) return { ok: true };
    const body = await res.json().catch(() => ({} as { message?: string }));
    return { ok: false, error: body.message || `Failed to create room (HTTP ${res.status}).` };
  } catch {
    return { ok: false, error: 'Network error while saving room.' };
  }
}

export async function addHotelRoom(slug: string, payload: CreateRoomPayload): Promise<boolean> {
  const result = await addHotelRoomWithResult(slug, payload);
  return result.ok;
}

export async function deleteHotelRoom(slug: string, roomNo: string): Promise<boolean> {
  try {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/rooms/${encodeURIComponent(roomNo)}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function addHotelFloor(slug: string, payload: CreateFloorPayload): Promise<boolean> {
  try {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/floors`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteHotelFloor(slug: string, floor: number): Promise<boolean> {
  try {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/floors/${floor}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch {
    return false;
  }
}
