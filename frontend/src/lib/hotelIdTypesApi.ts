import { apiFetch, parseApiJson } from '@/lib/authApi';

export interface GuestIdTypeDto {
  id: number;
  name: string;
}

const base = (slug: string) => `/hotels/${encodeURIComponent(slug)}/id-types`;

export async function fetchHotelIdTypes(slug: string): Promise<GuestIdTypeDto[]> {
  const res = await apiFetch(base(slug), { method: 'GET' });
  return parseApiJson<GuestIdTypeDto[]>(res);
}

export async function addHotelIdType(slug: string, name: string): Promise<GuestIdTypeDto> {
  const res = await apiFetch(base(slug), {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  return parseApiJson<GuestIdTypeDto>(res);
}

export async function deleteHotelIdType(slug: string, id: number): Promise<void> {
  const res = await apiFetch(`${base(slug)}/${id}`, { method: 'DELETE' });
  await parseApiJson<unknown>(res);
}
