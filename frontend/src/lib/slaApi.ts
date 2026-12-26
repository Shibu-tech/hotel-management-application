import { apiFetch, parseApiJson } from './authApi.ts';

export type SlaStageStatus = 'MET' | 'MISSED' | 'PENDING';

export type SlaOperationalStatus =
  | 'OVERDUE'
  | 'CRITICAL'
  | 'AT_RISK'
  | 'ON_TRACK'
  | 'ON_HOLD'
  | 'MET'
  | 'DELIVERED_LATE'
  | 'RESPONSE_LATE';

export interface SlaTargetDto {
  departmentKey: string;
  displayName: string;
  responseTargetSeconds: number;
  fulfilmentTargetSeconds: number;
  goalPercent: number;
  updatedAt?: string | null;
}

export interface UpdateSlaTargetInput {
  departmentKey: string;
  responseTargetSeconds: number;
  fulfilmentTargetSeconds: number;
  goalPercent: number;
}

export interface SlaMetricsDto {
  responseSlaPercent: number | null;
  responseMetCount: number;
  responseMissedCount: number;
  responseAssessedCount: number;
  responsePendingCount: number;

  fulfilmentSlaPercent: number | null;
  fulfilmentMetCount: number;
  fulfilmentMissedCount: number;
  fulfilmentAssessedCount: number;
  fulfilmentPendingCount: number;
  completedCount: number;
  openOverdueCount: number;

  avgResponseSeconds: number | null;
  avgResponseCount: number;

  avgFulfilmentSeconds: number | null;
  avgFulfilmentCount: number;
  p90FulfilmentSeconds: number | null;

  avgOverrunSeconds: number | null;
  missedDeadlineCount: number;

  totalCount: number;
  breachCount: number;
  goalPercent: number;
}

export interface SlaTeamBreakdownDto {
  departmentKey: string;
  displayName: string;
  responseTargetSeconds: number;
  fulfilmentTargetSeconds: number;
  goalPercent: number;
  activeCount: number;
  breachCount: number;
  completedCount: number;
  metrics: SlaMetricsDto;
}

export interface SlaRequestItemDto {
  id: string;
  sourceType: 'ROOM_SERVICE' | 'DINING_ORDER' | 'MAINTENANCE' | 'FRONT_DESK' | string;
  reference: string;
  roomNumber: string;
  title: string;
  category: string;
  departmentKey: string;
  departmentName: string;
  assigneeId: number | null;
  assigneeName: string | null;
  workflowStatus: string;
  escalated: boolean;
  onHold: boolean;
  delivered: boolean;
  receivedAt: string;
  acknowledgedAt: string | null;
  deliveredAt: string | null;
  responseDueAt: string;
  fulfilmentDueAt: string;
  responseTargetSeconds: number;
  fulfilmentTargetSeconds: number;
  responseElapsedSeconds: number;
  responsePending: boolean;
  responseStatus: SlaStageStatus;
  fulfilmentElapsedSeconds: number;
  fulfilmentStatus: SlaStageStatus;
  overrunSeconds: number | null;
  timeBalanceSeconds: number;
  breached: boolean;
  operationalStatus: SlaOperationalStatus;
}

export interface SlaMonitorResponse {
  hotelSlug: string;
  hotelName: string;
  scope: 'all' | 'mine' | string;
  departmentKey: string;
  asOf: string;
  range: 'today' | '7d' | '30d' | 'all' | string;
  canManageTargets: boolean;
  overallMetrics: SlaMetricsDto;
  targets: SlaTargetDto[];
  teams: SlaTeamBreakdownDto[];
  requests: SlaRequestItemDto[];
  activeCount: number;
  breachCount: number;
  completedCount: number;
}

export interface FetchSlaParams {
  range?: 'today' | '7d' | '30d' | 'all';
  department?: string;
  scope?: 'all' | 'mine';
  signal?: AbortSignal;
}

export async function fetchHotelSla(
  slug: string,
  params: FetchSlaParams = {},
): Promise<SlaMonitorResponse> {
  const qs = new URLSearchParams();
  if (params.range) qs.set('range', params.range);
  if (params.department) qs.set('department', params.department);
  if (params.scope) qs.set('scope', params.scope);
  const query = qs.toString();
  const url = `/hotels/${encodeURIComponent(slug)}/sla${query ? `?${query}` : ''}`;
  const res = await apiFetch(url, { method: 'GET', cache: 'no-store', signal: params.signal });
  return parseApiJson<SlaMonitorResponse>(res);
}

export async function fetchHotelSlaTargets(slug: string): Promise<SlaTargetDto[]> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/sla/targets`, {
    method: 'GET',
    cache: 'no-store',
  });
  return parseApiJson<SlaTargetDto[]>(res);
}

export async function updateHotelSlaTargets(
  slug: string,
  targets: UpdateSlaTargetInput[],
): Promise<SlaTargetDto[]> {
  const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/sla/targets`, {
    method: 'PUT',
    body: JSON.stringify({ targets }),
  });
  return parseApiJson<SlaTargetDto[]>(res);
}

