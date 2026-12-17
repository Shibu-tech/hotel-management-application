import { apiFetch, fetchCurrentSession, getApiBaseUrl, type AuthSessionUser } from './authApi.ts';

export type { AuthSessionUser };
export { getApiBaseUrl };

export interface HotelSummary {
  id: number;
  name: string;
  slug: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  address?: string | null;
  gmName?: string;
  gmEmail?: string;
  active: boolean;
  createdAt?: string;
}

export interface HotelQrUrlInfo {
  hotelId: number;
  url: string;
}

export interface GmAssignedHotel {
  hotelId: number;
  hotelName: string;
  hotelSlug: string;
  active?: boolean;
}

export async function fetchAllHotels(): Promise<HotelSummary[]> {
  const res = await apiFetch('/admin/hotels');
  if (!res.ok) {
    throw new Error(`Failed to fetch hotels (HTTP ${res.status})`);
  }
  return await res.json();
}

export const LIVE_PUBLIC_PORTAL_URL = 'https://hotel-management-application-seven.vercel.app';

function resolveLiveBaseOrigin(destinationUrl?: string): string {
  const raw = (destinationUrl || '').trim();
  if (raw) {
    try {
      const parsed = new URL(raw);
      if (
        parsed.protocol === 'https:' &&
        parsed.hostname !== 'localhost' &&
        parsed.hostname !== '127.0.0.1'
      ) {
        return parsed.origin;
      }
    } catch {
      // Ignore unparseable destination URL
    }
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin;
    if (/^https:\/\//i.test(origin) && !/localhost|127\.0\.0\.1/i.test(origin)) {
      return origin;
    }
  }
  return LIVE_PUBLIC_PORTAL_URL;
}

function buildQrBaseQuery(destinationUrl?: string, roomNumber?: string): string {
  const origin = resolveLiveBaseOrigin(destinationUrl);
  const params = new URLSearchParams({ baseUrl: origin });
  if (roomNumber?.trim()) params.set('roomNumber', roomNumber.trim());
  return `?${params.toString()}`;
}

export async function fetchHotelQrDestinationUrl(hotelId: number, roomNumber?: string): Promise<string> {
  const res = await apiFetch(`/hotels/${hotelId}/qr/url${buildQrBaseQuery(undefined, roomNumber)}`);
  if (!res.ok) {
    throw new Error(`Failed to load hotel QR URL (HTTP ${res.status})`);
  }
  const data: HotelQrUrlInfo = await res.json();
  const raw = (data.url || '').trim();
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(raw)) {
    return raw.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, resolveLiveBaseOrigin());
  }
  return raw || `${resolveLiveBaseOrigin()}/${hotelId}`;
}

export async function fetchHotelQrCodeBlobUrl(
  hotelId: number,
  destinationUrl?: string,
  roomNumber?: string,
): Promise<string> {
  const res = await apiFetch(`/hotels/${hotelId}/qr${buildQrBaseQuery(destinationUrl, roomNumber)}`, {
    headers: { Accept: 'image/png' },
  });
  if (!res.ok) {
    throw new Error(`Failed to load QR code image (HTTP ${res.status})`);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function downloadHotelQrCode(
  hotelId: number,
  destinationUrl?: string,
  roomNumber?: string,
): Promise<void> {
  const res = await apiFetch(`/hotels/${hotelId}/qr/download${buildQrBaseQuery(destinationUrl, roomNumber)}`, {
    headers: { Accept: 'image/png' },
  });
  if (!res.ok) {
    throw new Error(`Failed to download QR code (HTTP ${res.status})`);
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = roomNumber?.trim()
    ? `hotel-${hotelId}-room-${roomNumber.trim().replace(/[^A-Za-z0-9_-]/g, '_')}-qr.png`
    : `hotel-${hotelId}-qr.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(objectUrl);
}

export async function copyHotelLoginUrl(url: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      return true;
    }
    const textArea = document.createElement('textarea');
    textArea.value = url;
    document.body.appendChild(textArea);
    textArea.select();
    const success = document.execCommand('copy');
    document.body.removeChild(textArea);
    return success;
  } catch {
    return false;
  }
}

export async function getAuthenticatedGmAssignedHotel(): Promise<GmAssignedHotel | null> {
  const user = await fetchCurrentSession();
  if (!user || user.role !== 'GENERAL_MANAGER' || !user.hotelId) {
    return null;
  }

  const res = await apiFetch(`/hotels/${user.hotelId}/public`);
  if (res.ok) {
    const data = await res.json();
    return {
      hotelId: data.id,
      hotelName: data.name,
      hotelSlug: data.slug,
      active: data.active,
    };
  }

  return {
    hotelId: user.hotelId,
    hotelName: user.hotelName || 'Assigned Hotel Property',
    hotelSlug: user.hotelSlug || '',
    active: true,
  };
}
