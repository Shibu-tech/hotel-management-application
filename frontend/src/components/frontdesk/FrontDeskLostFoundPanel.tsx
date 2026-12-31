'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  PackageSearch,
  EyeOff,
  CheckCircle2,
  Clock,
  Search,
  Plus,
  UserCheck,
  HelpCircle,
  Trash2,
  ChevronDown,
  ChevronRight,
  Camera,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Panel';
import { FieldLabel, Modal } from '@/components/frontdesk/Modal';
import { MaterialTimePickerModal } from '@/components/frontdesk/MaterialTimePickerModal';
import { PastDatePicker, formatPastDateLabel, toLocalDateIso } from '@/components/shared/PastDatePicker';
import { LostFoundManager } from '@/components/staff/LostFoundManager';
import { createHotelGuestLostReport } from '@/lib/lostFoundApi';
import {
  DEFAULT_LOST_FOUND_LOCATIONS,
  loadLostFoundLocations,
  saveLostFoundLocations,
  subscribeLostFoundLocations,
} from '@/lib/lostFoundLocations';
import { useDemo } from '@/lib/store';
import { lostFoundSeed } from '@/lib/mockData';
import type {
  GuestLostItemRecord,
  LostFoundClaim,
  LostFoundItem,
  LostItemLifecycleStatus,
} from '@/types/demo';

export type { LostItemLifecycleStatus };

const REPORT_ITEM_CATEGORIES = [
  'Electronics & Gadgets',
  'Wallets, Purses & Bags',
  'Jewelry & Watches',
  'Clothing & Accessories',
  'Keys, Access Cards & IDs',
  'Travel Documents & Passports',
  'Eyewear & Sunglasses',
  'Personal Accessories & Toys',
  'Other Items',
];

const REPORT_PRESET_LOCATIONS = DEFAULT_LOST_FOUND_LOCATIONS;

const INITIAL_CLAIMS: LostFoundClaim[] = [
  {
    id: 'cl-1',
    itemId: 'lf1',
    itemName: 'Phone charger (USB-C)',
    guestName: 'Hannah Weiss',
    room: '127',
    claimedDate: 'Today, 09:45',
    status: 'pending_verification',
    idType: 'National ID Verified in PMS',
  },
  {
    id: 'cl-2',
    itemId: 'lf2',
    itemName: 'Sunglasses, tortoiseshell frame',
    guestName: 'Carlos Rossi',
    room: '305',
    claimedDate: 'Today, 11:10',
    status: 'pending_verification',
    idType: 'Passport Verification Required',
  },
];

const INITIAL_STATUS_MAP: Record<string, LostItemLifecycleStatus> = {
  lf1: 'Unclaimed',
  lf2: 'Unclaimed',
  lf3: 'Unclaimed',
};

const getEffectiveItemStatus = (
  item: LostFoundItem,
  statusMap: Record<string, LostItemLifecycleStatus>,
): 'Claimed' | 'Unclaimed' => {
  const raw = statusMap[item.id] ?? item.lifecycleStatus;
  if (raw === 'Claimed' || raw === 'Verified & Returned to Guest') {
    return 'Claimed';
  }
  return 'Unclaimed';
};

