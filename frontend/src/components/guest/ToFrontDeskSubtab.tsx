'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  FileText,
  MessageSquare,
  Paperclip,
  Send,
  X,
} from 'lucide-react';
import {
  createGuestFrontDeskRequest,
  fetchGuestFrontDeskRequests,
  fetchGuestRequestCategories,
  fetchPublicHotelRequestCategories,
  isFrontDeskRequestDone,
  markGuestFrontDeskRequestRead,
  matchesRealtimeEvent,
  replyToGuestFrontDeskRequest,
  subscribeGuestFrontDeskStream,
  type FrontDeskAttachment,
  type FrontDeskRequestDto,
  type RequestCategoryDto,
} from '@/lib/frontDeskRequestsApi';
import { useDemo } from '@/lib/store';
import {
  PreferredDateTimeField,
  RequestAttachmentUploader,
} from '@/components/shared/RequestFormFields';
import { cn } from '@/lib/utils';
import type { GuestTabProps } from '@/components/guest/types';

export function ToFrontDeskSubtab({ room }: GuestTabProps) {
  const { currentHotelSlug } = useDemo();
  const slug = currentHotelSlug || 'grand-adp';

  const [categories, setCategories] = useState<RequestCategoryDto[]>([]);
  const [requests, setRequests] = useState<FrontDeskRequestDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [requestCategory, setRequestCategory] = useState('');
  const [preferredDateTime, setPreferredDateTime] = useState('Immediately');
  const [description, setDescription] = useState('');
  const [attachments, setAttachments] = useState<FrontDeskAttachment[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [selectedRequest, setSelectedRequest] = useState<FrontDeskRequestDto | null>(null);
  const [replyInput, setReplyInput] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  function showToast(msg: string) {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  }

  const refreshCategories = useCallback(async () => {
    let cats: RequestCategoryDto[];
    try {
      cats = await fetchGuestRequestCategories();
    } catch {
      cats = await fetchPublicHotelRequestCategories(slug).catch(() => []);
    }
    setCategories(cats);
    setRequestCategory((prev) =>
      cats.some((c) => c.name === prev) ? prev : cats[0]?.name || '',
    );
  }, [slug]);

  const refreshRequests = useCallback(
    async (showSpinner = false) => {
      if (showSpinner) setLoading(true);
      try {
        let reqs: FrontDeskRequestDto[] = [];
        try {
          reqs = await fetchGuestFrontDeskRequests();
          setLoadError(null);
        } catch (err) {
          setLoadError(
            err instanceof Error
              ? err.message
              : 'Unable to load requests.',
          );
        }

        setRequests(reqs);
        setSelectedRequest((prev) =>
          prev ? reqs.find((r) => r.id === prev.id) ?? prev : null,
        );
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void refreshCategories();
    void refreshRequests(true);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshCategories();
        void refreshRequests();
      }
    };
    const unsubscribeStream = subscribeGuestFrontDeskStream((event) => {
      if (document.visibilityState !== 'visible') return;
      if (matchesRealtimeEvent(event, ['CATEGORIES_'])) void refreshCategories();
      if (matchesRealtimeEvent(event, ['REQUEST_', 'GUEST_'])) void refreshRequests();
    });
    const onFocus = () => onVisible();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onVisible);
    return () => {
      unsubscribeStream();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onVisible);
    };
  }, [refreshCategories, refreshRequests, room]);

  async function handleSubmitRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!description.trim() || !requestCategory.trim() || submitting) return;

    setSubmitting(true);
    setSubmitError(null);
    try {
      const created = await createGuestFrontDeskRequest({
        category: requestCategory.trim(),
        preferredDateTime: preferredDateTime.trim() || 'Immediately',
        description: description.trim(),
        attachments,
      });
      setRequests((prev) => [created, ...prev.filter((r) => r.id !== created.id)]);
      setDescription('');
      setPreferredDateTime('Immediately');
      setAttachments([]);
      showToast('Request sent to Front Desk.');
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to submit request. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleOpenDetail(req: FrontDeskRequestDto) {
    setSelectedRequest(req);
    setReplyInput('');
    if (req.guestUnread) {
      setRequests((prev) =>
        prev.map((r) => (r.id === req.id ? { ...r, guestUnread: false } : r)),
      );
      void markGuestFrontDeskRequestRead(req.id)
        .then(() => window.dispatchEvent(new CustomEvent('guest-notifications-updated')))
        .catch(() => {});
    }
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRequest) return;
    if (isFrontDeskRequestDone(selectedRequest.status)) return;
    const text = replyInput.trim();
    if (!text || replyBusy) return;

    setReplyBusy(true);
    try {
      const updated = await replyToGuestFrontDeskRequest(selectedRequest.id, text);
      setRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setSelectedRequest(updated);
      setReplyInput('');
      showToast('Message sent to Front Desk.');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setReplyBusy(false);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-5 pb-8 max-w-2xl mx-auto w-full min-w-0">
      {toastMessage && (
        <div className="guest-card flex items-start gap-2 border-emerald-400/40 bg-emerald-400/10 px-3.5 py-2.5 text-xs text-white shadow-md">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <p className="font-semibold text-emerald-300">{toastMessage}</p>
        </div>
      )}

      {/* Minimal Request Form (4 Inputs: Category, Preferred Date & Time, Description, Attachments) */}
      <form
        onSubmit={handleSubmitRequest}
        className="guest-card p-3.5 sm:p-5 space-y-3.5 border border-white/10"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="min-w-0">
            <label htmlFor="guest-fd-category" className="font-semibold text-mist-300 block mb-1.5">
              Request Category *
            </label>
            <select
              id="guest-fd-category"
              value={requestCategory}
              onChange={(e) => setRequestCategory(e.target.value)}
              required
              className="guest-field min-h-[42px] w-full px-3 py-2 text-xs text-white"
            >
              {categories.length === 0 ? (
                <option value="">Loading categories...</option>
              ) : (
                categories.map((cat) => (
                  <option key={cat.id} value={cat.name}>
                    {cat.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <PreferredDateTimeField
            id="guest-fd-preferred-dt"
            value={preferredDateTime}
            onChange={setPreferredDateTime}
            variant="guest"
          />
        </div>

        <div>
          <label htmlFor="guest-fd-desc" className="font-semibold text-mist-300 block mb-1.5 text-xs">
            Description *
          </label>
          <textarea
            id="guest-fd-desc"
            rows={3}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="How can Front Desk assist you?"
            className="guest-field w-full px-3 py-2.5 text-xs text-white resize-none"
          />
        </div>

        <RequestAttachmentUploader attachments={attachments} onChange={setAttachments} />

        {submitError && (
          <p role="alert" className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
            {submitError}
          </p>
        )}

        <div className="pt-1">
          <button
            type="submit"
            disabled={submitting || !description.trim() || !requestCategory.trim()}
            className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-indigo-500 text-white font-bold text-xs hover:bg-indigo-400 shadow-sm flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{submitting ? 'Sending...' : 'Send Request'}</span>
          </button>
        </div>
      </form>

      {/* Minimal Request History List (Tap card for details) */}
      <div className="space-y-2">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-mist-400 px-0.5">
          Request History ({requests.length})
        </h3>

        {loadError && (
          <div className="guest-card p-3 border border-amber-400/30 bg-amber-500/10 text-xs text-amber-200">
            {loadError}
          </div>
        )}

        {loading ? (
          <div className="guest-card p-4 text-center text-xs text-mist-400">
            Loading history...
          </div>
        ) : requests.length === 0 ? (
          <div className="guest-card p-4 text-center text-xs text-mist-400">
            No requests yet.
          </div>
        ) : (
          <div className="space-y-2">
            {requests.map((req) => {
              const repliesCount = (req.replies ?? []).length;
              const attsCount = (req.attachments ?? []).length;
              return (
                <button
                  key={req.id}
                  type="button"
                  onClick={() => handleOpenDetail(req)}
                  className={cn(
                    'w-full text-left guest-card p-3 sm:p-3.5 border transition-all flex items-center justify-between gap-3 cursor-pointer',
                    req.guestUnread
                      ? 'border-cyan-400/50 bg-cyan-500/[0.06]'
                      : 'border-white/10 hover:border-white/25',
                  )}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {req.guestUnread && (
                        <span className="h-2 w-2 rounded-full bg-cyan-400 shrink-0 animate-pulse" />
                      )}
                      <span className="text-xs font-bold text-white truncate">
                        {req.category}
                      </span>
                      {repliesCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-cyan-300 bg-cyan-500/15 px-1.5 py-0.5 rounded-full">
                          <MessageSquare className="h-2.5 w-2.5" />
                          {repliesCount}
                        </span>
                      )}
                      {attsCount > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-mist-300">
                          <Paperclip className="h-2.5 w-2.5" />
                          {attsCount}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-mist-300 line-clamp-1">{req.description}</p>
                    <p className="text-[10px] text-mist-400 flex items-center gap-2">
                      {req.preferredDateTime && <span>{req.preferredDateTime}</span>}
                      <span>·</span>
                      <span>{new Date(req.createdAt).toLocaleString([], { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-mist-400 shrink-0" />
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Request Details Modal: Upper = Scrollable Details & Messages, Bottom = Pinned Reply Bar */}
      {selectedRequest && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[1100] w-screen h-screen flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
          style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(4px)' }}
        >
          <div className="fixed inset-0" onClick={() => setSelectedRequest(null)} aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={selectedRequest.category}
            className="relative z-10 w-full sm:max-w-lg max-h-[90dvh] sm:max-h-[86dvh] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-white/15 bg-[#ffffff] dark:bg-ink-950 text-slate-900 dark:text-white flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-white/10 shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">{selectedRequest.category}</h3>
                <div className="flex items-center gap-2 flex-wrap mt-0.5 text-[11px] text-slate-500 dark:text-mist-400">
                  {selectedRequest.preferredDateTime && (
                    <span className="text-amber-600 dark:text-amber-300 flex items-center gap-1">
                      <Calendar className="h-3 w-3 shrink-0" />
                      <span>{selectedRequest.preferredDateTime}</span>
                    </span>
                  )}
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3 shrink-0" />
                    <span>{new Date(selectedRequest.createdAt).toLocaleString()}</span>
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRequest(null)}
                className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-mist-400 dark:hover:text-white dark:hover:bg-white/10 cursor-pointer shrink-0"
                aria-label="Close request details"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* SCROLLABLE BODY: Request Details + Attachments + Messages History */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5 text-xs">
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 dark:bg-white/[0.04] dark:border-white/10 space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-mist-400 block">
                  Request Details · Description
                </span>
                <p className="text-slate-800 dark:text-white whitespace-pre-wrap break-words leading-relaxed">
                  {selectedRequest.description}
                </p>
              </div>

              {selectedRequest.attachments && selectedRequest.attachments.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-mist-400 flex items-center gap-1">
                    <Paperclip className="h-3 w-3" /> Attachments ({selectedRequest.attachments.length})
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {selectedRequest.attachments.map((att, idx) => {
                      const isImg = (att.type || '').startsWith('image/') && Boolean(att.url);
                      return (
                        <a
                          key={att.id || idx}
                          href={att.url || '#'}
                          download={att.name}
                          className="rounded-xl border border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-white/[0.03] p-2 space-y-1.5 hover:border-cyan-400/50 transition block"
                        >
                          {isImg ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={att.url}
                              alt={att.name}
                              className="h-24 w-full rounded-lg object-cover border border-slate-200 dark:border-white/10"
                            />
                          ) : (
                            <div className="h-24 w-full rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-300 grid place-items-center">
                              <FileText className="h-6 w-6" />
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-1 text-[10px] text-slate-800 dark:text-white">
                            <span className="truncate">{att.name}</span>
                            <Download className="h-3 w-3 shrink-0 text-slate-400 dark:text-mist-400" />
                          </div>
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}

              {selectedRequest.routedTo && (
                <p className="text-[11px] text-sky-700 dark:text-sky-300">
                  Forwarded to <strong>{selectedRequest.routedTo}</strong>
                  {selectedRequest.assigneeName ? ` (${selectedRequest.assigneeName})` : ''}
                </p>
              )}

              {selectedRequest.resolutionNotes && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/20 dark:text-emerald-200 text-xs">
                  <strong>Resolution:</strong> {selectedRequest.resolutionNotes}
                </div>
              )}

              {/* Messages Thread */}
              <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-cyan-300 flex items-center gap-1.5">
                    <MessageSquare className="h-3.5 w-3.5" /> Messages ({(selectedRequest.replies ?? []).length})
                  </span>
                </div>

                {(selectedRequest.replies ?? []).length === 0 ? (
                  <p className="text-[11px] text-slate-500 dark:text-mist-400 py-1">No messages yet.</p>
                ) : (
                  <div className="space-y-2">
                    {(selectedRequest.replies ?? []).map((rep) => (
                      <div
                        key={rep.id}
                        className={cn(
                          'p-2.5 rounded-xl text-xs border',
                          rep.sender === 'front_desk'
                            ? 'bg-sky-50 border-sky-200 text-slate-900 dark:bg-sky-500/15 dark:border-sky-400/30 dark:text-white mr-4'
                            : 'bg-slate-100 border-slate-200 text-slate-900 dark:bg-white/[0.06] dark:border-white/10 dark:text-white ml-4',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-mist-400 mb-0.5">
                          <span className="font-bold text-sky-700 dark:text-cyan-300">
                            {rep.sender === 'front_desk' ? 'Front Desk' : 'You'}
                          </span>
                          <span>{rep.at}</span>
                        </div>
                        <p className="whitespace-pre-wrap break-words">{rep.text}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* PINNED BOTTOM FOOTER: Read-Only Notice OR High-Contrast Active Message Composer */}
            <div
              className="border-t border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-ink-950 px-4 pt-3 shrink-0"
              style={{ paddingBottom: 'calc(0.875rem + env(safe-area-inset-bottom, 0px))' }}
            >
              {isFrontDeskRequestDone(selectedRequest.status) ? (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/[0.07] dark:text-emerald-300 px-3 py-2 text-[11px] font-medium">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>This request is completed. Past messages are read-only.</span>
                </div>
              ) : (
                <form onSubmit={handleSendReply} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={replyInput}
                    onChange={(e) => setReplyInput(e.target.value)}
                    placeholder="Message Front Desk..."
                    aria-label="Message Front Desk"
                    className="min-h-[42px] flex-1 min-w-0 rounded-xl border border-slate-400 bg-[#ffffff] px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-500 shadow-xs transition-colors focus:border-[#0b57d0] focus:outline-none focus:ring-2 focus:ring-[#0b57d0]/20 dark:border-slate-400/70 dark:bg-white/[0.08] dark:text-[#ffffff] dark:placeholder:text-slate-300/80 dark:focus:border-cyan-400 dark:focus:ring-cyan-400/25"
                    disabled={replyBusy}
                  />
                  <button
                    type="submit"
                    disabled={!replyInput.trim() || replyBusy}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-[#ffffff] font-bold text-xs disabled:opacity-45 flex items-center gap-1.5 shrink-0 cursor-pointer shadow-sm transition-colors"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{replyBusy ? '...' : 'Send'}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
