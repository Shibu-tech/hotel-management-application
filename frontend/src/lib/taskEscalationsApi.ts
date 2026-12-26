import { apiFetch, parseApiJson } from '@/lib/authApi';

export type TaskEscalationStatus = 'PENDING' | 'RESOLVED' | 'ESCALATED' | 'GM_RESOLVED';
export type ReassignDecisionStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'RESOLVED' | 'REASSIGNED';

export interface TaskEscalationDto {
  id: number;
  hotelId: number;
  sourceType: 'MAINTENANCE' | 'ROOM_SERVICE' | 'GENERAL' | string;
  sourceId: string;
  taskRef: string;
  department: string;
  roomNumber?: string | null;
  title: string;
  priority: string;
  fulfillerId?: number | null;
  fulfillerName?: string | null;
  blockerReason: string;
  supervisorNote?: string | null;
  gmNote?: string | null;
  escalatedBy?: string | null;
  resolvedBy?: string | null;
  photoUrl?: string | null;
  status: TaskEscalationStatus;
  reassignDecision: ReassignDecisionStatus;
  createdAt: string;
  updatedAt?: string | null;
  resolvedAt?: string | null;
  escalatedAt?: string | null;
}

export async function fetchTaskEscalations(
  slug: string,
  options?: { department?: string; gmOnly?: boolean },
): Promise<TaskEscalationDto[]> {
  try {
    const params = new URLSearchParams();
    if (options?.department) params.set('department', options.department);
    if (options?.gmOnly) params.set('gmOnly', 'true');
    const qs = params.toString();
    const res = await apiFetch(
      `/hotels/${encodeURIComponent(slug)}/task-escalations${qs ? `?${qs}` : ''}`,
      { method: 'GET', cache: 'no-store' },
    );
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function resolveTaskEscalation(
  slug: string,
  id: number,
  note?: string,
): Promise<TaskEscalationDto> {
  return parseApiJson(
    await apiFetch(`/hotels/${encodeURIComponent(slug)}/task-escalations/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ note: note || undefined }),
    }),
  );
}

export async function escalateTaskToGm(
  slug: string,
  id: number,
  note?: string,
): Promise<TaskEscalationDto> {
  return parseApiJson(
    await apiFetch(`/hotels/${encodeURIComponent(slug)}/task-escalations/${id}/escalate`, {
      method: 'POST',
      body: JSON.stringify({ note: note || undefined }),
    }),
  );
}

export async function gmResolveTaskEscalation(
  slug: string,
  id: number,
  note?: string,
): Promise<TaskEscalationDto> {
  return parseApiJson(
    await apiFetch(`/hotels/${encodeURIComponent(slug)}/task-escalations/${id}/gm-resolve`, {
      method: 'POST',
      body: JSON.stringify({ note: note || undefined }),
    }),
  );
}

export async function directEscalateTaskToGm(
  slug: string,
  payload: {
    sourceType: 'MAINTENANCE' | 'ROOM_SERVICE' | 'GENERAL';
    sourceId: string;
    taskRef?: string;
    department: string;
    roomNumber?: string;
    title: string;
    priority?: string;
    fulfillerName?: string;
    reason: string;
    photoUrl?: string;
  },
): Promise<TaskEscalationDto> {
  return parseApiJson(
    await apiFetch(`/hotels/${encodeURIComponent(slug)}/task-escalations/direct-escalate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  );
}

export async function decideTaskReassign(
  slug: string,
  sourceType: 'MAINTENANCE' | 'ROOM_SERVICE' | 'GENERAL',
  sourceId: string,
  decision: 'ACCEPT' | 'REJECT',
  note?: string,
): Promise<TaskEscalationDto> {
  return parseApiJson(
    await apiFetch(
      `/hotels/${encodeURIComponent(slug)}/task-escalations/by-source/${encodeURIComponent(sourceType)}/${encodeURIComponent(sourceId)}/reassign-decision`,
      {
        method: 'POST',
        body: JSON.stringify({ decision, note: note || undefined }),
      },
    ),
  );
}
