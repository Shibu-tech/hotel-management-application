import { apiFetch } from '@/lib/authApi';
import { sharePendingDataRequest } from '@/lib/sharedDataRequest';

export interface GuestOrderItemPayload {
  dishId?: string;
  name: string;
  qty: number;
  price: number;
}

export interface CreateGuestOrderPayload {
  roomNumber?: string;
  orderRef?: string;
  items: GuestOrderItemPayload[];
  taxAmount?: number;
  notes?: string;
  requestedServiceAt?: string;
}

export interface BackendGuestOrderDto {
  id: number;
  hotelId: number;
  roomNumber: string;
  stayRef?: string | null;
  guestName?: string | null;
  guestEmail?: string | null;
  guestPhone?: string | null;
  orderRef: string;
  itemsSummary: string;
  itemsJson?: string | null;
  subtotalAmount: number;
  taxAmount: number;
  finalAmount: number;
  status: string;
  notes?: string | null;
  requestedServiceAt?: string | null;
  activeForGuest: boolean;
  addedToFolio: boolean;
  updatedRoomFolioBalance?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlaceGuestOrderResult {
  order: BackendGuestOrderDto | null;
  status?: number;
  error?: string;
}

async function extractOrderError(res: Response): Promise<string> {
  try {
    const text = await res.text();
    if (!text) return `HTTP ${res.status}`;
    const parsed = JSON.parse(text) as { message?: string; error?: string };
    return parsed.message || parsed.error || `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

export async function placeGuestDiningOrderWithResult(
  payload: CreateGuestOrderPayload,
): Promise<PlaceGuestOrderResult> {
  try {
    const res = await apiFetch('/guest-auth/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      return { order: null, status: res.status, error: await extractOrderError(res) };
    }
    return { order: await res.json(), status: res.status };
  } catch (err) {
    return {
      order: null,
      error: err instanceof Error ? err.message : 'Network error placing guest order',
    };
  }
}

export async function placeHotelRoomOrderWithResult(
  slug: string,
  payload: CreateGuestOrderPayload,
): Promise<PlaceGuestOrderResult> {
  try {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/orders`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      return { order: null, status: res.status, error: await extractOrderError(res) };
    }
    return { order: await res.json(), status: res.status };
  } catch (err) {
    return {
      order: null,
      error: err instanceof Error ? err.message : 'Network error placing hotel room order',
    };
  }
}

export async function placeGuestDiningOrder(
  payload: CreateGuestOrderPayload,
): Promise<BackendGuestOrderDto | null> {
  const result = await placeGuestDiningOrderWithResult(payload);
  return result.order;
}

export async function placeHotelRoomOrder(
  slug: string,
  payload: CreateGuestOrderPayload,
): Promise<BackendGuestOrderDto | null> {
  const result = await placeHotelRoomOrderWithResult(slug, payload);
  return result.order;
}

export async function fetchMyActiveGuestOrders(): Promise<BackendGuestOrderDto[]> {
  return sharePendingDataRequest('guest-active-orders', async () => {
    try {
      const res = await apiFetch('/guest-auth/orders', { method: 'GET' });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  });
}

export async function fetchHotelRoomOrders(
  slug: string,
  roomNumber: string,
  activeOnly = true,
): Promise<BackendGuestOrderDto[]> {
  try {
    const res = await apiFetch(
      `/hotels/${encodeURIComponent(slug)}/orders?roomNumber=${encodeURIComponent(roomNumber)}&activeOnly=${activeOnly}`,
      { method: 'GET' },
    );
    if (!res.ok) {
      return [];
    }
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function fetchAllHotelOrders(slug: string): Promise<BackendGuestOrderDto[]> {
  return sharePendingDataRequest(`hotel-orders:${slug}`, async () => {
    try {
      const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/orders`, {
        method: 'GET',
      });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  });
}

export async function updateHotelOrderStatus(
  slug: string,
  orderId: number,
  status: string,
): Promise<BackendGuestOrderDto | null> {
  try {
    const res = await apiFetch(
      `/hotels/${encodeURIComponent(slug)}/orders/${orderId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
    );
    if (!res.ok) {
      return null;
    }
    return await res.json();
  } catch {
    return null;
  }
}
