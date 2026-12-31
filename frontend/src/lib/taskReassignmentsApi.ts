import { apiFetch } from './authApi';

export interface TaskReassignmentDto {
  id: number;
  sourceType: 'MAINTENANCE' | 'ROOM_SERVICE' | 'GENERAL' | string;
  sourceId: string;
  taskRef: string;
  taskTitle: string;
  category?: string | null;
  department: string;
  roomNumber?: string | null;
  floorLabel?: string | null;
  priority: string;
  requesterId?: number | null;
  requesterEmployeeCode?: string | null;
  requesterName: string;
  reason: string;
  status: 'PENDING' | 'REASSIGNED' | 'REJECTED' | string;
  newAssigneeId?: number | null;
  newAssigneeCode?: string | null;
  newAssigneeName?: string | null;
  supervisorNote?: string | null;
  reviewedBy?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  reviewedAt?: string | null;
}

export interface ReplacementRecommendationDto {
  userId: number;
  employeeCode?: string | null;
  fullName: string;
  department: string;
  dutyStatus: 'ON_DUTY' | 'BREAK' | 'OFF_DUTY' | string;
  activeTasks: number;
  maxWorkload: number;
  remainingCapacity: number;
  score: number;
  recommended: boolean;
  locationSummary: string;
  skills: string[];
  matchReasons: string[];
}

export interface CreateReassignmentPayload {
  sourceType: 'MAINTENANCE' | 'ROOM_SERVICE' | 'GENERAL';
  sourceId: string;
  taskRef?: string;
  taskTitle: string;
  category?: string;
  department: string;
  roomNumber?: string;
  floorLabel?: string;
  priority?: string;
  reason: string;
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    if (body && typeof body.message === 'string' && body.message.trim()) return body.message;
    if (body && typeof body.error === 'string' && body.error.trim()) return body.error;
  } catch {
    // ignore
  }
  return fallback;
}

export async function fetchTaskReassignments(
  slug: string,
  opts?: { department?: string; status?: string },
): Promise<TaskReassignmentDto[]> {
  try {
    const params = new URLSearchParams();
    if (opts?.department) params.set('department', opts.department);
    if (opts?.status) params.set('status', opts.status);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await apiFetch(
      `/hotels/${encodeURIComponent(slug)}/task-reassignments${qs}`,
    );
    if (!res.ok) return [];
    const rows = await res.json();
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export async function fetchMyTaskReassignments(slug: string): Promise<TaskReassignmentDto[]> {
  try {
    const res = await apiFetch(
      `/hotels/${encodeURIComponent(slug)}/task-reassignments/mine`,
    );
    if (!res.ok) return [];
    const rows = await res.json();
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export async function createTaskReassignment(
  slug: string,
  payload: CreateReassignmentPayload,
): Promise<TaskReassignmentDto> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/task-reassignments`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Unable to submit reassignment request.'));
  }
  return res.json();
}

export async function fetchReplacementRecommendations(
  slug: string,
  requestId: number,
): Promise<ReplacementRecommendationDto[]> {
  try {
    const res = await apiFetch(
      `/hotels/${encodeURIComponent(slug)}/task-reassignments/${requestId}/recommendations`,
    );
    if (!res.ok) return [];
    const rows = await res.json();
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export async function approveTaskReassignment(
  slug: string,
  requestId: number,
  newAssigneeId: number,
  note?: string,
): Promise<TaskReassignmentDto> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/task-reassignments/${requestId}/approve`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newAssigneeId, note: note || undefined }),
    },
  );
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Unable to approve reassignment.'));
  }
  return res.json();
}

export async function rejectTaskReassignment(
  slug: string,
  requestId: number,
  reason: string,
): Promise<TaskReassignmentDto> {
  const res = await apiFetch(
    `/hotels/${encodeURIComponent(slug)}/task-reassignments/${requestId}/reject`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    },
  );
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Unable to reject reassignment.'));
  }
  return res.json();
}
