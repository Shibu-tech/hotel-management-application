import { apiFetch } from '@/lib/authApi';
import { sharePendingDataRequest } from '@/lib/sharedDataRequest';
import type { GuestHistoryEntry, WorkItem } from '@/types/demo';

export interface CreateMaintenanceIssuePayload {
  roomNumber?: string;
  category: string;
  subcategory?: string;
  title: string;
  description: string;
  priority: 'low' | 'normal' | 'urgent' | 'critical' | 'vip' | 'safety';
  photoUrl?: string;
  assigneeId?: number;
}

export interface BackendMaintenanceIssueDto {
  id: number;
  hotelId: number;
  roomNumber: string;
  stayRef?: string | null;
  guestName?: string | null;
  guestEmail?: string | null;
  guestPhone?: string | null;
  issueRef: string;
  category: string;
  subcategory?: string | null;
  title: string;
  description: string;
  priority: 'normal' | 'urgent' | 'safety' | string;
  photoUrl?: string | null;
  status: string;
  assigneeId?: number | null;
  assigneeEmployeeCode?: string | null;
  assigneeName?: string | null;
  timelineJson?: string | null;
  activeForGuest: boolean;
  completionMessage?: string | null;
  completionPhotoUrl?: string | null;
  blockerReason?: string | null;
  blockerDecision?: string | null;
  reassignRequested?: boolean;
  reassignReason?: string | null;
  reassignedFromId?: number | null;
  reassignedFromName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function createGuestMaintenanceIssue(
  payload: CreateMaintenanceIssuePayload,
): Promise<{ issue: BackendMaintenanceIssueDto | null; status?: number; error?: string }> {
  try {
    const res = await apiFetch('/guest-auth/maintenance-issues', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const parsed = (await res.json()) as { message?: string; error?: string };
        msg = parsed.message || parsed.error || msg;
      } catch {
        // Ignore non-JSON error body
      }
      return { issue: null, status: res.status, error: msg };
    }
    return { issue: await res.json(), status: res.status };
  } catch (err) {
    return {
      issue: null,
      error: err instanceof Error ? err.message : 'Network error submitting maintenance issue',
    };
  }
}

export async function createHotelMaintenanceIssue(
  slug: string,
  payload: CreateMaintenanceIssuePayload,
): Promise<{ issue: BackendMaintenanceIssueDto | null; status?: number; error?: string }> {
  try {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/maintenance-issues`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const parsed = (await res.json()) as { message?: string; error?: string };
        msg = parsed.message || parsed.error || msg;
      } catch {
        // Ignore non-JSON error body
      }
      return { issue: null, status: res.status, error: msg };
    }
    return { issue: await res.json(), status: res.status };
  } catch (err) {
    return {
      issue: null,
      error: err instanceof Error ? err.message : 'Network error submitting maintenance issue',
    };
  }
}

export async function fetchMyActiveMaintenanceIssues(): Promise<BackendMaintenanceIssueDto[]> {
  return sharePendingDataRequest('guest-maintenance-issues', async () => {
    try {
      const res = await apiFetch('/guest-auth/maintenance-issues', { method: 'GET' });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  });
}

export async function fetchHotelMaintenanceIssues(
  slug: string,
  assignedOnly = false,
): Promise<BackendMaintenanceIssueDto[]> {
  return sharePendingDataRequest(`hotel-maintenance:${slug}:${assignedOnly}`, async () => {
    try {
      const res = await apiFetch(
        `/hotels/${encodeURIComponent(slug)}/maintenance-issues?assignedOnly=${assignedOnly}`,
        { method: 'GET' },
      );
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  });
}

export async function assignHotelMaintenanceIssue(
  slug: string,
  issueId: number,
  assigneeId: number,
  note?: string,
): Promise<BackendMaintenanceIssueDto | null> {
  try {
    const res = await apiFetch(
      `/hotels/${encodeURIComponent(slug)}/maintenance-issues/${issueId}/assign`,
      {
        method: 'PATCH',
        body: JSON.stringify({ assigneeId, note }),
      },
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function updateHotelMaintenanceIssueStatus(
  slug: string,
  issueId: number,
  status: string,
  note?: string,
  photoUrl?: string,
): Promise<BackendMaintenanceIssueDto | null> {
  try {
    const res = await apiFetch(
      `/hotels/${encodeURIComponent(slug)}/maintenance-issues/${issueId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status, note, ...(photoUrl ? { photoUrl } : {}) }),
      },
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function updateHotelMaintenanceIssuePriority(
  slug: string,
  issueId: number,
  priority: string,
): Promise<BackendMaintenanceIssueDto | null> {
  try {
    const res = await apiFetch(
      `/hotels/${encodeURIComponent(slug)}/maintenance-issues/${issueId}/priority`,
      {
        method: 'PATCH',
        body: JSON.stringify({ priority }),
      },
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function requestMaintenanceIssueReassignment(
  slug: string,
  issueId: number,
  reason: string,
): Promise<BackendMaintenanceIssueDto | null> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/maintenance-issues/${issueId}/reassign-request`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    },
  );
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const parsed = (await res.json()) as { message?: string; error?: string };
      msg = parsed.message || parsed.error || msg;
    } catch {
      // Ignore non-JSON error
    }
    throw new Error(msg);
  }
  return await res.json();
}

export async function reassignMaintenanceIssue(
  slug: string,
  issueId: number,
  assigneeId: number,
  note?: string,
): Promise<BackendMaintenanceIssueDto | null> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/maintenance-issues/${issueId}/reassign`,
    {
      method: 'POST',
      body: JSON.stringify({ assigneeId, note }),
    },
  );
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const parsed = (await res.json()) as { message?: string; error?: string };
      msg = parsed.message || parsed.error || msg;
    } catch {
      // Ignore non-JSON error
    }
    throw new Error(msg);
  }
  return await res.json();
}

