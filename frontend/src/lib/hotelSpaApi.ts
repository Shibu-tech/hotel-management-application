import { apiFetch, getApiBaseUrl, parseApiJson } from './authApi';
import { sharePendingDataRequest } from './sharedDataRequest';
import type { RoomServiceRequest } from './roomServiceApi';

export type SpaPricingMode = 'UNIFORM' | 'ROOM_TYPE_SPECIFIC';

export interface SpaRoomTypePriceRecord {
  id?: number | null;
  roomType: string;
  singlePrice: number;
  couplePrice: number;
  active: boolean;
}

export interface SpaServiceRecord {
  id: number;
  sourceKey?: string | null;
  name: string;
  category: string;
  duration: string;
  durationMins: number;
  desc: string;
  image: string;
  pricingMode: SpaPricingMode;
  uniformPrice: number;
  uniformCouplePrice: number;
  effectivePrice: number;
  effectiveCouplePrice: number;
  appliedRoomType?: string | null;
  hasCustomRoomPrice: boolean;
  supportsCouple: boolean;
  available: boolean;
  roomTypePrices: SpaRoomTypePriceRecord[];
}

export interface SpaCatalogResponse {
  hotelId: number;
  hotelSlug: string;
  hotelName: string;
  catalogVersion: number;
  roomNumber?: string | null;
  roomType?: string | null;
  availableRoomTypes: string[];
  categories?: string[];
  services: SpaServiceRecord[];
}

export interface UpsertSpaServicePayload {
  name: string;
  category: string;
  duration?: string;
  durationMins?: number;
  desc?: string;
  image?: string;
  pricingMode: SpaPricingMode;
  uniformPrice: number;
  uniformCouplePrice?: number;
  supportsCouple?: boolean;
  available?: boolean;
  roomTypePrices?: SpaRoomTypePriceRecord[];
}

const SPA_UPDATE_CHANNEL = 'hotel_spa_updates';
const SPA_UPDATE_EVENT = 'hotel_spa_catalog_updated';

function storageKeyFor(slug: string): string {
  return `hotel_spa_catalog_updated_${slug}`;
}

export function notifySpaCatalogUpdated(slug: string): void {
  if (typeof window === 'undefined' || !slug) return;
  const stamp = String(Date.now());
  try {
    window.localStorage.setItem(storageKeyFor(slug), stamp);
  } catch {
    // Ignore storage quota errors
  }
  try {
    if ('BroadcastChannel' in window) {
      const ch = new BroadcastChannel(SPA_UPDATE_CHANNEL);
      ch.postMessage({ slug, stamp });
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel unavailability
  }
  window.dispatchEvent(new CustomEvent(SPA_UPDATE_EVENT, { detail: { slug, stamp } }));
}

export function subscribeSpaCatalogUpdates(slug: string | undefined, onUpdate: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const matchesSlug = (incomingSlug?: string | null) =>
    !slug || !incomingSlug || incomingSlug === slug;

  const onWindowEvent = (ev: Event) => {
    const custom = ev as CustomEvent<{ slug?: string }>;
    if (matchesSlug(custom.detail?.slug)) onUpdate();
  };

  const onStorage = (ev: StorageEvent) => {
    if (ev.key && ev.key.startsWith('hotel_spa_catalog_updated_')) {
      const incomingSlug = ev.key.replace('hotel_spa_catalog_updated_', '');
      if (matchesSlug(incomingSlug)) onUpdate();
    }
  };

  let channel: BroadcastChannel | null = null;
  try {
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel(SPA_UPDATE_CHANNEL);
      channel.onmessage = (msg) => {
        if (matchesSlug(msg.data?.slug)) onUpdate();
      };
    }
  } catch {
    channel = null;
  }

  window.addEventListener(SPA_UPDATE_EVENT, onWindowEvent);
  window.addEventListener('storage', onStorage);

  return () => {
    window.removeEventListener(SPA_UPDATE_EVENT, onWindowEvent);
    window.removeEventListener('storage', onStorage);
    if (channel) {
      try {
        channel.close();
      } catch {
        // Ignore close errors
      }
    }
  };
}

