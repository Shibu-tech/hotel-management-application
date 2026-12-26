'use client';

import { useGmPopup } from '@/components/executive/GmNavigation';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Mail,
  MessageSquare,
  Paperclip,
  Phone,
  Search,
  Send,
  ShieldAlert,
  User,
  X,
} from 'lucide-react';
import {
  actOnFrontDeskRequest,
  fetchHotelFrontDeskRequests,
  isFrontDeskRequestDone,
  matchesRealtimeEvent,
  subscribeHotelFrontDeskStream,
  type FrontDeskRequestDto,
} from '@/lib/frontDeskRequestsApi';
import {
  fetchTaskEscalations,
  gmResolveTaskEscalation,
  type TaskEscalationDto,
} from '@/lib/taskEscalationsApi';
import { useDemo } from '@/lib/store';
import { useAuth } from '@/lib/authContext';
import { cn } from '@/lib/utils';

interface ExecutiveIncidentsTabProps {
  initialView?: 'complaints' | 'escalations';
  selectedTaskIdFromParent?: string | null;
}

export function ExecutiveIncidentsTab(_props: ExecutiveIncidentsTabProps = {}) {
  const { state, currentHotelSlug, notify } = useDemo();
  const { user } = useAuth();
  const isLight = state.theme === 'light';
  const slug = user?.hotelSlug || currentHotelSlug || 'grand-adp';

  const [requests, setRequests] = useState<FrontDeskRequestDto[]>([]);
  const [taskEscalations, setTaskEscalations] = useState<TaskEscalationDto[]>([]);
  const [selectedTaskEsc, setSelectedTaskEsc] = useState<TaskEscalationDto | null>(null);
  const [gmEscNote, setGmEscNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'open' | 'resolved'>('open');
  const [query, setQuery] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [selected, setSelected] = useGmPopup<FrontDeskRequestDto | null>('incident', null, busyAction);
  const [resolutionNote, setResolutionNote] = useState('');
  const [replyText, setReplyText] = useState('');

  const syncEscalations = useCallback(
    async (showLoader = false) => {
      if (showLoader) setLoading(true);
      try {
        const [list, taskEscs] = await Promise.all([
          fetchHotelFrontDeskRequests(slug),
          fetchTaskEscalations(slug, { gmOnly: true }),
        ]);
        setRequests(list);
        setTaskEscalations(taskEscs);
        setSelected((prev) =>
          prev ? list.find((r) => r.id === prev.id) ?? prev : null,
        );
        setSelectedTaskEsc((prev) =>
          prev ? taskEscs.find((e) => e.id === prev.id) ?? prev : null,
        );
      } catch {
        // Ignore transient fetch errors
      } finally {
        if (showLoader) setLoading(false);
      }
    },
    [slug],
  );

  useEffect(() => {
    void syncEscalations(true);
    const onSync = () => {
      if (document.visibilityState === 'visible') void syncEscalations(false);
    };
    const unsubscribeStream = subscribeHotelFrontDeskStream(slug, (event) => {
      if (matchesRealtimeEvent(event, ['REQUEST_', 'GUEST_MESSAGE', 'TASK_ESCALATION_'])) onSync();
    });
    document.addEventListener('visibilitychange', onSync);
    window.addEventListener('online', onSync);
    return () => {
      unsubscribeStream();
      document.removeEventListener('visibilitychange', onSync);
      window.removeEventListener('online', onSync);
    };
  }, [syncEscalations, slug]);

  const escalatedItems = useMemo(
    () =>
      requests.filter(
        (r) =>
          r.status === 'Escalated' ||
          Boolean(r.escalationReason && r.escalationReason.trim().length > 0),
      ),
    [requests],
  );

  const openItems = useMemo(
    () => escalatedItems.filter((r) => !isFrontDeskRequestDone(r.status)),
    [escalatedItems],
  );

  const resolvedItems = useMemo(
    () => escalatedItems.filter((r) => isFrontDeskRequestDone(r.status)),
    [escalatedItems],
  );

  const openTaskEscalations = useMemo(
    () => taskEscalations.filter((e) => e.status === 'ESCALATED'),
    [taskEscalations],
  );

  const resolvedTaskEscalations = useMemo(
    () => taskEscalations.filter((e) => e.status === 'GM_RESOLVED'),
    [taskEscalations],
  );

  const visibleTaskEscalations = useMemo(() => {
    const base = filter === 'open' ? openTaskEscalations : resolvedTaskEscalations;
    const term = query.trim().toLowerCase();
    if (!term) return base;
    return base.filter((e) =>
      `${e.taskRef} ${e.title} ${e.department} ${e.roomNumber ?? ''} ${e.fulfillerName ?? ''} ${e.blockerReason} ${e.supervisorNote ?? ''}`
        .toLowerCase()
        .includes(term),
    );
  }, [filter, openTaskEscalations, resolvedTaskEscalations, query]);

  const handleGmResolveTaskEscalation = async () => {
    if (!selectedTaskEsc || busyAction) return;
    setBusyAction(true);
    try {
      const updated = await gmResolveTaskEscalation(
        slug,
        selectedTaskEsc.id,
        gmEscNote.trim() || 'Resolved by General Manager',
      );
      setTaskEscalations((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
      setSelectedTaskEsc(null);
      setGmEscNote('');
      notify('Escalated task resolved and closed.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to resolve escalation.');
    } finally {
      setBusyAction(false);
    }
  };

  const visibleItems = useMemo(() => {
    const base = filter === 'open' ? openItems : resolvedItems;
    const term = query.trim().toLowerCase();
    if (!term) return base;
    return base.filter((r) =>
      `${r.category} ${r.guestName} ${r.roomNumber ?? ''} ${r.description} ${r.escalationReason ?? ''}`
        .toLowerCase()
        .includes(term),
    );
  }, [filter, openItems, resolvedItems, query]);

  async function handleAction(
    item: FrontDeskRequestDto,
    payload: Parameters<typeof actOnFrontDeskRequest>[2],
    successMsg: string,
    closeAfter = false,
  ) {
    if (busyAction) return;
    setBusyAction(true);
    try {
      const updated = await actOnFrontDeskRequest(slug, item.id, payload);
      setRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      if (closeAfter) {
        setSelected(null);
        setResolutionNote('');
      } else {
        setSelected(updated);
      }
      notify(successMsg);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyAction(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Minimal Header & Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          className={cn(
            'inline-flex rounded-xl border p-0.5 w-fit text-xs transition-colors',
            isLight
              ? 'border-slate-200 bg-[#ffffff] shadow-xs'
              : 'border-white/10 bg-white/[0.04]',
          )}
        >
          <button
            type="button"
            onClick={() => setFilter('open')}
            className={cn(
              'px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer',
              filter === 'open'
                ? isLight
                  ? 'bg-amber-500 text-[#ffffff] shadow-sm'
                  : 'bg-amber-400 text-slate-950 shadow-sm'
                : isLight
                  ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  : 'text-mist-300 hover:bg-white/[0.06] hover:text-[#ffffff]',
            )}
          >
            Open ({openItems.length + openTaskEscalations.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('resolved')}
            className={cn(
              'px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer',
              filter === 'resolved'
                ? isLight
                  ? 'bg-amber-500 text-[#ffffff] shadow-sm'
                  : 'bg-amber-400 text-slate-950 shadow-sm'
                : isLight
                  ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  : 'text-mist-300 hover:bg-white/[0.06] hover:text-[#ffffff]',
            )}
          >
            Resolved ({resolvedItems.length + resolvedTaskEscalations.length})
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className={cn(
              'pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2',
              isLight ? 'text-slate-400' : 'text-mist-400',
            )}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search room, guest, issue..."
            className={cn(
              'w-full pl-9 pr-3 py-2 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-amber-400/40',
              isLight
                ? 'border-slate-200 bg-[#ffffff] text-slate-900 placeholder:text-slate-400'
                : 'border-white/10 bg-ink-900/70 text-[#ffffff] placeholder:text-mist-400',
            )}
          />
        </div>
      </div>

      {/* Escalations List */}
      {loading ? (
        <div
          className={cn(
            'rounded-2xl border border-dashed py-12 text-center text-xs',
            isLight ? 'border-slate-200 text-slate-500' : 'border-white/10 text-mist-400',
          )}
        >
          Loading escalated cases...
        </div>
      ) : visibleItems.length === 0 && visibleTaskEscalations.length === 0 ? (
        <div
          className={cn(
            'rounded-2xl border border-dashed py-12 text-center text-xs',
            isLight ? 'border-slate-200 text-slate-500' : 'border-white/10 text-mist-400',
          )}
        >
          {filter === 'open'
            ? 'No open escalations.'
            : 'No resolved escalations yet.'}
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleTaskEscalations.map((esc) => {
            const done = esc.status === 'GM_RESOLVED';
            return (
              <button
                key={`task-esc-${esc.id}`}
                type="button"
                onClick={() => {
                  setSelectedTaskEsc(esc);
                  setGmEscNote(esc.gmNote || '');
                }}
                className={cn(
                  'w-full text-left rounded-2xl border p-4 transition shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer',
                  isLight
                    ? 'border-slate-200 bg-[#ffffff] hover:border-amber-400/70'
                    : 'border-white/10 bg-ink-900/60 hover:border-amber-400/50',
                )}
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={cn(
                        'px-2.5 py-0.5 rounded-lg text-xs font-mono font-bold border',
                        isLight
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/25',
                      )}
                    >
                      {esc.taskRef}
                    </span>
                    {esc.roomNumber && (
                      <span
                        className={cn(
                          'px-2.5 py-0.5 rounded-lg text-xs font-black border',
                          isLight
                            ? 'bg-cyan-50 text-cyan-800 border-cyan-200'
                            : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/25',
                        )}
                      >
                        Room {esc.roomNumber}
                      </span>
                    )}
                    <span className={cn('text-sm font-bold truncate', isLight ? 'text-slate-900' : 'text-[#ffffff]')}>
                      {esc.title}
                    </span>
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] font-bold border',
                        done
                          ? isLight
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25'
                          : isLight
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-rose-500/15 text-rose-300 border-rose-500/25',
                      )}
                    >
                      {done ? 'Resolved' : 'Escalated'}
                    </span>
                  </div>
                  <p className={cn('text-xs line-clamp-2', isLight ? 'text-slate-600' : 'text-mist-200')}>
                    {esc.blockerReason}
                  </p>
                  <div className={cn('flex items-center gap-3 text-[11px] flex-wrap', isLight ? 'text-slate-500' : 'text-mist-400')}>
                    <span>{esc.department}</span>
                    <span>·</span>
                    <span>Fulfiller: {esc.fulfillerName || 'Staff'}</span>
                    {esc.escalatedBy && (
                      <>
                        <span>·</span>
                        <span>Escalated by: {esc.escalatedBy}</span>
                      </>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
          {visibleItems.map((item) => {
            const done = isFrontDeskRequestDone(item.status);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelected(item);
                  setResolutionNote(item.resolutionNotes || '');
                  setReplyText('');
                }}
                className={cn(
                  'w-full text-left rounded-2xl border p-4 transition shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer',
                  isLight
                    ? 'border-slate-200 bg-[#ffffff] hover:border-amber-400/70'
                    : 'border-white/10 bg-ink-900/60 hover:border-amber-400/50',
                )}
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    {item.roomNumber ? (
                      <span
                        className={cn(
                          'px-2.5 py-0.5 rounded-lg text-xs font-black border',
                          isLight
                            ? 'bg-cyan-50 text-cyan-800 border-cyan-200'
                            : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/25',
                        )}
                      >
                        Room {item.roomNumber}
                      </span>
                    ) : (
                      <span
                        className={cn(
                          'px-2.5 py-0.5 rounded-lg text-xs font-bold',
                          isLight ? 'bg-slate-100 text-slate-700' : 'bg-white/10 text-mist-200',
                        )}
                      >
                        Walk-in
                      </span>
                    )}
                    <span
                      className={cn(
                        'text-sm font-bold truncate',
                        isLight ? 'text-slate-900' : 'text-[#ffffff]',
                      )}
                    >
                      {item.category}
                    </span>
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] font-bold border',
                        done
                          ? isLight
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25'
                          : isLight
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-rose-500/15 text-rose-300 border-rose-500/25',
                      )}
                    >
                      {item.status}
                    </span>
                  </div>

                  <p className={cn('text-xs line-clamp-2', isLight ? 'text-slate-600' : 'text-mist-200')}>
                    {item.description}
                  </p>

                  {item.escalationReason && (
                    <p className={cn('text-[11px] line-clamp-1', isLight ? 'text-rose-600' : 'text-rose-300')}>
                      Note: {item.escalationReason}
                    </p>
                  )}

                  <div
                    className={cn(
                      'flex items-center gap-3 text-[11px] flex-wrap',
                      isLight ? 'text-slate-500' : 'text-mist-400',
                    )}
                  >
                    <span
                      className={cn(
                        'flex items-center gap-1 font-medium',
                        isLight ? 'text-slate-800' : 'text-mist-200',
                      )}
                    >
                      <User className="h-3 w-3" /> {item.guestName}
                    </span>
                    {item.preferredDateTime && (
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3 w-3" /> {item.preferredDateTime}
                      </span>
                    )}
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {new Date(item.createdAt).toLocaleString([], {
                        month: 'short',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Supervisor Task Escalation Detail Modal */}
      {selectedTaskEsc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/65 backdrop-blur-sm"
          onClick={() => !busyAction && setSelectedTaskEsc(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className={cn(
              'w-full max-w-xl max-h-[90vh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden',
              isLight
                ? 'border-slate-200 bg-[#ffffff] text-slate-900'
                : 'border-white/15 bg-ink-900 text-[#ffffff]',
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={cn('flex items-center justify-between gap-3 px-5 py-4 border-b', isLight ? 'border-slate-200' : 'border-white/10')}>
              <div className="min-w-0">
                <h3 className={cn('text-sm font-bold truncate', isLight ? 'text-slate-900' : 'text-[#ffffff]')}>
                  {selectedTaskEsc.taskRef} · {selectedTaskEsc.title}
                </h3>
                <p className={cn('text-[11px]', isLight ? 'text-slate-500' : 'text-mist-400')}>
                  {selectedTaskEsc.department}{selectedTaskEsc.roomNumber ? ` · Room ${selectedTaskEsc.roomNumber}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !busyAction && setSelectedTaskEsc(null)}
                className={cn('p-2 rounded-xl cursor-pointer', isLight ? 'text-slate-400 hover:bg-slate-100' : 'text-slate-400 hover:bg-white/10')}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              <div className={cn('grid grid-cols-2 gap-3 p-3.5 rounded-2xl border', isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-white/[0.02]')}>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Fulfiller</span>
                  <strong>{selectedTaskEsc.fulfillerName || 'Staff'}</strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Escalated By</span>
                  <strong>{selectedTaskEsc.escalatedBy || 'Supervisor'}</strong>
                </div>
              </div>

              <div className={cn('p-3.5 rounded-2xl border space-y-1', isLight ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-rose-500/25 bg-rose-500/10 text-rose-200')}>
                <span className="text-[10px] font-bold uppercase block">Blocker Reason</span>
                <p className="text-sm font-medium">{selectedTaskEsc.blockerReason}</p>
              </div>

              {selectedTaskEsc.supervisorNote && (
                <div className={cn('p-3.5 rounded-2xl border space-y-1', isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-white/[0.03]')}>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Supervisor Note</span>
                  <p>{selectedTaskEsc.supervisorNote}</p>
                </div>
              )}

              {selectedTaskEsc.photoUrl && (
                <div className="rounded-2xl overflow-hidden border border-white/10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={selectedTaskEsc.photoUrl} alt="Evidence" className="w-full max-h-56 object-cover" />
                </div>
              )}

              {selectedTaskEsc.status === 'GM_RESOLVED' ? (
                <div className={cn('p-3.5 rounded-2xl border space-y-1', isLight ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200')}>
                  <span className="text-[10px] font-bold uppercase block">GM Resolution</span>
                  <p>{selectedTaskEsc.gmNote || 'Resolved'}</p>
                </div>
              ) : (
                <div className={cn('p-3.5 rounded-2xl border space-y-2.5', isLight ? 'border-emerald-200 bg-emerald-50/70' : 'border-emerald-500/25 bg-emerald-500/5')}>
                  <span className={cn('text-xs font-bold block', isLight ? 'text-emerald-700' : 'text-emerald-300')}>GM Resolution</span>
                  <textarea
                    rows={2}
                    value={gmEscNote}
                    onChange={(e) => setGmEscNote(e.target.value)}
                    placeholder="Add resolution note..."
                    className={cn(
                      'w-full p-2.5 rounded-xl border text-xs',
                      isLight
                        ? 'border-slate-200 bg-[#ffffff] text-slate-900 placeholder:text-slate-400'
                        : 'border-white/10 bg-ink-950/60 text-[#ffffff] placeholder:text-mist-400',
                    )}
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleGmResolveTaskEscalation()}
                      className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-40 text-[#ffffff] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Resolve &amp; Close
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/65 backdrop-blur-sm"
          onClick={() => !busyAction && setSelected(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className={cn(
              'w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden',
              isLight
                ? 'border-slate-200 bg-[#ffffff] text-slate-900'
                : 'border-white/15 bg-ink-900 text-[#ffffff]',
            )}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className={cn(
                'flex items-center justify-between gap-3 px-5 py-4 border-b shrink-0',
                isLight ? 'border-slate-200' : 'border-white/10',
              )}
            >
              <div className="min-w-0 flex items-center gap-2.5">
                <div
                  className={cn(
                    'h-9 w-9 rounded-xl grid place-items-center shrink-0',
                    isLight ? 'bg-rose-50 text-rose-600' : 'bg-rose-500/15 text-rose-300',
                  )}
                >
                  <ShieldAlert className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h3 className={cn('text-sm font-bold truncate', isLight ? 'text-slate-900' : 'text-[#ffffff]')}>
                    {selected.roomNumber ? `Room ${selected.roomNumber} · ` : ''}
                    {selected.category}
                  </h3>
                  <p className={cn('text-[11px]', isLight ? 'text-slate-500' : 'text-mist-400')}>
                    {selected.guestName} · {new Date(selected.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !busyAction && setSelected(null)}
                className={cn(
                  'p-2 rounded-xl cursor-pointer transition',
                  isLight
                    ? 'text-slate-400 hover:text-slate-900 hover:bg-slate-100'
                    : 'text-slate-400 hover:text-[#ffffff] hover:bg-white/10',
                )}
                aria-label="Close escalation details"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {/* Guest & Contact Info */}
              <div
                className={cn(
                  'grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-2xl border',
                  isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-white/[0.02]',
                )}
              >
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Guest</span>
                  <strong className={isLight ? 'text-slate-900' : 'text-[#ffffff]'}>{selected.guestName}</strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Phone</span>
                  <span className={cn('flex items-center gap-1', isLight ? 'text-slate-700' : 'text-mist-200')}>
                    <Phone className="h-3 w-3 text-slate-400" />
                    {selected.guestPhone || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Email</span>
                  <span className={cn('flex items-center gap-1 break-all', isLight ? 'text-slate-700' : 'text-mist-200')}>
                    <Mail className="h-3 w-3 text-slate-400 shrink-0" />
                    {selected.guestEmail || '—'}
                  </span>
                </div>
              </div>

              {/* Request Details & Escalation Note */}
              <div
                className={cn(
                  'p-4 rounded-2xl border space-y-3',
                  isLight ? 'border-slate-200 bg-slate-50/70' : 'border-white/10 bg-white/[0.02]',
                )}
              >
                <div
                  className={cn(
                    'grid grid-cols-1 sm:grid-cols-2 gap-3 pb-2 border-b',
                    isLight ? 'border-slate-200' : 'border-white/10',
                  )}
                >
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      Category
                    </span>
                    <span className={cn('font-semibold', isLight ? 'text-slate-900' : 'text-[#ffffff]')}>
                      {selected.category}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      Preferred Time
                    </span>
                    <span className={cn('font-semibold', isLight ? 'text-amber-600' : 'text-amber-300')}>
                      {selected.preferredDateTime || 'Immediately'}
                    </span>
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
                    Request Description
                  </span>
                  <p
                    className={cn(
                      'text-sm whitespace-pre-wrap break-words leading-relaxed',
                      isLight ? 'text-slate-900' : 'text-[#ffffff]',
                    )}
                  >
                    {selected.description}
                  </p>
                </div>

                {selected.escalationReason && (
                  <div
                    className={cn(
                      'p-3 rounded-xl border',
                      isLight
                        ? 'border-rose-200 bg-rose-50 text-rose-700'
                        : 'border-rose-500/25 bg-rose-500/10 text-rose-200',
                    )}
                  >
                    <strong className="block text-[11px] mb-0.5">Escalation Note from Front Desk:</strong>
                    {selected.escalationReason}
                  </div>
                )}

                {selected.resolutionNotes && (
                  <div
                    className={cn(
                      'p-3 rounded-xl border',
                      isLight
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200',
                    )}
                  >
                    <strong className="block text-[11px] mb-0.5">Resolution Notes:</strong>
                    {selected.resolutionNotes}
                  </div>
                )}
              </div>

              {/* Attachments */}
              {selected.attachments && selected.attachments.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                    <Paperclip className="h-3.5 w-3.5" /> Attachments ({selected.attachments.length})
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {selected.attachments.map((att, idx) => {
                      const isImg = (att.type || '').startsWith('image/') && Boolean(att.url);
                      return (
                        <a
                          key={att.id || idx}
                          href={att.url || '#'}
                          download={att.name}
                          className={cn(
                            'rounded-xl border p-2 space-y-1.5 hover:border-amber-400/50 transition block',
                            isLight ? 'border-slate-200 bg-[#ffffff]' : 'border-white/10',
                          )}
                        >
                          {isImg ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={att.url}
                              alt={att.name}
                              className="h-24 w-full rounded-lg object-cover"
                            />
                          ) : (
                            <div
                              className={cn(
                                'h-24 w-full rounded-lg text-sky-500 grid place-items-center',
                                isLight ? 'bg-slate-100' : 'bg-white/5',
                              )}
                            >
                              <FileText className="h-6 w-6" />
                            </div>
                          )}
                          <div
                            className={cn(
                              'flex items-center justify-between gap-1 text-[10px]',
                              isLight ? 'text-slate-900' : 'text-[#ffffff]',
                            )}
                          >
                            <span className="truncate">{att.name}</span>
                            <Download className="h-3 w-3 shrink-0 text-slate-400" />
                          </div>
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Messages */}
              <div
                className={cn(
                  'p-3.5 rounded-2xl border space-y-2.5',
                  isLight ? 'border-slate-200 bg-slate-50/70' : 'border-white/10 bg-white/[0.02]',
                )}
              >
                <span
                  className={cn(
                    'text-[10px] font-bold uppercase flex items-center gap-1.5',
                    isLight ? 'text-cyan-700' : 'text-cyan-300',
                  )}
                >
                  <MessageSquare className="h-3.5 w-3.5" /> Messages ({(selected.replies ?? []).length})
                </span>
                {(selected.replies ?? []).length === 0 ? (
                  <p className={cn('text-[11px]', isLight ? 'text-slate-500' : 'text-mist-400')}>No messages recorded.</p>
                ) : (
                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                    {(selected.replies ?? []).map((rep) => (
                      <div
                        key={rep.id}
                        className={cn(
                          'p-2.5 rounded-xl border text-xs',
                          rep.sender === 'front_desk'
                            ? isLight
                              ? 'bg-sky-50 border-sky-200 text-slate-900 ml-4'
                              : 'bg-sky-500/10 border-sky-500/25 text-[#ffffff] ml-4'
                            : isLight
                              ? 'bg-[#ffffff] border-slate-200 text-slate-900 mr-4'
                              : 'bg-white/[0.05] border-white/10 text-[#ffffff] mr-4',
                        )}
                      >
                        <div className={cn('flex items-center justify-between text-[10px] mb-0.5', isLight ? 'text-slate-500' : 'text-mist-400')}>
                          <span className={cn('font-bold', isLight ? 'text-cyan-700' : 'text-cyan-300')}>
                            {rep.senderName || (rep.sender === 'front_desk' ? 'Staff' : 'Guest')}
                          </span>
                          <span>{rep.at}</span>
                        </div>
                        <p className="whitespace-pre-wrap break-words">{rep.text}</p>
                      </div>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const text = replyText.trim();
                    if (!text) return;
                    void handleAction(
                      selected,
                      { action: 'REPLY', replyText: text },
                      'Reply sent.',
                    ).then(() => setReplyText(''));
                  }}
                  className="flex items-center gap-2 pt-1"
                >
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Reply to guest..."
                    className={cn(
                      'flex-1 px-3 py-1.5 rounded-xl border text-xs',
                      isLight
                        ? 'border-slate-200 bg-[#ffffff] text-slate-900 placeholder:text-slate-400'
                        : 'border-white/10 bg-ink-950/60 text-[#ffffff] placeholder:text-mist-400',
                    )}
                    disabled={busyAction}
                  />
                  <button
                    type="submit"
                    disabled={!replyText.trim() || busyAction}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-[#ffffff] text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Send className="h-3 w-3" /> Send
                  </button>
                </form>
              </div>

              {/* Resolution Actions */}
              {!isFrontDeskRequestDone(selected.status) && (
                <div
                  className={cn(
                    'p-3.5 rounded-2xl border space-y-2.5',
                    isLight ? 'border-emerald-200 bg-emerald-50/70' : 'border-emerald-500/25 bg-emerald-500/5',
                  )}
                >
                  <span className={cn('text-xs font-bold block', isLight ? 'text-emerald-700' : 'text-emerald-300')}>
                    GM Resolution
                  </span>
                  <textarea
                    rows={2}
                    value={resolutionNote}
                    onChange={(e) => setResolutionNote(e.target.value)}
                    placeholder="Optional resolution note..."
                    className={cn(
                      'w-full p-2.5 rounded-xl border text-xs',
                      isLight
                        ? 'border-slate-200 bg-[#ffffff] text-slate-900 placeholder:text-slate-400'
                        : 'border-white/10 bg-ink-950/60 text-[#ffffff] placeholder:text-mist-400',
                    )}
                  />
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        void handleAction(
                          selected,
                          {
                            action: 'COMPLETE',
                            note: resolutionNote.trim() || 'Resolved by General Manager',
                          },
                          'Escalation marked done.',
                          true,
                        )
                      }
                      className={cn(
                        'px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition',
                        isLight
                          ? 'border-slate-200 bg-[#ffffff] text-slate-800 hover:bg-slate-100'
                          : 'border-white/15 text-[#ffffff] hover:bg-white/10',
                      )}
                    >
                      Mark Done
                    </button>
                    <button
                      type="button"
                      disabled={busyAction || !resolutionNote.trim()}
                      onClick={() =>
                        void handleAction(
                          selected,
                          { action: 'RESOLVE', note: resolutionNote.trim() },
                          'Escalation resolved and closed.',
                          true,
                        )
                      }
                      className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-40 text-[#ffffff] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Resolve &amp; Close
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
