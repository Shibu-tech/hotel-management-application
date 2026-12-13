import { apiFetch, parseApiJson } from '@/lib/authApi';

/** A hotel-defined room type with ONE fixed nightly price (INR). */
export interface RoomTypeDto {
  tag: string;
  name: string;
  price: number;
  roomCount: number;
}

export interface CreateRoomTypePayload {
  name: string;
  tag: string;
  price: number;
}

const base = (slug: string) => `/hotels/${encodeURIComponent(slug)}/room-types`;

/** Throws ApiError (with a readable message) on failure. */
export async function fetchHotelRoomTypes(slug: string): Promise<RoomTypeDto[]> {
  const res = await apiFetch(base(slug), { method: 'GET' });
  return parseApiJson<RoomTypeDto[]>(res);
}

export async function addHotelRoomType(slug: string, payload: CreateRoomTypePayload): Promise<RoomTypeDto> {
  const res = await apiFetch(base(slug), {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseApiJson<RoomTypeDto>(res);
}

export async function updateHotelRoomTypePrice(slug: string, tag: string, price: number): Promise<RoomTypeDto> {
  const res = await apiFetch(`${base(slug)}/${encodeURIComponent(tag)}`, {
    method: 'PUT',
    body: JSON.stringify({ price }),
  });
  return parseApiJson<RoomTypeDto>(res);
}

export async function deleteHotelRoomType(slug: string, tag: string): Promise<void> {
  const res = await apiFetch(`${base(slug)}/${encodeURIComponent(tag)}`, { method: 'DELETE' });
  await parseApiJson<unknown>(res);
}
