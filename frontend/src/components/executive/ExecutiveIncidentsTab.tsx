'use client';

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
  subscribeHotelFrontDeskStream,
  type FrontDeskRequestDto,
} from '@/lib/frontDeskRequestsApi';
import { useDemo } from '@/lib/store';
import { cn } from '@/lib/utils';

interface ExecutiveIncidentsTabProps {
  permissionMode: 'viewer' | 'approver';
  initialView?: 'complaints' | 'escalations';
  selectedTaskIdFromParent?: string | null;
}

export function ExecutiveIncidentsTab({ permissionMode }: ExecutiveIncidentsTabProps) {
  const { currentHotelSlug, notify } = useDemo();
  const slug = currentHotelSlug || 'grand-adp';

  const [requests, setRequests] = useState<FrontDeskRequestDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'open' | 'resolved'>('open');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<FrontDeskRequestDto | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [replyText, setReplyText] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const syncEscalations = useCallback(
    async (showLoader = false) => {
      if (showLoader) setLoading(true);
      try {
        const list = await fetchHotelFrontDeskRequests(slug);
        setRequests(list);
        setSelected((prev) =>
          prev ? list.find((r) => r.id === prev.id) ?? prev : null,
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
    const onSync = () => void syncEscalations(false);
    const unsubscribeStream = subscribeHotelFrontDeskStream(slug, onSync);
    const timer = window.setInterval(onSync, 3500);
    return () => {
      unsubscribeStream();
      window.clearInterval(timer);
    };
  }, [syncEscalations, slug]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(null);
    };
    if (selected) {
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }
  }, [selected]);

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
    if (permissionMode === 'viewer' || busyAction) return;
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
        <div className="inline-flex rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.04] p-0.5 w-fit text-xs">
          <button
            type="button"
            onClick={() => setFilter('open')}
            className={cn(
              'px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer',
              filter === 'open'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'text-slate-600 dark:text-mist-300 hover:text-navy-950 dark:hover:text-white',
            )}
          >
            Open ({openItems.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('resolved')}
            className={cn(
              'px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer',
              filter === 'resolved'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'text-slate-600 dark:text-mist-300 hover:text-navy-950 dark:hover:text-white',
            )}
          >
            Resolved ({resolvedItems.length})
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-mist-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search room, guest, issue..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-ink-900/70 text-xs text-navy-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400/40"
          />
        </div>
      </div>

      {/* Escalations List */}
      {loading ? (
        <div className="rounded-2xl border border-dashed border-slate-200 dark:border-white/10 py-12 text-center text-xs text-slate-500 dark:text-mist-400">
          Loading escalated cases...
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 dark:border-white/10 py-12 text-center text-xs text-slate-500 dark:text-mist-400">
          {filter === 'open'
            ? 'No open escalations from Front Desk.'
            : 'No resolved escalations yet.'}
        </div>
      ) : (
        <div className="space-y-2.5">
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
                className="w-full text-left rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-ink-900/60 hover:border-amber-400/50 p-4 transition shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    {item.roomNumber ? (
                      <span className="px-2.5 py-0.5 rounded-lg text-xs font-black bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/25">
                        Room {item.roomNumber}
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-mist-200">
                        Walk-in
                      </span>
                    )}
                    <span className="text-sm font-bold text-navy-950 dark:text-white truncate">
                      {item.category}
                    </span>
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[10px] font-bold border',
                        done
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                          : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25',
                      )}
                    >
                      {item.status}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-mist-200 line-clamp-2">
                    {item.description}
                  </p>

                  {item.escalationReason && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-300 line-clamp-1">
                      Note: {item.escalationReason}
                    </p>
                  )}

                  <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-mist-400 flex-wrap">
                    <span className="flex items-center gap-1 font-medium text-navy-950 dark:text-mist-200">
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

      {/* Detail Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/65 backdrop-blur-sm"
          onClick={() => setSelected(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl border border-slate-200 dark:border-white/15 bg-white dark:bg-ink-900 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-white/10 shrink-0">
              <div className="min-w-0 flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-300 grid place-items-center shrink-0">
                  <ShieldAlert className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-navy-950 dark:text-white truncate">
                    {selected.roomNumber ? `Room ${selected.roomNumber} · ` : ''}
                    {selected.category}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-mist-400">
                    {selected.guestName} · {new Date(selected.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-navy-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                aria-label="Close escalation details"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {/* Guest & Contact Info */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02]">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Guest</span>
                  <strong className="text-navy-950 dark:text-white">{selected.guestName}</strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Phone</span>
                  <span className="text-navy-950 dark:text-mist-200 flex items-center gap-1">
                    <Phone className="h-3 w-3 text-slate-400" />
                    {selected.guestPhone || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Email</span>
                  <span className="text-navy-950 dark:text-mist-200 flex items-center gap-1 break-all">
                    <Mail className="h-3 w-3 text-slate-400 shrink-0" />
                    {selected.guestEmail || '—'}
                  </span>
                </div>
              </div>

              {/* Request Details & Escalation Note */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-2 border-b border-slate-200 dark:border-white/10">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      Category
                    </span>
                    <span className="font-semibold text-navy-950 dark:text-white">
                      {selected.category}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">
                      Preferred Time
                    </span>
                    <span className="font-semibold text-amber-600 dark:text-amber-300">
                      {selected.preferredDateTime || 'Immediately'}
                    </span>
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
                    Request Description
                  </span>
                  <p className="text-sm text-navy-950 dark:text-white whitespace-pre-wrap break-words leading-relaxed">
                    {selected.description}
                  </p>
                </div>

                {selected.escalationReason && (
                  <div className="p-3 rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-200">
                    <strong className="block text-[11px] mb-0.5">Escalation Note from Front Desk:</strong>
                    {selected.escalationReason}
                  </div>
                )}

                {selected.resolutionNotes && (
                  <div className="p-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200">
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
                          className="rounded-xl border border-slate-200 dark:border-white/10 p-2 space-y-1.5 hover:border-amber-400/50 transition block"
                        >
                          {isImg ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={att.url}
                              alt={att.name}
                              className="h-24 w-full rounded-lg object-cover"
                            />
                          ) : (
                            <div className="h-24 w-full rounded-lg bg-slate-100 dark:bg-white/5 text-sky-500 grid place-items-center">
                              <FileText className="h-6 w-6" />
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-1 text-[10px] text-navy-950 dark:text-white">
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
              <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02] space-y-2.5">
                <span className="text-[10px] font-bold uppercase text-cyan-600 dark:text-cyan-300 flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5" /> Messages ({(selected.replies ?? []).length})
                </span>
                {(selected.replies ?? []).length === 0 ? (
                  <p className="text-[11px] text-slate-500 dark:text-mist-400">No messages recorded.</p>
                ) : (
                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                    {(selected.replies ?? []).map((rep) => (
                      <div
                        key={rep.id}
                        className={cn(
                          'p-2.5 rounded-xl border text-xs',
                          rep.sender === 'front_desk'
                            ? 'bg-sky-500/10 border-sky-500/25 text-navy-950 dark:text-white ml-4'
                            : 'bg-white dark:bg-white/[0.05] border-slate-200 dark:border-white/10 text-navy-950 dark:text-white mr-4',
                        )}
                      >
                        <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-mist-400 mb-0.5">
                          <span className="font-bold text-cyan-600 dark:text-cyan-300">
                            {rep.senderName || (rep.sender === 'front_desk' ? 'Staff' : 'Guest')}
                          </span>
                          <span>{rep.at}</span>
                        </div>
                        <p className="whitespace-pre-wrap break-words">{rep.text}</p>
                      </div>
                    ))}
                  </div>
                )}

                {permissionMode !== 'viewer' && (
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
                      className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-ink-950/60 text-xs text-navy-950 dark:text-white"
                      disabled={busyAction}
                    />
                    <button
                      type="submit"
                      disabled={!replyText.trim() || busyAction}
                      className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Send className="h-3 w-3" /> Send
                    </button>
                  </form>
                )}
              </div>

              {/* Resolution Actions */}
              {!isFrontDeskRequestDone(selected.status) && permissionMode !== 'viewer' && (
                <div className="p-3.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 space-y-2.5">
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 block">
                    GM Resolution
                  </span>
                  <textarea
                    rows={2}
                    value={resolutionNote}
                    onChange={(e) => setResolutionNote(e.target.value)}
                    placeholder="Optional resolution note..."
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-ink-950/60 text-xs text-navy-950 dark:text-white"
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
                      className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-semibold text-navy-950 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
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
                      className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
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
