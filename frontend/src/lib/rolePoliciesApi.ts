import { apiFetch, parseApiJson } from './authApi';

export type StaffPolicyTargetRole = 'FRONT_DESK' | 'SUPERVISOR' | 'FULFILLER';
export type PolicyTargetRole = 'GENERAL_MANAGER' | StaffPolicyTargetRole;

export interface RolePolicyDto {
  id: number;
  hotelId: number | null;
  hotelName: string | null;
  hotelSlug: string | null;
  targetRole: PolicyTargetRole;
  departmentName: string | null;
  title: string;
  contentHtml: string;
  sortOrder: number;
  published: boolean;
  createdByName: string | null;
  createdByRole: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface UpsertPolicyPayload {
  hotelId?: number | null;
  targetRole?: PolicyTargetRole;
  departmentName?: string | null;
  title: string;
  contentHtml: string;
  published?: boolean;
}

// ------------------------------------------------------------------
// Tier 1: Super Admin -> General Manager Policies
// ------------------------------------------------------------------

export async function listGmPolicies(hotelId?: number | null): Promise<RolePolicyDto[]> {
  const query = hotelId ? `?hotelId=${encodeURIComponent(String(hotelId))}` : '';
  const res = await apiFetch(`/admin/policies/gm${query}`, { method: 'GET' });
  return parseApiJson<RolePolicyDto[]>(res);
}

export async function createGmPolicy(payload: UpsertPolicyPayload): Promise<RolePolicyDto> {
  const res = await apiFetch('/admin/policies/gm', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseApiJson<RolePolicyDto>(res);
}

export async function updateGmPolicy(id: number, payload: UpsertPolicyPayload): Promise<RolePolicyDto> {
  const res = await apiFetch(`/admin/policies/gm/${encodeURIComponent(String(id))}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return parseApiJson<RolePolicyDto>(res);
}

export async function reorderGmPolicies(orderedIds: number[]): Promise<void> {
  const res = await apiFetch('/admin/policies/gm/reorder', {
    method: 'PATCH',
    body: JSON.stringify({ orderedIds }),
  });
  await parseApiJson<void>(res);
}

export async function deleteGmPolicy(id: number): Promise<void> {
  const res = await apiFetch(`/admin/policies/gm/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
  await parseApiJson<void>(res);
}

// ------------------------------------------------------------------
// Tier 2: General Manager -> Department & Role Policies
// ------------------------------------------------------------------

export async function listHotelStaffPolicies(
  slug: string,
  targetRole?: StaffPolicyTargetRole,
  departmentName?: string | null,
): Promise<RolePolicyDto[]> {
  const params = new URLSearchParams();
  if (targetRole) params.set('targetRole', targetRole);
  if (departmentName) params.set('departmentName', departmentName);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/policies${qs}`, { method: 'GET' });
  return parseApiJson<RolePolicyDto[]>(res);
}

export async function createHotelStaffPolicy(
  slug: string,
  payload: UpsertPolicyPayload,
): Promise<RolePolicyDto> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/policies`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return parseApiJson<RolePolicyDto>(res);
}

export async function updateHotelStaffPolicy(
  slug: string,
  id: number,
  payload: UpsertPolicyPayload,
): Promise<RolePolicyDto> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/policies/${encodeURIComponent(String(id))}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return parseApiJson<RolePolicyDto>(res);
}

export async function reorderHotelStaffPolicies(slug: string, orderedIds: number[]): Promise<void> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/policies/reorder`, {
    method: 'PATCH',
    body: JSON.stringify({ orderedIds }),
  });
  await parseApiJson<void>(res);
}

export async function deleteHotelStaffPolicy(slug: string, id: number): Promise<void> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/policies/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
  await parseApiJson<void>(res);
}

// ------------------------------------------------------------------
// Delivery: Authenticated User's Published Policies (Profile Popover)
// ------------------------------------------------------------------

export async function fetchMyPolicies(): Promise<RolePolicyDto[]> {
  const res = await apiFetch('/policies/me', { method: 'GET' });
  return parseApiJson<RolePolicyDto[]>(res);
}
