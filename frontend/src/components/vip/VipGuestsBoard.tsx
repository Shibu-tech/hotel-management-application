'use client';

import { useGmPopup } from '@/components/executive/GmNavigation';

import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  Inbox,
  Receipt,
  Send,
  UserPlus,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/frontdesk/Modal';
import { CheckoutDialog, IdTypeSelector } from '@/components/frontdesk/StaysPanel';
import {
  RegisterVipMemberModal,
  VipMemberProfileModal,
  buildVipProfileFromStay,
  type VipDetailedProfile,
} from '@/components/vip/VipGuestModals';
import { ApiError } from '@/lib/authApi';
import { formatCompactStayRange } from '@/lib/bookings';
import {
  checkOut,
  checkoutBlockers,
  escalateRequest,
  requestStep,
  routeRequest,
  type RouteDept,
} from '@/lib/frontDesk';
import { fetchHotelIdTypes, type GuestIdTypeDto } from '@/lib/hotelIdTypesApi';
import { checkOutHotelStay } from '@/lib/hotelStaysApi';
import { useDemo } from '@/lib/store';
import { cn } from '@/lib/utils';
import type { StayRecord, VipGuestRecord, WorkItem } from '@/types/demo';

const DEFAULT_FALLBACK_ID_TYPES: GuestIdTypeDto[] = [
  { id: -1, name: 'Aadhaar Card' },
  { id: -2, name: 'Passport' },
  { id: -3, name: 'Driving License' },
  { id: -4, name: 'Voter ID' },
];

export interface FocusedVipTarget {
  stayId?: string;
  room?: string;
  guest?: string;
}

