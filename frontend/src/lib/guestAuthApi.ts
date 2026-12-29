import { apiFetch, parseApiJson } from './authApi.ts';

export interface GuestSessionInfo {
  hotelId: number;
  hotelName: string;
  hotelSlug: string;
  hotelLogo?: string | null;
  roomNumber: string;
  roomType?: string | null;
  guestName: string;
  guestEmail?: string | null;
  guestPhone?: string | null;
  checkInDate?: string | null;
  checkOutDate?: string | null;
  bookingRef?: string | null;
  vip?: boolean;
  redirectUrl: string;
  folioBalance?: string | null;
  earlyCheckIn?: boolean;
  earlyCheckInFee?: number | null;
  idDocType?: string | null;
  idDocNumber?: string | null;
  roomPrice?: number | null;
  nights?: number | null;
  stayTariff?: number | null;
}

export interface GuestServiceChargeDto {
  id: number;
  reference?: string | null;
  label: string;
  amount: number;
  createdAt: string;
  updatedRoomFolioBalance?: string | null;
}

export type GuestSessionCheckResult =
  | { status: 'active'; session: GuestSessionInfo }
  | { status: 'revoked'; message: string }
  | { status: 'error' };

export async function loginGuestWithIdentifier(
  hotelId: number,
  identifier: string,
  roomNumber?: string,
): Promise<GuestSessionInfo> {
  const res = await apiFetch('/guest-auth/login', {
    method: 'POST',
    body: JSON.stringify({
      hotelId,
      identifier: identifier.trim(),
      ...(roomNumber?.trim() ? { roomNumber: roomNumber.trim() } : {}),
    }),
  });
  return parseApiJson<GuestSessionInfo>(res);
}

export async function fetchGuestSession(): Promise<GuestSessionCheckResult> {
  try {
    const res = await apiFetch('/guest-auth/session', { method: 'GET' });
    if (res.ok) {
      const session = await parseApiJson<GuestSessionInfo>(res);
      return { status: 'active', session };
    }
    if (res.status === 401 || res.status === 403) {
      let msg = 'Your stay has ended. Room portal access has been revoked.';
      try {
        const data = await res.json();
        if (data && typeof data.message === 'string' && data.message) {
          msg = data.message;
        }
      } catch {
        // Use default revocation message
      }
      return { status: 'revoked', message: msg };
    }
    return { status: 'error' };
  } catch {
    return { status: 'error' };
  }
}

export async function checkoutGuestPortalSession(): Promise<void> {
  const res = await apiFetch('/guest-auth/checkout', { method: 'POST' });
  await parseApiJson(res);
}

export async function logoutGuestPortalSession(): Promise<void> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 3000) : null;
  try {
    const res = await apiFetch('/guest-auth/logout', {
      method: 'POST',
      keepalive: true,
      signal: controller?.signal,
    });
    await parseApiJson(res);
  } catch {
    // Ignore transient network errors or timeout on logout
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }
}

export async function fetchMyGuestServiceCharges(): Promise<GuestServiceChargeDto[]> {
  try {
    const res = await apiFetch('/guest-auth/folio-charges', { method: 'GET' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function recordGuestServiceFolioCharge(payload: {
  reference?: string;
  label: string;
  amount: number;
}): Promise<GuestServiceChargeDto | null> {
  try {
    const res = await apiFetch('/guest-auth/folio-charges', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
