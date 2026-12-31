'use client';

import { useState, useEffect } from 'react';
import {
  PackageSearch,
  Search,
  Plus,
  ShieldAlert,
  ImageOff,
  CheckCircle2,
  Clock,
  MapPin,
  Calendar,
  AlertCircle,
  FileQuestion,
  ChevronRight,
  ChevronDown,
  Sparkles,
  Camera,
  X,
  Send,
  HelpCircle,
  Tag,
  ShieldCheck,
  Building,
  MessageSquare,
} from 'lucide-react';
import { useDemo } from '@/lib/store';
import {
  DEFAULT_LOST_FOUND_LOCATIONS,
  loadLostFoundLocations,
  subscribeLostFoundLocations,
} from '@/lib/lostFoundLocations';
import { GuestEmptyState, GuestSectionHeader, GuestSheet } from '@/components/guest/guestUi';
import { GuestAlarmTimePicker } from '@/components/guest/GuestAlarmTimePicker';
import { PastDatePicker, formatPastDateLabel, toLocalDateIso } from '@/components/shared/PastDatePicker';
import type { GuestTabProps, GuestLostFoundSubtab } from '@/components/guest/types';
import type { GuestLostItemRecord, LostItemStatus } from '@/types/demo';

const ITEM_CATEGORIES = [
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

const PRESET_LOCATIONS = DEFAULT_LOST_FOUND_LOCATIONS;

const STATUS_CONFIG: Record<LostItemStatus, { label: string; tone: string; desc: string }> = {
  Reported: {
    label: 'Reported',
    tone: 'bg-amber-400/15 text-amber-300 border-amber-400/30',
    desc: 'Logged in system and queued for Front Desk & Security investigation',
  },
  'Under Investigation': {
    label: 'Under Investigation',
    tone: 'bg-sky-400/15 text-sky-300 border-sky-400/30',
    desc: 'Security cross-referencing recent turn-ins and CCTV logs',
  },
  'Item Found': {
    label: 'Item Found',
    tone: 'bg-emerald-400/15 text-emerald-300 border-emerald-400/30',
    desc: 'Potential match found and safely secured in Front Desk safe',
  },
  'Not Found': {
    label: 'Not Found',
    tone: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    desc: 'Item could not be located on property at this time',
  },
  'Verification Pending': {
    label: 'Verification Pending',
    tone: 'bg-purple-400/15 text-purple-300 border-purple-400/30',
    desc: 'Awaiting guest identification and verification details at Front Desk',
  },
  'Returned to Guest': {
    label: 'Returned to Guest',
    tone: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40',
    desc: 'Successfully verified and returned to guest',
  },
  Closed: {
    label: 'Case Closed',
    tone: 'bg-mist-600/20 text-mist-300 border-mist-500/30',
    desc: 'Case resolved or closed by hotel management',
  },
};


const FOUND_ITEM_FALLBACK_IMAGES: Record<string, string> = {
  lf1: 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?auto=format&fit=crop&w=800&q=80',
  lf2: 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=800&q=80',
  lf3: 'https://images.unsplash.com/photo-1559454403-b8fb88521f11?auto=format&fit=crop&w=800&q=80',
  lf4: 'https://images.unsplash.com/photo-1534353436294-0dbd4bdac845?auto=format&fit=crop&w=800&q=80',
};

interface TimelineStep {
  label: string;
  at?: string;
  note?: string;
  done: boolean;
  tone: 'reported' | 'searched' | 'found' | 'not_found' | 'pending';
}

function buildReportTimelineSteps(report: GuestLostItemRecord): TimelineStep[] {
  const history = report.history ?? [];
  const reportedEntry = history.find((h) => h.status === 'Reported');
  const searchedEntry = history.find(
    (h) =>
      h.status === 'Searching' ||
      h.status === 'Searched' ||
      h.status === 'Being Searched' ||
      h.status === 'Under Investigation',
  );
  const foundEntry = [...history]
    .reverse()
    .find(
      (h) =>
        h.status === 'Found' ||
        h.status === 'Item Found' ||
        h.status === 'Verification Pending' ||
        h.status === 'Returned to Guest',
    );
  const notFoundEntry = [...history]
    .reverse()
    .find((h) => h.status === 'Not Found' || h.status === 'Closed');

  const isFound =
    report.status === 'Item Found' ||
    report.status === 'Verification Pending' ||
    report.status === 'Returned to Guest';
  const isNotFound = report.status === 'Not Found' || report.status === 'Closed';

  const resolutionStep: TimelineStep = isFound
    ? {
        label: 'Item Found',
        at: foundEntry?.at,
        note: foundEntry?.note ?? report.staffNotes ?? 'Matched and secured at Front Desk',
        done: true,
        tone: 'found',
      }
    : isNotFound
      ? {
          label: 'Not Found',
          at: notFoundEntry?.at,
          note: notFoundEntry?.note ?? report.staffNotes ?? 'Not located on property at this time',
          done: true,
          tone: 'not_found',
        }
      : {
          label: 'Item Found / Not Found',
          note: 'Awaiting Front Desk search update',
          done: false,
          tone: 'pending',
        };

  return [
    {
      label: 'Reported',
      at: reportedEntry?.at,
      note: reportedEntry?.note ?? 'Report logged via Guest Portal',
      done: true,
      tone: 'reported',
    },
    {
      label: 'Searching',
      at: searchedEntry?.at ?? reportedEntry?.at,
      note: searchedEntry?.note ?? 'Searching property inventory',
      done: true,
      tone: 'searched',
    },
    resolutionStep,
  ];
}

export function LostFoundSection({ room, guestName, onNavigate, initialSubtab }: GuestTabProps) {
  const {
    state,
    currentHotelSlug,
    lostFoundBackendConnected,
    syncLostFound,
    submitGuestLostItemReport,
    submitGuestFoundItemClaim,
  } = useDemo();

  const [activeTab, setActiveTab] = useState<GuestLostFoundSubtab>(
    (initialSubtab as GuestLostFoundSubtab) === 'found' ? 'found' : 'lost',
  );

  useEffect(() => {
    if (initialSubtab === 'lost' || initialSubtab === 'found') {
      setActiveTab(initialSubtab);
    }
  }, [initialSubtab]);

  useEffect(() => {
    if (lostFoundBackendConnected) {
      void syncLostFound('guest');
    }
  }, [lostFoundBackendConnected, syncLostFound]);

  // Search & filter for found items
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Claim item modal state
  const [claimModalItem, setClaimModalItem] = useState<{ id: string; name: string; photo?: string } | null>(null);
  const [claimDescription, setClaimDescription] = useState('');

  // Report lost item form state
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportItemName, setReportItemName] = useState('');
  const [reportCategory, setReportCategory] = useState(ITEM_CATEGORIES[0]);
  const [reportDescription, setReportDescription] = useState('');
  const [reportDateLostIso, setReportDateLostIso] = useState(() => toLocalDateIso(new Date()));
  const [reportTimeLost, setReportTimeLost] = useState(() => {
    const n = new Date();
    const h = n.getHours();
    const m = n.getMinutes();
    const period = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
  });
  const [locationOptions, setLocationOptions] = useState<string[]>(() =>
    loadLostFoundLocations(currentHotelSlug),
  );
  const [reportLastLocation, setReportLastLocation] = useState<string>(
    () => loadLostFoundLocations(currentHotelSlug)[0] ?? PRESET_LOCATIONS[0],
  );
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  useEffect(() => {
    setLocationOptions(loadLostFoundLocations(currentHotelSlug));
    return subscribeLostFoundLocations(currentHotelSlug, (next) => {
      setLocationOptions(next);
      setReportLastLocation((prev) => (next.includes(prev) ? prev : next[0] ?? ''));
    });
  }, [currentHotelSlug]);

  // Expandable items state
  const [expandedReportId, setExpandedReportId] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // State data
  const rawFoundItems = state.lostFound ?? [];
  const normalizedRoom = String(room || '').trim().toLowerCase();
  const guestReports = (state.guestLostReports ?? []).filter(
    (r) =>
      lostFoundBackendConnected ||
      !normalizedRoom ||
      String(r.room || '').trim().toLowerCase() === normalizedRoom,
  );

  // Filter out sensitive found items for privacy and security
  const visibleFoundItems = rawFoundItems.filter((i) => !i.sensitive);
  const restrictedFoundCount = lostFoundBackendConnected
    ? (state.lostFoundRestrictedCount ?? 0)
    : rawFoundItems.filter((i) => i.sensitive).length;

  // Search and category filter
  const filteredFoundItems = visibleFoundItems.filter((item) => {
    const matchesSearch =
      item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.foundLocation.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory =
      selectedCategory === 'all' ||
      (selectedCategory === 'Electronics' && item.name.toLowerCase().includes('phone')) ||
      (selectedCategory === 'Watches' && item.name.toLowerCase().includes('watch')) ||
      (selectedCategory === 'Accessories' && !item.name.toLowerCase().includes('watch'));
    return matchesSearch && matchesCategory;
  });

  // Handle Photo Attachment (resize large photos so backend & proxy saves always succeed)
  function handlePhotoSelect(e: React.ChangeEvent<HTMLInputElement>) {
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
  }

  function format12To24(val: string): string | null {
    const match = val.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (!match) return null;
    let h = Number(match[1]) % 12;
    if (match[3].toUpperCase() === 'PM') h += 12;
    return `${String(h).padStart(2, '0')}:${match[2]}`;
  }

  function getCurrentTimePair() {
    const n = new Date();
    const h = n.getHours();
    const m = n.getMinutes();
    const t24 = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    const period = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    const t12 = `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
    return { t24, t12, todayIso: toLocalDateIso(n) };
  }

  // Submit Lost Report
  function handleSubmitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!reportItemName.trim() || !reportDescription.trim()) return;

    const dateLabel = formatPastDateLabel(reportDateLostIso);
    const ref = submitGuestLostItemReport({
      room,
      guestName,
      itemName: reportItemName.trim(),
      category: reportCategory,
      description: reportDescription.trim(),
      dateLost: reportTimeLost.trim()
        ? `${dateLabel} · ${reportTimeLost.trim()}`
        : dateLabel,
      timeLost: reportTimeLost.trim() || undefined,
      lastLocation: reportLastLocation,
      photoUrl: photoPreview || undefined,
    });

    setReportItemName('');
    setReportDescription('');
    setPhotoPreview(null);
    setIsReportModalOpen(false);
    setActiveTab('lost');
    setExpandedReportId(null);
    setSuccessToast(`Report lodged under Reference ${ref}. Duty staff notified.`);
    setTimeout(() => setSuccessToast(null), 6000);
  }

  // Submit Claim
  function handleSubmitClaim(e: React.FormEvent) {
    e.preventDefault();
    if (!claimModalItem || !claimDescription.trim()) return;

    const ref = submitGuestFoundItemClaim({
      room,
      guestName,
      itemId: claimModalItem.id,
      itemName: claimModalItem.name,
      message: claimDescription.trim(),
    });

    setClaimModalItem(null);
    setClaimDescription('');
    setSuccessToast(`Ownership claim submitted (${ref}). Front Desk will verify.`);
    setTimeout(() => setSuccessToast(null), 6000);
  }

  return (
    <div className="space-y-6 sm:space-y-8 pb-12 max-w-7xl mx-auto w-full">
      {/* Success Banner */}
      {successToast && (
        <div className="guest-card flex items-start gap-2.5 border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden />
          <div>
            <p className="font-semibold text-emerald-600 dark:text-emerald-300">Request Recorded</p>
            <p className="guest-muted text-xs mt-0.5">{successToast}</p>
          </div>
        </div>
      )}

      {/* Minimal Top Switcher: Lost Items vs Found Items */}
      <div className="guest-surface grid grid-cols-2 gap-2 p-1 rounded-2xl">
        <button
          type="button"
          onClick={() => setActiveTab('lost')}
          className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
            activeTab === 'lost'
              ? 'bg-amber-400 text-ink-950 shadow-md font-bold'
              : 'guest-muted hover:opacity-80'
          }`}
        >
          <HelpCircle className="h-4 w-4 shrink-0" />
          <span>Lost Items</span>
          {guestReports.length > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/15 font-mono">
              {guestReports.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('found')}
          className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
            activeTab === 'found'
              ? 'bg-amber-400 text-ink-950 shadow-md font-bold'
              : 'guest-muted hover:opacity-80'
          }`}
        >
          <PackageSearch className="h-4 w-4 shrink-0" />
          <span>Found Items</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-black/15 font-mono">
            {visibleFoundItems.length}
          </span>
        </button>
      </div>

      {/* SECTION A: ENQUIRE ABOUT A FOUND ITEM */}
      {activeTab === 'found' && (
        <div className="space-y-4">
          {/* Minimal Search Bar */}
          <div className="relative">
            <Search className="guest-muted absolute left-3.5 top-3 h-4 w-4" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search found items by name or location..."
              className="guest-field w-full pl-10 pr-16 py-2.5 text-xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="guest-muted absolute right-3 top-2.5 text-xs hover:opacity-80 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          {/* Found Items Grid */}
          <div className="space-y-3">
            {filteredFoundItems.length === 0 ? (
              <GuestEmptyState
                icon={PackageSearch}
                title="No matching found items"
                hint="Switch to Lost Items to report a missing item."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {filteredFoundItems.map((item) => {
                  const isClaimedByMe =
                    Boolean(normalizedRoom) &&
                    String(item.claimedRoom || '').trim().toLowerCase() === normalizedRoom;
                  const isClaimApproved =
                    isClaimedByMe &&
                    (item.lifecycleStatus === 'Claimed' || item.lifecycleStatus === 'Verified & Returned to Guest');
                  return (
                    <div
                      key={item.id}
                      className="guest-card overflow-hidden flex flex-col justify-between hover:border-amber-400/50 transition-all"
                    >
                      {/* Item Preview Header */}
                      <div className="guest-surface-2 relative h-40 sm:h-44 md:h-48 flex items-center justify-center overflow-hidden">
                        {item.photo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.photo}
                            alt={item.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="guest-muted flex flex-col items-center gap-1">
                            <PackageSearch className="h-8 w-8" />
                            <span className="text-[10px]">Photo not uploaded</span>
                          </div>
                        )}

                        <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-sm text-[10px] font-medium text-amber-300 border border-white/10">
                          #{item.id}
                        </span>

                        {item.claimed && (
                          <span
                            className={`absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md backdrop-blur-sm text-[10px] font-semibold text-white ${
                              isClaimApproved ? 'bg-emerald-500/85' : 'bg-purple-500/80'
                            }`}
                          >
                            {isClaimApproved ? 'Approved' : isClaimedByMe ? 'Claimed by you' : 'Claim in review'}
                          </span>
                        )}
                      </div>

                      {/* Content */}
                      <div className="p-3.5 flex-1 flex flex-col justify-between space-y-3">
                        <div className="space-y-1.5">
                          <h3 className="text-xs font-bold leading-snug">{item.name}</h3>
                          <div className="guest-muted space-y-1 text-[11px]">
                            <p className="flex items-center gap-1.5">
                              <MapPin className="h-3 w-3 text-amber-500 shrink-0" />
                              <span>
                                Found at: <strong className="text-[var(--gs-text)]">{item.foundLocation}</strong>
                              </span>
                            </p>
                            <p className="flex items-center gap-1.5">
                              <Calendar className="h-3 w-3 shrink-0" />
                              <span>Logged: {item.foundDate}</span>
                            </p>
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="pt-2 border-t guest-border">
                          {isClaimApproved ? (
                            <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-center">
                              <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-300 flex items-center justify-center gap-1">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Claim Approved</span>
                              </p>
                              <p className="guest-muted text-[10px] mt-0.5">
                                Approved by Front Desk for collection / handover.
                              </p>
                            </div>
                          ) : isClaimedByMe ? (
                            <div className="p-2 rounded-xl bg-purple-500/10 border border-purple-500/30 text-center">
                              <p className="text-[11px] font-bold text-purple-600 dark:text-purple-300 flex items-center justify-center gap-1">
                                <ShieldCheck className="h-3.5 w-3.5" />
                                <span>Verification Pending</span>
                              </p>
                              <p className="guest-muted text-[10px] mt-0.5">
                                Present room key and photo ID at Front Desk to collect.
                              </p>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={item.claimed}
                              onClick={() => setClaimModalItem({ id: item.id, name: item.name, photo: item.photo })}
                              className="w-full py-2 px-3 rounded-xl bg-amber-400 text-ink-950 text-xs font-bold hover:bg-amber-300 transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                              <span>Claim Item</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION B: LOST ITEMS & STATUS TIMELINE */}
      {activeTab === 'lost' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <GuestSectionHeader title="Lost Items" />
            <button
              type="button"
              onClick={() => setIsReportModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400 text-ink-950 text-xs font-bold hover:bg-amber-300 transition-colors shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Report Lost Item</span>
            </button>
          </div>

          {guestReports.length === 0 ? (
            <GuestEmptyState
              icon={FileQuestion}
              title="No lost items reported"
              hint="Tap 'Report Lost Item' to submit a missing item report."
            />
          ) : (
            <div className="space-y-2.5">
              {guestReports.map((report) => {
                const isExpanded = expandedReportId === report.ref;
                const timingLabel =
                  report.dateLost && report.timeLost && !report.dateLost.includes(report.timeLost)
                    ? `${report.dateLost} · ${report.timeLost}`
                    : report.dateLost === 'Today' && !report.timeLost
                      ? report.submittedAt
                      : report.dateLost || report.timeLost || report.submittedAt;

                return (
                  <div
                    key={report.id}
                    className="guest-card overflow-hidden transition-all hover:border-amber-400/50"
                  >
                    {/* Minimal Row: Icon + Lost Item Name + Right Arrow */}
                    <button
                      type="button"
                      onClick={() => setExpandedReportId(isExpanded ? null : report.ref)}
                      aria-expanded={isExpanded}
                      aria-label={`${isExpanded ? 'Hide' : 'Show'} details for ${report.itemName}`}
                      className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="grid h-9 w-9 place-items-center rounded-xl bg-amber-400/15 text-amber-500 shrink-0">
                          <PackageSearch className="h-4 w-4" />
                        </span>
                        <span className="text-sm font-semibold text-[var(--gs-text)] truncate">
                          {report.itemName}
                        </span>
                      </div>

                      <span className="guest-surface-2 grid h-8 w-8 place-items-center rounded-lg shrink-0">
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4 text-[var(--gs-text)]" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-[var(--gs-text)]" />
                        )}
                      </span>
                    </button>

                    {/* Expanded Details: Name, Uploaded Image, Location & Timing, Vertical Timeline */}
                    {isExpanded && (
                      <div className="px-4 pb-4 pt-3 border-t guest-border space-y-4 text-xs">
                        <div className="flex flex-col sm:flex-row gap-3.5 items-start">
                          {report.photoUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={report.photoUrl}
                              alt={report.itemName}
                              className="h-28 w-28 rounded-xl object-cover border guest-border shrink-0"
                            />
                          ) : (
                            <div className="guest-surface-2 guest-muted h-28 w-28 rounded-xl border border-dashed flex flex-col items-center justify-center gap-1 shrink-0">
                              <ImageOff className="h-4 w-4" />
                              <span className="text-[10px]">No image uploaded</span>
                            </div>
                          )}

                          <div className="space-y-2 min-w-0 flex-1">
                            <p className="text-sm font-bold text-[var(--gs-text)]">{report.itemName}</p>
                            <div className="guest-muted space-y-1.5">
                              <p className="flex items-center gap-1.5">
                                <MapPin className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                                <span>
                                  <strong className="text-[var(--gs-text)]">Location:</strong>{' '}
                                  {report.lastLocation || 'Hotel Property'}
                                </span>
                              </p>
                              <p className="flex items-center gap-1.5">
                                <Clock className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                                <span>
                                  <strong className="text-[var(--gs-text)]">Timing:</strong> {timingLabel}
                                </span>
                              </p>
                            </div>
                          </div>
                        </div>

                        {report.staffNotes && (
                          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px]">
                            <strong className="font-semibold text-amber-600 dark:text-amber-300">
                              Front Desk Update:
                            </strong>{' '}
                            <span className="text-[var(--gs-text)]">{report.staffNotes}</span>
                          </div>
                        )}

                        {(() => {
                          const timelineSteps = buildReportTimelineSteps(report);
                          return (
                            <div className="space-y-2 pt-2 border-t guest-border">
                              <p className="guest-muted text-[10px] font-semibold uppercase tracking-wider">
                                Status Timeline
                              </p>
                              <ol className="relative border-l-2 guest-border ml-2 space-y-3">
                                {timelineSteps.map((step, i) => {
                                  const dotClass =
                                    step.tone === 'found'
                                      ? 'border-emerald-500 bg-emerald-500'
                                      : step.tone === 'not_found'
                                        ? 'border-rose-500 bg-rose-500'
                                        : step.done
                                          ? 'border-amber-500 bg-amber-500'
                                          : 'guest-border guest-surface';
                                  const labelClass =
                                    step.tone === 'found'
                                      ? 'text-emerald-600 dark:text-emerald-300'
                                      : step.tone === 'not_found'
                                        ? 'text-rose-600 dark:text-rose-300'
                                        : step.done
                                          ? 'text-[var(--gs-text)]'
                                          : 'guest-muted';

                                  return (
                                    <li key={`${step.label}-${i}`} className="ml-4 relative">
                                      <span
                                        className={`absolute -left-[22px] top-1.5 h-2.5 w-2.5 rounded-full border ${dotClass}`}
                                      />
                                      <div className="flex items-center gap-2">
                                        <span className={`font-semibold text-[11px] ${labelClass}`}>
                                          {step.label}
                                        </span>
                                        {step.at && (
                                          <span className="guest-muted text-[10px] font-mono">{step.at}</span>
                                        )}
                                      </div>
                                      {step.note && (
                                        <p className="guest-muted text-[11px] mt-0.5">{step.note}</p>
                                      )}
                                    </li>
                                  );
                                })}
                              </ol>
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: REPORT A LOST ITEM SHEET */}
      {isReportModalOpen && (
        <GuestSheet
          title="Report a Lost Item"
          onClose={() => setIsReportModalOpen(false)}
          footer={
            <div className="flex items-center gap-2 w-full">
              <button
                type="button"
                onClick={() => setIsReportModalOpen(false)}
                className="guest-chip-btn flex-1 py-3 px-4 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!reportItemName.trim() || !reportDescription.trim()}
                onClick={handleSubmitReport}
                className="flex-2 py-3 px-4 rounded-xl bg-amber-400 text-ink-950 text-xs font-bold hover:bg-amber-300 shadow-md disabled:opacity-40 flex items-center justify-center gap-2"
              >
                <Send className="h-4 w-4" />
                <span>Submit to Front Desk</span>
              </button>
            </div>
          }
        >
          <form onSubmit={handleSubmitReport} className="space-y-4 text-xs">
            {/* Auto-Linked Room & Guest Info */}
            <div className="guest-surface-2 p-3 rounded-xl flex items-center justify-between">
              <div>
                <p className="guest-muted text-[10px] font-medium">Guest &amp; Room Details (Auto-linked)</p>
                <p className="font-bold text-[var(--gs-text)]">{guestName} · Room {room}</p>
              </div>
              <span className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 font-semibold text-[10px] border border-emerald-500/30">
                Verified Stay
              </span>
            </div>

            {/* Item Name */}
            <div className="space-y-1">
              <label htmlFor="lf-name" className="guest-muted font-semibold block">
                Item Name / Title <span className="text-amber-500">*</span>
              </label>
              <input
                id="lf-name"
                type="text"
                required
                value={reportItemName}
                onChange={(e) => setReportItemName(e.target.value)}
                placeholder="e.g. Silver iPad Pro with black folio cover"
                className="guest-field w-full px-3 py-2.5 text-xs"
              />
            </div>

            {/* Category */}
            <div className="space-y-1">
              <label htmlFor="lf-cat" className="guest-muted font-semibold block">
                Category <span className="text-amber-500">*</span>
              </label>
              <select
                id="lf-cat"
                value={reportCategory}
                onChange={(e) => setReportCategory(e.target.value)}
                className="guest-field w-full px-3 py-2.5 text-xs"
              >
                {ITEM_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Date & Time Lost (Past dates & past times only when Today is selected) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="lf-date" className="guest-muted font-semibold block">
                  Date Lost
                </label>
                <PastDatePicker
                  id="lf-date"
                  value={reportDateLostIso}
                  variant="guest"
                  onChange={(nextIso) => {
                    setReportDateLostIso(nextIso);
                    const { t24, t12, todayIso } = getCurrentTimePair();
                    if (nextIso === todayIso) {
                      const sel24 = format12To24(reportTimeLost);
                      if (!sel24 || sel24 > t24) {
                        setReportTimeLost(t12);
                      }
                    }
                  }}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="lf-time" className="guest-muted font-semibold block">
                  Approx. Time
                </label>
                <GuestAlarmTimePicker
                  id="lf-time"
                  value={reportTimeLost}
                  showImmediately={false}
                  maxTime={
                    reportDateLostIso === getCurrentTimePair().todayIso
                      ? getCurrentTimePair().t24
                      : undefined
                  }
                  onChange={(newTime) => setReportTimeLost(newTime)}
                />
              </div>
            </div>

            {/* Last Known Location */}
            <div className="space-y-1">
              <label htmlFor="lf-loc" className="guest-muted font-semibold block">
                Last Known Location
              </label>
              <select
                id="lf-loc"
                value={reportLastLocation}
                onChange={(e) => setReportLastLocation(e.target.value)}
                className="guest-field w-full px-3 py-2.5 text-xs"
              >
                {locationOptions.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            {/* Detailed Description */}
            <div className="space-y-1">
              <label htmlFor="lf-desc" className="guest-muted font-semibold block">
                Detailed Description &amp; Distinctive Marks <span className="text-amber-500">*</span>
              </label>
              <textarea
                id="lf-desc"
                required
                rows={3}
                value={reportDescription}
                onChange={(e) => setReportDescription(e.target.value)}
                placeholder="Include color, model number, brand, stickers, scratches, case details, or lock screen wallpaper..."
                className="guest-field w-full px-3 py-2 text-xs"
              />
            </div>

            {/* Photo Attachment */}
            <div className="space-y-1.5">
              <span className="guest-muted font-semibold block">Attach Photo (Optional)</span>
              {photoPreview ? (
                <div className="relative rounded-xl overflow-hidden border guest-border w-fit">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photoPreview} alt="Preview" className="h-28 w-auto object-cover rounded-xl" />
                  <button
                    type="button"
                    onClick={() => setPhotoPreview(null)}
                    className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/70 text-white hover:bg-black"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <label className="guest-surface-2 guest-muted flex items-center justify-center gap-2 p-3 rounded-xl border border-dashed cursor-pointer hover:opacity-80 transition-opacity">
                  <Camera className="h-4 w-4 text-amber-500" />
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
          </form>
        </GuestSheet>
      )}

      {/* MODAL 2: CLAIM FOUND ITEM SHEET */}
      {claimModalItem && (
        <GuestSheet
          title="Verify &amp; Claim Item"
          onClose={() => setClaimModalItem(null)}
          footer={
            <div className="flex items-center gap-2 w-full">
              <button
                type="button"
                onClick={() => setClaimModalItem(null)}
                className="guest-chip-btn flex-1 py-3 px-4 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!claimDescription.trim()}
                onClick={handleSubmitClaim}
                className="flex-2 py-3 px-4 rounded-xl bg-amber-400 text-ink-950 text-xs font-bold hover:bg-amber-300 shadow-md disabled:opacity-40 flex items-center justify-center gap-2"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Submit Claim</span>
              </button>
            </div>
          }
        >
          <div className="space-y-4 text-xs">
            <div className="guest-surface-2 p-3 rounded-xl flex items-center gap-3">
              {claimModalItem.photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={claimModalItem.photo}
                  alt={claimModalItem.name}
                  className="h-12 w-12 rounded-lg object-cover"
                />
              ) : (
                <span className="grid h-12 w-12 place-items-center rounded-lg bg-amber-400/20 text-amber-500">
                  <PackageSearch className="h-6 w-6" />
                </span>
              )}
              <div>
                <span className="text-[10px] text-amber-500 font-mono font-bold">Item #{claimModalItem.id}</span>
                <p className="font-bold text-[var(--gs-text)]">{claimModalItem.name}</p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25">
              <p className="font-semibold text-amber-600 dark:text-amber-300 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4" />
                <span>Security Ownership Verification</span>
              </p>
              <p className="guest-muted text-[11px] mt-1 leading-relaxed">
                To prevent wrongful collection, describe any secret or unique identifiers (e.g. lock code, contents, engraving, or specific markings).
              </p>
            </div>

            <div className="space-y-1">
              <label htmlFor="claim-desc" className="guest-muted font-semibold block">
                Proof of Ownership / Identifying Details <span className="text-amber-500">*</span>
              </label>
              <textarea
                id="claim-desc"
                required
                rows={3}
                value={claimDescription}
                onChange={(e) => setClaimDescription(e.target.value)}
                placeholder="e.g. The phone has a lock screen showing two golden retrievers, and a small hairline scratch on the top-right corner..."
                className="guest-field w-full px-3 py-2 text-xs"
              />
            </div>

            <p className="guest-muted text-[11px]">
              Upon submission, Front Desk will be alerted. You can proceed to the Front Desk at your convenience with your photo ID to retrieve the item.
            </p>
          </div>
        </GuestSheet>
      )}
    </div>
  );
}
