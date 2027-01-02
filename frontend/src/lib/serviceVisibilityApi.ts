import { apiFetch, parseApiJson } from './authApi';

export type ServiceKey =
  | 'EVENT_CELEBRATION'
  | 'ROOM_SERVICE'
  | 'DINING'
  | 'MAINTENANCE'
  | 'SPA'
  | 'FRONT_DESK_REQUEST'
  | 'REMINDER'
  | 'DND'
  | 'LOST_AND_FOUND'
  | 'AI_ASSISTANT'
  | 'SLA_MONITOR';

export const MASTER_SERVICE_KEYS: ServiceKey[] = [
  'EVENT_CELEBRATION',
  'ROOM_SERVICE',
  'DINING',
  'MAINTENANCE',
  'SPA',
  'FRONT_DESK_REQUEST',
  'REMINDER',
  'DND',
  'LOST_AND_FOUND',
  'AI_ASSISTANT',
  'SLA_MONITOR',
];

export interface RoleDependencyDto {
  roleName: string;
  departmentScope: string | null;
  moduleKey: string;
  moduleLabel: string;
  routePattern: string;
}

export interface PlatformServiceDto {
  serviceKey: ServiceKey;
  displayName: string;
  description: string;
  category: string;
  sortOrder: number;
  globallyEnabled: boolean;
  dependencies: RoleDependencyDto[];
}

export interface HotelServiceControlDto {
  serviceKey: ServiceKey;
  displayName: string;
  description: string;
  category: string;
  sortOrder: number;
  globallyEnabled: boolean;
  superAdminAllowed: boolean;
  gmVisible: boolean;
  gmEnabled: boolean;
  effectiveEnabled: boolean;
  dependencies: RoleDependencyDto[];
}

export interface EffectiveServicesResponse {
  hotelId: number;
  hotelSlug: string;
  role: string;
  department: string | null;
  enabledServiceKeys: ServiceKey[];
  services: Record<string, boolean>;
  allowedModules: string[];
  hiddenModules: string[];
  matrix: HotelServiceControlDto[];
}

export function buildAllEnabledServiceMap(): Record<ServiceKey, boolean> {
  return MASTER_SERVICE_KEYS.reduce(
    (acc, key) => {
      acc[key] = true;
      return acc;
    },
    {} as Record<ServiceKey, boolean>,
  );
}

// ---------------------------------------------------------------------------
// Super Admin APIs
// ---------------------------------------------------------------------------

export async function fetchAdminGlobalServices(): Promise<PlatformServiceDto[]> {
  const res = await apiFetch('/admin/services/global');
  return parseApiJson<PlatformServiceDto[]>(res);
}

export async function toggleAdminGlobalService(
  serviceKey: ServiceKey,
  enabled: boolean,
): Promise<PlatformServiceDto> {
  const res = await apiFetch(`/admin/services/global/${encodeURIComponent(serviceKey)}`, {
    method: 'PATCH',
    body: JSON.stringify({ enabled }),
  });
  return parseApiJson<PlatformServiceDto>(res);
}

export async function fetchAdminHotelServices(hotelId: number): Promise<HotelServiceControlDto[]> {
  const res = await apiFetch(`/admin/services/hotels/${hotelId}`);
  return parseApiJson<HotelServiceControlDto[]>(res);
}

export async function toggleAdminHotelService(
  hotelId: number,
  serviceKey: ServiceKey,
  allowed: boolean,
): Promise<HotelServiceControlDto> {
  const res = await apiFetch(
    `/admin/services/hotels/${hotelId}/${encodeURIComponent(serviceKey)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ allowed }),
    },
  );
  return parseApiJson<HotelServiceControlDto>(res);
}

export async function bulkAssignAdminHotelServices(
  hotelId: number,
  allowedServiceKeys: ServiceKey[],
): Promise<HotelServiceControlDto[]> {
  const res = await apiFetch(`/admin/services/hotels/${hotelId}`, {
    method: 'PUT',
    body: JSON.stringify({ allowedServiceKeys }),
  });
  return parseApiJson<HotelServiceControlDto[]>(res);
}

// ---------------------------------------------------------------------------
// General Manager APIs
// ---------------------------------------------------------------------------

export async function fetchGmHotelServices(hotelSlug: string): Promise<HotelServiceControlDto[]> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(hotelSlug)}/services`);
  return parseApiJson<HotelServiceControlDto[]>(res);
}

export async function toggleGmHotelService(
  hotelSlug: string,
  serviceKey: ServiceKey,
  enabled: boolean,
): Promise<HotelServiceControlDto> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(hotelSlug)}/services/${encodeURIComponent(serviceKey)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    },
  );
  return parseApiJson<HotelServiceControlDto>(res);
}

// ---------------------------------------------------------------------------
// Effective Service Resolution (Staff, Guest Cookie, Public)
// ---------------------------------------------------------------------------

export async function fetchStaffEffectiveServices(
  hotelSlug: string,
): Promise<EffectiveServicesResponse> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(hotelSlug)}/services/effective`);
  return parseApiJson<EffectiveServicesResponse>(res);
}

export async function fetchGuestEffectiveServices(): Promise<EffectiveServicesResponse> {
  const res = await apiFetch('/guest-auth/services');
  return parseApiJson<EffectiveServicesResponse>(res);
}

export async function fetchPublicEffectiveServices(
  hotelSlug: string,
): Promise<EffectiveServicesResponse> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(hotelSlug)}/public/services`);
  return parseApiJson<EffectiveServicesResponse>(res);
}
