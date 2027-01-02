'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardPlus,
  Clock,
  Crown,
  Download,
  Eye,
  FileText,
  Flower2,
  Inbox,
  Maximize2,
  MessageSquare,
  Paperclip,
  Plus,
  Route,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
  User,
  UtensilsCrossed,
  Wrench,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { FieldLabel, Modal } from '@/components/frontdesk/Modal';
import { MaintenanceTaskFields } from '@/components/shared/MaintenanceTaskFields';
import {
  InlineDiningOrderFlow,
  buildDiningOrderSubmission,
  computeDiningTotals,
  createInitialDiningOrderDraft,
  useDiningMenuData,
  type DiningOrderDraftState,
  type DiningOrderSubmission,
} from '@/components/shared/InlineDiningOrderFlow';
import {
  RequestAttachmentUploader,
} from '@/components/shared/RequestFormFields';
import {
  buildMaintenanceDescription,
  buildMaintenanceTitle,
  createInitialMaintenanceFormValue,
  getMaintenanceCategoryById,
  getMaintenanceRoomAccessDisplay,
  getMaintenanceVisitTimeDisplay,
  validateMaintenanceFormValue,
  type MaintenanceTaskFormValue,
} from '@/lib/maintenanceForm';
import {
  actOnFrontDeskRequest,
  addHotelRequestCategory,
  createStaffFrontDeskCase,
  deleteFrontDeskRequest,
  deleteHotelRequestCategory,
  fetchHotelFrontDeskRequests,
  fetchHotelRequestCategories,
  fetchRoutingStaff,
  isFrontDeskRequestDone,
  isVipRequest,
  sortFrontDeskRequests,
  subscribeHotelFrontDeskStream,
  type FrontDeskAttachment,
  type FrontDeskRequestDto,
  type RequestCategoryDto,
  type RoutingStaffDto,
} from '@/lib/frontDeskRequestsApi';
import { ROUTE_LABEL, type RouteDept } from '@/lib/frontDesk';
import { shouldRunRealtimeWhileHidden } from '@/lib/desktopNotifications';
import { useDemo } from '@/lib/store';
import { cn } from '@/lib/utils';
import type { WorkItem } from '@/types/demo';

export type RequestCategory =
  | 'all'
  | 'concierge'
  | 'case'
  | 'lost_found'
  | 'escalation'
  | 'complaint'
  | 'event';

export type RequestSourceTab =
  | 'guest_requests'
  | 'complaints'
  | 'event_requests'
  | 'fulfiller_escalations'
  | 'route';

type View = 'action' | 'done' | 'all';

export const isDone = (i: Pick<WorkItem, 'status'> | Pick<FrontDeskRequestDto, 'status'>) =>
  isFrontDeskRequestDone(i.status);

export const needsAction = (i: Pick<WorkItem, 'status'> | Pick<FrontDeskRequestDto, 'status'>) =>
  !isDone(i);

