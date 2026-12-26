'use client';

import { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Flame,
  AlertTriangle,
  CheckCircle2,
  Clock,
  User,
  MapPin,
  Send,
  ShieldAlert,
  Search,
  Filter,
  X,
  ChevronRight,
  ChevronDown,
  Camera,
} from 'lucide-react';
import { type useRoomServiceRequests } from '@/components/shared/RoomServiceRequests';
import { useDemo } from '@/lib/store';
import { useAuth } from '@/lib/authContext';
import {
  fetchTaskEscalations,
  resolveTaskEscalation,
  escalateTaskToGm,
  type TaskEscalationDto,
} from '@/lib/taskEscalationsApi';
import { attachRealtimeListeners } from '@/lib/realtimeSync';
import type { WorkItem, DispatcherDepartment } from '@/types/demo';
import { cn } from '@/lib/utils';

interface DispatcherEscalationsTabProps {
  department: DispatcherDepartment;
  tasks?: WorkItem[];
  taskEscalations?: TaskEscalationDto[];
  roomService?: ReturnType<typeof useRoomServiceRequests>;
  onRefreshEscalations?: () => void;
  onOpenEscalateModal?: () => void;
}

export function DispatcherEscalationsTab({
  department,
  taskEscalations: propEscalations,
  onRefreshEscalations,
}: DispatcherEscalationsTabProps) {
  const { state, currentHotelSlug, notify } = useDemo();
  const { user } = useAuth();
  const isLight = state.theme === 'light';
  const slug = user?.hotelSlug || currentHotelSlug || 'grand-adp';

  const [localEscalations, setLocalEscalations] = useState<TaskEscalationDto[]>([]);
  const [activeSubTab, setActiveSubTab] = useState<'for_me' | 'from_me' | 'log'>('for_me');
  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'critical' | 'urgent' | 'normal'>('all');
  const [logTagFilter, setLogTagFilter] = useState<'all' | 'Resolved' | 'Escalated'>('all');

  // Action modal states
  const [actionTarget, setActionTarget] = useState<{ item: TaskEscalationDto; mode: 'resolve' | 'escalate' } | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [detailItem, setDetailItem] = useState<TaskEscalationDto | null>(null);

  const loadEscalations = useCallback(async () => {
    if (!slug) return;
    const rows = await fetchTaskEscalations(slug, { department });
    setLocalEscalations(rows);
  }, [slug, department]);

  useEffect(() => {
    if (propEscalations !== undefined) return;
    void loadEscalations();
    const detach = attachRealtimeListeners({
      scope: 'hotel',
      hotelSlug: slug,
      eventPrefixes: ['TASK_ESCALATION_', 'MAINTENANCE_', 'ROOM_SERVICE_'],
      onSync: () => {
        void loadEscalations();
      },
    });
    return detach;
  }, [propEscalations, loadEscalations, slug]);

  const escalations = propEscalations ?? localEscalations;

  const refreshAll = async () => {
    if (onRefreshEscalations) {
      onRefreshEscalations();
    } else {
      await loadEscalations();
    }
  };

  const matchesSearchAndPriority = (e: TaskEscalationDto) => {
    if (priorityFilter !== 'all' && (e.priority || 'normal').toLowerCase() !== priorityFilter) {
      return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return [
      e.taskRef,
      e.roomNumber,
      e.title,
      e.fulfillerName,
      e.blockerReason,
      e.supervisorNote,
      e.gmNote,
      e.department,
    ].some((v) => v && v.toLowerCase().includes(q));
  };

  const forMeItems = useMemo(
    () => escalations.filter((e) => e.status === 'PENDING' && matchesSearchAndPriority(e)),
    [escalations, searchQuery, priorityFilter],
  );

  const fromMeItems = useMemo(
    () =>
      escalations.filter(
        (e) => (e.status === 'ESCALATED' || e.status === 'GM_RESOLVED') && matchesSearchAndPriority(e),
      ),
    [escalations, searchQuery, priorityFilter],
  );

  const logItems = useMemo(
    () =>
      escalations
        .filter((e) => e.status === 'RESOLVED' || e.status === 'ESCALATED' || e.status === 'GM_RESOLVED')
        .filter(matchesSearchAndPriority)
        .filter((e) => {
          if (logTagFilter === 'all') return true;
          const tag = e.status === 'RESOLVED' ? 'Resolved' : 'Escalated';
          return tag === logTagFilter;
        }),
    [escalations, searchQuery, priorityFilter, logTagFilter],
  );

  const forMeCount = escalations.filter((e) => e.status === 'PENDING').length;
  const fromMeCount = escalations.filter((e) => e.status === 'ESCALATED' || e.status === 'GM_RESOLVED').length;
  const logCount = escalations.filter(
    (e) => e.status === 'RESOLVED' || e.status === 'ESCALATED' || e.status === 'GM_RESOLVED',
  ).length;

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionTarget || actionBusy) return;
    setActionBusy(true);
    setActionError('');
    try {
      if (actionTarget.mode === 'resolve') {
        await resolveTaskEscalation(slug, actionTarget.item.id, actionNote.trim() || undefined);
        notify(`${actionTarget.item.taskRef} marked Resolved and moved to Escalation Log.`);
      } else {
        await escalateTaskToGm(slug, actionTarget.item.id, actionNote.trim() || undefined);
        notify(`${actionTarget.item.taskRef} escalated to General Manager.`);
        setActiveSubTab('from_me');
      }
      setActionTarget(null);
      setActionNote('');
      await refreshAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update escalation.';
      setActionError(msg);
      notify(msg);
    } finally {
      setActionBusy(false);
    }
  };

  const modalSurface = isLight
    ? 'bg-[#ffffff] text-[#0f172a] border-[#e2e8f0]'
    : 'bg-[#0f172a] text-[#f8fafc] border-white/15';
  const modalMuted = isLight ? 'text-[#64748b]' : 'text-[#94a3b8]';
  const modalBox = isLight
    ? 'bg-[#f8fafc] border-[#e2e8f0]'
    : 'bg-white/[0.04] border-white/10';

  const renderLogTag = (status: TaskEscalationDto['status']) => {
    if (status === 'RESOLVED') {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-500 border border-emerald-500/35">
          Resolved
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/20 text-rose-500 border border-rose-500/35">
        Escalated
      </span>
    );
  };

  const formatDate = (val?: string | null) => {
    if (!val) return '';
    try {
      return new Date(val).toLocaleString([], {
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return val;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 rounded-3xl border border-white/10 bg-ink-900/90 p-5 backdrop-blur-xl shadow-xl">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-rose-500/15 text-rose-400 border border-rose-500/25">
            <Flame className="h-4 w-4" />
          </span>
          <div>
            <h1 className="text-xl font-bold font-display text-white flex items-center gap-2 flex-wrap">
              <span>{department} Escalations</span>
              <span className="text-xs font-mono font-normal px-2.5 py-0.5 rounded-full bg-white/[0.06] text-mist-300 border border-white/10">
                Supervisor
              </span>
            </h1>
          </div>
        </div>
      </div>

      {/* Three Sub-Tabs: For Me, From Me, Escalation Log */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-1.5 rounded-3xl bg-ink-950/70 border border-white/10 backdrop-blur-md">
        <button
          type="button"
          onClick={() => setActiveSubTab('for_me')}
          className={`flex items-center justify-between p-3.5 rounded-2xl transition-all cursor-pointer ${
            activeSubTab === 'for_me'
              ? 'bg-ink-800 text-white border border-rose-500/40 shadow-lg shadow-rose-500/10'
              : 'text-mist-400 hover:text-white hover:bg-white/[0.02]'
          }`}
        >
          <div className="flex items-center gap-3 text-left">
            <span
              className={`grid h-10 w-10 place-items-center rounded-xl border ${
                activeSubTab === 'for_me'
                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                  : 'bg-white/[0.04] text-mist-400 border-white/10'
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-white">For Me</span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 font-bold border border-rose-500/30">
                  {forMeCount}
                </span>
              </div>
              <p className="text-xs text-mist-400">Blockers reported by fulfillers</p>
            </div>
          </div>
          <ChevronRight className={`h-4 w-4 ${activeSubTab === 'for_me' ? 'text-rose-400' : 'text-mist-600'}`} />
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('from_me')}
          className={`flex items-center justify-between p-3.5 rounded-2xl transition-all cursor-pointer ${
            activeSubTab === 'from_me'
              ? 'bg-ink-800 text-white border border-amber-400/40 shadow-lg shadow-amber-400/10'
              : 'text-mist-400 hover:text-white hover:bg-white/[0.02]'
          }`}
        >
          <div className="flex items-center gap-3 text-left">
            <span
              className={`grid h-10 w-10 place-items-center rounded-xl border ${
                activeSubTab === 'from_me'
                  ? 'bg-amber-400/20 text-amber-300 border-amber-400/30'
                  : 'bg-white/[0.04] text-mist-400 border-white/10'
              }`}
            >
              <Send className="h-5 w-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-white">From Me</span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 font-bold border border-amber-400/30">
                  {fromMeCount}
                </span>
              </div>
              <p className="text-xs text-mist-400">Escalated to General Manager</p>
            </div>
          </div>
          <ChevronRight className={`h-4 w-4 ${activeSubTab === 'from_me' ? 'text-amber-400' : 'text-mist-600'}`} />
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('log')}
          className={`flex items-center justify-between p-3.5 rounded-2xl transition-all cursor-pointer ${
            activeSubTab === 'log'
              ? 'bg-ink-800 text-white border border-purple-400/40 shadow-lg shadow-purple-400/10'
              : 'text-mist-400 hover:text-white hover:bg-white/[0.02]'
          }`}
        >
          <div className="flex items-center gap-3 text-left">
            <span
              className={`grid h-10 w-10 place-items-center rounded-xl border ${
                activeSubTab === 'log'
                  ? 'bg-purple-400/20 text-purple-300 border-purple-400/30'
                  : 'bg-white/[0.04] text-mist-400 border-white/10'
              }`}
            >
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-white">Escalation Log</span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-purple-400/20 text-purple-300 font-bold border border-purple-400/30">
                  {logCount}
                </span>
              </div>
              <p className="text-xs text-mist-400">Resolved &amp; Escalated history</p>
            </div>
          </div>
          <ChevronRight className={`h-4 w-4 ${activeSubTab === 'log' ? 'text-purple-400' : 'text-mist-600'}`} />
        </button>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 p-3 rounded-2xl bg-ink-900/60 border border-white/10 backdrop-blur-xl">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-mist-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by task ref, room, title, fulfiller, or reason..."
            className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-white/10 bg-white/[0.03] text-xs text-white placeholder-mist-500 focus:border-rose-400 focus:outline-none transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-mist-400 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <div className="flex items-center gap-1.5 bg-ink-950/80 px-2.5 py-1.5 rounded-2xl border border-white/10">
            <Filter className="h-3.5 w-3.5 text-rose-400" />
            <div className="relative">
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as 'all' | 'critical' | 'urgent' | 'normal')}
                className="appearance-none rounded-xl border border-white/10 bg-ink-900 pl-3 pr-7 py-1 text-xs font-bold text-white focus:outline-none cursor-pointer"
              >
                <option value="all">All Priorities</option>
                <option value="critical">Critical</option>
                <option value="urgent">Urgent</option>
                <option value="normal">Normal</option>
              </select>
              <ChevronDown className="h-3.5 w-3.5 text-mist-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {activeSubTab === 'log' && (
            <div className="flex items-center gap-1.5 bg-ink-950/80 px-2.5 py-1.5 rounded-2xl border border-white/10">
              <div className="relative">
                <select
                  value={logTagFilter}
                  onChange={(e) => setLogTagFilter(e.target.value as 'all' | 'Resolved' | 'Escalated')}
                  className="appearance-none rounded-xl border border-white/10 bg-ink-900 pl-3 pr-7 py-1 text-xs font-bold text-white focus:outline-none cursor-pointer"
                >
                  <option value="all">All Tags</option>
                  <option value="Resolved">Resolved</option>
                  <option value="Escalated">Escalated</option>
                </select>
                <ChevronDown className="h-3.5 w-3.5 text-mist-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* TAB 1: FOR ME */}
      {activeSubTab === 'for_me' && (
        forMeItems.length === 0 ? (
          <div className="p-12 rounded-3xl border border-white/10 bg-ink-900/60 text-center space-y-2">
            <CheckCircle2 className="h-10 w-10 text-emerald-400 mx-auto" />
            <h3 className="font-bold text-base text-white">No Active Fulfiller Escalations</h3>
            <p className="text-xs text-mist-400">All fulfiller blockers in {department} are cleared.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5">
            {forMeItems.map((esc) => (
              <div
                key={esc.id}
                onClick={() => setDetailItem(esc)}
                className="rounded-2xl border border-white/10 bg-ink-900/85 p-4 md:p-5 backdrop-blur-xl hover:border-rose-500/40 transition shadow-md space-y-3 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    {esc.roomNumber && (
                      <span className="text-xs font-bold text-white px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/10 flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-mist-400" />
                        Room {esc.roomNumber}
                      </span>
                    )}
                    <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                      {esc.priority || 'normal'}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-mist-400 flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {formatDate(esc.createdAt)}
                  </span>
                </div>

                <div className="space-y-1">
                  <h3 className="font-bold text-sm md:text-base text-white">{esc.title}</h3>
                  <div className="flex items-center gap-3 text-xs text-mist-300 flex-wrap">
                    <span className="flex items-center gap-1">
                      <User className="h-3 w-3 text-mist-400" />
                      Fulfiller: <strong className="text-white">{esc.fulfillerName || 'Staff'}</strong>
                    </span>
                    <span className="text-mist-500">·</span>
                    <span className="text-rose-300 font-medium">
                      <strong>Blocker:</strong> {esc.blockerReason}
                    </span>
                  </div>
                </div>

                <div
                  className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActionTarget({ item: esc, mode: 'resolve' });
                      setActionNote('');
                      setActionError('');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-[#ffffff] text-xs font-bold transition cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Resolve</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActionTarget({ item: esc, mode: 'escalate' });
                      setActionNote('');
                      setActionError('');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-[#ffffff] text-xs font-bold transition cursor-pointer"
                  >
                    <Flame className="h-3.5 w-3.5" />
                    <span>Escalate</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* TAB 2: FROM ME (Escalated to General Manager) */}
      {activeSubTab === 'from_me' && (
        fromMeItems.length === 0 ? (
          <div className="p-12 rounded-3xl border border-white/10 bg-ink-900/60 text-center space-y-2">
            <Send className="h-10 w-10 text-amber-400 mx-auto" />
            <h3 className="font-bold text-base text-white">No Escalations Sent to GM</h3>
            <p className="text-xs text-mist-400">Escalated issues from For Me appear here with General Manager updates.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {fromMeItems.map((esc) => (
              <div
                key={esc.id}
                onClick={() => setDetailItem(esc)}
                className="rounded-2xl border border-white/10 bg-ink-900/85 p-5 space-y-3 hover:border-amber-400/40 transition shadow-md cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    {esc.roomNumber && (
                      <span className="text-xs font-bold text-white px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/10">
                        Room {esc.roomNumber}
                      </span>
                    )}
                    <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                      {esc.priority || 'normal'}
                    </span>
                    <span className="text-xs text-mist-300">{esc.department}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/20 text-rose-400 border border-rose-500/30">
                      Escalated
                    </span>
                    {esc.status === 'GM_RESOLVED' && (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                        GM Resolved
                      </span>
                    )}
                  </div>
                </div>

                <h3 className="font-bold text-base text-white">{esc.title}</h3>
                <p className="text-xs text-mist-300">
                  <strong>Fulfiller:</strong> {esc.fulfillerName || 'Staff'} · <strong>Blocker:</strong> {esc.blockerReason}
                </p>
                {esc.supervisorNote && (
                  <p className="text-xs text-amber-200/90">
                    <strong>Supervisor Note:</strong> {esc.supervisorNote}
                  </p>
                )}
                {esc.gmNote && (
                  <p className="text-xs text-emerald-300">
                    <strong>GM Note:</strong> {esc.gmNote}
                  </p>
                )}
                <p className="text-[11px] text-mist-400 font-mono">
                  Escalated by {esc.escalatedBy || 'Supervisor'} · {formatDate(esc.escalatedAt || esc.updatedAt)}
                </p>
              </div>
            ))}
          </div>
        )
      )}

      {/* TAB 3: ESCALATION LOG (2 tags: Resolved & Escalated) */}
      {activeSubTab === 'log' && (
        logItems.length === 0 ? (
          <div className="p-12 rounded-3xl border border-white/10 bg-ink-900/60 text-center space-y-2">
            <ShieldAlert className="h-10 w-10 text-purple-400 mx-auto" />
            <h3 className="font-bold text-base text-white">No Escalation Log Entries</h3>
            <p className="text-xs text-mist-400">Resolved and escalated blockers appear here.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5">
            {logItems.map((esc) => (
              <div
                key={esc.id}
                onClick={() => setDetailItem(esc)}
                className="rounded-2xl border border-white/10 bg-ink-900/85 p-4 md:p-5 space-y-2 hover:border-purple-400/40 transition cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    {esc.roomNumber && (
                      <span className="text-xs font-bold text-white px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/10">
                        Room {esc.roomNumber}
                      </span>
                    )}
                    <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                      {esc.priority || 'normal'}
                    </span>
                    {renderLogTag(esc.status)}
                  </div>
                  <span className="text-[11px] font-mono text-mist-400">
                    {formatDate(esc.resolvedAt || esc.escalatedAt || esc.updatedAt)}
                  </span>
                </div>

                <h3 className="font-bold text-sm text-white">{esc.title}</h3>
                <p className="text-xs text-mist-300">
                  <strong>Fulfiller:</strong> {esc.fulfillerName || 'Staff'} · <strong>Reason:</strong> {esc.blockerReason}
                </p>
                {esc.supervisorNote && (
                  <p className="text-xs text-mist-400">
                    <strong>Note:</strong> {esc.supervisorNote}
                  </p>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {/* Action Confirmation Modal (Resolve / Escalate) */}
      {actionTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(4px)' }}
          onClick={() => !actionBusy && setActionTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmAction}
            onClick={(e) => e.stopPropagation()}
            className={cn('w-full max-w-md rounded-[28px] border shadow-2xl p-5 space-y-4', modalSurface)}
          >
            <div className={cn('flex items-center justify-between pb-3 border-b', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
              <h3 className="text-base font-black">
                {actionTarget.mode === 'resolve' ? 'Resolve Blocker' : 'Escalate to General Manager'}
              </h3>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setActionTarget(null)}
                className={cn('h-8 w-8 rounded-full border flex items-center justify-center cursor-pointer', isLight ? 'border-[#e2e8f0] text-[#64748b]' : 'border-white/10 text-[#94a3b8]')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className={cn('p-3 rounded-2xl border text-xs space-y-1', modalBox)}>
              <p className="font-bold text-sm">{actionTarget.item.title}</p>
              <p className={modalMuted}>
                {actionTarget.item.roomNumber ? `Room ${actionTarget.item.roomNumber}` : actionTarget.item.department}
              </p>
              <p className="text-rose-500 font-medium pt-1">Blocker: {actionTarget.item.blockerReason}</p>
            </div>

            <div className="space-y-1">
              <label className={cn('text-[11px] font-bold uppercase block', modalMuted)}>
                {actionTarget.mode === 'resolve' ? 'Resolution Note' : 'Note for General Manager'}
              </label>
              <textarea
                rows={3}
                value={actionNote}
                onChange={(e) => setActionNote(e.target.value)}
                placeholder={
                  actionTarget.mode === 'resolve'
                    ? 'How was the blocker resolved?'
                    : 'Why does this need General Manager attention?'
                }
                className={cn(
                  'w-full rounded-xl border p-2.5 text-xs focus:outline-none resize-none',
                  isLight
                    ? 'bg-[#f8fafc] border-[#e2e8f0] text-[#0f172a]'
                    : 'bg-white/[0.04] border-white/10 text-[#f8fafc]',
                )}
              />
            </div>

            {actionError && (
              <p role="alert" className="text-xs font-semibold text-rose-500">
                {actionError}
              </p>
            )}

            <div className={cn('flex items-center justify-end gap-2 pt-3 border-t', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setActionTarget(null)}
                className={cn('px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer', isLight ? 'border-[#e2e8f0] text-[#475569]' : 'border-white/10 text-[#cbd5e1]')}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusy}
                className={cn(
                  'px-4 py-2 rounded-xl text-[#ffffff] text-xs font-bold cursor-pointer disabled:opacity-50',
                  actionTarget.mode === 'resolve'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700',
                )}
              >
                {actionTarget.mode === 'resolve' ? 'Confirm Resolve' : 'Send to General Manager'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Detail Modal */}
      {detailItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(4px)' }}
          onClick={() => setDetailItem(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn('w-full max-w-lg rounded-[28px] border shadow-2xl p-5 space-y-4', modalSurface)}
          >
            <div className={cn('flex items-start justify-between gap-2 pb-3 border-b', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  {detailItem.roomNumber && (
                    <span className="text-xs font-bold">Room {detailItem.roomNumber}</span>
                  )}
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-rose-500/15 text-rose-500 border border-rose-500/30">
                    {detailItem.priority || 'normal'}
                  </span>
                  {detailItem.status !== 'PENDING' && renderLogTag(detailItem.status)}
                </div>
                <h3 className="text-base font-black mt-1">{detailItem.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className={cn('h-8 w-8 rounded-full border flex items-center justify-center cursor-pointer', isLight ? 'border-[#e2e8f0] text-[#64748b]' : 'border-white/10 text-[#94a3b8]')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className={cn('p-3 rounded-2xl border', modalBox)}>
                  <span className={cn('text-[10px] uppercase font-bold block', modalMuted)}>Room</span>
                  <strong>{detailItem.roomNumber ? `Room ${detailItem.roomNumber}` : 'Property'}</strong>
                </div>
                <div className={cn('p-3 rounded-2xl border', modalBox)}>
                  <span className={cn('text-[10px] uppercase font-bold block', modalMuted)}>Fulfiller</span>
                  <strong>{detailItem.fulfillerName || 'Staff'}</strong>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 space-y-1">
                <span className="text-[10px] font-bold uppercase text-rose-500 block">Blocker Reason</span>
                <p className="text-sm font-medium">{detailItem.blockerReason}</p>
              </div>

              {detailItem.supervisorNote && (
                <div className={cn('p-3 rounded-2xl border space-y-1', modalBox)}>
                  <span className={cn('text-[10px] font-bold uppercase block', modalMuted)}>Supervisor Note</span>
                  <p>{detailItem.supervisorNote}</p>
                </div>
              )}

              {detailItem.gmNote && (
                <div className="p-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 space-y-1">
                  <span className="text-[10px] font-bold uppercase text-emerald-500 block">General Manager Note</span>
                  <p>{detailItem.gmNote}</p>
                </div>
              )}

              {detailItem.photoUrl && (
                <div className={cn('rounded-2xl overflow-hidden border', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
                  <div className={cn('px-3 py-1.5 text-[10px] font-bold uppercase flex items-center gap-1', modalMuted)}>
                    <Camera className="h-3 w-3" /> Photo Evidence
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={detailItem.photoUrl} alt="Evidence" className="w-full max-h-56 object-cover" />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
