'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  buildSlaCsv,
  fetchHotelSla,
  formatSlaDuration,
  formatSlaDurationCompact,
  formatSlaPercent,
  recomputeLiveSlaItem,
  recomputeSlaMetrics,
  updateHotelSlaTargets,
  type SlaMonitorResponse,
  type SlaOperationalStatus,
  type SlaRequestItemDto,
  type SlaTargetDto,
  type UpdateSlaTargetInput,
} from '@/lib/slaApi';
import { matchesRealtimeEvent, subscribeHotelFrontDeskStream } from '@/lib/frontDeskRequestsApi';
import { sendDesktopNotification, shouldRunRealtimeWhileHidden } from '@/lib/desktopNotifications';
import { cn } from '@/lib/utils';

type MonitorTab = 'active' | 'breaches' | 'completed' | 'teams';
type ActiveFilter = 'all' | 'overdue' | 'critical' | 'at_risk' | 'on_track' | 'on_hold' | 'unassigned';
type SortKey = 'urgency' | 'newest' | 'room' | 'response' | 'fulfilment';
type RangeKey = 'today' | '7d' | '30d' | 'all';

interface SlaMonitorViewProps {
  hotelSlug: string;
  mode: 'gm' | 'supervisor' | 'fulfiller';
  isLight?: boolean;
  onNotify?: (message: string) => void;
}

function formatClockTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function formatHeaderDate(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

function opBadgeLabel(status: SlaOperationalStatus): string {
  switch (status) {
    case 'OVERDUE':
      return 'Overdue';
    case 'CRITICAL':
      return 'Critical';
    case 'AT_RISK':
      return 'At risk';
    case 'ON_HOLD':
      return 'On hold';
    case 'ON_TRACK':
      return 'On track';
    case 'MET':
      return 'On time';
    case 'DELIVERED_LATE':
      return 'Delivered late';
    case 'RESPONSE_LATE':
      return 'Response late';
    default:
      return status;
  }
}

function opBadgeClasses(status: SlaOperationalStatus, isLight: boolean): string {
  switch (status) {
    case 'OVERDUE':
    case 'DELIVERED_LATE':
      return isLight
        ? 'bg-[#fdeceb] text-[#b42318] border-[#f9cfcb]'
        : 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    case 'CRITICAL':
      return isLight
        ? 'bg-[#fff1e6] text-[#c2410c] border-[#fbd3b6]'
        : 'bg-orange-500/15 text-orange-300 border-orange-500/30';
    case 'AT_RISK':
    case 'RESPONSE_LATE':
      return isLight
        ? 'bg-[#fef6e2] text-[#a16207] border-[#f5dfa4]'
        : 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    case 'ON_HOLD':
      return isLight
        ? 'bg-[#f2f4f7] text-[#475467] border-[#d0d5dd]'
        : 'bg-slate-500/15 text-slate-300 border-slate-500/30';
    case 'MET':
    case 'ON_TRACK':
    default:
      return isLight
        ? 'bg-[#e6f4ee] text-[#0f5132] border-[#b7e1cd]'
        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  }
}

function progressBarColor(item: SlaRequestItemDto): string {
  if (item.fulfilmentStatus === 'MISSED') return 'bg-[#b42318]';
  if (item.operationalStatus === 'CRITICAL') return 'bg-[#ea580c]';
  if (item.operationalStatus === 'AT_RISK') return 'bg-[#d97706]';
  return 'bg-[#0f6b4f]';
}

function opRank(status: SlaOperationalStatus): number {
  switch (status) {
    case 'OVERDUE':
      return 0;
    case 'CRITICAL':
      return 1;
    case 'AT_RISK':
      return 2;
    case 'ON_HOLD':
      return 3;
    case 'ON_TRACK':
      return 4;
    case 'DELIVERED_LATE':
      return 5;
    case 'RESPONSE_LATE':
      return 6;
    case 'MET':
      return 7;
    default:
      return 8;
  }
}

export function SlaMonitorView({ hotelSlug, mode, isLight = true, onNotify }: SlaMonitorViewProps) {
  const isFulfiller = mode === 'fulfiller';
  const isSupervisor = mode === 'supervisor';
  const isDeptScoped = isFulfiller || isSupervisor;
  const canEditTargets = !isDeptScoped;

  const [range, setRange] = useState<RangeKey>('today');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [scope, setScope] = useState<'all' | 'mine'>(isFulfiller ? 'mine' : 'all');
  const [activeTab, setActiveTab] = useState<MonitorTab>('active');
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('urgency');

  const [data, setData] = useState<SlaMonitorResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Offset between server asOf and client clock so live ticks stay accurate without skew
  const clockOffsetRef = useRef(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const seenSlaAlertKeysRef = useRef<Set<string>>(new Set());
  const slaAlertsInitializedRef = useRef(false);

  const [reviewItemId, setReviewItemId] = useState<string | null>(null);
  const [targetsModalOpen, setTargetsModalOpen] = useState(false);
  const [draftTargets, setDraftTargets] = useState<UpdateSlaTargetInput[]>([]);
  const [savingTargets, setSavingTargets] = useState(false);
  const [targetsError, setTargetsError] = useState<string | null>(null);

  const loadMonitor = useCallback(
    async (silent = false, signal?: AbortSignal) => {
      if (!hotelSlug) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await fetchHotelSla(hotelSlug, {
          range,
          department: isDeptScoped ? undefined : departmentFilter,
          scope: isFulfiller ? scope : 'all',
          signal,
        });
        if (signal?.aborted) return;
        const serverMs = Date.parse(res.asOf);
        if (Number.isFinite(serverMs)) {
          clockOffsetRef.current = serverMs - Date.now();
          setNowMs(serverMs);
        }
        setData(res);
      } catch (err: unknown) {
        if (signal?.aborted) return;
        setError(err instanceof Error && err.message ? err.message : 'Unable to load SLA monitor.');
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [hotelSlug, range, departmentFilter, scope, isFulfiller, isDeptScoped],
  );

  // Initial load + reload when filters change + 15s sync backup
  useEffect(() => {
    const controller = new AbortController();
    void loadMonitor(false, controller.signal);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible' || shouldRunRealtimeWhileHidden()) {
        void loadMonitor(true);
      }
    }, 15_000);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [loadMonitor]);

  // Live SSE refresh when any request or SLA target updates
  useEffect(() => {
    if (!hotelSlug) return;
    const unsub = subscribeHotelFrontDeskStream(hotelSlug, (event) => {
      if (
        matchesRealtimeEvent(event, [
          'REQUEST_',
          'ROOM_SERVICE_UPDATED',
          'ORDER_UPDATED',
          'MAINTENANCE_UPDATED',
          'SLA_TARGETS_UPDATED',
        ])
      ) {
        void loadMonitor(true);
      }
    });
    return unsub;
  }, [hotelSlug, loadMonitor]);

  // Live 1-second ticker so pending/overdue clocks stay accurate between server syncs
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now() + clockOffsetRef.current);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const liveRequests = useMemo(() => {
    if (!data) return [];
    return data.requests.map((item) => recomputeLiveSlaItem(item, nowMs));
  }, [data, nowMs]);

  // Notify once via native desktop toast when a request newly enters CRITICAL, OVERDUE, or breached state.
  // Existing alerts on initial load are recorded without spamming notifications.
  useEffect(() => {
    if (!data) return;
    const alertEntries: Array<{ key: string; title: string }> = [];
    for (const item of liveRequests) {
      if (item.delivered) continue;
      if (item.operationalStatus === 'OVERDUE') {
        alertEntries.push({
          key: `sla-${item.id}-OVERDUE`,
          title: 'SLA Alert: Request Overdue',
        });
      } else if (item.operationalStatus === 'CRITICAL') {
        alertEntries.push({
          key: `sla-${item.id}-CRITICAL`,
          title: 'SLA Alert: Request Critical',
        });
      } else if (item.breached) {
        alertEntries.push({
          key: `sla-${item.id}-BREACHED`,
          title: 'SLA Alert: Target Breached',
        });
      }
    }

    if (!slaAlertsInitializedRef.current) {
      alertEntries.forEach((e) => seenSlaAlertKeysRef.current.add(e.key));
      slaAlertsInitializedRef.current = true;
      return;
    }

    const firstNew = alertEntries.find((e) => !seenSlaAlertKeysRef.current.has(e.key));
    alertEntries.forEach((e) => seenSlaAlertKeysRef.current.add(e.key));
    if (firstNew) {
      void sendDesktopNotification({
        dedupeKey: firstNew.key,
        title: firstNew.title,
        body: 'Click to open HelloReception SLA Monitor and review.',
        kind: 'escalation',
        badge: 'SLA Escalation',
        theme: isLight ? 'light' : 'dark',
      });
    }
  }, [data, liveRequests]);

  const goalPercent = data?.overallMetrics.goalPercent ?? 95;

  const liveMetrics = useMemo(() => {
    if (!data) return null;
    return recomputeSlaMetrics(liveRequests, goalPercent);
  }, [data, liveRequests, goalPercent]);

  const activeItems = useMemo(() => liveRequests.filter((i) => !i.delivered), [liveRequests]);
  // Combined breaches list counts each request at most once (even if it missed both deadlines)
  const breachedItems = useMemo(() => liveRequests.filter((i) => i.breached), [liveRequests]);
  const completedItems = useMemo(() => liveRequests.filter((i) => i.delivered), [liveRequests]);

  const activeCounts = useMemo(() => {
    let overdue = 0;
    let critical = 0;
    let atRisk = 0;
    let onTrack = 0;
    let onHold = 0;
    let unassigned = 0;
    for (const item of activeItems) {
      if (item.operationalStatus === 'OVERDUE') overdue++;
      if (item.operationalStatus === 'CRITICAL') critical++;
      if (item.operationalStatus === 'AT_RISK') atRisk++;
      if (item.operationalStatus === 'ON_TRACK') onTrack++;
      if (item.operationalStatus === 'ON_HOLD') onHold++;
      if (!item.assigneeName || !item.assigneeName.trim()) unassigned++;
    }
    return {
      all: activeItems.length,
      overdue,
      critical,
      at_risk: atRisk,
      on_track: onTrack,
      on_hold: onHold,
      unassigned,
    };
  }, [activeItems]);

  const visibleItems = useMemo(() => {
    let pool: SlaRequestItemDto[];
    if (activeTab === 'active') pool = activeItems;
    else if (activeTab === 'breaches') pool = breachedItems;
    else if (activeTab === 'completed') pool = completedItems;
    else pool = [];

    if (activeTab === 'active' && activeFilter !== 'all') {
      pool = pool.filter((item) => {
        if (activeFilter === 'unassigned') return !item.assigneeName || !item.assigneeName.trim();
        return item.operationalStatus.toLowerCase() === activeFilter;
      });
    }

    const q = search.trim().toLowerCase();
    if (q) {
      pool = pool.filter(
        (item) =>
          item.roomNumber.toLowerCase().includes(q) ||
          item.reference.toLowerCase().includes(q) ||
          item.title.toLowerCase().includes(q) ||
          item.departmentName.toLowerCase().includes(q) ||
          (item.assigneeName || '').toLowerCase().includes(q),
      );
    }

    return [...pool].sort((a, b) => {
      if (sortBy === 'newest') return b.receivedAt.localeCompare(a.receivedAt);
      if (sortBy === 'room') return a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true });
      if (sortBy === 'response') return b.responseElapsedSeconds - a.responseElapsedSeconds;
      if (sortBy === 'fulfilment') return b.fulfilmentElapsedSeconds - a.fulfilmentElapsedSeconds;
      // Default urgency sort: Overdue -> Critical -> At risk -> On hold -> On track -> Completed
      const rDiff = opRank(a.operationalStatus) - opRank(b.operationalStatus);
      if (rDiff !== 0) return rDiff;
      if (!a.delivered && !b.delivered) return a.timeBalanceSeconds - b.timeBalanceSeconds;
      return b.receivedAt.localeCompare(a.receivedAt);
    });
  }, [activeTab, activeFilter, activeItems, breachedItems, completedItems, search, sortBy]);

  const liveTeams = useMemo(() => {
    if (!data) return [];
    const grouped = new Map<string, SlaRequestItemDto[]>();
    for (const t of data.teams) {
      grouped.set(t.departmentKey, []);
    }
    for (const item of liveRequests) {
      if (grouped.has(item.departmentKey)) {
        grouped.get(item.departmentKey)!.push(item);
      }
    }
    return data.teams.map((t) => {
      const items = grouped.get(t.departmentKey) ?? [];
      return {
        ...t,
        activeCount: items.filter((i) => !i.delivered).length,
        breachCount: items.filter((i) => i.breached).length,
        completedCount: items.filter((i) => i.delivered).length,
        metrics: recomputeSlaMetrics(items, t.goalPercent),
      };
    });
  }, [data, liveRequests]);

  const fulfillerRows = useMemo(() => {
    if (!isSupervisor) return [];
    const map = new Map<string, { key: string; name: string; unassigned: boolean; items: SlaRequestItemDto[] }>();
    for (const item of liveRequests) {
      const cleanName = (item.assigneeName || '').trim();
      const key = item.assigneeId != null
        ? `id-${item.assigneeId}`
        : cleanName
          ? `name-${cleanName.toLowerCase()}`
          : 'unassigned';
      const entry = map.get(key);
      if (entry) {
        entry.items.push(item);
      } else {
        map.set(key, {
          key,
          name: cleanName || 'Unassigned queue',
          unassigned: !cleanName && item.assigneeId == null,
          items: [item],
        });
      }
    }
    return Array.from(map.values())
      .map((entry) => ({
        key: entry.key,
        name: entry.name,
        unassigned: entry.unassigned,
        activeCount: entry.items.filter((i) => !i.delivered).length,
        breachCount: entry.items.filter((i) => i.breached).length,
        completedCount: entry.items.filter((i) => i.delivered).length,
        metrics: recomputeSlaMetrics(entry.items, goalPercent),
      }))
      .sort((a, b) => {
        if (a.unassigned !== b.unassigned) return a.unassigned ? 1 : -1;
        if (b.breachCount !== a.breachCount) return b.breachCount - a.breachCount;
        return a.name.localeCompare(b.name);
      });
  }, [isSupervisor, liveRequests, goalPercent]);

  const reviewItem = useMemo(
    () => (reviewItemId ? liveRequests.find((i) => i.id === reviewItemId) ?? null : null),
    [liveRequests, reviewItemId],
  );

  const openTargetsModal = () => {
    if (!data) return;
    setTargetsError(null);
    setDraftTargets(
      data.targets.map((t: SlaTargetDto) => ({
        departmentKey: t.departmentKey,
        responseTargetSeconds: t.responseTargetSeconds,
        fulfilmentTargetSeconds: t.fulfilmentTargetSeconds,
        goalPercent: t.goalPercent,
      })),
    );
    setTargetsModalOpen(true);
  };

  const handleSaveTargets = async (e: React.FormEvent) => {
    e.preventDefault();
    setTargetsError(null);
    for (const t of draftTargets) {
      if (t.fulfilmentTargetSeconds < t.responseTargetSeconds) {
        setTargetsError('Fulfilment target must be greater than or equal to response target.');
        return;
      }
    }
    setSavingTargets(true);
    try {
      await updateHotelSlaTargets(hotelSlug, draftTargets);
      setTargetsModalOpen(false);
      onNotify?.('SLA targets updated.');
      await loadMonitor(true);
    } catch (err: unknown) {
      setTargetsError(err instanceof Error && err.message ? err.message : 'Unable to save SLA targets.');
    } finally {
      setSavingTargets(false);
    }
  };

  const handleExportCsv = () => {
    const csv = buildSlaCsv(visibleItems.length > 0 ? visibleItems : liveRequests);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sla-monitor-${hotelSlug}-${range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cardSurface = isLight
    ? 'bg-[#ffffff] border-[#e5e7e2] text-[#14201b]'
    : 'bg-[#101c18]/90 border-[#233a32] text-[#f8fafc]';
  const mutedText = isLight ? 'text-[#5c6b64]' : 'text-[#9bb0a7]';
  const subtleBorder = isLight ? 'border-[#e6e9e4]' : 'border-[#233a32]';
  const inputSurface = isLight
    ? 'bg-[#ffffff] border-[#d6dbd6] text-[#14201b] placeholder:text-[#7c8882]'
    : 'bg-[#172822] border-[#2b443b] text-[#f8fafc] placeholder:text-[#7c9489]';
  const primaryText = isLight ? 'text-[#14201b]' : 'text-[#f8fafc]';

  return (
    <div className={cn('space-y-4 w-full', isFulfiller ? 'pb-4 text-xs' : 'pb-10')}>
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1
            className={cn(
              'font-bold tracking-tight',
              isFulfiller ? 'text-lg' : 'text-2xl sm:text-3xl',
              primaryText,
            )}
          >
            {isFulfiller ? 'My SLA monitor' : 'SLA monitor'}
          </h1>
          <p className={cn('text-xs mt-0.5 flex items-center gap-1.5', mutedText)}>
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
            <span>
              {formatHeaderDate(data?.asOf)} · Live clock {formatClockTime(new Date(nowMs).toISOString())}
              {data?.departmentKey && data.departmentKey !== 'all'
                ? ` · ${data.teams[0]?.displayName || data.departmentKey}`
                : ''}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isFulfiller && (
            <div
              role="group"
              aria-label="SLA task scope"
              className={cn('inline-flex rounded-xl border p-0.5', cardSurface)}
            >
              {(
                [
                  { id: 'mine', label: 'My tasks' },
                  { id: 'all', label: 'Department' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScope(opt.id)}
                  className={cn(
                    'px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer',
                    scope === opt.id
                      ? 'bg-[#0f4c3a] text-[#ffffff]'
                      : cn(mutedText, 'hover:opacity-80'),
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <select
            aria-label="SLA time range"
            value={range}
            onChange={(e) => setRange(e.target.value as RangeKey)}
            className={cn('rounded-xl border px-3 py-2 text-xs font-semibold outline-none cursor-pointer', inputSurface)}
          >
            <option value="today">Today</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="all">All time</option>
          </select>

          {!isDeptScoped && (
            <select
              aria-label="Filter by department"
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className={cn('rounded-xl border px-3 py-2 text-xs font-semibold outline-none cursor-pointer', inputSurface)}
            >
              <option value="all">All teams</option>
              {(data?.targets ?? []).map((t) => (
                <option key={t.departmentKey} value={t.departmentKey}>
                  {t.displayName}
                </option>
              ))}
            </select>
          )}

          {isSupervisor && data?.targets?.[0] && (
            <div
              className={cn(
                'inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-semibold',
                inputSurface,
              )}
              title="Acceptance and Fulfillment SLA timers are configured by the General Manager"
            >
              <Clock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                Accept {formatSlaDurationCompact(data.targets[0].responseTargetSeconds)} · Fulfil{' '}
                {formatSlaDurationCompact(data.targets[0].fulfilmentTargetSeconds)} · Read-only
              </span>
            </div>
          )}

          {canEditTargets && data?.canManageTargets && (
            <button
              type="button"
              onClick={openTargetsModal}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer',
                inputSurface,
                isLight ? 'hover:bg-[#f4f6f4]' : 'hover:bg-white/10',
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>SLA targets</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void loadMonitor(true)}
            aria-label="Refresh SLA monitor"
            className={cn(
              'inline-flex items-center justify-center rounded-xl border p-2 transition cursor-pointer',
              inputSurface,
              isLight ? 'hover:bg-[#f4f6f4]' : 'hover:bg-white/10',
            )}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* Deep Forest-Emerald 5-Metric Hero Bar (Explicit hex colors so light theme never inverts them) */}
      <div
        className="rounded-2xl px-5 py-5 sm:px-7 sm:py-6 shadow-lg"
        style={{ backgroundColor: '#0e3b2e', color: '#ffffff' }}
      >
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-5">
          <div>
            <p className="text-[11px] font-medium" style={{ color: '#b6d0c4' }}>Response SLA</p>
            <p className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight tabular-nums" style={{ color: '#ffffff' }}>
              {formatSlaPercent(liveMetrics?.responseSlaPercent)}
            </p>
            <p className="mt-0.5 text-[11px]" style={{ color: '#a7c4b7' }}>
              {liveMetrics ? `${liveMetrics.responseAssessedCount} assessed` : '—'}
            </p>
          </div>

          <div>
            <p className="text-[11px] font-medium" style={{ color: '#b6d0c4' }}>Fulfilment SLA</p>
            <p className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight tabular-nums" style={{ color: '#ffffff' }}>
              {formatSlaPercent(liveMetrics?.fulfilmentSlaPercent)}
            </p>
            <p className="mt-0.5 text-[11px]" style={{ color: '#a7c4b7' }}>
              {`Goal ${liveMetrics?.goalPercent ?? 95}%`}
            </p>
          </div>

          <div>
            <p className="text-[11px] font-medium" style={{ color: '#b6d0c4' }}>Avg. response</p>
            <p className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight tabular-nums" style={{ color: '#ffffff' }}>
              {formatSlaDuration(liveMetrics?.avgResponseSeconds)}
            </p>
            <p className="mt-0.5 text-[11px]" style={{ color: '#a7c4b7' }}>
              {liveMetrics && liveMetrics.avgResponseCount > 0
                ? 'First acknowledgement'
                : 'No replies yet'}
            </p>
          </div>

          <div>
            <p className="text-[11px] font-medium" style={{ color: '#b6d0c4' }}>Avg. fulfilment</p>
            <p className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight tabular-nums" style={{ color: '#ffffff' }}>
              {formatSlaDuration(liveMetrics?.avgFulfilmentSeconds)}
            </p>
            <p className="mt-0.5 text-[11px]" style={{ color: '#a7c4b7' }}>
              {liveMetrics?.p90FulfilmentSeconds !== null && liveMetrics?.p90FulfilmentSeconds !== undefined
                ? `P90 · ${formatSlaDurationCompact(liveMetrics.p90FulfilmentSeconds)}`
                : 'No deliveries yet'}
            </p>
          </div>

          <div className="col-span-2 sm:col-span-1">
            <p className="text-[11px] font-medium" style={{ color: '#b6d0c4' }}>Avg. overrun</p>
            <p className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight tabular-nums" style={{ color: '#ffffff' }}>
              {formatSlaDuration(liveMetrics?.avgOverrunSeconds)}
            </p>
            <p className="mt-0.5 text-[11px]" style={{ color: '#a7c4b7' }}>
              {liveMetrics
                ? `${liveMetrics.missedDeadlineCount} missed ${
                    liveMetrics.missedDeadlineCount === 1 ? 'deadline' : 'deadlines'
                  }`
                : '—'}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Card Container */}
      <div
        className={cn('rounded-2xl border overflow-hidden shadow-sm', cardSurface)}
        style={isLight ? { backgroundColor: '#ffffff', color: '#14201b' } : undefined}
      >
        {/* Tabs */}
        <div className={cn('flex items-center gap-4 sm:gap-6 px-4 sm:px-5 border-b overflow-x-auto no-scrollbar', subtleBorder)}>
          {(
            [
              { id: 'active', label: 'Active', count: activeItems.length },
              { id: 'breaches', label: 'Breaches', count: breachedItems.length },
              { id: 'completed', label: 'Completed', count: completedItems.length },
              { id: 'teams', label: isFulfiller ? 'My target' : isSupervisor ? 'Fulfiller SLA' : 'SLA by team', count: isSupervisor ? fulfillerRows.length : undefined },
            ] as const
          ).map((t) => {
            const selected = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={cn(
                  'relative py-3.5 text-xs sm:text-sm font-semibold whitespace-nowrap inline-flex items-center gap-2 border-b-2 transition cursor-pointer',
                  selected
                    ? 'border-[#0f4c3a] text-[#0f4c3a] dark:border-emerald-400 dark:text-emerald-300'
                    : cn('border-transparent', mutedText, 'hover:opacity-80'),
                )}
              >
                <span>{t.label}</span>
                {t.count !== undefined && (
                  <span
                    className={cn(
                      'rounded-md px-1.5 py-0.5 text-[11px] font-mono tabular-nums',
                      isLight ? 'bg-[#eef1ee] text-[#35443d]' : 'bg-white/10 text-mist-200',
                    )}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Requests Tabs: Active / Breaches / Completed */}
        {activeTab !== 'teams' && (
          <div className="p-4 sm:p-5 space-y-4">
            {/* Search, Sort, Export */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative flex-1 min-w-[180px] max-w-xs">
                  <Search className={cn('pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5', mutedText)} />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search room, service or staff"
                    className={cn('w-full rounded-xl border pl-8 pr-3 py-2 text-xs outline-none', inputSurface)}
                  />
                </div>

                <select
                  aria-label="Sort SLA requests"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  className={cn('rounded-xl border px-3 py-2 text-xs font-medium outline-none cursor-pointer', inputSurface)}
                >
                  <option value="urgency">Urgency</option>
                  <option value="newest">Newest</option>
                  <option value="room">Room</option>
                  <option value="response">Response time</option>
                  <option value="fulfilment">Fulfilment time</option>
                </select>
              </div>

              {!isFulfiller && (
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className={cn(
                    'inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl transition cursor-pointer self-start sm:self-auto',
                    isLight ? 'text-[#0f4c3a] hover:bg-[#e6f4ee]' : 'text-emerald-300 hover:bg-emerald-500/10',
                  )}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export CSV</span>
                </button>
              )}
            </div>

            {/* Active Status Filter Pills */}
            {activeTab === 'active' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All', count: activeCounts.all },
                    { id: 'overdue', label: 'Overdue', count: activeCounts.overdue },
                    { id: 'critical', label: 'Critical', count: activeCounts.critical },
                    { id: 'at_risk', label: 'At risk', count: activeCounts.at_risk },
                    { id: 'on_track', label: 'On track', count: activeCounts.on_track },
                    { id: 'on_hold', label: 'On hold', count: activeCounts.on_hold },
                    { id: 'unassigned', label: 'Unassigned', count: activeCounts.unassigned },
                  ] as const
                ).map((pill) => {
                  const selected = activeFilter === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setActiveFilter(pill.id)}
                      className={cn(
                        'rounded-full border px-3 py-1 text-xs font-semibold transition tabular-nums cursor-pointer',
                        selected
                          ? 'bg-[#0f4c3a] border-[#0f4c3a] text-[#ffffff]'
                          : isLight
                            ? 'bg-[#ffffff] border-[#d6dbd6] text-[#2c3b34] hover:bg-[#f4f6f4]'
                            : 'bg-[#172822] border-[#2b443b] text-[#d5e3dc] hover:bg-[#1f352d]',
                      )}
                    >
                      {pill.label} <span className="opacity-80">{pill.count}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Table / Mobile Cards */}
            {loading && !data ? (
              <p className={cn('py-10 text-center text-xs', mutedText)}>Loading SLA metrics…</p>
            ) : visibleItems.length === 0 ? (
              <div className="py-10 text-center space-y-1">
                <CheckCircle2 className={cn('h-7 w-7 mx-auto opacity-40', mutedText)} />
                <p className="text-xs font-semibold">
                  {activeTab === 'breaches'
                    ? 'No breached requests in this range.'
                    : activeTab === 'completed'
                      ? 'No completed requests in this range yet.'
                      : 'No matching active requests.'}
                </p>
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className={cn('hidden overflow-x-auto', !isFulfiller && 'md:block')}>
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className={cn('border-b text-[11px] font-semibold', subtleBorder, mutedText)}>
                        <th className="py-2.5 pr-4">Room / ID</th>
                        <th className="py-2.5 pr-4">Request</th>
                        <th className="py-2.5 pr-4">Assigned to</th>
                        <th className="py-2.5 pr-4">Response / goal</th>
                        <th className="py-2.5 pr-4">Fulfilment / goal</th>
                        <th className="py-2.5 pr-4">Time balance</th>
                        <th className="py-2.5 pr-4">Status</th>
                        <th className="py-2.5 text-right"></th>
                      </tr>
                    </thead>
                    <tbody className={cn('divide-y text-xs', isLight ? 'divide-[#eef1ee]' : 'divide-white/5')}>
                      {visibleItems.map((item) => {
                        const pct = Math.min(
                          100,
                          Math.max(4, Math.round((item.fulfilmentElapsedSeconds / Math.max(1, item.fulfilmentTargetSeconds)) * 100)),
                        );
                        const isLateBalance = item.timeBalanceSeconds < 0;
                        const isExact = item.timeBalanceSeconds === 0 && item.delivered;
                        return (
                          <tr key={item.id} className={isLight ? 'hover:bg-[#fafbf9]' : 'hover:bg-white/[0.03]'}>
                            <td className="py-3.5 pr-4 align-middle whitespace-nowrap">
                              <p className={cn('font-bold', isLight ? 'text-[#0f5132]' : 'text-emerald-300')}>
                                {item.roomNumber === 'Desk' ? 'Front desk' : `Room ${item.roomNumber}`}
                              </p>
                              <p className={cn('text-[11px] font-mono', mutedText)}>
                                #{item.reference} · {formatClockTime(item.receivedAt)}
                              </p>
                            </td>

                            <td className="py-3.5 pr-4 align-middle max-w-[220px]">
                              <p className="font-semibold truncate">{item.title}</p>
                              <p className={cn('text-[11px] truncate', mutedText)}>{item.departmentName}</p>
                            </td>

                            <td className="py-3.5 pr-4 align-middle whitespace-nowrap">
                              <p className={item.assigneeName ? '' : mutedText}>
                                {item.assigneeName || 'Unassigned'}
                              </p>
                              {item.escalated && (
                                <p className="text-[11px] font-semibold text-[#b42318] dark:text-rose-400">
                                  Escalated
                                </p>
                              )}
                            </td>

                            <td className="py-3.5 pr-4 align-middle whitespace-nowrap tabular-nums">
                              <span
                                className={cn(
                                  'font-medium',
                                  item.responseStatus === 'MISSED' && 'text-[#b42318] dark:text-rose-400 font-semibold',
                                )}
                              >
                                {item.responsePending ? 'Pending' : formatSlaDurationCompact(item.responseElapsedSeconds)}
                              </span>
                              <span className={mutedText}> / {formatSlaDurationCompact(item.responseTargetSeconds)}</span>
                            </td>

                            <td className="py-3.5 pr-4 align-middle whitespace-nowrap min-w-[150px] tabular-nums">
                              <div className="text-xs">
                                <span className="font-medium">
                                  {formatSlaDurationCompact(item.fulfilmentElapsedSeconds)}
                                </span>
                                <span className={mutedText}> / {formatSlaDurationCompact(item.fulfilmentTargetSeconds)}</span>
                              </div>
                              <div className={cn('mt-1.5 h-1.5 w-32 rounded-full overflow-hidden', isLight ? 'bg-[#e6ebe7]' : 'bg-white/10')}>
                                <div
                                  className={cn('h-full rounded-full transition-all', progressBarColor(item))}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </td>

                            <td className="py-3.5 pr-4 align-middle whitespace-nowrap tabular-nums font-semibold">
                              {isLateBalance ? (
                                <span className="text-[#b42318] dark:text-rose-400">
                                  {formatSlaDurationCompact(Math.abs(item.timeBalanceSeconds))} late
                                </span>
                              ) : isExact ? (
                                <span className="text-[#0f5132] dark:text-emerald-300">On time</span>
                              ) : (
                                <span className={item.delivered ? 'text-[#0f5132] dark:text-emerald-300' : mutedText}>
                                  {formatSlaDurationCompact(item.timeBalanceSeconds)} {item.delivered ? 'early' : 'left'}
                                </span>
                              )}
                            </td>

                            <td className="py-3.5 pr-4 align-middle whitespace-nowrap">
                              <span
                                className={cn(
                                  'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                                  opBadgeClasses(item.operationalStatus, isLight),
                                )}
                              >
                                {opBadgeLabel(item.operationalStatus)}
                              </span>
                            </td>

                            <td className="py-3.5 text-right align-middle whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setReviewItemId(item.id)}
                                className={cn(
                                  'rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer',
                                  inputSurface,
                                  isLight ? 'hover:bg-[#f4f6f4]' : 'hover:bg-white/10',
                                )}
                              >
                                Review
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile & Fulfiller Compact Card List */}
                <div className={cn('space-y-2.5', !isFulfiller && 'md:hidden')}>
                  {visibleItems.map((item) => {
                    const pct = Math.min(
                      100,
                      Math.max(4, Math.round((item.fulfilmentElapsedSeconds / Math.max(1, item.fulfilmentTargetSeconds)) * 100)),
                    );
                    const isLateBalance = item.timeBalanceSeconds < 0;
                    return (
                      <div
                        key={item.id}
                        className={cn(
                          'rounded-xl border p-3.5 space-y-2.5',
                          isLight ? 'border-[#e5e7e2] bg-[#fbfcfa]' : 'border-white/10 bg-white/[0.03]',
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className={cn('text-xs font-bold', isLight ? 'text-[#0f5132]' : 'text-emerald-300')}>
                              {item.roomNumber === 'Desk' ? 'Front desk' : `Room ${item.roomNumber}`} · #{item.reference}
                            </p>
                            <p className="text-sm font-semibold truncate">{item.title}</p>
                            <p className={cn('text-[11px]', mutedText)}>
                              {item.assigneeName || 'Unassigned'} · {formatClockTime(item.receivedAt)}
                              {item.escalated ? ' · Escalated' : ''}
                            </p>
                          </div>
                          <span
                            className={cn(
                              'shrink-0 inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold',
                              opBadgeClasses(item.operationalStatus, isLight),
                            )}
                          >
                            {opBadgeLabel(item.operationalStatus)}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                          <div>
                            <span className={mutedText}>Response: </span>
                            <strong
                              className={item.responseStatus === 'MISSED' ? 'text-[#b42318] dark:text-rose-400' : ''}
                            >
                              {item.responsePending ? 'Pending' : formatSlaDurationCompact(item.responseElapsedSeconds)}
                            </strong>
                            <span className={mutedText}> / {formatSlaDurationCompact(item.responseTargetSeconds)}</span>
                          </div>
                          <div className="text-right">
                            <span className={mutedText}>Fulfilment: </span>
                            <strong>{formatSlaDurationCompact(item.fulfilmentElapsedSeconds)}</strong>
                            <span className={mutedText}> / {formatSlaDurationCompact(item.fulfilmentTargetSeconds)}</span>
                          </div>
                        </div>

                        <div className={cn('h-1.5 w-full rounded-full overflow-hidden', isLight ? 'bg-[#e6ebe7]' : 'bg-white/10')}>
                          <div
                            className={cn('h-full rounded-full', progressBarColor(item))}
                            style={{ width: `${pct}%` }}
                          />
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                          <span className={cn('font-semibold tabular-nums', isLateBalance ? 'text-[#b42318] dark:text-rose-400' : mutedText)}>
                            {isLateBalance
                              ? `${formatSlaDurationCompact(Math.abs(item.timeBalanceSeconds))} late`
                              : item.timeBalanceSeconds === 0 && item.delivered
                                ? 'On time'
                                : `${formatSlaDurationCompact(item.timeBalanceSeconds)} ${item.delivered ? 'early' : 'left'}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setReviewItemId(item.id)}
                            className={cn(
                              'rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer',
                              inputSurface,
                            )}
                          >
                            Review timeline
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        {/* SLA By Team Tab (or Fulfiller SLA Breakdown for Supervisors) */}
        {activeTab === 'teams' && (
          <div className="p-4 sm:p-5 overflow-x-auto space-y-4">
            {isSupervisor && data?.targets?.[0] && (
              <div
                className={cn(
                  'flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs',
                  subtleBorder,
                  isLight ? 'bg-[#f8faf8]' : 'bg-white/[0.03]',
                )}
              >
                <span className="font-semibold">
                  {data.targets[0].displayName} SLA Targets (managed by General Manager)
                </span>
                <span className={cn('font-mono tabular-nums', mutedText)}>
                  Acceptance: {formatSlaDurationCompact(data.targets[0].responseTargetSeconds)} · Fulfillment:{' '}
                  {formatSlaDurationCompact(data.targets[0].fulfilmentTargetSeconds)} · Goal:{' '}
                  {data.targets[0].goalPercent}%
                </span>
              </div>
            )}

            {isSupervisor ? (
              fulfillerRows.length === 0 ? (
                <div className={cn('py-10 text-center text-xs', mutedText)}>
                  No fulfiller SLA activity recorded for this department in the selected range.
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className={cn('border-b text-[11px] font-semibold', subtleBorder, mutedText)}>
                      <th className="py-2.5 pr-4">Task Fulfiller</th>
                      <th className="py-2.5 pr-4">Response SLA</th>
                      <th className="py-2.5 pr-4">Fulfilment SLA</th>
                      <th className="py-2.5 pr-4">Avg. response</th>
                      <th className="py-2.5 pr-4">Avg. fulfilment</th>
                      <th className="py-2.5 pr-4">Avg. overrun</th>
                      <th className="py-2.5 pr-4 text-right">Active / Breaches / Done</th>
                    </tr>
                  </thead>
                  <tbody className={cn('divide-y text-xs tabular-nums', isLight ? 'divide-[#eef1ee]' : 'divide-white/5')}>
                    {fulfillerRows.map((row) => (
                      <tr key={row.key} className={isLight ? 'hover:bg-[#fafbf9]' : 'hover:bg-white/[0.03]'}>
                        <td className="py-3.5 pr-4 font-semibold whitespace-nowrap">{row.name}</td>
                        <td className="py-3.5 pr-4 font-semibold whitespace-nowrap">
                          {formatSlaPercent(row.metrics.responseSlaPercent)}
                          <span className={cn('ml-1 text-[10px] font-normal', mutedText)}>
                            ({row.metrics.responseMetCount}/{row.metrics.responseAssessedCount})
                          </span>
                        </td>
                        <td className="py-3.5 pr-4 font-semibold whitespace-nowrap">
                          {formatSlaPercent(row.metrics.fulfilmentSlaPercent)}
                          <span className={cn('ml-1 text-[10px] font-normal', mutedText)}>
                            ({row.metrics.fulfilmentMetCount}/{row.metrics.fulfilmentAssessedCount})
                          </span>
                        </td>
                        <td className="py-3.5 pr-4 whitespace-nowrap">{formatSlaDuration(row.metrics.avgResponseSeconds)}</td>
                        <td className="py-3.5 pr-4 whitespace-nowrap">{formatSlaDuration(row.metrics.avgFulfilmentSeconds)}</td>
                        <td className="py-3.5 pr-4 whitespace-nowrap">
                          <span className={row.metrics.missedDeadlineCount > 0 ? 'text-[#b42318] dark:text-rose-400 font-semibold' : ''}>
                            {formatSlaDuration(row.metrics.avgOverrunSeconds)}
                          </span>
                        </td>
                        <td className="py-3.5 pr-4 text-right whitespace-nowrap">
                          <span>{row.activeCount}</span>
                          <span className={mutedText}> / </span>
                          <span className={row.breachCount > 0 ? 'text-[#b42318] dark:text-rose-400 font-semibold' : mutedText}>
                            {row.breachCount}
                          </span>
                          <span className={mutedText}> / </span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            {row.completedCount}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className={cn('border-b text-[11px] font-semibold', subtleBorder, mutedText)}>
                  <th className="py-2.5 pr-4">Team</th>
                  <th className="py-2.5 pr-4">Targets (Resp / Fulf)</th>
                  <th className="py-2.5 pr-4">Response SLA</th>
                  <th className="py-2.5 pr-4">Fulfilment SLA</th>
                  <th className="py-2.5 pr-4">Avg. response</th>
                  <th className="py-2.5 pr-4">Avg. fulfilment</th>
                  <th className="py-2.5 pr-4">Avg. overrun</th>
                  <th className="py-2.5 pr-4 text-right">Active / Breaches</th>
                </tr>
              </thead>
              <tbody className={cn('divide-y text-xs tabular-nums', isLight ? 'divide-[#eef1ee]' : 'divide-white/5')}>
                {liveTeams.map((team) => (
                  <tr key={team.departmentKey} className={isLight ? 'hover:bg-[#fafbf9]' : 'hover:bg-white/[0.03]'}>
                    <td className="py-3.5 pr-4 font-semibold whitespace-nowrap">{team.displayName}</td>
                    <td className={cn('py-3.5 pr-4 whitespace-nowrap', mutedText)}>
                      {formatSlaDurationCompact(team.responseTargetSeconds)} / {formatSlaDurationCompact(team.fulfilmentTargetSeconds)}
                    </td>
                    <td className="py-3.5 pr-4 font-semibold whitespace-nowrap">
                      {formatSlaPercent(team.metrics.responseSlaPercent)}
                      <span className={cn('ml-1 text-[10px] font-normal', mutedText)}>
                        ({team.metrics.responseMetCount}/{team.metrics.responseAssessedCount})
                      </span>
                    </td>
                    <td className="py-3.5 pr-4 font-semibold whitespace-nowrap">
                      {formatSlaPercent(team.metrics.fulfilmentSlaPercent)}
                      <span className={cn('ml-1 text-[10px] font-normal', mutedText)}>
                        ({team.metrics.fulfilmentMetCount}/{team.metrics.fulfilmentAssessedCount})
                      </span>
                    </td>
                    <td className="py-3.5 pr-4 whitespace-nowrap">{formatSlaDuration(team.metrics.avgResponseSeconds)}</td>
                    <td className="py-3.5 pr-4 whitespace-nowrap">{formatSlaDuration(team.metrics.avgFulfilmentSeconds)}</td>
                    <td className="py-3.5 pr-4 whitespace-nowrap">
                      <span className={team.metrics.missedDeadlineCount > 0 ? 'text-[#b42318] dark:text-rose-400 font-semibold' : ''}>
                        {formatSlaDuration(team.metrics.avgOverrunSeconds)}
                      </span>
                    </td>
                    <td className="py-3.5 pr-4 text-right whitespace-nowrap">
                      <span>{team.activeCount}</span>
                      <span className={mutedText}> / </span>
                      <span className={team.breachCount > 0 ? 'text-[#b42318] dark:text-rose-400 font-semibold' : mutedText}>
                        {team.breachCount}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            )}
          </div>
        )}
      </div>

      {/* PDF Page 1 Worked-Example Timeline Review Modal */}
      {reviewItem && (
        <SlaReviewModal
          item={reviewItem}
          isLight={isLight}
          onClose={() => setReviewItemId(null)}
        />
      )}

      {/* GM SLA Targets Modal */}
      {targetsModalOpen && canEditTargets && data?.canManageTargets && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          onClick={() => setTargetsModalOpen(false)}
        >
          <form
            onSubmit={handleSaveTargets}
            onClick={(e) => e.stopPropagation()}
            className={cn('w-full max-w-2xl rounded-2xl border p-5 sm:p-6 shadow-2xl space-y-4', cardSurface)}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">SLA targets</h2>
                <p className={cn('text-xs mt-0.5', mutedText)}>
                  Configure response and fulfilment deadlines per service team. Both clocks start when the guest requests.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTargetsModalOpen(false)}
                className={cn('rounded-lg p-1.5 cursor-pointer', mutedText, 'hover:opacity-80')}
                aria-label="Close SLA targets"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {targetsError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
                {targetsError}
              </div>
            )}

            <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
              {draftTargets.map((draft, idx) => {
                const label =
                  data?.targets.find((t) => t.departmentKey === draft.departmentKey)?.displayName ||
                  draft.departmentKey;
                return (
                  <div
                    key={draft.departmentKey}
                    className={cn(
                      'grid grid-cols-1 sm:grid-cols-4 gap-3 items-center rounded-xl border p-3',
                      subtleBorder,
                      isLight ? 'bg-[#fafbf9]' : 'bg-white/[0.03]',
                    )}
                  >
                    <p className="text-xs font-bold">{label}</p>
                    <label className="text-[11px] space-y-1 block">
                      <span className={mutedText}>Response (min)</span>
                      <input
                        type="number"
                        min={1}
                        max={240}
                        step={1}
                        value={Math.max(1, Math.round(draft.responseTargetSeconds / 60))}
                        onChange={(e) => {
                          const mins = Math.max(1, Number(e.target.value) || 1);
                          setDraftTargets((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, responseTargetSeconds: mins * 60 } : row,
                            ),
                          );
                        }}
                        className={cn('w-full rounded-lg border px-2.5 py-1.5 text-xs tabular-nums', inputSurface)}
                      />
                    </label>
                    <label className="text-[11px] space-y-1 block">
                      <span className={mutedText}>Fulfilment (min)</span>
                      <input
                        type="number"
                        min={1}
                        max={1440}
                        step={1}
                        value={Math.max(1, Math.round(draft.fulfilmentTargetSeconds / 60))}
                        onChange={(e) => {
                          const mins = Math.max(1, Number(e.target.value) || 1);
                          setDraftTargets((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, fulfilmentTargetSeconds: mins * 60 } : row,
                            ),
                          );
                        }}
                        className={cn('w-full rounded-lg border px-2.5 py-1.5 text-xs tabular-nums', inputSurface)}
                      />
                    </label>
                    <label className="text-[11px] space-y-1 block">
                      <span className={mutedText}>Goal (%)</span>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        step={1}
                        value={draft.goalPercent}
                        onChange={(e) => {
                          const pct = Math.min(100, Math.max(1, Number(e.target.value) || 95));
                          setDraftTargets((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, goalPercent: pct } : row)),
                          );
                        }}
                        className={cn('w-full rounded-lg border px-2.5 py-1.5 text-xs tabular-nums', inputSurface)}
                      />
                    </label>
                  </div>
                );
              })}
            </div>

            <div className={cn('flex items-center justify-end gap-2 pt-3 border-t', subtleBorder)}>
              <button
                type="button"
                onClick={() => setTargetsModalOpen(false)}
                className={cn('rounded-xl border px-4 py-2 text-xs font-semibold cursor-pointer', inputSurface)}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTargets}
                className="rounded-xl bg-[#0f4c3a] px-4 py-2 text-xs font-semibold text-[#ffffff] hover:bg-[#135c47] disabled:opacity-60 cursor-pointer"
              >
                {savingTargets ? 'Saving…' : 'Save targets'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function SlaReviewModal({
  item,
  isLight,
  onClose,
}: {
  item: SlaRequestItemDto;
  isLight: boolean;
  onClose: () => void;
}) {
  const mutedText = isLight ? 'text-[#5c6b64]' : 'text-mist-400';
  const surface = isLight
    ? 'bg-[#ffffff] border-[#e5e7e2] text-[#14201b]'
    : 'bg-[#101c18] border-[#233a32] text-[#f8fafc]';

  const maxSpan = Math.max(
    item.fulfilmentTargetSeconds,
    item.fulfilmentElapsedSeconds,
    item.responseTargetSeconds,
    1,
  );
  const pos = (secs: number) => `${Math.min(100, Math.max(0, (secs / maxSpan) * 100))}%`;
  const respDuePct = pos(item.responseTargetSeconds);
  const fulfDuePct = pos(item.fulfilmentTargetSeconds);
  const ackPct = item.acknowledgedAt ? pos(item.responseElapsedSeconds) : null;
  const endPct = pos(item.fulfilmentElapsedSeconds);
  const isLate = item.fulfilmentStatus === 'MISSED';
  const respSpare = item.responseTargetSeconds - item.responseElapsedSeconds;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={cn('w-full max-w-2xl rounded-2xl border p-5 sm:p-6 shadow-2xl space-y-5', surface)}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className={cn('text-xs font-semibold', isLight ? 'text-[#0f5132]' : 'text-emerald-300')}>
              {item.roomNumber === 'Desk' ? 'Front desk' : `Room ${item.roomNumber}`} · #{item.reference}
            </p>
            <h2 className="text-lg font-bold mt-0.5">{item.title}</h2>
            <p className={cn('text-xs', mutedText)}>
              {item.departmentName} · Assigned to {item.assigneeName || 'Unassigned'} · {item.workflowStatus}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close SLA review"
            className={cn('rounded-lg p-1.5 cursor-pointer', mutedText, 'hover:opacity-80')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Visual Dual-Clock Timeline (matches PDF Page 1 worked example) */}
        <div
          className={cn(
            'rounded-xl border p-4 space-y-4',
            isLight ? 'bg-[#f4f7f5] border-[#dce4df]' : 'bg-white/[0.03] border-white/10',
          )}
        >
          <div className="flex items-center justify-between text-[11px] font-semibold">
            <span className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-[#0f6b4f] dark:text-emerald-400" />
              <span>Request timeline</span>
            </span>
            {isLate && item.overrunSeconds !== null && (
              <span className="text-[#b42318] dark:text-rose-400">
                {formatSlaDurationCompact(item.overrunSeconds)} late
              </span>
            )}
          </div>

          <div className="relative pt-8 pb-8">
            <div className={cn('relative h-1.5 w-full rounded-full', isLight ? 'bg-[#d5ded9]' : 'bg-white/15')}>
              {/* Elapsed on-time segment */}
              <div
                className="absolute left-0 top-0 h-full rounded-full bg-[#0f6b4f]"
                style={{ width: isLate ? fulfDuePct : endPct }}
              />
              {/* Overrun late segment */}
              {isLate && (
                <div
                  className="absolute top-0 h-full rounded-r-full bg-[#b42318]"
                  style={{
                    left: fulfDuePct,
                    width: `calc(${endPct} - ${fulfDuePct})`,
                  }}
                />
              )}

              {/* Markers */}
              <div className="absolute -top-1 left-0 -translate-x-0.5 flex flex-col items-start">
                <span className="h-3.5 w-3.5 rounded-full border-2 border-[#0f6b4f] bg-[#ffffff]" />
                <span className="mt-2 whitespace-nowrap text-[10px] font-semibold">
                  {formatClockTime(item.receivedAt)} Request
                </span>
              </div>

              <div className="absolute -top-7 flex flex-col items-center" style={{ left: respDuePct, transform: 'translateX(-50%)' }}>
                <span className={cn('whitespace-nowrap text-[10px] font-semibold', mutedText)}>
                  {formatClockTime(item.responseDueAt)} Resp. due
                </span>
                <span className="mt-1 h-3.5 w-3.5 rounded-full border-2 border-[#0f6b4f] bg-[#ffffff]" />
              </div>

              {ackPct && (
                <div className="absolute -top-1 flex flex-col items-center" style={{ left: ackPct, transform: 'translateX(-50%)' }}>
                  <span
                    className={cn(
                      'h-3.5 w-3.5 rounded-full border-2 bg-[#ffffff]',
                      item.responseStatus === 'MISSED' ? 'border-[#b42318]' : 'border-[#0f6b4f]',
                    )}
                  />
                  <span className="mt-2 whitespace-nowrap text-[10px] font-semibold">
                    {formatClockTime(item.acknowledgedAt)} Ack.
                  </span>
                </div>
              )}

              <div className="absolute -top-7 flex flex-col items-center" style={{ left: fulfDuePct, transform: 'translateX(-50%)' }}>
                <span className={cn('whitespace-nowrap text-[10px] font-semibold', mutedText)}>
                  {formatClockTime(item.fulfilmentDueAt)} Deliv. due
                </span>
                <span
                  className={cn(
                    'mt-1 h-3.5 w-3.5 rounded-full border-2 bg-[#ffffff]',
                    isLate ? 'border-[#b42318]' : 'border-[#0f6b4f]',
                  )}
                />
              </div>

              <div className="absolute -top-1 right-0 translate-x-0.5 flex flex-col items-end">
                <span
                  className={cn(
                    'h-3.5 w-3.5 rounded-full border-2 bg-[#ffffff]',
                    isLate ? 'border-[#b42318]' : 'border-[#0f6b4f]',
                  )}
                />
                <span className="mt-2 whitespace-nowrap text-[10px] font-semibold">
                  {item.delivered ? `${formatClockTime(item.deliveredAt)} Delivered` : 'Now (open)'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Two Side-by-Side Result Cards (Response & Fulfilment) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div
            className={cn(
              'rounded-xl p-3.5 border',
              item.responseStatus === 'MET'
                ? isLight
                  ? 'bg-[#e6f4ee] border-[#b7e1cd] text-[#0f5132]'
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                : item.responseStatus === 'MISSED'
                  ? isLight
                    ? 'bg-[#fdeceb] border-[#f9cfcb] text-[#9b2c1a]'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                  : isLight
                    ? 'bg-[#f4f5f4] border-[#dfe3e0] text-[#3a4741]'
                    : 'bg-white/5 border-white/10 text-mist-200',
            )}
          >
            <p className="font-bold">
              {item.responseStatus === 'MET'
                ? 'Response target met'
                : item.responseStatus === 'MISSED'
                  ? 'Response target missed'
                  : 'Response target pending'}
            </p>
            <p className="mt-1 opacity-90 tabular-nums">
              {item.responsePending
                ? `Waiting ${formatSlaDuration(item.responseElapsedSeconds)} (goal ${formatSlaDurationCompact(item.responseTargetSeconds)}).`
                : respSpare >= 0
                  ? `Acknowledged in ${formatSlaDuration(item.responseElapsedSeconds)}, with ${formatSlaDurationCompact(respSpare)} to spare.`
                  : `Acknowledged in ${formatSlaDuration(item.responseElapsedSeconds)}, exceeding target by ${formatSlaDurationCompact(Math.abs(respSpare))}.`}
            </p>
          </div>

          <div
            className={cn(
              'rounded-xl p-3.5 border',
              item.fulfilmentStatus === 'MET'
                ? isLight
                  ? 'bg-[#e6f4ee] border-[#b7e1cd] text-[#0f5132]'
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                : item.fulfilmentStatus === 'MISSED'
                  ? isLight
                    ? 'bg-[#fdeceb] border-[#f9cfcb] text-[#9b2c1a]'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                  : isLight
                    ? 'bg-[#f4f5f4] border-[#dfe3e0] text-[#3a4741]'
                    : 'bg-white/5 border-white/10 text-mist-200',
            )}
          >
            <p className="font-bold">
              {item.fulfilmentStatus === 'MET'
                ? 'Fulfilment target met'
                : item.fulfilmentStatus === 'MISSED'
                  ? 'Fulfilment target missed'
                  : 'Fulfilment target pending'}
            </p>
            <p className="mt-1 opacity-90 tabular-nums">
              {!item.delivered
                ? item.fulfilmentStatus === 'MISSED'
                  ? `Waiting ${formatSlaDuration(item.fulfilmentElapsedSeconds)} so far (${formatSlaDurationCompact(item.overrunSeconds)} overdue).`
                  : `Elapsed ${formatSlaDuration(item.fulfilmentElapsedSeconds)} (${formatSlaDurationCompact(Math.max(0, item.timeBalanceSeconds))} left).`
                : item.fulfilmentStatus === 'MISSED'
                  ? `Delivered in ${formatSlaDuration(item.fulfilmentElapsedSeconds)}, exceeding target by ${formatSlaDurationCompact(item.overrunSeconds)}.`
                  : `Delivered in ${formatSlaDuration(item.fulfilmentElapsedSeconds)}, within the ${formatSlaDurationCompact(item.fulfilmentTargetSeconds)} target.`}
            </p>
          </div>
        </div>

        <p
          className={cn(
            'rounded-xl border-l-4 border-[#d9a441] px-3.5 py-2.5 text-[11px]',
            isLight ? 'bg-[#fbf7ec] text-[#5c5032]' : 'bg-amber-500/10 text-amber-200',
          )}
        >
          Automatic routing does not count as a response. Reassignment does not restart the clocks. Guest confirmation does not change the delivery time.
        </p>
      </div>
    </div>
  );
}