export interface MaintenanceCategoryDto {
  id: number;
  name: string;
  createdAt?: string | null;
}

export async function fetchMaintenanceCategories(slug: string): Promise<MaintenanceCategoryDto[]> {
  try {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/maintenance-categories`, {
      method: 'GET',
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function fetchPublicMaintenanceCategories(slug: string): Promise<MaintenanceCategoryDto[]> {
  try {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/public/maintenance-categories`, {
      method: 'GET',
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function fetchGuestMaintenanceCategories(): Promise<MaintenanceCategoryDto[]> {
  try {
    const res = await apiFetch('/guest-auth/maintenance-categories', { method: 'GET' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function addMaintenanceCategory(
  slug: string,
  name: string,
): Promise<MaintenanceCategoryDto> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/maintenance-categories`, {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const parsed = (await res.json()) as { message?: string; error?: string };
      msg = parsed.message || parsed.error || msg;
    } catch {
      // Ignore non-JSON error
    }
    throw new Error(msg);
  }
  return await res.json();
}

export async function deleteMaintenanceCategory(slug: string, id: number): Promise<void> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/maintenance-categories/${id}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const parsed = (await res.json()) as { message?: string; error?: string };
      msg = parsed.message || parsed.error || msg;
    } catch {
      // Ignore non-JSON error
    }
    throw new Error(msg);
  }
}

export function mapMaintenanceIssueToWorkItem(issue: BackendMaintenanceIssueDto): WorkItem {
  let history: GuestHistoryEntry[] = [];
  if (issue.timelineJson) {
    try {
      const parsed = JSON.parse(issue.timelineJson);
      if (Array.isArray(parsed)) {
        history = parsed.map((h: { at?: string; status?: string; actor?: string; note?: string }) => ({
          at: h.at || issue.createdAt,
          status: h.status || issue.status,
          actor: h.actor || undefined,
          note: h.note || undefined,
        }));
      }
    } catch {
      history = [];
    }
  }

  const statusLower = (issue.status || '').toLowerCase();
  const tone: WorkItem['tone'] =
    statusLower === 'completed'
      ? 'success'
      : statusLower === 'escalated' || issue.priority === 'safety'
      ? 'danger'
      : issue.priority === 'urgent' || statusLower === 'unassigned'
      ? 'warning'
      : 'info';

  return {
    id: `db-maint-${issue.id}`,
    title: issue.title,
    meta: `Maintenance · ${issue.category} · Room ${issue.roomNumber}`,
    status: issue.status || 'Unassigned',
    chip: issue.status || 'Unassigned',
    tone,
    room: issue.roomNumber,
    guest: true,
    category: 'maintenance',
    department: 'Maintenance & Engineering',
    description: issue.description,
    priority:
      issue.priority === 'low' ||
      issue.priority === 'normal' ||
      issue.priority === 'urgent' ||
      issue.priority === 'critical' ||
      issue.priority === 'vip' ||
      issue.priority === 'safety'
        ? issue.priority
        : 'normal',
    photoAttached: Boolean(issue.photoUrl),
    photoUrl: issue.photoUrl || undefined,
    completionPhotoUrl: issue.completionPhotoUrl || undefined,
    ref: issue.issueRef,
    assignee: issue.assigneeName || undefined,
    assigneeId: issue.assigneeEmployeeCode || (issue.assigneeId ? String(issue.assigneeId) : undefined),
    createdAt: issue.createdAt,
    blockerReason: issue.blockerReason || undefined,
    review: issue.completionMessage || undefined,
    reassignPending: Boolean(issue.reassignRequested) || issue.blockerDecision === 'PENDING' || issue.blockerDecision === 'ACCEPTED',
    reassignRequested: Boolean(issue.reassignRequested),
    reassignReason: issue.reassignReason || undefined,
    reassignedFromId: issue.reassignedFromId != null ? String(issue.reassignedFromId) : undefined,
    reassignedFromName: issue.reassignedFromName || undefined,
    wasReassigned: issue.reassignedFromId != null && !issue.reassignRequested,
    blockerDecision: issue.blockerDecision || undefined,
    history,
  };
}