export function VipGuestsBoard({
  roleMode = 'front_desk',
  initialFocusedVip,
  onClearFocusedVip,
}: {
  roleMode?: 'front_desk' | 'general_manager';
  initialFocusedVip?: FocusedVipTarget | null;
  onClearFocusedVip?: () => void;
}) {
  const { state, fdAction, currentHotelSlug, notify } = useDemo();
  const actorLabel = roleMode === 'general_manager' ? 'General Manager' : 'Front Desk';
  // "VIP Active Requests & SLA" is removed from the Front Desk VIP section.
  // Set this to `true` to bring the tab back for Front Desk as well.
  const showRequestsTab = roleMode === 'general_manager';

  const [activeSubTab, setActiveSubTab] = useState<'profiles' | 'requests'>('profiles');
  const [statusFilter, setStatusFilter] = useState<'active' | 'checked_out' | 'all'>('active');

  const [idTypes, setIdTypes] = useState<GuestIdTypeDto[]>(() =>
    currentHotelSlug ? [] : DEFAULT_FALLBACK_ID_TYPES,
  );

  const [selectedVipProfile, setSelectedVipProfile] = useGmPopup<VipDetailedProfile | null>('selectedVipProfile', null);
  const [activeCheckoutStay, setActiveCheckoutStay] = useGmPopup<StayRecord | null>('activeCheckoutStay', null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);

  const [showRegisterModal, setShowRegisterModal] = useGmPopup('showRegisterModal', false);

  const [activeRequestDetail, setActiveRequestDetail] = useGmPopup<WorkItem | null>('activeRequestDetail', null);
  const [forwardDept, setForwardDept] = useState<RouteDept>('housekeeping');
  const [forwardNotes, setForwardNotes] = useState('');
  const [forwardSuccess, setForwardSuccess] = useState(false);

  useEffect(() => {
    if (!currentHotelSlug) {
      setIdTypes(DEFAULT_FALLBACK_ID_TYPES);
      return;
    }
    let cancelled = false;
    fetchHotelIdTypes(currentHotelSlug)
      .then((list) => {
        if (!cancelled && Array.isArray(list)) setIdTypes(list);
      })
      .catch(() => {
        // Ignore silent fetch error; modal shows empty/fallback cleanly
      });
    return () => {
      cancelled = true;
    };
  }, [currentHotelSlug]);

  const stays = state.frontDesk?.stays ?? [];
  const backendVips = state.vipGuests ?? [];

  // Build unified VIP stay entries combining active/checked-out StayRecords and persisted vipGuests
  const vipEntries = useMemo(() => {
    const entries: Array<{ stay: StayRecord; vipRecord?: VipGuestRecord }> = [];
    const seenIds = new Set<string>();

    for (const st of stays) {
      if (!st.vip) continue;
      const matched = backendVips.find(
        (v) =>
          (v.stayRef && st.bookingRef && v.stayRef === st.bookingRef) ||
          (v.roomNumber === st.room &&
            v.guestName.toLowerCase() === st.guest.toLowerCase() &&
            ((st.status === 'checked_out') === (v.status === 'CHECKED_OUT'))),
      );
      entries.push({ stay: st, vipRecord: matched });
      seenIds.add(st.id);
    }

    for (const v of backendVips) {
      const alreadyMatched = entries.some(
        (e) =>
          e.vipRecord?.memberCode === v.memberCode ||
          (v.stayRef && e.stay.bookingRef === v.stayRef),
      );
      if (alreadyMatched) continue;

      const parsedNights = Math.max(
        1,
        parseInt(String(v.duration || '').replace(/\D+/g, ''), 10) || 1,
      );
      const amt = parseFloat(String(v.folioBalance || '').replace(/[^0-9.]/g, ''));
      const synthesizedStay: StayRecord = {
        id: `vip-rec-${v.id ?? v.memberCode}`,
        room: v.roomNumber || '—',
        guest: v.guestName,
        guestPhone: v.guestPhone,
        guestEmail: v.guestEmail,
        bookingRef: v.stayRef || v.memberCode,
        roomType: v.typeFull || v.typeTag || 'Room',
        arrival: v.checkInDate || 'Check-In',
        departure: v.checkOutDate || 'Check-Out',
        nights: parsedNights,
        status:
          v.status === 'CHECKED_OUT'
            ? 'checked_out'
            : v.status === 'EXPECTED'
              ? 'expected'
              : 'in_house',
        vip: true,
        vipTier: 'VIP',
        memberCode: v.memberCode,
        preferencesSummary: v.roomPreferences,
        dietarySummary: v.foodPreferences,
        milestone: v.notes,
        gmStatus: v.gmProtocol || 'VIP Protocol Active',
        verifiedBy: v.verifiedBy || actorLabel,
        preCheckIn: v.idVerified || v.status !== 'EXPECTED' ? 'verified' : 'none',
        idChecked: Boolean(v.idVerified || v.status !== 'EXPECTED'),
        paid: v.status === 'CHECKED_OUT' && Number.isFinite(amt) ? amt : 0,
        cardMask: '••••',
        ...(v.status === 'CHECKED_OUT' && Number.isFinite(amt) && amt > 0
          ? {
              folioHistory: [
                {
                  id: `vip-fo-${v.id ?? v.memberCode}`,
                  label: `${v.typeFull || 'VIP Stay'} (${parsedNights} night${parsedNights === 1 ? '' : 's'}) · Settled`,
                  amount: amt,
                  date: v.checkOutDate || 'Checked Out',
                  paid: true,
                  paidAt: v.checkOutDate || 'Checked Out',
                },
              ],
            }
          : {}),
      };
      if (!seenIds.has(synthesizedStay.id)) {
        entries.push({ stay: synthesizedStay, vipRecord: v });
      }
    }

    return entries;
  }, [stays, backendVips, actorLabel]);

  const activeVipCount = vipEntries.filter((e) => e.stay.status !== 'checked_out').length;
  const checkedOutVipCount = vipEntries.filter((e) => e.stay.status === 'checked_out').length;

  const filteredVipEntries = useMemo(() => {
    return vipEntries.filter((e) => {
      if (statusFilter === 'active') return e.stay.status !== 'checked_out';
      if (statusFilter === 'checked_out') return e.stay.status === 'checked_out';
      return true;
    });
  }, [vipEntries, statusFilter]);

  const vipRoomNumbers = useMemo(
    () => new Set(vipEntries.filter((e) => e.stay.status !== 'checked_out').map((e) => e.stay.room)),
    [vipEntries],
  );
  const allDeskRequests = state.items.front_desk_coordinator ?? [];
  const vipRequests = useMemo(() => {
    return allDeskRequests.filter(
      (item) => item.priority === 'vip' || (item.room && vipRoomNumbers.has(item.room)),
    );
  }, [allDeskRequests, vipRoomNumbers]);

  // Auto-open VIP Member Profile when navigated from Stays VIP banner
  useEffect(() => {
    if (!initialFocusedVip) return;
    const match = vipEntries.find(
      (e) =>
        (initialFocusedVip.stayId && e.stay.id === initialFocusedVip.stayId) ||
        (initialFocusedVip.room &&
          e.stay.room === initialFocusedVip.room &&
          (!initialFocusedVip.guest ||
            e.stay.guest.toLowerCase() === initialFocusedVip.guest.toLowerCase())),
    );
    setActiveSubTab('profiles');
    if (match) {
      if (match.stay.status === 'checked_out') {
        setStatusFilter('all');
      }
      setSelectedVipProfile(buildVipProfileFromStay(match.stay, state, match.vipRecord));
    }
    onClearFocusedVip?.();
  }, [initialFocusedVip, vipEntries, state, onClearFocusedVip]);

  const getInitials = (name: string) =>
    name
      .split(' ')
      .map((n) => n[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase();

  const renderStatusBadge = (st: StayRecord) => {
    if (st.status === 'checked_out') {
      return <Badge tone="neutral">Checked Out</Badge>;
    }
    if (st.status === 'expected') {
      return <Badge tone="info">Arriving</Badge>;
    }
    if (st.departsToday) {
      return <Badge tone="warning">Departing Today</Badge>;
    }
    return <Badge tone="success">In-House</Badge>;
  };

  const handleForwardVipRequest = () => {
    if (!activeRequestDetail || !fdAction) return;
    fdAction((s) => {
      const res = routeRequest(s, activeRequestDetail.id, forwardDept);
      if ('error' in res) return { error: res.error };
      const nextState = res.next;
      nextState.feed = [
        {
          id: `feed-vip-fwd-${Date.now()}`,
          at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          role: actorLabel,
          text: `VIP Request [${activeRequestDetail.ref || activeRequestDetail.id}] routed to ${forwardDept}${forwardNotes.trim() ? `: ${forwardNotes.trim()}` : ''}`,
        },
        ...nextState.feed,
      ];
      return { next: nextState, message: `VIP Request routed to ${forwardDept}` };
    });
    setForwardSuccess(true);
    setTimeout(() => {
      setForwardSuccess(false);
      setActiveRequestDetail(null);
      setForwardNotes('');
    }, 900);
  };

  const vipStatusChips = (
    <div className="flex flex-nowrap items-center gap-1 sm:gap-2">
      {[
        { id: 'active', label: 'Active VIP Stays', count: activeVipCount },
        { id: 'checked_out', label: 'Checked Out', count: checkedOutVipCount },
        { id: 'all', label: 'All VIP Records', count: vipEntries.length },
      ].map((f) => (
        <button
          key={f.id}
          type="button"
          aria-pressed={statusFilter === f.id}
          onClick={() => setStatusFilter(f.id as typeof statusFilter)}
          className={cn(
            'inline-flex h-8 items-center gap-1 rounded-lg border px-1.5 text-[10px] font-semibold sm:h-9 sm:gap-2 sm:rounded-xl sm:px-3.5 sm:text-xs whitespace-nowrap transition cursor-pointer',
            statusFilter === f.id
              ? 'chip-accent shadow-xs'
              : 'border-white/10 bg-white/[0.03] text-mist-300 hover:bg-white/5 hover:text-white',
          )}
        >
          <span>{f.label}</span>
          <span
            className={cn(
              'rounded-full px-1 py-0.5 text-[10px] font-bold sm:px-1.5 sm:text-[11px] tabular-nums leading-none',
              statusFilter === f.id ? 'bg-amber-400/20' : 'bg-white/10 text-mist-200',
            )}
          >
            {f.count}
          </span>
        </button>
      ))}
    </div>
  );

  const liveCheckoutStay = activeCheckoutStay
    ? stays.find((s) => s.id === activeCheckoutStay.id) ?? activeCheckoutStay
    : null;

  return (
    <div className="flex flex-col min-h-0 h-[calc(100dvh-78px)] lg:h-full overflow-hidden gap-3 sm:gap-4">
      {/* Header & Subtabs (locked permanently at top — zero scroll drift) */}
      <div className="shrink-0 z-30 flex flex-col gap-2 rounded-2xl border border-white/10 bg-ink-900 px-2 py-2 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-4 sm:py-3.5">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          {roleMode === 'general_manager' && (
            <h2 className="text-lg font-bold text-white">VIP Guests</h2>
          )}
          {!showRequestsTab && vipStatusChips}
          {showRequestsTab && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] p-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveSubTab('profiles')}
              className={cn(
                'flex items-center gap-2 rounded-lg border px-3.5 py-1.5 font-semibold transition cursor-pointer',
                activeSubTab === 'profiles'
                  ? 'chip-accent'
                  : 'border-transparent text-mist-300 hover:bg-white/5 hover:text-white',
              )}
            >
              <Crown className="h-3.5 w-3.5" />
              <span>VIP Members &amp; Profiles</span>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold tabular-nums">
                {vipEntries.length}
              </span>
            </button>

            {showRequestsTab && (
              <button
                type="button"
                onClick={() => setActiveSubTab('requests')}
                className={cn(
                  'flex items-center gap-2 rounded-lg border px-3.5 py-1.5 font-semibold transition cursor-pointer',
                  activeSubTab === 'requests'
                    ? 'chip-accent'
                    : 'border-transparent text-mist-300 hover:bg-white/5 hover:text-white',
              )}
              >
                <Inbox className="h-3.5 w-3.5" />
                <span>VIP Active Requests &amp; SLA</span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold tabular-nums">
                  {vipRequests.length}
                </span>
              </button>
            )}
          </div>
          )}
        </div>

        <Button
          size="sm"
          variant="accent"
          iconLeft={UserPlus}
          onClick={() => setShowRegisterModal(true)}
          className="h-8 w-full shrink-0 justify-center rounded-xl px-3 text-xs font-semibold whitespace-nowrap sm:h-9 sm:w-auto sm:px-4"
        >
          Add VIP Member
        </Button>
      </div>

      {/* VIEW 1: VIP Profiles */}
      {activeSubTab === 'profiles' && (
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-0.5 pb-6 space-y-4">
          {showRequestsTab && vipStatusChips}

          {filteredVipEntries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-10 text-center">
              <Crown className="mx-auto mb-2.5 h-7 w-7 text-amber-400 opacity-80" />
              <p className="text-sm font-semibold text-white">No VIP members in this view</p>
              <p className="mt-1 text-xs text-mist-400">
                Click &ldquo;Add VIP Member&rdquo; or mark a guest as VIP during Stay registration.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredVipEntries.map(({ stay: st, vipRecord }) => {
                const initials = getInitials(st.guest);

                return (
                  <div
                    key={st.id}
                    className="panel flex flex-col justify-between gap-4 rounded-2xl border border-white/10 p-5 transition hover:border-amber-400/40"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-amber-400/35 bg-amber-500/15 text-sm font-bold text-amber-300">
                            {initials}
                          </div>
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-bold text-white">{st.guest}</h3>
                            <p className="mt-0.5 truncate text-xs text-mist-300">
                              Room {st.room} · {st.roomType}
                            </p>
                          </div>
                        </div>
                        <Badge tone="accent">
                          <span className="inline-flex items-center gap-1">
                            <Crown className="h-3 w-3" />
                            <span>VIP</span>
                          </span>
                        </Badge>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                        {renderStatusBadge(st)}
                        <span className="text-[11px] text-mist-400">
                          {st.nights} night{st.nights === 1 ? '' : 's'} ·{' '}
                          {formatCompactStayRange(
                            st.arrival,
                            st.departure,
                            st.arrivalDate,
                            st.departureDate,
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
                      <Button
                        size="sm"
                        variant="subtle"
                        iconLeft={Crown}
                        onClick={() =>
                          setSelectedVipProfile(buildVipProfileFromStay(st, state, vipRecord))
                        }
                      >
                        View Profile
                      </Button>
                      <Button
                        size="sm"
                        variant="accent"
                        iconLeft={Receipt}
                        onClick={() => setActiveCheckoutStay(st)}
                      >
                        {st.status === 'checked_out' ? 'Folio Record' : 'Folio & checkout'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: VIP Active Requests */}
      {showRequestsTab && activeSubTab === 'requests' && (
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-0.5 pb-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5 text-xs">
            <div className="flex items-center gap-2 text-amber-300 font-medium">
              <Crown className="h-4 w-4 shrink-0" />
              <span>
                Real-time requests initiated by VIP Guests under priority service handling.
              </span>
            </div>
            <Badge tone="accent">
              {vipRequests.filter((r) => r.status !== 'Done' && r.status !== 'Resolved').length} Active
            </Badge>
          </div>

          {vipRequests.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-10 text-center">
              <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-400 opacity-80" />
              <p className="text-sm font-semibold text-white">No pending VIP requests</p>
              <p className="mt-1 text-xs text-mist-400">
                All VIP guest requests are up to date.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {vipRequests.map((item) => (
                <div
                  key={item.id}
                  className="panel flex flex-col justify-between gap-3 rounded-xl border border-white/10 p-4 text-xs lg:flex-row lg:items-center"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="accent">VIP REQUEST</Badge>
                      <span className="truncate text-sm font-bold text-white">{item.title}</span>
                      {item.room && <Badge tone="neutral">Room {item.room}</Badge>}
                      <Badge
                        tone={
                          item.status === 'Done' || item.status === 'Resolved'
                            ? 'success'
                            : 'warning'
                        }
                      >
                        {item.status}
                      </Badge>
                    </div>
                    {(item.description || item.meta) && (
                      <p className="text-mist-300">{item.description ?? item.meta}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-mist-400">
                      <span>Created: {item.createdAt ?? 'Today'}</span>
                      {item.department && <span>· Dept: {item.department}</span>}
                      {item.assignee && (
                        <span className="text-cyan-300">· Assigned: {item.assignee}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="subtle"
                      onClick={() => {
                        setActiveRequestDetail(item);
                        setForwardNotes('');
                        setForwardSuccess(false);
                      }}
                    >
                      View / Route
                    </Button>
                    {item.status !== 'Done' && item.status !== 'Resolved' && (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            fdAction?.((s) => requestStep(s, item.id, { kind: 'accepted' }))
                          }
                        >
                          Acknowledge
                        </Button>
                        <Button
                          size="sm"
                          variant="accent"
                          onClick={() => fdAction?.((s) => escalateRequest(s, item.id))}
                        >
                          Escalate
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: VIP COMPLETE PROFILE */}
      {selectedVipProfile && (
        <VipMemberProfileModal
          profile={selectedVipProfile}
          onClose={() => setSelectedVipProfile(null)}
          onOpenFolio={() => {
            const matched = vipEntries.find(
              (e) =>
                e.stay.id === selectedVipProfile.id || e.stay.room === selectedVipProfile.room,
            );
            setSelectedVipProfile(null);
            if (matched) setActiveCheckoutStay(matched.stay);
          }}
        />
      )}

      {/* MODAL 2: REGISTER NEW VIP MEMBER */}
      {showRegisterModal && (
        <RegisterVipMemberModal
          verifiedByLabel={actorLabel}
          idTypes={idTypes}
          onIdTypesChange={setIdTypes}
          onClose={() => setShowRegisterModal(false)}
          renderIdTypeSelector={({ selectedName, onSelectName, onError }) => (
            <IdTypeSelector
              idPrefix="vip-reg"
              hotelSlug={currentHotelSlug}
              idTypes={idTypes}
              selectedName={selectedName}
              onSelectName={onSelectName}
              onIdTypesChange={setIdTypes}
              onError={onError}
            />
          )}
        />
      )}

      {/* MODAL 3: STANDARD FOLIO & CHECKOUT MODAL */}
      {liveCheckoutStay && (
        <CheckoutDialog
          stay={liveCheckoutStay}
          busy={checkoutBusy}
          onClose={() => setActiveCheckoutStay(null)}
          onCheckout={async () => {
            if (checkoutBlockers(state, liveCheckoutStay).length > 0) return;
            setCheckoutBusy(true);
            try {
              if (currentHotelSlug) {
                await checkOutHotelStay(currentHotelSlug, liveCheckoutStay.room);
              }
              if (!fdAction((s) => checkOut(s, liveCheckoutStay.id))) {
                setActiveCheckoutStay(null);
              }
            } catch (err: unknown) {
              notify(
                err instanceof ApiError || err instanceof Error
                  ? err.message
                  : 'Checkout failed on server.',
              );
            } finally {
              setCheckoutBusy(false);
            }
          }}
        />
      )}

      {/* MODAL 4: VIEW & FORWARD VIP REQUEST */}
      {activeRequestDetail && (
        <Modal
          title={`VIP Request Details · ${activeRequestDetail.title}`}
          onClose={() => setActiveRequestDetail(null)}
          footer={
            <div className="flex items-center justify-end gap-2 w-full">
              <Button variant="subtle" onClick={() => setActiveRequestDetail(null)}>
                Close
              </Button>
              <Button
                variant="accent"
                iconLeft={Send}
                onClick={handleForwardVipRequest}
                disabled={forwardSuccess}
              >
                {forwardSuccess ? 'Forwarded ✓' : 'Forward to Department'}
              </Button>
            </div>
          }
        >
          <div className="space-y-3.5 text-xs">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-white text-sm">{activeRequestDetail.title}</span>
                <Badge tone="accent">VIP Priority</Badge>
              </div>
              <p className="text-mist-200">
                {activeRequestDetail.description ?? activeRequestDetail.meta}
              </p>
            </div>

            <div className="space-y-2 pt-1 border-t border-white/10">
              <label className="font-semibold text-mist-300 block">
                Forward to Responsible Department:
              </label>
              <select
                value={forwardDept}
                onChange={(e) => setForwardDept(e.target.value as RouteDept)}
                className="field h-10 w-full text-xs font-semibold"
              >
                <option value="housekeeping">Housekeeping</option>
                <option value="maintenance">Maintenance &amp; Engineering</option>
                <option value="room_service">Food &amp; Beverage</option>
                <option value="spa">Spa &amp; Wellness</option>
              </select>

              <textarea
                rows={2}
                placeholder="Add VIP handling instructions for the department..."
                value={forwardNotes}
                onChange={(e) => setForwardNotes(e.target.value)}
                className="field w-full text-xs"
              />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
