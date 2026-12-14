import { apiFetch } from '@/lib/authApi';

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

export async function placeGuestDiningOrder(
  payload: CreateGuestOrderPayload,
): Promise<BackendGuestOrderDto | null> {
  try {
    const res = await apiFetch('/guest-auth/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      return null;
    }
    return await res.json();
  } catch {
    return null;
  }
}

export async function placeHotelRoomOrder(
  slug: string,
  payload: CreateGuestOrderPayload,
): Promise<BackendGuestOrderDto | null> {
  try {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/orders`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      return null;
    }
    return await res.json();
  } catch {
    return null;
  }
}

export async function fetchMyActiveGuestOrders(): Promise<BackendGuestOrderDto[]> {
  try {
    const res = await apiFetch('/guest-auth/orders', { method: 'GET' });
    if (!res.ok) {
      return [];
    }
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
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
  try {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/orders`, {
      method: 'GET',
    });
    if (!res.ok) {
      return [];
    }
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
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