// ---------------------------------------------------------------------------
// Pure client-side SLA math & formatting (exact mirror of SlaCalculator.java)
// Calculations stay in seconds; rounding happens ONLY for display.
// ---------------------------------------------------------------------------

export function formatSlaDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return '—';
  }
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    if (mins === 0 && secs === 0) return `${hours}h`;
    if (secs === 0) return `${hours}h ${mins}m`;
    return `${hours}h ${mins}m ${secs}s`;
  }
  if (mins === 0) return `${secs}s`;
  if (secs === 0) return `${mins}m`;
  return `${mins}m ${secs}s`;
}

export function formatSlaDurationCompact(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return '—';
  }
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return `${total}s`;
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export function formatSlaPercent(percent: number | null | undefined): string {
  if (percent === null || percent === undefined || !Number.isFinite(percent)) {
    return '—';
  }
  const rounded = Math.round(percent * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

export function recomputeLiveSlaItem(
  item: SlaRequestItemDto,
  nowMs: number,
): SlaRequestItemDto {
  if (item.delivered && !item.responsePending) {
    return item;
  }
  const receivedMs = Date.parse(item.receivedAt);
  if (!Number.isFinite(receivedMs)) {
    return item;
  }
  const safeNowMs = Math.max(receivedMs, nowMs);

  let responseElapsed = item.responseElapsedSeconds;
  let responseStatus = item.responseStatus;
  if (item.responsePending) {
    responseElapsed = Math.max(0, Math.floor((safeNowMs - receivedMs) / 1000));
    responseStatus = responseElapsed >= item.responseTargetSeconds ? 'MISSED' : 'PENDING';
  }

  let fulfilmentElapsed = item.fulfilmentElapsedSeconds;
  let fulfilmentStatus = item.fulfilmentStatus;
  if (!item.delivered) {
    fulfilmentElapsed = Math.max(0, Math.floor((safeNowMs - receivedMs) / 1000));
    fulfilmentStatus = fulfilmentElapsed >= item.fulfilmentTargetSeconds ? 'MISSED' : 'PENDING';
  }

  const overrunSeconds =
    fulfilmentStatus === 'MISSED'
      ? Math.max(0, fulfilmentElapsed - item.fulfilmentTargetSeconds)
      : null;
  const breached = responseStatus === 'MISSED' || fulfilmentStatus === 'MISSED';
  const timeBalanceSeconds = item.fulfilmentTargetSeconds - fulfilmentElapsed;

  let operationalStatus: SlaOperationalStatus = item.operationalStatus;
  if (item.delivered) {
    operationalStatus =
      fulfilmentStatus === 'MISSED'
        ? 'DELIVERED_LATE'
        : responseStatus === 'MISSED'
          ? 'RESPONSE_LATE'
          : 'MET';
  } else if (fulfilmentStatus === 'MISSED' || responseStatus === 'MISSED') {
    operationalStatus = 'OVERDUE';
  } else if (item.onHold) {
    operationalStatus = 'ON_HOLD';
  } else {
    const fulfRemaining = item.fulfilmentTargetSeconds - fulfilmentElapsed;
    const respRemaining = item.responseTargetSeconds - responseElapsed;
    const criticalFulf = Math.max(60, Math.ceil(item.fulfilmentTargetSeconds * 0.2));
    const criticalResp = Math.max(30, Math.ceil(item.responseTargetSeconds * 0.25));
    const atRiskFulf = Math.ceil(item.fulfilmentTargetSeconds * 0.4);
    const atRiskResp = Math.ceil(item.responseTargetSeconds * 0.5);
    if (fulfRemaining <= criticalFulf || (item.responsePending && respRemaining <= criticalResp)) {
      operationalStatus = 'CRITICAL';
    } else if (fulfRemaining <= atRiskFulf || (item.responsePending && respRemaining <= atRiskResp)) {
      operationalStatus = 'AT_RISK';
    } else {
      operationalStatus = 'ON_TRACK';
    }
  }

  return {
    ...item,
    responseElapsedSeconds: responseElapsed,
    responseStatus,
    fulfilmentElapsedSeconds: fulfilmentElapsed,
    fulfilmentStatus,
    overrunSeconds,
    timeBalanceSeconds,
    breached,
    operationalStatus,
  };
}

export function recomputeSlaMetrics(
  items: SlaRequestItemDto[],
  goalPercent: number,
): SlaMetricsDto {
  let responseMetCount = 0;
  let responseMissedCount = 0;
  let responsePendingCount = 0;

  let fulfilmentMetCount = 0;
  let fulfilmentMissedCount = 0;
  let fulfilmentPendingCount = 0;
  let completedCount = 0;
  let openOverdueCount = 0;

  let responseSum = 0;
  let avgResponseCount = 0;

  const deliveredDurations: number[] = [];
  let fulfilmentSum = 0;

  let overrunSum = 0;
  let missedDeadlineCount = 0;
  let breachCount = 0;

  for (const item of items) {
    if (item.responseStatus === 'MET') responseMetCount++;
    else if (item.responseStatus === 'MISSED') responseMissedCount++;
    else responsePendingCount++;

    if (item.fulfilmentStatus === 'MET') fulfilmentMetCount++;
    else if (item.fulfilmentStatus === 'MISSED') {
      fulfilmentMissedCount++;
      if (!item.delivered) openOverdueCount++;
    } else fulfilmentPendingCount++;

    if (item.delivered) completedCount++;

    if (item.acknowledgedAt !== null) {
      responseSum += item.responseElapsedSeconds;
      avgResponseCount++;
    }

    if (item.deliveredAt !== null) {
      fulfilmentSum += item.fulfilmentElapsedSeconds;
      deliveredDurations.push(item.fulfilmentElapsedSeconds);
    }

    if (item.fulfilmentStatus === 'MISSED' && item.overrunSeconds !== null) {
      overrunSum += item.overrunSeconds;
      missedDeadlineCount++;
    }

    if (item.breached) breachCount++;
  }

  const responseAssessedCount = responseMetCount + responseMissedCount;
  const responseSlaPercent =
    responseAssessedCount > 0 ? (responseMetCount * 100) / responseAssessedCount : null;

  const fulfilmentAssessedCount = fulfilmentMetCount + fulfilmentMissedCount;
  const fulfilmentSlaPercent =
    fulfilmentAssessedCount > 0 ? (fulfilmentMetCount * 100) / fulfilmentAssessedCount : null;

  const avgResponseSeconds = avgResponseCount > 0 ? responseSum / avgResponseCount : null;
  const avgFulfilmentSeconds =
    deliveredDurations.length > 0 ? fulfilmentSum / deliveredDurations.length : null;

  let p90FulfilmentSeconds: number | null = null;
  if (deliveredDurations.length > 0) {
    deliveredDurations.sort((a, b) => a - b);
    const idx = Math.max(0, Math.ceil(0.9 * deliveredDurations.length) - 1);
    p90FulfilmentSeconds = deliveredDurations[idx];
  }

  const avgOverrunSeconds = missedDeadlineCount > 0 ? overrunSum / missedDeadlineCount : null;

  return {
    responseSlaPercent,
    responseMetCount,
    responseMissedCount,
    responseAssessedCount,
    responsePendingCount,
    fulfilmentSlaPercent,
    fulfilmentMetCount,
    fulfilmentMissedCount,
    fulfilmentAssessedCount,
    fulfilmentPendingCount,
    completedCount,
    openOverdueCount,
    avgResponseSeconds,
    avgResponseCount,
    avgFulfilmentSeconds,
    avgFulfilmentCount: deliveredDurations.length,
    p90FulfilmentSeconds,
    avgOverrunSeconds,
    missedDeadlineCount,
    totalCount: items.length,
    breachCount,
    goalPercent,
  };
}

export function buildSlaCsv(items: SlaRequestItemDto[]): string {
  const headers = [
    'Reference',
    'Room',
    'Request',
    'Department',
    'Assigned To',
    'Workflow Status',
    'Escalated',
    'Received At',
    'Acknowledged At',
    'Delivered At',
    'Response (s)',
    'Response Target (s)',
    'Response Status',
    'Fulfilment (s)',
    'Fulfilment Target (s)',
    'Fulfilment Status',
    'Overrun (s)',
    'Operational Status',
  ];
  const escape = (val: string | number | boolean | null | undefined) => {
    const str = val === null || val === undefined ? '' : String(val);
    return `"${str.replace(/"/g, '""')}"`;
  };
  const rows = items.map((i) =>
    [
      i.reference,
      i.roomNumber,
      i.title,
      i.departmentName,
      i.assigneeName || 'Unassigned',
      i.workflowStatus,
      i.escalated ? 'Yes' : 'No',
      i.receivedAt,
      i.acknowledgedAt || '',
      i.deliveredAt || '',
      i.responseElapsedSeconds,
      i.responseTargetSeconds,
      i.responseStatus,
      i.fulfilmentElapsedSeconds,
      i.fulfilmentTargetSeconds,
      i.fulfilmentStatus,
      i.overrunSeconds ?? '',
      i.operationalStatus,
    ]
      .map(escape)
      .join(','),
  );
  return [headers.map(escape).join(','), ...rows].join('\n');
}