function formatCreatedAt(raw?: string | null): string {
  if (!raw) return 'Just now';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString([], {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/* --------------------------------------------------------------------- */
/* Main Requests Panel Component (Backed by PostgreSQL API)              */
/* --------------------------------------------------------------------- */

export function RequestsPanel({
  onRequestsCountChange,
  focusRequestId,
  focusRequestTrigger = 0,
}: {
  initialCategory?: RequestCategory;
  initialSourceTab?: RequestSourceTab;
  onOpenGuestProfile?: (guestName: string, room?: string) => void;
  onRequestsCountChange?: (activeCount: number) => void;
  focusRequestId?: number | null;
  focusRequestTrigger?: number;
}) {
  const { currentHotelSlug, notify } = useDemo();
  const slug = currentHotelSlug || 'grand-adp';

  const [requests, setRequests] = useState<FrontDeskRequestDto[]>([]);
  const [categories, setCategories] = useState<RequestCategoryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [view, setView] = useState<View>('action');
  const [query, setQuery] = useState('');
  const [selectedCase, setSelectedCase] = useState<FrontDeskRequestDto | null>(null);
  const [messageCase, setMessageCase] = useState<FrontDeskRequestDto | null>(null);
  const [postRoutingDept, setPostRoutingDept] = useState<string | null>(null);
  const [lightboxAttachments, setLightboxAttachments] = useState<FrontDeskAttachment[] | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState(0);

  const [routeModalItem, setRouteModalItem] = useState<FrontDeskRequestDto | null>(null);
  const [newCaseOpen, setNewCaseOpen] = useState(false);
  const [manageCategoriesOpen, setManageCategoriesOpen] = useState(false);
  const [highlightedRequestId, setHighlightedRequestId] = useState<number | null>(null);
  const handledFocusTriggerRef = useRef<number>(0);

  const syncRequests = useCallback(
    async (showSpinner = false, refreshCategories = false) => {
      if (showSpinner) setLoading(true);
      try {
        const [reqs, cats] = await Promise.all([
          fetchHotelFrontDeskRequests(slug),
          refreshCategories ? fetchHotelRequestCategories(slug) : Promise.resolve(null),
        ]);
        setRequests(reqs);
        if (cats) setCategories(cats);
        setSelectedCase((prev) =>
          prev ? reqs.find((r) => r.id === prev.id) ?? prev : null,
        );
        setMessageCase((prev) =>
          prev ? reqs.find((r) => r.id === prev.id) ?? prev : null,
        );
        onRequestsCountChange?.(reqs.filter((r) => r.seen === false || Boolean(r.fdUnread)).length);
        setLoadError(null);
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load Front Desk requests.',
        );
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [slug, onRequestsCountChange],
  );

  useEffect(() => {
    if (loading) return;
    onRequestsCountChange?.(requests.filter((r) => r.seen === false || Boolean(r.fdUnread)).length);
  }, [requests, loading, onRequestsCountChange]);

  useEffect(() => {
    void syncRequests(true, true);
    const onNotifSync = (ev?: Event | { type?: string }) => {
      if (document.visibilityState !== 'visible' && !shouldRunRealtimeWhileHidden()) return;
      const type = ev && 'type' in ev && typeof ev.type === 'string' && ev.type === ev.type.toUpperCase()
        ? ev.type
        : '';
      if (type === 'CATEGORIES_UPDATED') {
        void fetchHotelRequestCategories(slug).then(setCategories).catch(() => {});
        return;
      }
      if (type && !(type.startsWith('REQUEST_') || type.startsWith('GUEST_'))) {
        return;
      }
      void syncRequests(false, !type);
    };
    window.addEventListener('fd-notifications-updated', onNotifSync);
    document.addEventListener('visibilitychange', onNotifSync);
    window.addEventListener('online', onNotifSync);
    const unsubscribeStream = subscribeHotelFrontDeskStream(slug, onNotifSync);
    return () => {
      window.removeEventListener('fd-notifications-updated', onNotifSync);
      document.removeEventListener('visibilitychange', onNotifSync);
      window.removeEventListener('online', onNotifSync);
      unsubscribeStream();
    };
  }, [syncRequests, slug]);

  const term = query.trim().toLowerCase();

  const counts: Record<View, number> = {
    action: requests.filter(needsAction).length,
    done: requests.filter(isDone).length,
    all: requests.length,
  };

  const displayRows = sortFrontDeskRequests(
    requests.filter((r) => {
      if (view === 'action' && !needsAction(r)) return false;
      if (view === 'done' && !isDone(r)) return false;
      if (term) {
        const hay = `${r.category} ${r.guestName} ${r.roomNumber ?? ''} ${r.description} ${r.preferredDateTime ?? ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    }),
  );

  async function runAction(
    item: FrontDeskRequestDto,
    payload: Parameters<typeof actOnFrontDeskRequest>[2],
    successMessage?: string,
    closeDrawer = false,
  ): Promise<FrontDeskRequestDto | null> {
    try {
      const updated = await actOnFrontDeskRequest(slug, item.id, payload);
      setRequests((prev) =>
        sortFrontDeskRequests(prev.map((r) => (r.id === updated.id ? updated : r))),
      );
      if (closeDrawer) {
        setSelectedCase(null);
      } else {
        setSelectedCase((prev) => (prev && prev.id === updated.id ? updated : prev));
      }
      setMessageCase((prev) => (prev && prev.id === updated.id ? updated : prev));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fd-notifications-updated'));
      }
      if (successMessage) {
        notify(successMessage);
      }
      return updated;
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed.');
      return null;
    }
  }

  function handleOpenDetails(item: FrontDeskRequestDto) {
    setSelectedCase(item);
    const isUnseenOrUnread = item.seen === false || Boolean(item.fdUnread);
    if (isUnseenOrUnread && item.lastReplySender !== 'guest') {
      void runAction(item, { action: 'MARK_READ' });
    }
  }

  function handleOpenMessages(item: FrontDeskRequestDto) {
    setMessageCase(item);
    if (item.seen === false || Boolean(item.fdUnread)) {
      void runAction(item, { action: 'MARK_READ' });
    }
  }

  const runActionRef = useRef(runAction);
  runActionRef.current = runAction;

  useEffect(() => {
    if (!focusRequestId || !focusRequestTrigger) return;
    if (handledFocusTriggerRef.current === focusRequestTrigger) return;

    const target = requests.find((r) => r.id === focusRequestId);
    if (!target) {
      if (!loading) {
        void syncRequests(false, false);
      }
      return;
    }

    handledFocusTriggerRef.current = focusRequestTrigger;
    if (view === 'action' && !needsAction(target)) {
      setView('all');
    } else if (view === 'done' && !isDone(target)) {
      setView('all');
    }
    setQuery('');
    setHighlightedRequestId(target.id);
    setSelectedCase(null);
    setMessageCase(target);
    if (target.seen === false || Boolean(target.fdUnread)) {
      void runActionRef.current(target, { action: 'MARK_READ' });
    }
  }, [focusRequestId, focusRequestTrigger, requests, loading, view, syncRequests]);

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Single Minimal Toolbar: Left = Status Pills, Right = + New Case, Request Categories, Search */}
      <div className="sticky top-[52px] z-30 flex flex-col gap-2 rounded-xl bg-ink-850/95 p-2 backdrop-blur-md lg:top-0 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="group"
          aria-label="Filter by status"
          className="order-2 flex w-fit max-w-full shrink-0 overflow-x-auto rounded-xl border border-white/10 bg-black/20 p-0.5 no-scrollbar lg:order-1"
        >
          {(
            [
              { id: 'action', label: 'Needs action' },
              { id: 'done', label: 'Done' },
              { id: 'all', label: 'All' },
            ] as Array<{ id: View; label: string }>
          ).map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={view === v.id}
              onClick={() => setView(v.id)}
              className={cn(
                'rounded-lg px-2.5 sm:px-3 py-1 text-xs font-semibold shrink-0 transition cursor-pointer',
                view === v.id ? 'accent-soft' : 'fd-request-filter text-mist-400',
              )}
            >
              {v.label} <span className="tabular-nums opacity-70">{counts[v.id]}</span>
            </button>
          ))}
        </div>

        <div className="order-1 flex w-full flex-wrap items-center gap-1.5 lg:order-2 lg:w-auto lg:justify-end">
          <Button
            size="sm"
            variant="accent"
            iconLeft={ClipboardPlus}
            onClick={() => setNewCaseOpen(true)}
            className="h-8 shrink-0 px-2 text-[11px] sm:h-auto sm:px-3 sm:text-xs"
          >
            + New Case
          </Button>
          <Button
            size="sm"
            variant="subtle"
            iconLeft={Tag}
            onClick={() => setManageCategoriesOpen(true)}
            className="h-8 shrink-0 px-2 text-[11px] sm:h-auto sm:px-3 sm:text-xs"
          >
            Request Categories
          </Button>
          <div className="relative flex-1 min-w-[160px] sm:flex-none sm:w-52">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mist-400" aria-hidden />
            <label htmlFor="req-search" className="sr-only">
              Search requests
            </label>
            <input
              id="req-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search guest, room, category..."
              autoComplete="off"
              className="field w-full pl-9"
            />
          </div>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {loadError}
        </div>
      )}

      {/* Requests List */}
      {loading ? (
        <div className="grid place-items-center rounded-2xl border border-dashed border-white/10 py-12 text-xs text-mist-400">
          Loading Front Desk requests...
        </div>
      ) : displayRows.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-white/10 py-12 text-center">
          <Inbox className="h-6 w-6 text-mist-500" aria-hidden />
          <p className="text-sm text-mist-300">
            {term
              ? `Nothing matches "${query}".`
              : view === 'action'
                ? 'No pending Front Desk requests right now.'
                : 'No Front Desk requests recorded yet.'}
          </p>
        </div>
      ) : (
        <ul key={view} className="fd-stagger space-y-3">
          {displayRows.map((item, i) => (
            <li key={item.id} style={{ '--i': Math.min(i, 8) } as CSSProperties}>
              <RequestCard
                item={item}
                onOpenDetails={() => handleOpenDetails(item)}
                onOpenMessages={() => handleOpenMessages(item)}
                onRoute={() => setRouteModalItem(item)}
                onComplete={() =>
                  void runAction(
                    item,
                    { action: 'COMPLETE' },
                    `Request marked completed.`,
                    selectedCase?.id === item.id,
                  )
                }
              />
            </li>
          ))}
        </ul>
      )}

      {/* Case Details Drawer */}
      {selectedCase && (
        <CaseDetailDrawer
          item={selectedCase}
          onClose={() => setSelectedCase(null)}
          onOpenMessages={() => handleOpenMessages(selectedCase)}
          onRoute={() => setRouteModalItem(selectedCase)}
          onEscalateGm={(reason) =>
            void runAction(
              selectedCase,
              { action: 'ESCALATE', note: reason },
              `Request escalated to General Manager.`,
            )
          }
          onComplete={() =>
            void runAction(
              selectedCase,
              { action: 'COMPLETE' },
              `Request marked completed.`,
              true,
            )
          }
          onDelete={async (target) => {
            try {
              await deleteFrontDeskRequest(slug, target.id);
              setRequests((prev) => prev.filter((r) => r.id !== target.id));
              setSelectedCase((prev) => (prev && prev.id === target.id ? null : prev));
              notify('Completed request deleted.');
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Unable to delete completed request.');
              throw err;
            }
          }}
          onOpenLightbox={(atts, index) => {
            setLightboxAttachments(atts);
            setLightboxIndex(index);
          }}
        />
      )}

      {/* Compact Messages Modal (also reused as mandatory post-routing message flow) */}
      {messageCase && (
        <MessageModal
          item={messageCase}
          highlightNewestGuestMessage={highlightedRequestId === messageCase.id}
          postRoutingDept={postRoutingDept}
          onClose={() => {
            if (postRoutingDept) return;
            setMessageCase(null);
            setHighlightedRequestId(null);
          }}
          onSendReply={async (replyText) => {
            const res = await runAction(
              messageCase,
              { action: 'REPLY', replyText },
              `Message sent to ${messageCase.guestName}.`,
            );
            return Boolean(res);
          }}
          onFinishDone={async () => {
            const target = messageCase;
            const res = await runAction(
              target,
              { action: 'COMPLETE' },
              `Request routed & moved to Done.`,
            );
            if (res) {
              setPostRoutingDept(null);
              setMessageCase(null);
              setSelectedCase((prev) => (prev && prev.id === target.id ? null : prev));
            }
          }}
        />
      )}

      {/* Enlarged Lightbox Modal */}
      {lightboxAttachments && (
        <EnlargedLightboxModal
          attachments={lightboxAttachments}
          currentIndex={lightboxIndex}
          onClose={() => setLightboxAttachments(null)}
          onNavigate={setLightboxIndex}
        />
      )}

      {/* Route & Reassign Modal */}
      {routeModalItem && (
        <RouteModal
          item={routeModalItem}
          slug={slug}
          onConfirmRoute={async (payload) => {
            const target = routeModalItem;
            const updated = await runAction(
              target,
              payload,
              `Request forwarded to ${payload.routedTo}.`,
            );
            setRouteModalItem(null);
            // Immediately open the existing MessageModal in mandatory post-routing mode
            if (updated) {
              setPostRoutingDept(payload.routedTo);
              setMessageCase(updated);
            }
          }}
          onClose={() => setRouteModalItem(null)}
        />
      )}

      {/* + New Case Dialog */}
      {newCaseOpen && (
        <NewCaseDialog
          slug={slug}
          categories={categories}
          onCreated={(created) => {
            setRequests((prev) =>
              sortFrontDeskRequests([created, ...prev.filter((r) => r.id !== created.id)]),
            );
            notify(`Case created.`);
          }}
          onClose={() => setNewCaseOpen(false)}
        />
      )}

      {/* Manage Request Categories Modal */}
      {manageCategoriesOpen && (
        <ManageCategoriesModal
          slug={slug}
          categories={categories}
          onCategoriesChanged={setCategories}
          onNotify={notify}
          onClose={() => setManageCategoriesOpen(false)}
        />
      )}
    </div>
  );
}

/* --------------------------------------------------------------------- */
/* Request Card (Minimal, Entire Card Clickable, Circular Msg Glow)      */
/* --------------------------------------------------------------------- */

function RequestCard({
  item,
  onOpenDetails,
  onOpenMessages,
  onRoute,
  onComplete,
}: {
  item: FrontDeskRequestDto;
  onOpenDetails: () => void;
  onOpenMessages: () => void;
  onRoute: () => void;
  onComplete: () => void;
}) {
  const done = isDone(item);
  const atts = item.attachments ?? [];
  const isVip = isVipRequest(item);
  const isUnseen = item.seen === false || Boolean(item.fdUnread);
  const hasUnreadGuestMsg = Boolean(item.fdUnread && item.lastReplySender === 'guest');

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpenDetails}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenDetails();
        }
      }}
      className={cn(
        'fd-request-card rounded-2xl border p-3.5 sm:p-4 transition-all duration-200 group flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 shadow-sm cursor-pointer text-left',
        isVip
          ? 'fd-request-card-vip border-orange-400/55 bg-orange-500/[0.12]'
          : done
            ? 'fd-request-card-done border-white/10 bg-white/[0.015]'
            : 'fd-request-card-active border-white/10 bg-ink-900/40',
        isUnseen && (isVip ? 'fd-circular-glow fd-circular-glow-vip' : 'fd-circular-glow'),
      )}
    >
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          {isVip && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider bg-orange-500/20 text-orange-300 border border-orange-400/50 shrink-0">
              <Crown className="h-3 w-3" />
              <span>VIP</span>
            </span>
          )}
          {item.roomNumber ? (
            <span className="px-2.5 py-0.5 rounded-lg text-xs font-black bg-cyan-500/15 text-cyan-300 border border-cyan-400/25 shrink-0">
              Room {item.roomNumber}
            </span>
          ) : (
            <span className="px-2.5 py-0.5 rounded-lg text-xs font-bold bg-white/10 text-mist-200 border border-white/15 shrink-0">
              Walk-in
            </span>
          )}
          <h3 className="text-sm font-bold text-white group-hover:text-emerald-300 transition-colors truncate">
            {item.category}
          </h3>
          {atts.length > 0 && (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-mist-300 bg-white/5 border border-white/10 px-2 py-0.5 rounded-md shrink-0">
              <Paperclip className="h-3 w-3 text-amber-300" />
              <span>{atts.length}</span>
            </span>
          )}
        </div>

        <p className="text-xs text-mist-200 leading-relaxed line-clamp-2">{item.description}</p>

        <div className="flex items-center gap-3 text-[11px] text-mist-400 flex-wrap pt-0.5">
          <span className="font-semibold text-mist-200 flex items-center gap-1.5">
            <User className="h-3 w-3 text-mist-400" />
            {item.guestName}
          </span>
          {item.preferredDateTime && (
            <span className="flex items-center gap-1 text-emerald-300 font-medium">
              <Calendar className="h-3 w-3 text-emerald-400" />
              {item.preferredDateTime}
            </span>
          )}
          <span className="flex items-center gap-1">
            <Clock className="h-3 w-3 text-mist-400" />
            {formatCreatedAt(item.createdAt)}
          </span>
          {item.routedTo && (
            <span className="text-sky-300 text-[10px] font-medium">
              Routed to {item.routedTo}
            </span>
          )}
          {item.status === 'Escalated' && (
            <span className="text-rose-300 text-[10px] font-semibold">
              Sent to GM
            </span>
          )}
        </div>
      </div>

      <div
        className="flex flex-wrap items-center gap-2 shrink-0 pt-2 sm:pt-0 border-t border-white/5 sm:border-t-0"
        onClick={(e) => e.stopPropagation()}
      >
        {!done && (
          <>
            <Button
              size="sm"
              variant="subtle"
              iconLeft={MessageSquare}
              onClick={onOpenMessages}
              className={cn(
                'text-xs rounded-xl',
                hasUnreadGuestMsg &&
                  'fd-msg-btn-glow !bg-cyan-500/20 !text-slate-900 dark:!text-cyan-50 !border-cyan-500/60 font-bold',
              )}
            >
              Msg
            </Button>
            <Button
              size="sm"
              variant="accent"
              iconLeft={CheckCircle2}
              onClick={onComplete}
              className="text-xs font-bold"
            >
              Mark Done
            </Button>
            <Button
              size="sm"
              variant="subtle"
              iconLeft={Route}
              onClick={onRoute}
              className="text-xs"
            >
              Route
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------- */
/* Case Details Drawer                                                   */
/* --------------------------------------------------------------------- */

function CaseDetailDrawer({
  item,
  onClose,
  onOpenMessages,
  onRoute,
  onEscalateGm,
  onComplete,
  onDelete,
  onOpenLightbox,
}: {
  item: FrontDeskRequestDto;
  onClose: () => void;
  onOpenMessages: () => void;
  onRoute: () => void;
  onEscalateGm: (reason?: string) => void;
  onComplete: () => void;
  onDelete: (item: FrontDeskRequestDto) => Promise<void>;
  onOpenLightbox: (attachments: FrontDeskAttachment[], index: number) => void;
}) {
  const [showEscalatePrompt, setShowEscalatePrompt] = useState(false);
  const [escalateInput, setEscalateInput] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const attachments = item.attachments ?? [];
  const history = item.history ?? [];
  const hasUnreadGuestMsg = Boolean(item.fdUnread && item.lastReplySender === 'guest');

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center p-2 sm:p-5 animate-fade-in"
      style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(4px)' }}
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Request Details: ${item.category}`}
        className="fd-dialog relative z-10 w-[95vw] sm:w-[85vw] md:w-[70vw] max-w-3xl h-[92vh] max-h-[92vh] rounded-3xl border border-white/10 bg-ink-950/95 shadow-2xl shadow-black/90 backdrop-blur-2xl flex flex-col overflow-hidden ring-1 ring-white/10"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-4 sm:px-5 py-3.5 sm:py-4 shrink-0 bg-white/[0.02]">
          <div className="min-w-0 flex items-center gap-2">
            {item.roomNumber && (
              <span className="px-2.5 py-0.5 rounded-lg text-xs font-black bg-cyan-500/15 text-cyan-300 border border-cyan-400/25 shrink-0">
                Room {item.roomNumber}
              </span>
            )}
            <h2 className="text-base font-bold text-white truncate">{item.category}</h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isDone(item) && (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-500/20 dark:text-rose-300 transition-colors cursor-pointer"
                aria-label="Delete completed request"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-mist-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              aria-label="Close details"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 no-scrollbar text-xs">
          {/* Guest Information */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3.5 sm:p-4 space-y-2.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <User className="h-3.5 w-3.5" /> Guest &amp; Stay Details
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-mist-300">
              <div>
                <span className="text-mist-400 text-[11px] block">Guest Name</span>
                <strong className="text-white text-xs">{item.guestName}</strong>
              </div>
              <div>
                <span className="text-mist-400 text-[11px] block">Room Number</span>
                <strong className="text-amber-300 text-xs">
                  {item.roomNumber ? `Room ${item.roomNumber}` : 'Walk-in'}
                </strong>
              </div>
              <div>
                <span className="text-mist-400 text-[11px] block">Contact</span>
                <span className="text-mist-200 text-xs break-all">
                  {item.guestPhone || item.guestEmail || '—'}
                </span>
              </div>
            </div>
          </div>

          {/* Request Inputs */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3.5 sm:p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-2 border-b border-white/5">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-mist-400 block">
                  Request Category
                </span>
                <span className="text-xs font-semibold text-white">{item.category}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-mist-400 block">
                  Preferred Date &amp; Time
                </span>
                <span className="text-xs font-semibold text-emerald-300">
                  {item.preferredDateTime || 'Immediately'}
                </span>
              </div>
            </div>

            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-mist-400 block mb-1">
                Description
              </span>
              <p className="text-sm text-white leading-relaxed whitespace-pre-wrap break-words">
                {item.description}
              </p>
            </div>

            {item.resolutionNotes && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-200 text-xs">
                <strong className="block text-emerald-300 font-semibold mb-0.5">Resolution Notes:</strong>
                {item.resolutionNotes}
              </div>
            )}
          </div>

          {/* Photo & Document Attachments */}
          {attachments.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3.5 sm:p-4 space-y-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Paperclip className="h-3.5 w-3.5" /> Photo &amp; Document Attachments ({attachments.length})
              </span>

              <div className="grid grid-cols-2 gap-3">
                {attachments.map((att, idx) => {
                  const isImage = (att.type || '').startsWith('image/') && Boolean(att.url);
                  return (
                    <div
                      key={att.id || `${att.name}-${idx}`}
                      onClick={() => onOpenLightbox(attachments, idx)}
                      className="group relative cursor-pointer overflow-hidden rounded-xl border border-white/10 bg-black/40 p-2 hover:border-amber-400/50 transition-all"
                    >
                      <div className="h-24 w-full rounded-lg bg-black/60 border border-white/5 flex items-center justify-center overflow-hidden relative">
                        {isImage ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={att.url} alt={att.name} className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex flex-col items-center justify-center text-sky-300 gap-1">
                            <FileText className="h-7 w-7" />
                            <span className="text-[10px] uppercase font-mono">
                              {(att.type || '').split('/')[1] || 'FILE'}
                            </span>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <span className="px-2 py-1 rounded-md bg-black/80 text-[10px] font-bold text-amber-300 flex items-center gap-1">
                            <Maximize2 className="h-3 w-3" /> Open
                          </span>
                        </div>
                      </div>
                      <div className="mt-1.5 min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{att.name}</p>
                        <p className="text-[10px] text-mist-400">{att.size || ''}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Timeline */}
          {history.length > 0 && (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3.5 sm:p-4 space-y-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-mist-400 flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" /> Timeline
              </span>
              <ol className="relative space-y-2.5 border-l border-white/15 pl-4 ml-2">
                {history.map((h, idx) => (
                  <li key={`${h.at}-${idx}`} className="relative">
                    <span className="absolute -left-[1.35rem] top-1 h-2.5 w-2.5 rounded-full border border-cyan-400 bg-ink-950" />
                    <p className="text-xs font-semibold text-white flex items-center gap-2 flex-wrap">
                      <span>{h.status}</span>
                      <span className="text-[10px] font-normal text-mist-400 font-mono">
                        · {h.at}
                        {h.actor ? ` · ${h.actor}` : ''}
                      </span>
                    </p>
                    {h.note && <p className="text-[11px] text-mist-300 mt-0.5 break-words">{h.note}</p>}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {showEscalatePrompt && (
            <div className="p-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 space-y-2.5">
              <span className="text-xs font-bold text-rose-300 block">
                Escalate to General Manager
              </span>
              <textarea
                rows={2}
                value={escalateInput}
                onChange={(e) => setEscalateInput(e.target.value)}
                placeholder="Reason or note for General Manager (optional)..."
                className="field w-full text-xs"
              />
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="subtle" onClick={() => setShowEscalatePrompt(false)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="accent"
                  onClick={() => {
                    onEscalateGm(escalateInput.trim() || undefined);
                    setShowEscalatePrompt(false);
                    setEscalateInput('');
                  }}
                >
                  Confirm Escalate GM
                </Button>
              </div>
            </div>
          )}

        </div>

        <div className="p-3.5 sm:p-4 border-t border-white/10 bg-white/[0.02] shrink-0 flex flex-wrap items-center justify-between gap-2">
          {!isDone(item) ? (
            <Button
              size="sm"
              variant="subtle"
              iconLeft={MessageSquare}
              onClick={onOpenMessages}
              className={cn(
                'text-xs rounded-xl',
                hasUnreadGuestMsg &&
                  'fd-msg-btn-glow !bg-cyan-500/20 !text-slate-900 dark:!text-cyan-50 !border-cyan-500/60 font-bold',
              )}
            >
              Msg
            </Button>
          ) : (
            <span className="text-[11px] font-medium text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              Completed
            </span>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button size="sm" variant="subtle" iconLeft={Route} onClick={onRoute}>
              Route
            </Button>
            {!isDone(item) && item.status !== 'Escalated' && (
              <Button
                size="sm"
                variant="subtle"
                iconLeft={ShieldAlert}
                onClick={() => setShowEscalatePrompt(true)}
              >
                Escalate GM
              </Button>
            )}
            {!isDone(item) && <Button size="sm" variant="accent" iconLeft={CheckCircle2} onClick={onComplete}>Mark Done</Button>}
          </div>
        </div>
      </aside>

      {showDeleteConfirm && (
        <div
          className="fixed inset-0 z-[1200] w-screen h-screen flex items-center justify-center p-4 animate-fade-in"
          style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(4px)' }}
          onClick={() => !deleting && setShowDeleteConfirm(false)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="Confirm delete completed request"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-slate-200 dark:border-white/15 bg-[#ffffff] dark:bg-[#1e1f25] p-5 shadow-2xl space-y-4 text-slate-900 dark:text-[#ffffff]"
          >
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/25">
                <Trash2 className="h-5 w-5" />
              </span>
              <div className="space-y-1">
                <h3 className="text-sm font-bold">Delete Completed Request</h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Are you sure you want to delete this completed request?
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setShowDeleteConfirm(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/15 bg-[#ffffff] dark:bg-white/5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try {
                    await onDelete(item);
                    setShowDeleteConfirm(false);
                  } catch {
                    // Error toast already shown by parent handler
                  } finally {
                    setDeleting(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-[#ffffff] text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

/* --------------------------------------------------------------------- */
/* Compact Message Modal                                                 */
/* --------------------------------------------------------------------- */

function MessageModal({
  item,
  highlightNewestGuestMessage = false,
  postRoutingDept,
  onClose,
  onSendReply,
  onFinishDone,
}: {
  item: FrontDeskRequestDto;
  highlightNewestGuestMessage?: boolean;
  postRoutingDept?: string | null;
  onClose: () => void;
  onSendReply: (text: string) => Promise<boolean>;
  onFinishDone?: () => Promise<void>;
}) {
  const isPostRouting = Boolean(postRoutingDept);
  const [replyInput, setReplyInput] = useState(
    postRoutingDept ? `Your request has been routed to ${postRoutingDept}.` : '',
  );
  const [sending, setSending] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [postRoutePhase, setPostRoutePhase] = useState<'compose' | 'done'>('compose');
  const [postRouteOutcome, setPostRouteOutcome] = useState<'sent' | 'skipped' | null>(null);
  const replies = item.replies ?? [];
  const threadEndRef = useRef<HTMLDivElement>(null);
  const lastGuestReplyId = [...replies].reverse().find((r) => r.sender === 'guest')?.id;

  useEffect(() => {
    if (highlightNewestGuestMessage) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [highlightNewestGuestMessage, replies.length]);

  // Block browser Back navigation until staff clicks Done in the mandatory post-routing flow
  useEffect(() => {
    if (!isPostRouting || typeof window === 'undefined') return;
    window.history.pushState({ fdPostRouteLock: true }, '');
    const handlePopState = () => {
      window.history.pushState({ fdPostRouteLock: true }, '');
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isPostRouting]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = replyInput.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const ok = await onSendReply(text);
      if (ok) {
        setReplyInput('');
        if (isPostRouting) {
          setPostRouteOutcome('sent');
          setPostRoutePhase('done');
        }
      }
    } finally {
      setSending(false);
    }
  }

  function handleSkip() {
    setPostRouteOutcome('skipped');
    setPostRoutePhase('done');
  }

  async function handleDone() {
    if (!onFinishDone || finishing) return;
    setFinishing(true);
    try {
      await onFinishDone();
    } finally {
      setFinishing(false);
    }
  }

  return (
    <Modal
      title={`${item.roomNumber ? `Room ${item.roomNumber} · ` : ''}${item.guestName}`}
      description={isPostRouting ? `Routed to ${postRoutingDept}` : item.category}
      onClose={onClose}
      dismissible={!isPostRouting}
      footer={
        isPostRouting && postRoutePhase === 'done' ? (
          <div className="flex w-full items-center justify-end">
            <Button
              type="button"
              size="sm"
              variant="accent"
              iconLeft={CheckCircle2}
              disabled={finishing}
              onClick={handleDone}
            >
              {finishing ? 'Completing...' : 'Done'}
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-3 text-xs">
        {isPostRouting && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] font-medium text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>
              {postRoutePhase === 'done'
                ? postRouteOutcome === 'sent'
                  ? `Message sent to ${item.guestName}. Click Done to complete this request.`
                  : `Skipped guest message. Click Done to complete this request.`
                : `Request routed to ${postRoutingDept}. Send an optional update message or click Skip / Cancel.`}
            </span>
          </div>
        )}

        {item.description && (
          <div
            className={cn(
              'rounded-xl border px-3 py-2 text-xs',
              highlightNewestGuestMessage && replies.length === 0
                ? 'border-amber-400/70 bg-amber-500/15 ring-2 ring-amber-400/40'
                : 'border-white/10 bg-white/[0.03]',
            )}
          >
            <div className="flex items-center justify-between text-[10px] text-mist-400 mb-0.5">
              <span className="font-semibold text-amber-300">
                {item.category} · Initial Request
              </span>
              <span>{formatCreatedAt(item.createdAt)}</span>
            </div>
            <p className="whitespace-pre-wrap break-words text-white/90">{item.description}</p>
          </div>
        )}

        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {replies.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 py-8 text-center text-mist-400">
              No messages yet. Write a message to the guest below.
            </div>
          ) : (
            replies.map((rep) => {
              const isHighlighted = highlightNewestGuestMessage && rep.id === lastGuestReplyId;
              return (
                <div
                  key={rep.id}
                  className={cn(
                    'p-2.5 rounded-xl border text-xs transition-all',
                    rep.sender === 'front_desk'
                      ? 'bg-sky-500/10 border-sky-400/30 text-white ml-6'
                      : 'bg-white/[0.05] border-white/10 text-white mr-6',
                    isHighlighted && 'border-amber-400/80 bg-amber-500/15 ring-2 ring-amber-400/40',
                  )}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] text-mist-400 mb-0.5">
                    <span className="font-bold text-cyan-300">
                      {rep.sender === 'front_desk' ? `${rep.senderName || 'Front Desk'} (Front Desk)` : rep.senderName}
                    </span>
                    <span>{rep.at}</span>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-white">{rep.text}</p>
                </div>
              );
            })
          )}
          <div ref={threadEndRef} />
        </div>

        {isDone(item) && !isPostRouting ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.07] px-3 py-2 text-[11px] font-medium text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>This request is completed. Past messages are read-only.</span>
          </div>
        ) : !(isPostRouting && postRoutePhase === 'done') && (
          <form onSubmit={handleSubmit} className="space-y-2.5 pt-2 border-t border-white/10">
            <input
              type="text"
              value={replyInput}
              onChange={(e) => setReplyInput(e.target.value)}
              placeholder="Write a message..."
              className="field w-full text-xs"
              disabled={sending}
            />
            <div className={cn('flex items-center gap-2', isPostRouting ? 'justify-between' : 'justify-end')}>
              {isPostRouting && (
                <Button
                  type="button"
                  size="sm"
                  variant="subtle"
                  disabled={sending}
                  onClick={handleSkip}
                >
                  Skip / Cancel
                </Button>
              )}
              <Button
                type="submit"
                size="sm"
                variant="accent"
                iconLeft={Send}
                disabled={!replyInput.trim() || sending}
              >
                {sending ? 'Sending...' : isPostRouting ? 'Send Message' : 'Send'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}

/* --------------------------------------------------------------------- */
/* Route Modal                                                           */
/* --------------------------------------------------------------------- */

const ROUTE_ROLE_LABEL: Record<RouteDept, string> = {
  housekeeping: 'Housekeeping Task Fulfiller',
  maintenance: 'Maintenance Task Fulfiller',
  room_service: 'F&B Supervisor',
  spa: 'Spa Task Fulfiller',
};

export interface MaintenanceRouteSubmission {
  roomNumber: string;
  category: string;
  subcategory?: string;
  title: string;
  description: string;
  priority: 'normal' | 'urgent';
  photoUrl?: string;
  visitTime: string;
  roomAccess: string;
  assigneeId?: number;
  assigneeName: string;
  routingInstructions: string;
}

export function RouteModal({
  item,
  title,
  slug,
  roomNumber,
  guestName,
  checkoutRaw,
  onConfirmRoute,
  onConfirmMaintenanceTask,
  onConfirmDiningOrder,
  onClose,
}: {
  item?: FrontDeskRequestDto;
  title?: string;
  slug: string;
  roomNumber?: string;
  guestName?: string;
  checkoutRaw?: string | null;
  onConfirmRoute: (payload: {
    action: 'ROUTE';
    routedTo: string;
    assigneeId?: number;
    assigneeName: string;
    routingInstructions: string;
    maintenanceCategory?: string;
    maintenanceSubcategory?: string;
    maintenanceDescription?: string;
    maintenancePriority?: 'normal' | 'urgent';
    maintenancePhotoUrl?: string;
    maintenanceVisitTime?: string;
    maintenanceRoomAccess?: string;
    diningItems?: { dishId?: string; name: string; qty: number; price: number }[];
    diningTaxAmount?: number;
    diningNotes?: string;
    diningRequestedServiceAt?: string;
  }) => void;
  onConfirmMaintenanceTask?: (payload: MaintenanceRouteSubmission) => Promise<void>;
  onConfirmDiningOrder?: (payload: DiningOrderSubmission) => Promise<void>;
  onClose: () => void;
}) {
  const { state } = useDemo();
  const isLight = state.theme === 'light';
  const [dept, setDept] = useState<RouteDept | null>(null);
  const [staffList, setStaffList] = useState<RoutingStaffDto[]>([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [selectedStaff, setSelectedStaff] = useState<RoutingStaffDto | null>(null);
  const [instructions, setInstructions] = useState('');
  const [maintForm, setMaintForm] = useState<MaintenanceTaskFormValue>(() =>
    createInitialMaintenanceFormValue(
      item?.description || '',
      item && isVipRequest(item) ? 'urgent' : 'normal',
    ),
  );
  const [maintShowErrors, setMaintShowErrors] = useState(false);
  const [maintError, setMaintError] = useState<string | null>(null);
  const [diningDraft, setDiningDraft] = useState<DiningOrderDraftState>(() =>
    createInitialDiningOrderDraft(item?.description || ''),
  );
  const [diningError, setDiningError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const effectiveRoomNo = (roomNumber || item?.roomNumber || '').trim();
  const effectiveGuestName = (guestName || item?.guestName || '').trim();
  const isMaintenance = dept === 'maintenance';
  const isDining = dept === 'room_service';

  const {
    menu: diningMenu,
    categories: diningCategories,
    gstPercent: diningGstPercent,
    loading: diningMenuLoading,
  } = useDiningMenuData(slug, isDining);
  const diningTotals = computeDiningTotals(diningDraft.cartLines, diningGstPercent);

  useEffect(() => {
    if (dept !== 'maintenance') {
      setStaffList([]);
      setStaffLoading(false);
      setStaffError(null);
      setSelectedStaff(null);
      return;
    }
    let active = true;
    setStaffLoading(true);
    setStaffError(null);
    setSelectedStaff(null);
    fetchRoutingStaff(slug, 'maintenance')
      .then((rows) => {
        if (!active) return;
        const list = Array.isArray(rows) ? rows : [];
        const sorted = [...list].sort((a, b) => {
          const aOn = a.onDuty !== false && (a.dutyStatus || 'ON_DUTY').toUpperCase() === 'ON_DUTY';
          const bOn = b.onDuty !== false && (b.dutyStatus || 'ON_DUTY').toUpperCase() === 'ON_DUTY';
          if (aOn !== bOn) return aOn ? -1 : 1;
          return a.fullName.localeCompare(b.fullName);
        });
        setStaffList(sorted);
        const onDutyList = sorted.filter(
          (m) => m.onDuty !== false && (m.dutyStatus || 'ON_DUTY').toUpperCase() === 'ON_DUTY',
        );
        if (onDutyList.length === 1) {
          setSelectedStaff(onDutyList[0]);
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setStaffList([]);
        setStaffError(err instanceof Error ? err.message : 'Unable to load department staff.');
      })
      .finally(() => {
        if (active) setStaffLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, dept]);

  async function submitRoute() {
    if (submitting || !dept) return;
    const validSelected =
      selectedStaff &&
      selectedStaff.onDuty !== false &&
      (selectedStaff.dutyStatus || 'ON_DUTY').toUpperCase() === 'ON_DUTY'
        ? selectedStaff
        : null;

    if (isMaintenance) {
      setMaintShowErrors(true);
      setMaintError(null);
      const err = validateMaintenanceFormValue(maintForm);
      if (err) {
        setMaintError(err);
        return;
      }
      const selectedCat = getMaintenanceCategoryById(maintForm.categoryId);
      if (!selectedCat) {
        setMaintError('Please select what needs attention.');
        return;
      }
      const visitTime = getMaintenanceVisitTimeDisplay(maintForm);
      const roomAccessLabel = getMaintenanceRoomAccessDisplay(maintForm.roomAccess);
      const extraNote = instructions.trim();
      const baseDescription = buildMaintenanceDescription(maintForm);
      const fullDescription = extraNote
        ? `${baseDescription}\n\nFront Desk Instructions: ${extraNote}`
        : baseDescription;

      if (onConfirmMaintenanceTask) {
        if (!effectiveRoomNo) {
          setMaintError('Room number is required for Maintenance tasks.');
          return;
        }
        setSubmitting(true);
        try {
          await onConfirmMaintenanceTask({
            roomNumber: effectiveRoomNo,
            category: selectedCat.name,
            subcategory: maintForm.subcategory || undefined,
            title: buildMaintenanceTitle(maintForm),
            description: fullDescription.slice(0, 2000),
            priority: maintForm.priority,
            photoUrl: maintForm.photos[0] || undefined,
            visitTime,
            roomAccess: roomAccessLabel,
            ...(validSelected ? { assigneeId: validSelected.id } : {}),
            assigneeName: validSelected?.fullName ?? '',
            routingInstructions: extraNote,
          });
          onClose();
        } catch (error) {
          setMaintError(error instanceof Error ? error.message : 'Could not assign maintenance task.');
        } finally {
          setSubmitting(false);
        }
        return;
      }

      onConfirmRoute({
        action: 'ROUTE',
        routedTo: ROUTE_LABEL[dept],
        ...(validSelected ? { assigneeId: validSelected.id } : {}),
        assigneeName: validSelected?.fullName ?? '',
        routingInstructions: extraNote,
        maintenanceCategory: selectedCat.name,
        maintenanceSubcategory: maintForm.subcategory || undefined,
        maintenanceDescription: maintForm.description.trim(),
        maintenancePriority: maintForm.priority,
        maintenancePhotoUrl: maintForm.photos[0] || undefined,
        maintenanceVisitTime: visitTime,
        maintenanceRoomAccess: roomAccessLabel,
      });
      onClose();
      return;
    }

    if (isDining) {
      setDiningError(null);
      const { submission, error } = buildDiningOrderSubmission(
        diningDraft,
        effectiveRoomNo,
        effectiveGuestName,
        diningGstPercent,
      );
      if (error || !submission) {
        setDiningError(error || 'Please add at least one dish to route to Dining.');
        return;
      }

      if (onConfirmDiningOrder) {
        setSubmitting(true);
        try {
          await onConfirmDiningOrder(submission);
          onClose();
        } catch (err) {
          setDiningError(err instanceof Error ? err.message : 'Could not place dining order.');
        } finally {
          setSubmitting(false);
        }
        return;
      }

      onConfirmRoute({
        action: 'ROUTE',
        routedTo: ROUTE_LABEL[dept],
        assigneeName: '',
        routingInstructions: diningDraft.kitchenInstructions.trim(),
        diningItems: submission.items,
        diningTaxAmount: submission.taxAmount,
        diningNotes: submission.notes,
        diningRequestedServiceAt: submission.requestedServiceAt,
      });
      onClose();
      return;
    }

    onConfirmRoute({
      action: 'ROUTE',
      routedTo: ROUTE_LABEL[dept],
      ...(validSelected ? { assigneeId: validSelected.id } : {}),
      assigneeName: validSelected?.fullName ?? '',
      routingInstructions: instructions.trim(),
    });
    onClose();
  }

  const baseTitle = title ?? `Route Request · ${item?.category ?? 'Request'}`;
  const modalTitle = isMaintenance
    ? `Maintenance · ${effectiveRoomNo ? `Room ${effectiveRoomNo}` : 'Request'}`
    : isDining
      ? `Food & Beverage · ${effectiveRoomNo ? `Room ${effectiveRoomNo}` : 'Order'}`
      : baseTitle;

  const backToPicker = () => {
    if (submitting) return;
    setDept(null);
    setMaintError(null);
    setMaintShowErrors(false);
    setDiningError(null);
  };

  const deptCards: {
    key: RouteDept;
    label: string;
    subtitle: string;
    icon: typeof Wrench;
    enabled: boolean;
    accentLight: string;
    accentDark: string;
  }[] = [
    {
      key: 'housekeeping',
      label: ROUTE_LABEL.housekeeping,
      subtitle: 'Dedicated form coming soon',
      icon: Sparkles,
      enabled: false,
      accentLight: 'bg-slate-100 text-slate-400 border-slate-200',
      accentDark: 'bg-white/5 text-slate-500 border-white/10',
    },
    {
      key: 'maintenance',
      label: ROUTE_LABEL.maintenance,
      subtitle: 'AC, plumbing, electrical & repairs',
      icon: Wrench,
      enabled: true,
      accentLight: 'bg-cyan-50 text-cyan-700 border-cyan-200',
      accentDark: 'bg-cyan-500/15 text-cyan-300 border-cyan-400/30',
    },
    {
      key: 'room_service',
      label: ROUTE_LABEL.room_service,
      subtitle: 'Live dining menu & order routing',
      icon: UtensilsCrossed,
      enabled: true,
      accentLight: 'bg-amber-50 text-amber-700 border-amber-200',
      accentDark: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
    },
    {
      key: 'spa',
      label: ROUTE_LABEL.spa,
      subtitle: 'Dedicated form coming soon',
      icon: Flower2,
      enabled: false,
      accentLight: 'bg-slate-100 text-slate-400 border-slate-200',
      accentDark: 'bg-white/5 text-slate-500 border-white/10',
    },
  ];

  return (
    <Modal
      title={modalTitle}
      description={
        !dept
          ? effectiveRoomNo
            ? `Select a department for Room ${effectiveRoomNo}${effectiveGuestName ? ` (${effectiveGuestName})` : ''}`
            : 'Select a department to continue'
          : undefined
      }
      onClose={onClose}
      maxWidthClassName={isDining ? 'max-w-3xl' : isMaintenance ? 'max-w-2xl' : 'max-w-md'}
      dismissible={!submitting}
      headerLeft={
        dept ? (
          <button
            type="button"
            onClick={backToPicker}
            disabled={submitting}
            aria-label="Back to department selection"
            title="Back to departments"
            className={cn(
              'grid h-8 w-8 shrink-0 place-items-center rounded-xl border transition cursor-pointer disabled:opacity-50',
              isLight
                ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                : 'border-white/10 bg-white/[0.05] text-mist-200 hover:bg-white/10 hover:text-[#ffffff]',
            )}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
          </button>
        ) : undefined
      }
      footer={
        !dept ? (
          <div className="flex w-full items-center justify-end">
            <button
              type="button"
              onClick={onClose}
              className={cn(
                'px-4 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer',
                isLight
                  ? 'border-slate-300 bg-[#ffffff] text-slate-700 hover:bg-slate-100'
                  : 'border-white/15 bg-white/[0.04] text-mist-200 hover:bg-white/10 hover:text-[#ffffff]',
              )}
            >
              Cancel
            </button>
          </div>
        ) : isDining ? (
          <div className="flex w-full items-center justify-between gap-2">
            {diningDraft.step === 1 ? (
              <button
                type="button"
                onClick={backToPicker}
                disabled={submitting}
                className={cn(
                  'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer disabled:opacity-50',
                  isLight
                    ? 'border-slate-300 bg-[#ffffff] text-slate-700 hover:bg-slate-100'
                    : 'border-white/15 bg-white/[0.04] text-mist-200 hover:bg-white/10',
                )}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Departments</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setDiningDraft({ ...diningDraft, step: (diningDraft.step - 1) as 1 | 2 })}
                disabled={submitting}
                className={cn(
                  'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer disabled:opacity-50',
                  isLight
                    ? 'border-slate-300 bg-[#ffffff] text-slate-700 hover:bg-slate-100'
                    : 'border-white/15 bg-white/[0.04] text-mist-200 hover:bg-white/10',
                )}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back</span>
              </button>
            )}

            {diningDraft.step === 1 && (
              <button
                type="button"
                disabled={diningTotals.totalQty === 0}
                onClick={() => setDiningDraft({ ...diningDraft, step: 2 })}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#040d1a] text-xs font-bold shadow-sm transition active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>Continue to Cart{diningTotals.totalQty > 0 ? ` (${diningTotals.totalQty})` : ''}</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
            {diningDraft.step === 2 && (
              <button
                type="button"
                disabled={diningTotals.totalQty === 0}
                onClick={() => {
                  const { error } = buildDiningOrderSubmission(
                    diningDraft,
                    effectiveRoomNo,
                    effectiveGuestName,
                    diningGstPercent,
                  );
                  if (error) {
                    setDiningError(error);
                    return;
                  }
                  setDiningError(null);
                  setDiningDraft({ ...diningDraft, step: 3 });
                }}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#040d1a] text-xs font-bold shadow-sm transition active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>Review Order · ₹{diningTotals.finalAmount}</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
            {diningDraft.step === 3 && (
              <button
                type="button"
                onClick={() => void submitRoute()}
                disabled={submitting || diningTotals.totalQty === 0}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-[#ffffff] text-xs font-bold shadow-sm transition active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <Route className="h-3.5 w-3.5" />
                <span>{submitting ? 'Routing...' : `Confirm Order · ₹${diningTotals.finalAmount}`}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="flex w-full items-center justify-between gap-2">
            <button
              type="button"
              onClick={backToPicker}
              disabled={submitting}
              className={cn(
                'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer disabled:opacity-50',
                isLight
                  ? 'border-slate-300 bg-[#ffffff] text-slate-700 hover:bg-slate-100'
                  : 'border-white/15 bg-white/[0.04] text-mist-200 hover:bg-white/10',
              )}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Departments</span>
            </button>
            <button
              type="button"
              onClick={() => void submitRoute()}
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-[#ffffff] text-xs font-bold shadow-sm transition active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <Route className="h-3.5 w-3.5" />
              <span>{submitting ? 'Routing...' : 'Confirm Routing'}</span>
            </button>
          </div>
        )
      }
    >
      <div className="space-y-4 text-xs">
        {/* Compact Initial 4-Department Picker Card ONLY */}
        {!dept && (
          <div className="grid grid-cols-1 gap-2.5">
            {deptCards.map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.key}
                  type="button"
                  disabled={!card.enabled}
                  aria-disabled={!card.enabled}
                  onClick={() => {
                    if (!card.enabled) return;
                    setDept(card.key);
                    setMaintError(null);
                    setMaintShowErrors(false);
                    setDiningError(null);
                  }}
                  className={cn(
                    'w-full flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition',
                    !card.enabled
                      ? isLight
                        ? 'opacity-60 cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400'
                        : 'opacity-50 cursor-not-allowed border-white/10 bg-white/[0.02] text-slate-400'
                      : isLight
                        ? 'cursor-pointer border-slate-200 bg-[#ffffff] text-slate-900 hover:border-cyan-500/60 hover:bg-slate-50 hover:shadow-sm'
                        : 'cursor-pointer border-white/10 bg-white/[0.03] text-[#ffffff] hover:border-cyan-400/50 hover:bg-white/[0.07]',
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={cn(
                        'grid h-10 w-10 shrink-0 place-items-center rounded-xl border',
                        isLight ? card.accentLight : card.accentDark,
                      )}
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate">{card.label}</p>
                      <p className={cn('text-[11px] truncate', isLight ? 'text-slate-500' : 'text-mist-400')}>
                        {card.subtitle}
                      </p>
                    </div>
                  </div>
                  {card.enabled ? (
                    <ChevronRight className={cn('h-4 w-4 shrink-0', isLight ? 'text-slate-400' : 'text-mist-400')} />
                  ) : (
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold shrink-0',
                        isLight
                          ? 'border-slate-200 bg-slate-100 text-slate-500'
                          : 'border-white/10 bg-white/5 text-slate-400',
                      )}
                    >
                      Coming Soon
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Inline Maintenance Form (Strictly when Maintenance is selected) */}
        {isMaintenance && (
          <div
            className={cn(
              'rounded-2xl border p-3.5 sm:p-4 space-y-3.5',
              isLight
                ? 'border-cyan-200/80 bg-slate-50/70'
                : 'border-cyan-400/20 bg-white/[0.02]',
            )}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-white/10">
              <span
                className={cn(
                  'text-[11px] font-bold uppercase tracking-wider',
                  isLight ? 'text-cyan-800' : 'text-cyan-300',
                )}
              >
                Maintenance Request Details
              </span>
              <span
                className={cn(
                  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold',
                  isLight
                    ? 'border-slate-200 bg-[#ffffff] text-slate-700'
                    : 'border-white/10 bg-ink-950 text-mist-200',
                )}
              >
                {effectiveRoomNo ? `Room ${effectiveRoomNo}` : 'General Area'}
                {effectiveGuestName ? ` (${effectiveGuestName})` : ''}
              </span>
            </div>

            {maintError && (
              <div
                className={cn(
                  'rounded-xl border px-3 py-2 text-[11px] font-medium',
                  isLight
                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-300',
                )}
              >
                {maintError}
              </div>
            )}

            <MaintenanceTaskFields
              value={maintForm}
              onChange={(next) => {
                setMaintForm(next);
                if (maintError) setMaintError(null);
              }}
              isLight={isLight}
              checkoutRaw={checkoutRaw}
              showErrors={maintShowErrors}
              compact
            />
          </div>
        )}

        {/* Inline Dining Order Flow (Strictly when Food & Beverage / Dining is selected — NO Task Fulfiller selector) */}
        {isDining && (
          <div
            className={cn(
              'rounded-2xl border p-3.5 sm:p-4 space-y-3.5',
              isLight
                ? 'border-amber-200/80 bg-slate-50/70'
                : 'border-amber-400/20 bg-white/[0.02]',
            )}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-white/10">
              <span
                className={cn(
                  'text-[11px] font-bold uppercase tracking-wider',
                  isLight ? 'text-amber-800' : 'text-amber-300',
                )}
              >
                Dining Order · Supervisor Queue
              </span>
              <span
                className={cn(
                  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold',
                  isLight
                    ? 'border-slate-200 bg-[#ffffff] text-slate-700'
                    : 'border-white/10 bg-ink-950 text-mist-200',
                )}
              >
                {effectiveRoomNo ? `Room ${effectiveRoomNo}` : 'General Area'}
                {effectiveGuestName ? ` (${effectiveGuestName})` : ''}
              </span>
            </div>

            <InlineDiningOrderFlow
              draft={diningDraft}
              onChange={setDiningDraft}
              menu={diningMenu}
              categories={diningCategories}
              gstPercent={diningGstPercent}
              loadingMenu={diningMenuLoading}
              roomNumber={effectiveRoomNo}
              guestName={effectiveGuestName}
              isLight={isLight}
              error={diningError}
              onClearError={() => setDiningError(null)}
            />
          </div>
        )}

        {isMaintenance && (
        <>
        <div>
          <FieldLabel>
            Assign Staff · {ROUTE_ROLE_LABEL.maintenance}
          </FieldLabel>

          {staffError && (
            <p className="mt-1 text-[11px] font-medium text-rose-500 dark:text-rose-400">
              {staffError}
            </p>
          )}

          <div className="mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-slate-200 dark:border-white/15 bg-[#ffffff] dark:bg-ink-950/95 p-1.5 shadow-sm space-y-1.5">
            {staffLoading ? (
              <p className="px-3 py-3 text-[11px] text-slate-500 dark:text-mist-400">
                Loading department staff...
              </p>
            ) : staffList.length === 0 ? (
              <p className="px-3 py-3 text-[11px] text-slate-500 dark:text-mist-400">
                {staffError
                  ? staffError
                  : `No active ${ROUTE_ROLE_LABEL.maintenance} accounts found for this hotel. Request will route to the department queue.`}
              </p>
            ) : (
              staffList.map((member) => {
                const duty = (member.dutyStatus || 'ON_DUTY').toUpperCase();
                const isOnDuty = member.onDuty !== false && duty === 'ON_DUTY';
                const isSelected = isOnDuty && selectedStaff?.id === member.id;
                const taskCount = typeof member.activeTasks === 'number' ? member.activeTasks : 0;
                const statusLabel = isOnDuty
                  ? 'On Duty'
                  : duty === 'ON_BREAK'
                    ? 'On Break'
                    : 'Off Duty';

                return (
                  <button
                    key={member.id}
                    type="button"
                    disabled={!isOnDuty}
                    aria-disabled={!isOnDuty}
                    aria-pressed={isSelected}
                    onClick={() => {
                      if (!isOnDuty) return;
                      setSelectedStaff((prev) => (prev?.id === member.id ? null : member));
                    }}
                    className={cn(
                      'w-full flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left text-xs transition',
                      !isOnDuty
                        ? 'opacity-50 blur-[0.3px] cursor-not-allowed border-slate-200/80 dark:border-white/5 bg-slate-50 dark:bg-white/[0.02] text-slate-500 dark:text-mist-400 select-none'
                        : isSelected
                          ? 'border-cyan-500/60 bg-cyan-500/15 text-slate-900 dark:text-[#ffffff] font-semibold cursor-pointer ring-1 ring-cyan-400/40'
                          : 'border-slate-200 dark:border-white/10 bg-[#ffffff] dark:bg-white/[0.03] text-slate-800 dark:text-mist-200 hover:border-cyan-400/50 hover:bg-slate-50 dark:hover:bg-white/[0.06] cursor-pointer',
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold truncate">{member.fullName}</p>
                      <p className="text-[10px] font-mono text-slate-500 dark:text-mist-400 truncate mt-0.5">
                        {member.employeeCode || member.role}
                        {member.departmentName ? ` · ${member.departmentName}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={cn(
                          'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold',
                          isOnDuty
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/30'
                            : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-white/5 dark:text-slate-400 dark:border-white/10',
                        )}
                      >
                        {statusLabel}
                      </span>
                      <span
                        className={cn(
                          'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold font-mono',
                          taskCount === 0
                            ? 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-400/30'
                            : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/30',
                        )}
                      >
                        {taskCount} {taskCount === 1 ? 'Task' : 'Tasks'}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div>
          <FieldLabel htmlFor="route-instructions">Routing Instructions</FieldLabel>
          <textarea
            id="route-instructions"
            rows={2}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Staff notes or instructions..."
            className="field w-full mt-1.5 resize-none text-xs"
          />
        </div>
        </>
        )}
      </div>
    </Modal>
  );
}

/* --------------------------------------------------------------------- */
/* Lightbox for Real Uploaded Attachments                                */
/* --------------------------------------------------------------------- */

function EnlargedLightboxModal({
  attachments,
  currentIndex,
  onClose,
  onNavigate,
}: {
  attachments: FrontDeskAttachment[];
  currentIndex: number;
  onClose: () => void;
  onNavigate: (newIndex: number) => void;
}) {
  const current = attachments[currentIndex] || attachments[0];
  if (!current) return null;
  const isImage = (current.type || '').startsWith('image/') && Boolean(current.url);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md animate-fade-in">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Attachment: ${current.name}`}
        className="relative z-10 w-full max-w-3xl rounded-3xl border border-white/15 bg-ink-950 p-4 sm:p-5 shadow-2xl flex flex-col gap-4"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white flex items-center gap-2 truncate">
              <Eye className="h-4 w-4 text-amber-400" />
              <span>{current.name}</span>
            </h3>
            <p className="text-xs text-mist-400">
              {current.size || ''} · {currentIndex + 1} of {attachments.length}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {current.url && (
              <a
                href={current.url}
                download={current.name}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-1.5 text-xs font-semibold text-mist-200 hover:text-white hover:bg-white/10"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-mist-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              aria-label="Close preview"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="relative h-72 sm:h-96 w-full rounded-2xl bg-black/60 border border-white/10 flex items-center justify-center overflow-hidden">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={current.url} alt={current.name} className="max-h-full max-w-full object-contain" />
          ) : (
            <div className="flex flex-col items-center gap-3 text-mist-300">
              <FileText className="h-14 w-14 text-sky-400" />
              <p className="text-sm font-semibold text-white">{current.name}</p>
              {current.url && (
                <a
                  href={current.url}
                  download={current.name}
                  className="px-4 py-2 rounded-xl bg-amber-400 text-ink-950 text-xs font-bold"
                >
                  Download Document
                </a>
              )}
            </div>
          )}

          {attachments.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => onNavigate((currentIndex - 1 + attachments.length) % attachments.length)}
                className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/70 border border-white/20 text-white hover:bg-black cursor-pointer"
                aria-label="Previous attachment"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate((currentIndex + 1) % attachments.length)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/70 border border-white/20 text-white hover:bg-black cursor-pointer"
                aria-label="Next attachment"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------- */
/* Manage Request Categories Modal (Synced with Guest Portal)            */
/* --------------------------------------------------------------------- */

function ManageCategoriesModal({
  slug,
  categories,
  onCategoriesChanged,
  onNotify,
  onClose,
}: {
  slug: string;
  categories: RequestCategoryDto[];
  onCategoriesChanged: (next: RequestCategoryDto[]) => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}) {
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<RequestCategoryDto | null>(null);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const clean = newName.trim();
    if (clean.length < 2) {
      setError('Enter at least 2 characters for the category.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await addHotelRequestCategory(slug, clean);
      const next = [...categories, created].sort((a, b) => a.name.localeCompare(b.name));
      onCategoriesChanged(next);
      setNewName('');
      onNotify(`Category "${created.name}" added.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add category.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete(cat: RequestCategoryDto) {
    setBusy(true);
    setError(null);
    try {
      await deleteHotelRequestCategory(slug, cat.id);
      const next = categories.filter((c) => c.id !== cat.id);
      onCategoriesChanged(next);
      setPendingDelete(null);
      onNotify(`Category "${cat.name}" removed.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete category.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Request Categories" onClose={onClose}>
      <div className="space-y-4 text-xs">
        <form onSubmit={handleAdd} className="flex items-center gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Add category (e.g. Airport Pickup)"
            className="field flex-1"
            disabled={busy}
          />
          <Button type="submit" size="sm" variant="accent" iconLeft={Plus} disabled={busy || !newName.trim()}>
            Add
          </Button>
        </form>

        {error && (
          <p role="alert" className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
            {error}
          </p>
        )}

        <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
          {categories.length === 0 ? (
            <p className="text-center text-mist-400 py-4">No request categories added yet.</p>
          ) : (
            categories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2"
              >
                <span className="font-medium text-white truncate">{cat.name}</span>
                {pendingDelete?.id === cat.id ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="accent"
                      disabled={busy}
                      onClick={() => void confirmDelete(cat)}
                      className="text-[11px] bg-rose-500 hover:bg-rose-400 text-white"
                    >
                      Confirm
                    </Button>
                    <Button
                      size="sm"
                      variant="subtle"
                      disabled={busy}
                      onClick={() => setPendingDelete(null)}
                      className="text-[11px]"
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setPendingDelete(cat)}
                    className="p-1.5 rounded-lg text-mist-400 hover:text-rose-400 hover:bg-rose-500/15 transition cursor-pointer shrink-0"
                    title={`Remove ${cat.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}

/* --------------------------------------------------------------------- */
/* + New Case Dialog                                                     */
/* --------------------------------------------------------------------- */

function NewCaseDialog({
  slug,
  categories,
  onCreated,
  onClose,
}: {
  slug: string;
  categories: RequestCategoryDto[];
  onCreated: (created: FrontDeskRequestDto) => void;
  onClose: () => void;
}) {
  const { state } = useDemo();
  const inHouse = (state.frontDesk?.stays ?? []).filter((st) => st.status === 'in_house');

  const [roomNumber, setRoomNumber] = useState('');
  const [guestName, setGuestName] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [attachments, setAttachments] = useState<FrontDeskAttachment[]>([]);
  const [tried, setTried] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (categories.length > 0 && (!category || !categories.some((c) => c.name === category))) {
      setCategory(categories[0].name);
    }
  }, [categories, category]);

  useEffect(() => {
    if (inHouse.length > 0 && !inHouse.some((st) => st.room === roomNumber)) {
      setRoomNumber(inHouse[0].room);
      setGuestName(inHouse[0].guest);
    } else if (inHouse.length === 0 && roomNumber) {
      setRoomNumber('');
      setGuestName('');
    }
  }, [inHouse, roomNumber]);

  const roomOk = Boolean(roomNumber && inHouse.some((st) => st.room === roomNumber));
  const guestOk = guestName.trim().length >= 2;
  const descOk = description.trim().length >= 2;
  const categoryOk = (category || categories[0]?.name || '').trim().length > 0;

  function pickRoom(no: string) {
    setRoomNumber(no);
    const stay = inHouse.find((st) => st.room === no);
    if (stay) setGuestName(stay.guest);
  }

  async function submit() {
    setTried(true);
    if (!roomOk || !guestOk || !descOk || !categoryOk || submitting) return;

    setSubmitting(true);
    setError(null);
    try {
      const created = await createStaffFrontDeskCase(slug, {
        roomNumber,
        guestName: guestName.trim(),
        category: category || categories[0]?.name || 'Special Assistance',
        preferredDateTime: 'Immediately',
        description: description.trim(),
        attachments,
      });
      onCreated(created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create case.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title="New Front Desk Case"
      onClose={onClose}
      footer={
        <>
          <Button variant="subtle" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="accent"
            iconLeft={ClipboardPlus}
            onClick={() => void submit()}
            disabled={submitting}
          >
            {submitting ? 'Creating...' : 'Create Case'}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        <div>
          <FieldLabel htmlFor="case-room">Occupied Room *</FieldLabel>
          <select
            id="case-room"
            value={roomNumber}
            onChange={(e) => pickRoom(e.target.value)}
            className="field w-full"
            aria-invalid={tried && !roomOk}
            disabled={inHouse.length === 0}
          >
            {inHouse.length === 0 ? (
              <option value="">No occupied rooms currently in-house</option>
            ) : (
              inHouse.map((st) => (
                <option key={st.id} value={st.room}>
                  Room {st.room} · {st.guest}
                </option>
              ))
            )}
          </select>
          {tried && !roomOk && (
            <p className="mt-1 text-xs text-rose-400">Select a currently occupied room.</p>
          )}
        </div>

        <div>
          <FieldLabel htmlFor="case-guest">Guest Name *</FieldLabel>
          <input
            id="case-guest"
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            placeholder="e.g. Anya Sharma"
            className="field w-full"
            aria-invalid={tried && !guestOk}
          />
          {tried && !guestOk && <p className="mt-1 text-xs text-rose-400">Enter guest name.</p>}
        </div>

        <div>
          <FieldLabel htmlFor="case-category">Request Category *</FieldLabel>
          <select
            id="case-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="field w-full"
            aria-invalid={tried && !categoryOk}
          >
            {categories.length === 0 ? (
              <option value="">No categories configured</option>
            ) : (
              categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))
            )}
          </select>
          {tried && !categoryOk && (
            <p className="mt-1 text-xs text-rose-400">Select a request category.</p>
          )}
        </div>

        <div>
          <FieldLabel htmlFor="case-desc">Description *</FieldLabel>
          <textarea
            id="case-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the guest request or case details..."
            className="field w-full"
            aria-invalid={tried && !descOk}
          />
          {tried && !descOk && (
            <p className="mt-1 text-xs text-rose-400">Enter a description.</p>
          )}
        </div>

        <RequestAttachmentUploader attachments={attachments} onChange={setAttachments} />

        {error && (
          <p role="alert" className="text-xs text-rose-400">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
