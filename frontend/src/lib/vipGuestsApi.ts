import { apiFetch, parseApiJson } from './authApi.ts';

export interface VipGuestDto {
  id?: number;
  memberCode: string;
  guestName: string;
  guestEmail?: string;
  guestPhone?: string;
  roomNumber?: string;
  typeTag?: string;
  typeFull?: string;
  stayRef?: string;
  vipTag?: string;
  roomPreferences?: string;
  foodPreferences?: string;
  notes?: string;
  verifiedBy?: string;
  gmProtocol?: string;
  status: string; // 'ACTIVE' | 'EXPECTED' | 'CHECKED_OUT'
  checkInDate?: string;
  checkOutDate?: string;
  duration?: string;
  folioBalance?: string;
  idDocType?: string;
  idDocNumber?: string;
  idVerified?: boolean;
  earlyCheckIn?: boolean;
  earlyCheckInFee?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface RegisterVipGuestPayload {
  guestName: string;
  guestEmail?: string;
  guestPhone?: string;
  roomNumber: string;
  floor?: number;
  typeTag?: string;
  typeFull?: string;
  category?: 'in_house' | 'arriving';
  readiness?: string;
  checkInDate?: string;
  checkOutDate?: string;
  duration?: string;
  nights?: number;
  bookingRef?: string;
  idDocType?: string;
  idDocNumber?: string;
  earlyCheckIn?: boolean;
  earlyCheckInFee?: number;
  roomPreferences?: string;
  foodPreferences?: string;
  notes?: string;
  verifiedBy?: string;
}

export async function fetchHotelVipGuests(slug: string): Promise<VipGuestDto[]> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/vip-guests`, {
    method: 'GET',
  });
  return parseApiJson<VipGuestDto[]>(res);
}

export async function registerHotelVipGuest(
  slug: string,
  payload: RegisterVipGuestPayload,
): Promise<VipGuestDto> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/vip-guests`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseApiJson<VipGuestDto>(res);
}