export function FrontDeskLostFoundPanel({ onOpenRequests }: { onOpenRequests?: () => void }) {
  const {
    state,
    currentHotelSlug,
    lostFoundBackendConnected,
    syncLostFound,
    notify,
    submitGuestLostItemReport,
    updateLostFoundItemStatus,
    releaseLostFoundClaim,
    deleteLostFoundItem,
    updateGuestLostReportStatus,
    deleteGuestLostReport,
  } = useDemo();
  const isDemoHotel = !currentHotelSlug || currentHotelSlug === 'grand-adp';
  const isLight = state.theme === 'light';
  const [activeTab, setActiveTab] = useState<'claims' | 'reports' | 'all_items'>('claims');
  const [claimView, setClaimView] = useState<'action' | 'done' | 'all'>('action');
  const [reportView, setReportView] = useState<'active' | 'history'>('active');
  const [itemView, setItemView] = useState<'all' | 'active' | 'completed'>('all');
  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);
  const [isReportLostModalOpen, setIsReportLostModalOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [localClaims, setLocalClaims] = useState<LostFoundClaim[]>(() => (isDemoHotel ? INITIAL_CLAIMS : []));
  const [itemStatuses, setItemStatuses] = useState<Record<string, LostItemLifecycleStatus>>(() =>
    isDemoHotel ? INITIAL_STATUS_MAP : {},
  );
  const [reportNoteDrafts, setReportNoteDrafts] = useState<Record<string, string>>({});
  const [expandedReportId, setExpandedReportId] = useState<string | null>(null);
  const [statusPickerReportId, setStatusPickerReportId] = useState<string | null>(null);
  const [pendingDeleteReport, setPendingDeleteReport] = useState<GuestLostItemRecord | null>(null);
  const [deletingReport, setDeletingReport] = useState(false);
  const [pendingStatusAction, setPendingStatusAction] = useState<{
    report: GuestLostItemRecord;
    nextStatus: 'Item Found' | 'Not Found';
  } | null>(null);
  const [statusActionNote, setStatusActionNote] = useState('');

  useEffect(() => {
    setLocalClaims(isDemoHotel ? INITIAL_CLAIMS : []);
    setItemStatuses(isDemoHotel ? INITIAL_STATUS_MAP : {});
  }, [isDemoHotel]);

  const rawItems: LostFoundItem[] = lostFoundBackendConnected
    ? (state.lostFound ?? [])
    : isDemoHotel
      ? (state.lostFound ?? lostFoundSeed)
      : (state.lostFound ?? []);
  const claims: LostFoundClaim[] = lostFoundBackendConnected
    ? (state.lostFoundClaims ?? [])
    : localClaims;
  const lostReports: GuestLostItemRecord[] = state.guestLostReports ?? [];

  const searchFilteredItems = rawItems.filter((item) => {
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        item.name.toLowerCase().includes(q) ||
        item.foundLocation.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const activeItemsCount = searchFilteredItems.filter(
    (item) => getEffectiveItemStatus(item, itemStatuses) === 'Unclaimed',
  ).length;
  const completedItemsCount = searchFilteredItems.filter(
    (item) => getEffectiveItemStatus(item, itemStatuses) === 'Claimed',
  ).length;

  const filteredItems = searchFilteredItems.filter((item) => {
    const status = getEffectiveItemStatus(item, itemStatuses);
    if (itemView === 'active') return status === 'Unclaimed';
    if (itemView === 'completed') return status === 'Claimed';
    return true;
  });

  const handleStatusChange = (itemId: string, newStatus: 'Unclaimed' | 'Claimed') => {
    if (lostFoundBackendConnected) {
      updateLostFoundItemStatus(itemId, newStatus);
      return;
    }
    setItemStatuses((prev) => ({
      ...prev,
      [itemId]: newStatus,
    }));
    if (newStatus === 'Claimed') {
      setLocalClaims((prev) =>
        prev.map((c) => (c.itemId === itemId ? { ...c, status: 'released' as const } : c)),
      );
    }
  };

  const handleApproveClaim = (id: string) => {
    if (lostFoundBackendConnected) {
      releaseLostFoundClaim(id);
      return;
    }
    const claim = localClaims.find((c) => c.id === id);
    if (claim) {
      setItemStatuses((prev) => ({
        ...prev,
        [claim.itemId]: 'Claimed',
      }));
    }
    setLocalClaims((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status: 'released' as const } : c)),
    );
  };

  const pendingClaimsCount = claims.filter((c) => c.status === 'pending_verification').length;
  const doneClaimsCount = claims.filter((c) => c.status === 'released').length;
  const visibleClaims = claims.filter((c) => {
    if (claimView === 'action') return c.status === 'pending_verification';
    if (claimView === 'done') return c.status === 'released';
    return true;
  });
  const isHistoryReport = (rep: GuestLostItemRecord) =>
    rep.status === 'Item Found' ||
    rep.status === 'Verification Pending' ||
    rep.status === 'Returned to Guest' ||
    rep.status === 'Not Found' ||
    rep.status === 'Closed';
  const activeReports = lostReports.filter((r) => !isHistoryReport(r));
  const historyReports = lostReports.filter((r) => isHistoryReport(r));
  const visibleReports = reportView === 'active' ? activeReports : historyReports;
  const openReportsCount = activeReports.length;

  const getStatusBadgeTone = (st: 'Claimed' | 'Unclaimed') => {
    return st === 'Claimed' ? 'success' : 'info';
  };

  return (
    <div className="space-y-4">
      {/* 3 Main Sub-Tabs: Claim Requests | Missing Reports | All Items */}
      <div className="sticky top-[52px] z-30 space-y-2 rounded-xl bg-ink-850/95 p-2 backdrop-blur-md lg:top-0">
        {/* Mobile Row 1 (Top Right): Action buttons stacked cleanly above tabs to prevent overlap */}
        <div className="flex items-center justify-end gap-2 sm:hidden">
          <Button
            size="sm"
            variant="accent"
            iconLeft={HelpCircle}
            className="shrink-0 text-[11px] px-2.5 py-1.5"
            onClick={() => setIsReportLostModalOpen(true)}
          >
            Report Lost Item
          </Button>
          <Button
            size="sm"
            variant="accent"
            iconLeft={Plus}
            className="shrink-0 text-[11px] px-2.5 py-1.5"
            onClick={() => setIsPublishModalOpen(true)}
          >
            Publish Item
          </Button>
        </div>

        {/* Row 2 (Mobile) / Row 1 (Desktop): 3 Main Category Tabs */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex w-full items-center gap-0.5 rounded-xl border border-white/10 bg-white/[0.04] p-1 text-xs sm:w-auto sm:gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('claims')}
              className={`flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1 py-1.5 text-[10px] font-semibold transition-all sm:px-3 sm:text-xs ${
                activeTab === 'claims'
                  ? 'bg-amber-400 text-ink-950 shadow-sm'
                  : 'text-mist-300 hover:text-white'
              }`}
            >
              <UserCheck className="hidden h-3.5 w-3.5 sm:block" />
              <span>Claim Requests ({pendingClaimsCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className={`flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1 py-1.5 text-[10px] font-semibold transition-all sm:px-3 sm:text-xs ${
                activeTab === 'reports'
                  ? 'bg-amber-400 text-ink-950 shadow-sm'
                  : 'text-mist-300 hover:text-white'
              }`}
            >
              <HelpCircle className="hidden h-3.5 w-3.5 sm:block" />
              <span>Missing Reports ({openReportsCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('all_items')}
              className={`flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1 py-1.5 text-[10px] font-semibold transition-all sm:px-3 sm:text-xs ${
                activeTab === 'all_items'
                  ? 'bg-amber-400 text-ink-950 shadow-sm'
                  : 'text-mist-300 hover:text-white'
              }`}
            >
              <PackageSearch className="hidden h-3.5 w-3.5 sm:block" />
              <span>All Items ({rawItems.length})</span>
            </button>
          </div>
        </div>

        {/* Row 3 (Mobile) / Row 2 (Desktop): Contextual Sub-Filters (+ Desktop Actions & Search) */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 min-w-0">
            {activeTab === 'claims' && (
              <div
                role="group"
                aria-label="Filter claim requests by status"
                className="flex rounded-xl border border-white/10 bg-black/20 p-0.5 w-fit max-w-full overflow-x-auto no-scrollbar"
              >
                {(
                  [
                    { id: 'action', label: 'Needs action', count: pendingClaimsCount },
                    { id: 'done', label: 'Done', count: doneClaimsCount },
                    { id: 'all', label: 'All', count: claims.length },
                  ] as const
                ).map((sec) => (
                  <button
                    key={sec.id}
                    type="button"
                    aria-pressed={claimView === sec.id}
                    onClick={() => setClaimView(sec.id)}
                    className={`rounded-lg px-2.5 sm:px-3 py-1 text-xs font-semibold shrink-0 transition cursor-pointer ${
                      claimView === sec.id ? 'accent-soft' : 'text-mist-400 hover:text-white'
                    }`}
                  >
                    {sec.label} <span className="tabular-nums opacity-70">{sec.count}</span>
                  </button>
                ))}
              </div>
            )}
            {activeTab === 'reports' && (
              <div
                role="group"
                aria-label="Filter missing reports by status"
                className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/20 p-0.5 w-fit max-w-full overflow-x-auto no-scrollbar"
              >
                {(
                  [
                    { id: 'active', label: 'Active', count: activeReports.length },
                    { id: 'history', label: 'History', count: historyReports.length },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={reportView === tab.id}
                    onClick={() => setReportView(tab.id)}
                    className={`rounded-lg px-2.5 sm:px-3 py-1 text-xs font-semibold shrink-0 transition cursor-pointer ${
                      reportView === tab.id ? 'accent-soft' : 'text-mist-400 hover:text-white'
                    }`}
                  >
                    {tab.label} <span className="tabular-nums opacity-70">{tab.count}</span>
                  </button>
                ))}
              </div>
            )}
            {activeTab === 'all_items' && (
              <div
                role="group"
                aria-label="Filter items by status"
                className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/20 p-0.5 w-fit max-w-full overflow-x-auto no-scrollbar"
              >
                {(
                  [
                    { id: 'all', label: 'All', count: searchFilteredItems.length },
                    { id: 'active', label: 'Active', count: activeItemsCount },
                    { id: 'completed', label: 'Completed', count: completedItemsCount },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={itemView === tab.id}
                    onClick={() => setItemView(tab.id)}
                    className={`rounded-lg px-2.5 sm:px-3 py-1 text-xs font-semibold shrink-0 transition cursor-pointer ${
                      itemView === tab.id ? 'accent-soft' : 'text-mist-400 hover:text-white'
                    }`}
                  >
                    {tab.label} <span className="tabular-nums opacity-70">{tab.count}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
            {activeTab === 'all_items' && (
              <div className="relative min-w-0 flex-1 sm:max-w-[240px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mist-400" />
                <input
                  type="text"
                  placeholder="Search items, locations..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="field text-xs w-full py-1.5 pl-8"
                />
              </div>
            )}

            <div className="hidden sm:flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                variant="accent"
                iconLeft={HelpCircle}
                className="shrink-0"
                onClick={() => setIsReportLostModalOpen(true)}
              >
                Report Lost Item
              </Button>

              <Button
                size="sm"
                variant="accent"
                iconLeft={Plus}
                className="shrink-0"
                onClick={() => setIsPublishModalOpen(true)}
              >
                Publish Item
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-tab 1: Claim Requests */}
      {activeTab === 'claims' && (
        <div className="space-y-3">


          <Panel
            icon={UserCheck}
          >
            <div className="space-y-3">
              {visibleClaims.length === 0 ? (
                <p className="py-8 text-center text-xs text-mist-400">
                  {claimView === 'action'
                    ? 'No pending claims needing action.'
                    : claimView === 'done'
                      ? 'No approved claims yet.'
                      : 'No guest claim requests logged yet.'}
                </p>
              ) : (
                visibleClaims.map((claim) => (
                  <div
                    key={claim.id}
                    className="p-4 rounded-xl border border-white/10 bg-white/[0.02] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-white text-sm">{claim.itemName}</span>
                        <Badge tone="neutral">Room {claim.room}</Badge>
                        <Badge tone={claim.status === 'released' ? 'success' : 'warning'}>
                          {claim.status === 'released' ? 'Approved' : 'Needs Action'}
                        </Badge>
                      </div>
                      <p className="text-mist-200">
                        Guest: <strong className="text-white">{claim.guestName}</strong>
                      </p>
                      {claim.claimMessage && (
                        <p className="text-[11px] text-mist-300">
                          Ownership proof: {claim.claimMessage}
                        </p>
                      )}
                      <p className="text-[11px] text-mist-400">
                        {claim.claimedDate} · {claim.idType}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {claim.status === 'pending_verification' ? (
                        <Button
                          size="sm"
                          variant="accent"
                          iconLeft={CheckCircle2}
                          onClick={() => handleApproveClaim(claim.id)}
                        >
                          Approve
                        </Button>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Approved</span>
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Panel>
        </div>
      )}

      {/* Sub-tab 1b: Guest Missing Item Reports */}
      {activeTab === 'reports' && (
        <Panel
          icon={HelpCircle}
        >
          <div className="mb-3">

          </div>

          {visibleReports.length === 0 ? (
            <p className="py-8 text-center text-xs text-mist-400">
              {reportView === 'active'
                ? 'No active missing item reports.'
                : 'No resolved missing item reports in history.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {visibleReports.map((rep) => {
                const draftNote = reportNoteDrafts[rep.id] ?? rep.staffNotes ?? '';
                const isExpanded = expandedReportId === rep.id;
                const isFound =
                  rep.status === 'Item Found' ||
                  rep.status === 'Verification Pending' ||
                  rep.status === 'Returned to Guest';
                const isNotFound = rep.status === 'Not Found' || rep.status === 'Closed';
                const isResolved = isFound || isNotFound;
                const isPickingStatus = !isResolved && statusPickerReportId === rep.id;
                const sideButtonLabel = isFound ? 'Found' : isNotFound ? 'Not Found' : 'Searching';
                const sideButtonStyle = isFound
                  ? { backgroundColor: '#059669', color: '#ffffff' }
                  : isNotFound
                    ? { backgroundColor: '#e11d48', color: '#ffffff' }
                    : { backgroundColor: '#d97706', color: '#ffffff' };

                return (
                  <div
                    key={rep.id}
                    className="rounded-xl border border-white/10 bg-white/[0.02] text-xs overflow-hidden"
                  >
                    {/* Minimal Summary Row: Item Name + Room + Side Status Button */}
                    <div className="px-4 py-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setExpandedReportId(isExpanded ? null : rep.id)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <span className="font-bold text-white text-sm truncate">{rep.itemName}</span>
                        <Badge tone="neutral">Room {rep.room}</Badge>
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4 text-mist-400 shrink-0" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-mist-400 shrink-0" />
                        )}
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        {isResolved ? (
                          <span
                            className="px-3 py-1 rounded-full text-[11px] font-bold shadow-xs select-none"
                            style={sideButtonStyle}
                          >
                            {sideButtonLabel}
                          </span>
                        ) : isPickingStatus ? (
                          <div className="inline-flex items-center gap-2">
                            <span
                              className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-400 tracking-wide"
                              data-testid="lost-report-searching-label"
                            >
                              <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
                              Searching...
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setStatusActionNote(draftNote);
                                setPendingStatusAction({ report: rep, nextStatus: 'Item Found' });
                              }}
                              className="px-3 py-1 rounded-full text-[11px] font-bold shadow-xs cursor-pointer transition hover:opacity-90"
                              style={{ backgroundColor: '#059669', color: '#ffffff' }}
                            >
                              Found
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setStatusActionNote(draftNote);
                                setPendingStatusAction({ report: rep, nextStatus: 'Not Found' });
                              }}
                              className="px-3 py-1 rounded-full text-[11px] font-bold shadow-xs cursor-pointer transition hover:opacity-90"
                              style={{ backgroundColor: '#e11d48', color: '#ffffff' }}
                            >
                              Not Found
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setStatusPickerReportId(rep.id)}
                            className="px-3 py-1 rounded-full text-[11px] font-bold shadow-xs cursor-pointer transition hover:opacity-90"
                            style={sideButtonStyle}
                            title="Click to mark Found or Not Found"
                          >
                            {sideButtonLabel}
                          </button>
                        )}

                        {reportView === 'history' && (
                          <button
                            type="button"
                            aria-label={`Delete missing report ${rep.itemName}`}
                            onClick={() => setPendingDeleteReport(rep)}
                            className="p-1 text-mist-400 hover:text-rose-400 rounded-lg hover:bg-white/5 transition cursor-pointer"
                            title="Permanently delete missing report"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Expanded Details (only when Front Desk clicks the item) */}
                    {isExpanded && (
                      <div className="px-4 pb-4 pt-3 border-t border-white/10 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="space-y-1">
                            <p className="text-mist-200 leading-relaxed">{rep.description}</p>
                            <p className="text-[11px] text-mist-400">
                              Guest: <strong className="text-white">{rep.guestName}</strong> · Last seen:{' '}
                              {rep.lastLocation} · Lost around: {rep.dateLost}
                            </p>
                            {rep.additionalInfo && (
                              <p className="text-[11px] text-mist-300">Notes: {rep.additionalInfo}</p>
                            )}
                          </div>

                          {rep.photoUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={rep.photoUrl}
                              alt={rep.itemName}
                              className="h-16 w-16 rounded-lg object-cover border border-white/10 shrink-0"
                            />
                          )}
                        </div>

                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-white/10">
                          <input
                            type="text"
                            value={draftNote}
                            onChange={(e) =>
                              setReportNoteDrafts((prev) => ({ ...prev, [rep.id]: e.target.value }))
                            }
                            placeholder="Add update note for guest..."
                            className="field text-xs flex-1 py-1.5"
                          />
                          <Button
                            size="sm"
                            variant="subtle"
                            onClick={() => updateGuestLostReportStatus(rep.id, rep.status, draftNote)}
                          >
                            Save Note
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      )}

      {/* Sub-tab 2: All Items (visible cards + All / Active / Completed filter, no Turned-In header or category/visibility filters) */}
      {activeTab === 'all_items' && (
        <div className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.02] p-4 sm:p-5">


          {filteredItems.length === 0 ? (
            <p className="py-8 text-center text-xs text-mist-400">
              {itemView === 'active'
                ? 'No active unclaimed items.'
                : itemView === 'completed'
                  ? 'No claimed items yet.'
                  : 'No found items logged at Front Desk. Use "Publish Item" to log turned-in property.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredItems.map((item) => {
                const currentStatus = getEffectiveItemStatus(item, itemStatuses);
                const isClaimed = currentStatus === 'Claimed';

                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 flex flex-col justify-between gap-3 text-xs"
                  >
                    <div className="flex items-start gap-3">
                      <div className="h-14 w-16 shrink-0 rounded-lg overflow-hidden border border-white/10 bg-white/5 flex items-center justify-center">
                        {item.photo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={item.photo} alt={item.name} className="h-full w-full object-cover" />
                        ) : item.sensitive ? (
                          <EyeOff className="h-5 w-5 text-amber-300" />
                        ) : (
                          <PackageSearch className="h-5 w-5 text-mist-400" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-bold text-white text-sm leading-snug truncate">
                            {item.name}
                          </h4>
                          <Badge tone={item.sensitive ? 'warning' : 'success'}>
                            {item.sensitive ? 'Restricted' : 'Visible'}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-mist-300 truncate">
                          Found: {item.foundLocation}
                        </p>
                        <p className="text-[11px] text-mist-400 truncate">
                          {item.foundDate} · {item.category}
                        </p>
                        {item.claimedRoom && (
                          <p className="text-[11px] font-semibold text-amber-300 truncate">
                            Room {item.claimedRoom}
                            {item.claimedByName ? ` · ${item.claimedByName}` : ''}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-white/10 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-mist-400 font-medium">Status:</span>
                        <div className="flex items-center gap-1.5">
                          <Badge tone={getStatusBadgeTone(currentStatus)}>
                            <span className="inline-flex items-center gap-1">
                              {isClaimed ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : (
                                <Clock className="h-3 w-3" />
                              )}
                              <span>{currentStatus}</span>
                            </span>
                          </Badge>

                          {lostFoundBackendConnected && (
                            <button
                              type="button"
                              aria-label={`Delete ${item.name}`}
                              onClick={() => deleteLostFoundItem(item.id)}
                              className="p-1 text-mist-400 hover:text-rose-400 rounded-lg hover:bg-white/5 transition cursor-pointer"
                              title="Remove item"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-mist-400 font-medium shrink-0">
                          Set status:
                        </span>
                        <select
                          aria-label={`Set status for ${item.name}`}
                          value={currentStatus}
                          onChange={(e) =>
                            handleStatusChange(item.id, e.target.value as 'Unclaimed' | 'Claimed')
                          }
                          className="field text-[11px] py-1 px-2.5 rounded-lg bg-black/40 border-white/10 text-mist-200 flex-1 min-w-0"
                        >
                          <option value="Unclaimed">Unclaimed</option>
                          <option value="Claimed">Claimed</option>
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Publish Item Modal (opened from right-side Publish Item button) */}
      {isPublishModalOpen && (
        <Modal
          title="Publish Item"
          description="Catalog and publish found items into property inventory. Sensitive items are safely withheld from guest view."
          onClose={() => setIsPublishModalOpen(false)}
        >
          <LostFoundManager
            title="Publish Item"
            icon={PackageSearch}
            embedded
            onPublished={() => setIsPublishModalOpen(false)}
          />
        </Modal>
      )}

      {/* Report Lost Item Modal (walk-up guest intake on behalf of booked / in-house guest) */}
      {isReportLostModalOpen && (
        <FrontDeskReportLostItemModal
          hotelSlug={currentHotelSlug}
          isLight={isLight}
          stays={(state.frontDesk?.stays ?? []).filter((s) => s.status !== 'checked_out')}
          onClose={() => setIsReportLostModalOpen(false)}
          onSubmit={async (payload) => {
            if (currentHotelSlug && lostFoundBackendConnected) {
              const saved = await createHotelGuestLostReport(currentHotelSlug, payload);
              await syncLostFound('staff', currentHotelSlug);
              notify(`Lost item report logged (${saved.ref}) for Room ${saved.room}.`);
            } else {
              const ref = submitGuestLostItemReport({
                room: payload.roomNumber,
                guestName: payload.guestName,
                itemName: payload.itemName,
                category: payload.category || REPORT_ITEM_CATEGORIES[0],
                description: payload.description || 'Logged by Front Desk',
                dateLost: payload.dateLost,
                timeLost: payload.timeLost,
                lastLocation: payload.lastLocation,
                photoUrl: payload.photoUrl,
              });
              notify(`Lost item report logged (${ref}) for Room ${payload.roomNumber}.`);
            }
            setIsReportLostModalOpen(false);
            setActiveTab('reports');
            setReportView('active');
          }}
        />
      )}

      {/* Centered Confirmation Modal for Marking Report Found / Not Found (portaled for full-viewport blur) */}
      {pendingStatusAction && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 w-screen h-screen z-[130] flex items-center justify-center p-4 animate-fade-in"
          style={{
            background: 'rgba(8, 14, 28, 0.72)',
            backdropFilter: 'blur(4px)',
            WebkitBackdropFilter: 'blur(4px)',
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-lost-status-title"
          onClick={() => setPendingStatusAction(null)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-2xl border p-5 text-xs shadow-2xl"
            style={{
              backgroundColor: isLight ? '#ffffff' : '#0b1222',
              borderColor: isLight ? '#cbd5e1' : 'rgba(255, 255, 255, 0.14)',
              color: isLight ? '#0f172a' : '#f8fafc',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3
                id="confirm-lost-status-title"
                className="text-sm font-bold"
                style={{ color: isLight ? '#0f172a' : '#ffffff' }}
              >
                {pendingStatusAction.nextStatus === 'Item Found'
                  ? 'Confirm Item Found?'
                  : 'Confirm Item Not Found?'}
              </h3>
              <p
                className="leading-relaxed"
                style={{ color: isLight ? '#475569' : '#cbd5e1' }}
              >
                Are you sure you want to mark{' '}
                <strong style={{ color: isLight ? '#0f172a' : '#ffffff' }}>
                  {pendingStatusAction.report.itemName}
                </strong>{' '}
                (Room {pendingStatusAction.report.room}) as{' '}
                <strong
                  style={{
                    color:
                      pendingStatusAction.nextStatus === 'Item Found'
                        ? isLight ? '#047857' : '#34d399'
                        : isLight ? '#be123c' : '#fb7185',
                  }}
                >
                  {pendingStatusAction.nextStatus === 'Item Found' ? 'Found' : 'Not Found'}
                </strong>
                ?
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="lost-status-optional-message"
                className="block text-[11px] font-semibold"
                style={{ color: isLight ? '#334155' : '#cbd5e1' }}
              >
                Message for Guest <span className="font-normal opacity-75">(optional)</span>
              </label>
              <textarea
                id="lost-status-optional-message"
                rows={3}
                value={statusActionNote}
                onChange={(e) => setStatusActionNote(e.target.value)}
                placeholder={
                  pendingStatusAction.nextStatus === 'Item Found'
                    ? 'e.g. Your item is secured at Front Desk. Please bring your room key to collect it.'
                    : 'e.g. We checked the area and inventory, but the item has not turned up yet.'
                }
                style={{
                  backgroundColor: isLight ? '#f8fafc' : '#0f172a',
                  borderColor: isLight ? '#cbd5e1' : 'rgba(255, 255, 255, 0.16)',
                  color: isLight ? '#0f172a' : '#f8fafc',
                }}
                className="w-full resize-none rounded-xl border px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-amber-400/50"
              />
            </div>

            <div
              className="flex items-center justify-end gap-2 pt-2 border-t"
              style={{ borderColor: isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.1)' }}
            >
              <button
                type="button"
                onClick={() => setPendingStatusAction(null)}
                style={{
                  backgroundColor: isLight ? '#f1f5f9' : 'rgba(255, 255, 255, 0.06)',
                  borderColor: isLight ? '#cbd5e1' : 'rgba(255, 255, 255, 0.14)',
                  color: isLight ? '#334155' : '#e2e8f0',
                }}
                className="px-3.5 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer hover:opacity-90"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const trimmed = statusActionNote.trim();
                  updateGuestLostReportStatus(
                    pendingStatusAction.report.id,
                    pendingStatusAction.nextStatus,
                    trimmed || undefined,
                  );
                  if (trimmed) {
                    setReportNoteDrafts((prev) => ({
                      ...prev,
                      [pendingStatusAction.report.id]: trimmed,
                    }));
                  }
                  setStatusPickerReportId(null);
                  setPendingStatusAction(null);
                  setStatusActionNote('');
                }}
                style={{
                  backgroundColor:
                    pendingStatusAction.nextStatus === 'Item Found' ? '#059669' : '#e11d48',
                  color: '#ffffff',
                }}
                className="px-4 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer shadow-sm hover:opacity-90"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Centered Confirmation Modal for Permanent Missing Report Deletion */}
      {pendingDeleteReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-missing-report-title"
          onClick={() => {
            if (!deletingReport) setPendingDeleteReport(null);
          }}
        >
          <div
            className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-900 shadow-2xl dark:border-white/10 dark:bg-[#0b1222] dark:text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 id="delete-missing-report-title" className="text-sm font-bold text-slate-900 dark:text-white">
                Delete Missing Report?
              </h3>
              <p className="leading-relaxed text-slate-600 dark:text-mist-300">
                Are you sure you want to permanently delete this missing report?
              </p>
              <p className="text-[11px] font-medium text-slate-500 dark:text-mist-400">
                {pendingDeleteReport.itemName} · Room {pendingDeleteReport.room}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                size="sm"
                variant="subtle"
                disabled={deletingReport}
                onClick={() => setPendingDeleteReport(null)}
              >
                Cancel
              </Button>
              <button
                type="button"
                disabled={deletingReport}
                onClick={async () => {
                  setDeletingReport(true);
                  try {
                    await deleteGuestLostReport(pendingDeleteReport.id);
                    if (expandedReportId === pendingDeleteReport.id) {
                      setExpandedReportId(null);
                    }
                    setPendingDeleteReport(null);
                  } catch {
                    // notification handled by store
                  } finally {
                    setDeletingReport(false);
                  }
                }}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition cursor-pointer disabled:opacity-60"
              >
                {deletingReport ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FrontDeskReportLostItemModal({
  hotelSlug,
  isLight = false,
  stays,
  onClose,
  onSubmit,
}: {
  hotelSlug?: string | null;
  isLight?: boolean;
  stays: Array<{
    id: string;
    room: string;
    guest: string;
    bookingRef?: string;
    guestPhone?: string;
    status: string;
  }>;
  onClose: () => void;
  onSubmit: (payload: {
    roomNumber: string;
    guestName: string;
    bookingRef?: string;
    guestPhone?: string;
    itemName: string;
    category: string;
    description?: string;
    dateLost: string;
    timeLost?: string;
    lastLocation: string;
    photoUrl?: string;
  }) => Promise<void>;
}) {
  const sortedStays = [...stays].sort((a, b) =>
    a.room.localeCompare(b.room, undefined, { numeric: true }),
  );
  const [selectedStayId, setSelectedStayId] = useState(sortedStays[0]?.id ?? '');
  const [roomNumber, setRoomNumber] = useState(sortedStays[0]?.room ?? '');
  const [guestName, setGuestName] = useState(sortedStays[0]?.guest ?? '');
  const [bookingRef, setBookingRef] = useState(sortedStays[0]?.bookingRef ?? '');
  const [guestPhone, setGuestPhone] = useState(sortedStays[0]?.guestPhone ?? '');
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState(REPORT_ITEM_CATEGORIES[0]);
  const now = new Date();
  const todayIso = toLocalDateIso(now);
  const currentTime24 = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const [dateLostIso, setDateLostIso] = useState(todayIso);
  const [timeLost24, setTimeLost24] = useState(currentTime24);
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [locations, setLocations] = useState<string[]>(() => loadLostFoundLocations(hotelSlug));
  const [lastLocation, setLastLocation] = useState<string>(() => loadLostFoundLocations(hotelSlug)[0] ?? REPORT_PRESET_LOCATIONS[0]);
  const [manageLocationsOpen, setManageLocationsOpen] = useState(false);
  const [newLocationName, setNewLocationName] = useState('');
  const [locationError, setLocationError] = useState<string | null>(null);

  useEffect(() => {
    setLocations(loadLostFoundLocations(hotelSlug));
    return subscribeLostFoundLocations(hotelSlug, (next) => {
      setLocations(next);
      setLastLocation((prev) => (next.includes(prev) ? prev : next[0] ?? ''));
    });
  }, [hotelSlug]);

  const handleAddLocation = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newLocationName.trim();
    if (!trimmed) {
      setLocationError('Enter a location name.');
      return;
    }
    if (locations.some((loc) => loc.toLowerCase() === trimmed.toLowerCase())) {
      setLocationError('This location already exists.');
      return;
    }
    setLocationError(null);
    const updated = saveLostFoundLocations(hotelSlug, [...locations, trimmed]);
    setLocations(updated);
    setLastLocation(trimmed);
    setNewLocationName('');
  };

  const handleDeleteLocation = (target: string) => {
    if (locations.length <= 1) {
      setLocationError('Keep at least one location option.');
      return;
    }
    setLocationError(null);
    const updated = saveLostFoundLocations(
      hotelSlug,
      locations.filter((loc) => loc !== target),
    );
    setLocations(updated);
    if (lastLocation === target) {
      setLastLocation(updated[0] ?? '');
    }
  };
  const [description, setDescription] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSelectStay = (stayId: string) => {
    setSelectedStayId(stayId);
    const match = sortedStays.find((s) => s.id === stayId);
    if (match) {
      setRoomNumber(match.room);
      setGuestName(match.guest);
      setBookingRef(match.bookingRef ?? '');
      setGuestPhone(match.guestPhone ?? '');
    } else {
      setRoomNumber('');
      setGuestName('');
      setBookingRef('');
      setGuestPhone('');
    }
    setError(null);
  };

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      if (file.size <= 350_000 || typeof Image === 'undefined') {
        setPhotoPreview(dataUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxSide = 900;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setPhotoPreview(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        setPhotoPreview(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => setPhotoPreview(dataUrl);
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!roomNumber.trim() || !guestName.trim()) {
      setError('Select a booked room and guest (or enter Room Number and Guest Name).');
      return;
    }
    if (!itemName.trim()) {
      setError('Item Name is required.');
      return;
    }
    setSaving(true);
    try {
      const dateLabel = formatPastDateLabel(dateLostIso);
      const formattedDate = timeLost24.trim()
        ? `${dateLabel} · ${timeLost24.trim()}`
        : dateLabel;
      await onSubmit({
        roomNumber: roomNumber.trim(),
        guestName: guestName.trim(),
        bookingRef: bookingRef.trim() || undefined,
        guestPhone: guestPhone.trim() || undefined,
        itemName: itemName.trim(),
        category,
        description: description.trim() || undefined,
        dateLost: formattedDate,
        timeLost: timeLost24.trim() || undefined,
        lastLocation,
        photoUrl: photoPreview || undefined,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save lost item report.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Report Lost Item"
      description="Log a missing item report on behalf of a booked or in-house guest."
      onClose={onClose}
      footer={
        <>
          <Button size="sm" variant="subtle" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="accent"
            type="submit"
            form="fd-report-lost-form"
            disabled={saving || !itemName.trim() || !roomNumber.trim() || !guestName.trim()}
          >
            {saving ? 'Submitting...' : 'Submit Report'}
          </Button>
        </>
      }
    >
      <form id="fd-report-lost-form" onSubmit={handleFormSubmit} className="space-y-3.5 text-xs">
        {/* Top: Room & Booked Guest Selector */}
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-2.5">
          <div>
            <FieldLabel htmlFor="fd-lf-stay-select">Booked / In-House Room &amp; Guest</FieldLabel>
            <select
              id="fd-lf-stay-select"
              value={selectedStayId}
              onChange={(e) => handleSelectStay(e.target.value)}
              className="field w-full"
            >
              {sortedStays.length === 0 ? (
                <option value="">No in-house / booked rooms right now</option>
              ) : (
                sortedStays.map((s) => (
                  <option key={s.id} value={s.id}>
                    Room {s.room} - {s.guest} ({s.status === 'in_house' ? 'In-House' : 'Arriving'})
                  </option>
                ))
              )}
              <option value="__manual__">Manual entry (other room / guest)</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <FieldLabel htmlFor="fd-lf-room">Room Number *</FieldLabel>
              <input
                id="fd-lf-room"
                type="text"
                required
                value={roomNumber}
                onChange={(e) => setRoomNumber(e.target.value)}
                placeholder="e.g. 102"
                className="field w-full"
              />
            </div>
            <div>
              <FieldLabel htmlFor="fd-lf-guest">Guest Name *</FieldLabel>
              <input
                id="fd-lf-guest"
                type="text"
                required
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="e.g. Rahul Sharma"
                className="field w-full"
              />
            </div>
          </div>
        </div>

        {/* Item Name (required) */}
        <div>
          <FieldLabel htmlFor="fd-lf-name">Item Name / Title *</FieldLabel>
          <input
            id="fd-lf-name"
            type="text"
            required
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            placeholder="e.g. Silver iPad Pro with black folio cover"
            className="field w-full"
          />
        </div>

        {/* Category */}
        <div>
          <FieldLabel htmlFor="fd-lf-category">Category *</FieldLabel>
          <select
            id="fd-lf-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="field w-full"
          >
            {REPORT_ITEM_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {/* Date & Approx. Time Lost (Past dates & past times only when Today is selected) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <FieldLabel htmlFor="fd-lf-date">Date Lost</FieldLabel>
            <PastDatePicker
              id="fd-lf-date"
              value={dateLostIso}
              variant="frontdesk"
              isLight={isLight}
              onChange={(nextIso) => {
                setDateLostIso(nextIso);
                if (nextIso === toLocalDateIso(new Date())) {
                  const n = new Date();
                  const maxNow = `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
                  if (timeLost24 > maxNow) {
                    setTimeLost24(maxNow);
                  }
                }
              }}
            />
          </div>
          <div>
            <FieldLabel htmlFor="fd-lf-time">Approximate Time Lost</FieldLabel>
            <button
              id="fd-lf-time"
              type="button"
              onClick={() => setTimePickerOpen(true)}
              className="field w-full flex items-center justify-between gap-2 text-left text-xs cursor-pointer hover:border-amber-400/50 transition-colors"
            >
              <span className="flex items-center gap-2 font-mono font-medium">
                <Clock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span>{timeLost24}</span>
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8ab4f8] shrink-0">
                Change
              </span>
            </button>
          </div>
        </div>

        <MaterialTimePickerModal
          isOpen={timePickerOpen}
          initialTime={timeLost24}
          title="Select Approximate Time Lost"
          isLight={isLight}
          hideGuestTimeBadge
          maxTime={
            dateLostIso === toLocalDateIso(new Date())
              ? `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`
              : undefined
          }
          onClose={() => setTimePickerOpen(false)}
          onConfirm={(selected) => setTimeLost24(selected)}
        />

        {/* Last Known Location */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <FieldLabel htmlFor="fd-lf-location">Last Known Location</FieldLabel>
            <button
              type="button"
              onClick={() => {
                setLocationError(null);
                setManageLocationsOpen(true);
              }}
              className="text-[11px] font-bold text-amber-400 hover:text-amber-300 underline underline-offset-2 cursor-pointer transition"
            >
              Edit
            </button>
          </div>
          <select
            id="fd-lf-location"
            value={lastLocation}
            onChange={(e) => setLastLocation(e.target.value)}
            className="field w-full"
          >
            {locations.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>
        </div>

        {manageLocationsOpen && (
          <Modal
            title="Manage Last Known Locations"
            description="Changes persist and immediately update both Front Desk and Guest Portal."
            onClose={() => setManageLocationsOpen(false)}
          >
            <div className="space-y-4 text-xs">
              <form onSubmit={handleAddLocation} className="flex items-center gap-2">
                <input
                  type="text"
                  value={newLocationName}
                  onChange={(e) => setNewLocationName(e.target.value)}
                  placeholder="Add location (e.g. Spa Reception)"
                  className="field flex-1 text-xs"
                />
                <Button type="submit" size="sm" variant="accent" iconLeft={Plus}>
                  Add
                </Button>
              </form>

              {locationError && (
                <p role="alert" className="text-[11px] font-semibold text-rose-400">
                  {locationError}
                </p>
              )}

              <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                {locations.map((loc) => (
                  <div
                    key={loc}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2"
                  >
                    <span className="truncate font-medium text-white">{loc}</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteLocation(loc)}
                      aria-label={`Delete location ${loc}`}
                      className="p-1 rounded-lg text-mist-400 hover:text-rose-400 hover:bg-white/5 cursor-pointer transition shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </Modal>
        )}

        {/* Detailed Description (Optional) */}
        <div>
          <FieldLabel htmlFor="fd-lf-desc">Detailed Description (optional)</FieldLabel>
          <textarea
            id="fd-lf-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Include color, model, brand, scratches, case details..."
            className="field w-full resize-none"
          />
        </div>

        {/* Photo Attachment (Optional) */}
        <div className="space-y-1.5">
          <FieldLabel>Photo Attachment (optional)</FieldLabel>
          {photoPreview ? (
            <div className="relative rounded-xl overflow-hidden border border-white/10 w-fit">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoPreview} alt="Lost item preview" className="h-24 w-auto object-cover rounded-xl" />
              <button
                type="button"
                onClick={() => setPhotoPreview(null)}
                aria-label="Remove photo"
                className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/70 text-[#ffffff] hover:bg-black cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <label className="inline-flex items-center gap-2 rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-3.5 py-2 text-xs font-semibold text-mist-200 hover:bg-white/[0.05] cursor-pointer transition">
              <Camera className="h-4 w-4 text-amber-400" />
              <span>Upload Reference Photo</span>
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoSelect}
                className="hidden"
              />
            </label>
          )}
        </div>

        {error && (
          <p role="alert" className="text-xs font-semibold text-rose-400">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