const TIER_KEYWORDS = [
  'presidential',
  'penthouse',
  'executive',
  'suite',
  'deluxe',
  'standard',
  'accessible',
  'villa',
];

function normalizeRoomType(raw?: string | null): string {
  return (raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function resolveEffectiveSpaRates(
  service: Pick<
    SpaServiceRecord,
    'pricingMode' | 'uniformPrice' | 'uniformCouplePrice' | 'supportsCouple' | 'roomTypePrices'
  >,
  targetRoomType?: string | null,
): {
  price: number;
  couplePrice: number;
  appliedRoomType: string | null;
  hasCustomRoomPrice: boolean;
} {
  const basePrice = Number(service.uniformPrice) || 0;
  const baseCouple = service.supportsCouple ? Number(service.uniformCouplePrice ?? basePrice) : basePrice;

  if (service.pricingMode !== 'ROOM_TYPE_SPECIFIC' || !targetRoomType?.trim()) {
    return { price: basePrice, couplePrice: baseCouple, appliedRoomType: null, hasCustomRoomPrice: false };
  }

  const normTarget = normalizeRoomType(targetRoomType);
  const activeRows = (service.roomTypePrices ?? []).filter((r) => r.active);

  let matched = activeRows.find((r) => normalizeRoomType(r.roomType) === normTarget);
  if (!matched) {
    for (const tier of TIER_KEYWORDS) {
      if (normTarget.includes(tier)) {
        matched = activeRows.find((r) => normalizeRoomType(r.roomType).includes(tier));
        if (matched) break;
      }
    }
  }

  if (!matched) {
    return { price: basePrice, couplePrice: baseCouple, appliedRoomType: null, hasCustomRoomPrice: false };
  }

  const single = Number(matched.singlePrice) || 0;
  const couple = service.supportsCouple ? Number(matched.couplePrice ?? single) : single;
  return {
    price: single,
    couplePrice: couple,
    appliedRoomType: matched.roomType,
    hasCustomRoomPrice: true,
  };
}

export async function fetchManagerSpaCatalog(slug: string): Promise<SpaCatalogResponse> {
  return sharePendingDataRequest(`manager-spa-catalog:${slug}`, async () => {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/spa/services`);
    return parseApiJson<SpaCatalogResponse>(res);
  });
}

export async function createSpaService(
  slug: string,
  payload: UpsertSpaServicePayload,
): Promise<SpaServiceRecord> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/spa/services`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const created = await parseApiJson<SpaServiceRecord>(res);
  notifySpaCatalogUpdated(slug);
  return created;
}

export async function updateSpaService(
  slug: string,
  serviceId: number,
  payload: UpsertSpaServicePayload,
): Promise<SpaServiceRecord> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/spa/services/${serviceId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  const updated = await parseApiJson<SpaServiceRecord>(res);
  notifySpaCatalogUpdated(slug);
  return updated;
}

export async function toggleSpaServiceAvailability(
  slug: string,
  serviceId: number,
  available: boolean,
): Promise<SpaServiceRecord> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/spa/services/${serviceId}/availability`, {
    method: 'PATCH',
    body: JSON.stringify({ available }),
  });
  const updated = await parseApiJson<SpaServiceRecord>(res);
  notifySpaCatalogUpdated(slug);
  return updated;
}

export async function deleteSpaService(slug: string, serviceId: number): Promise<void> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/spa/services/${serviceId}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    await parseApiJson(res);
  }
  notifySpaCatalogUpdated(slug);
}

export async function addSpaCategory(slug: string, name: string): Promise<SpaCatalogResponse> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/spa/categories`, {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  const updated = await parseApiJson<SpaCatalogResponse>(res);
  notifySpaCatalogUpdated(slug);
  return updated;
}

export async function deleteSpaCategory(
  slug: string,
  name: string,
  options?: { reassignTo?: string; deleteServices?: boolean },
): Promise<SpaCatalogResponse> {
  const query = new URLSearchParams({ name });
  if (options?.reassignTo?.trim()) {
    query.set('reassignTo', options.reassignTo.trim());
  }
  if (options?.deleteServices) {
    query.set('deleteServices', 'true');
  }
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/spa/categories?${query.toString()}`, {
    method: 'DELETE',
  });
  const updated = await parseApiJson<SpaCatalogResponse>(res);
  notifySpaCatalogUpdated(slug);
  return updated;
}

export async function fetchAuthenticatedGuestSpaCatalog(): Promise<SpaCatalogResponse | null> {
  try {
    const res = await apiFetch('/guest-auth/spa-services', { method: 'GET' });
    if (!res.ok) return null;
    return await parseApiJson<SpaCatalogResponse>(res);
  } catch {
    return null;
  }
}

export async function fetchPublicHotelSpaCatalog(
  slug: string,
  params?: { roomNumber?: string | null; roomType?: string | null },
): Promise<SpaCatalogResponse | null> {
  try {
    const query = new URLSearchParams();
    if (params?.roomNumber?.trim()) query.set('roomNumber', params.roomNumber.trim());
    if (params?.roomType?.trim()) query.set('roomType', params.roomType.trim());
    const qs = query.toString();
    const res = await fetch(
      `${getApiBaseUrl()}/hotels/${encodeURIComponent(slug)}/public-spa${qs ? `?${qs}` : ''}`,
      {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      },
    );
    if (!res.ok) return null;
    return (await res.json()) as SpaCatalogResponse;
  } catch {
    return null;
  }
}

export interface SpaSlotStatus {
  time: string;
  startTime: string;
  endTime: string;
  startMins: number;
  endMins: number;
  availableFemale: number;
  availableMale: number;
  available: boolean;
  past: boolean;
  unavailableReason?: string | null;
}

export interface SpaSlotAvailabilityResponse {
  date: string;
  resolvedDate: string;
  durationMins: number;
  activeFemaleTherapists: number;
  activeMaleTherapists: number;
  slots: SpaSlotStatus[];
}

export async function fetchGuestSpaSlotAvailability(params: {
  date: 'today' | 'tomorrow' | 'day_after';
  durationMins: number;
  femaleTherapists: number;
  maleTherapists: number;
}): Promise<SpaSlotAvailabilityResponse | null> {
  try {
    const query = new URLSearchParams({
      date: params.date,
      durationMins: String(params.durationMins),
      femaleTherapists: String(params.femaleTherapists),
      maleTherapists: String(params.maleTherapists),
    });
    const res = await apiFetch(`/guest-auth/spa-slots?${query.toString()}`, { method: 'GET' });
    if (!res.ok) return null;
    return await parseApiJson<SpaSlotAvailabilityResponse>(res);
  } catch {
    return null;
  }
}

export async function fetchPublicSpaSlotAvailability(
  slug: string,
  params: {
    date: 'today' | 'tomorrow' | 'day_after';
    durationMins: number;
    femaleTherapists: number;
    maleTherapists: number;
  },
): Promise<SpaSlotAvailabilityResponse | null> {
  try {
    const query = new URLSearchParams({
      date: params.date,
      durationMins: String(params.durationMins),
      femaleTherapists: String(params.femaleTherapists),
      maleTherapists: String(params.maleTherapists),
    });
    const res = await fetch(
      `${getApiBaseUrl()}/hotels/${encodeURIComponent(slug)}/public-spa/slots?${query.toString()}`,
      {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      },
    );
    if (!res.ok) return null;
    return (await res.json()) as SpaSlotAvailabilityResponse;
  } catch {
    return null;
  }
}

export interface GuestSpaBookingPayload {
  requestId: string;
  spaServiceId: string;
  sessionType: 'single' | 'group';
  peopleCount: number;
  requestedFor: string;
  appointmentDate?: 'today' | 'tomorrow' | 'day_after';
  slotStartMins?: number;
  slotEndMins?: number;
  therapistPreference?: 'female' | 'male' | 'mixed';
  femaleTherapists?: number;
  maleTherapists?: number;
  chargeToFolio: boolean;
  note?: string;
}

export async function bookGuestSpaService(
  payload: GuestSpaBookingPayload,
): Promise<RoomServiceRequest> {
  const res = await apiFetch('/guest-auth/spa-bookings', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseApiJson<RoomServiceRequest>(res);
}
