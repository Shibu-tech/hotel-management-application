'use client';

import { useGmPopup } from '@/components/executive/GmNavigation';

import { useState, useMemo, useEffect } from 'react';
import {
  BedDouble,
  CheckCircle2,
  KeyRound,
  Sparkles,
  MoonStar,
  LogIn,
  LogOut,
  Search,
  ChevronDown,
  X,
  Copy,
  Check,
  Wrench,
  Clock,
  Plus,
  Send,
  Smartphone,
  AlertTriangle,
  User,
  Layers,
  Phone,
  Mail,
  Calendar,
  Hash,
  CreditCard,
  SlidersHorizontal,
  ShieldCheck,
  ChevronRight,
  ArrowLeft,
  Receipt,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/frontdesk/Modal';
import { useDemo } from '@/lib/store';
import { useServiceVisibility } from '@/lib/useServiceVisibility';
import { cn, money } from '@/lib/utils';
import { getComputedRoomsAndFloors, getRoomActiveBadges, isScheduledForToday } from '@/lib/inventoryRooms';
import { getOverdueCheckoutConflict, loadHotelCutoffTime, subscribeHotelCutoffTime } from '@/lib/hotelCutoff';
import { copyHotelLoginUrl } from '@/lib/hotelQrApi';
import { ManageRoomsModal } from '@/components/frontdesk/ManageRoomsModal';
import { confirmFolioLinesPayment, parseStayDateIso, resolveStayFolioLines } from '@/lib/frontDesk';
import { hotelRoomServiceFolio, type RoomServiceCharge } from '@/lib/roomServiceApi';
import { fetchFolioPayments, recordFolioPayment, updateHotelFolioBalance, type FolioPaymentDto } from '@/lib/hotelStaysApi';
import { summarizeStayFolio } from '@/lib/stayReport';
import { RoomBookingCalendar } from '@/components/frontdesk/RoomBookingCalendar';
import { fetchHotelRoomOrders, placeHotelRoomOrderWithResult, type BackendGuestOrderDto } from '@/lib/guestOrdersApi';
import { fetchHotelInventory, updateHotelRoomStatus } from '@/lib/hotelRoomsApi';
import { attachRealtimeListeners } from '@/lib/realtimeSync';
import { ApiError } from '@/lib/authApi';
import { RouteModal } from '@/components/frontdesk/RequestsPanel';
import { actOnFrontDeskRequest, createStaffFrontDeskCase, type RealtimeEvent } from '@/lib/frontDeskRequestsApi';
import { createHotelMaintenanceIssue } from '@/lib/maintenanceIssuesApi';
import type { RoomRecord, StayRecord, Readiness, MaintenanceReadiness, Tone, FolioLine } from '@/types/demo';

export const READINESS_TONE: Record<Readiness, Tone> = {
  ready: 'success',
  dirty: 'warning',
  cleaning: 'info',
  inspection_pending: 'warning',
  inspection_failed: 'danger',
  out_of_order: 'danger',
};

export type StatusFilterId =
  | 'all'
  | 'ready'
  | 'occupied'
  | 'dirty_cleaning'
  | 'maintenance'
  | 'inspection'
  | 'checkin'
  | 'checkout'
  | 'dnd';

export type CleaningSubfilter = 'all' | 'guest_request' | 'checkout';
export type MaintenanceSubfilter = 'all' | 'need_to_repair' | 'repairing';

export interface RoomTileData {
  no: string;
  floor: number;
  readiness: Readiness;
  maintenanceReadiness?: MaintenanceReadiness;
  occupied: boolean;
  dnd: boolean;
  dndDuration?: string;
  dndInstructions?: string;
  typeTag: string; // DLX, STE, TWN, KNG, PRES, RYL, PNT
  typeFull: string;
  statusLabel: string;
  statusKind: 'ready' | 'occupied' | 'dirty' | 'cleaning' | 'dnd' | 'checkin' | 'checkout' | 'inspection_pending' | 'out_of_order';
  badgeStatus: 'READY' | 'OCCUPIED' | 'BOOKED' | 'REQUIRED INSPECTION' | 'INSPECTION PENDING' | 'CLEANING' | 'OUT_OF_ORDER' | 'DND';
  guestName?: string;
  guestPhone?: string;
  guestEmail?: string;
  bookingRef?: string;
  checkInDate?: string;
  checkOutDate?: string;
  duration?: string;
  guestsCount?: number;
  vipTier?: string;
  folioBalance?: string;
  preferences?: string;
  previousGuest?: string;
  checkoutTime?: string;
  cleanerAssigned?: string;
  cleaningCategory?: 'guest_request' | 'cycle' | 'checkout';
  cycleInfo?: { dueDay: string; cycleDays: number; isOverdue: boolean; nextScheduled: string };
  vip?: boolean;
  stay?: StayRecord;
  pin: string;
}

export function RoomsPanel({ canManageInventory = false }: { canManageInventory?: boolean } = {}) {
  const { state, currentHotelSlug, fdAction, notify } = useDemo();
  const { isServiceEnabled } = useServiceVisibility({
    scope: 'staff',
    hotelSlug: currentHotelSlug || 'grand-adp',
  });
  const dndEnabled = isServiceEnabled('DND');
  const roomServiceEnabled = isServiceEnabled('ROOM_SERVICE');

  const [activeStatusFilter, setActiveStatusFilter] = useState<StatusFilterId>('all');
  const [selectedFloorFilter, setSelectedFloorFilter] = useState<number | 'all'>('all');
  const [isManageModalOpen, setIsManageModalOpen] = useGmPopup('isManageModalOpen', false);
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedFloors, setCollapsedFloors] = useState<Record<number, boolean>>({});
  const [cleaningSubfilter, setCleaningSubfilter] = useState<CleaningSubfilter>('all');
  const [maintenanceSubfilter, setMaintenanceSubfilter] = useState<MaintenanceSubfilter>('all');

  // Selected room highlight state (defaults to '303' per specification)
  const [selectedRoomNo, setSelectedRoomNo] = useState<string>('303');

  // Room Details Modal State
  const [drawerRoomNo, setDrawerRoomNo] = useGmPopup<string | null>('drawerRoomNo', null);
  const [drawerTab, setDrawerTab] = useState<'overview' | 'folio' | 'calendar'>('overview');
  const [copiedField, setCopiedField] = useState<'phone' | 'email' | null>(null);
  const [selectedFolioIds, setSelectedFolioIds] = useState<Record<string, boolean>>({});
  const [serviceCharges, setServiceCharges] = useState<RoomServiceCharge[]>([]);
  const [drawerDbOrders, setDrawerDbOrders] = useState<BackendGuestOrderDto[]>([]);
  const [drawerDbOrdersLoaded, setDrawerDbOrdersLoaded] = useState(false);
  const [drawerLiveFolioBalance, setDrawerLiveFolioBalance] = useState<string | null>(null);
  const [drawerEarlyCheckInFee, setDrawerEarlyCheckInFee] = useState<number>(0);

  useEffect(() => {
    if (!dndEnabled && activeStatusFilter === 'dnd') {
      setActiveStatusFilter('all');
    }
  }, [dndEnabled, activeStatusFilter]);

  useEffect(() => {
    if (!roomServiceEnabled && cleaningSubfilter === 'guest_request') {
      setCleaningSubfilter('all');
    }
  }, [roomServiceEnabled, cleaningSubfilter]);

  useEffect(() => {
    setServiceCharges([]);
    if (!drawerRoomNo || !currentHotelSlug) {
      setDrawerDbOrders([]);
      setDrawerDbOrdersLoaded(false);
      setDrawerLiveFolioBalance(null);
      setDrawerEarlyCheckInFee(0);
      return;
    }
    let active = true;
    setDrawerDbOrdersLoaded(false);
    const syncDrawerData = (event?: RealtimeEvent) => {
      const type = event?.type || '';
      if (drawerTab === 'folio' && (!event || /^(ORDER_|STAY_|ROOM_SERVICE_)/.test(type))) {
        hotelRoomServiceFolio(currentHotelSlug, drawerRoomNo)
          .then((charges) => { if (active) setServiceCharges(charges); })
          .catch(() => { if (active) setServiceCharges([]); });
      }
      if (!event || /^(ORDER_|STAY_)/.test(type)) fetchHotelRoomOrders(currentHotelSlug, drawerRoomNo, true).then((orders) => {
        if (active) {
          setDrawerDbOrders(orders);
          setDrawerDbOrdersLoaded(true);
        }
      });
      if (!event || /^(ROOM_UPDATED|STAY_|DND_|CLEANING_)/.test(type)) fetchHotelInventory(currentHotelSlug).then((inv) => {
        if (!active || !inv) return;
        const match = (inv.allRooms || []).find((r) => r.no === drawerRoomNo) as
          | (typeof inv.allRooms[number] & { earlyCheckIn?: boolean; earlyCheckInFee?: number })
          | undefined;
        if (match?.folioBalance !== undefined) {
          setDrawerLiveFolioBalance(match.folioBalance || '₹0.00 (Settled)');
        }
        if (match?.earlyCheckIn) {
          setDrawerEarlyCheckInFee(Number(match.earlyCheckInFee || 0));
        } else {
          setDrawerEarlyCheckInFee(0);
        }
      });
    };
    syncDrawerData();
    const detach = attachRealtimeListeners({
      scope: 'hotel',
      hotelSlug: currentHotelSlug,
      eventPrefixes: ['ROOM_UPDATED', 'ROOM_SERVICE_', 'STAY_', 'ORDER_', 'DND_', 'CLEANING_'],
      onSync: syncDrawerData,
    });
    return () => {
      active = false;
      detach();
    };
  }, [drawerRoomNo, drawerTab, currentHotelSlug]);

  const [dbFolioPayments, setDbFolioPayments] = useState<FolioPaymentDto[]>([]);
  const [extraDesc, setExtraDesc] = useState('');
  const [extraAmountInput, setExtraAmountInput] = useState('');
  const [folioPayModalOpen, setFolioPayModalOpen] = useState(false);
  const [folioPayMethod, setFolioPayMethod] = useState<'Cash' | 'UPI' | 'Cash + UPI'>('Cash');
  const [folioCashInput, setFolioCashInput] = useState('');
  const [folioUpiInput, setFolioUpiInput] = useState('');
  const [folioUpiTxnId, setFolioUpiTxnId] = useState('');
  const [folioPayError, setFolioPayError] = useState<string | null>(null);
  const [folioPaySaving, setFolioPaySaving] = useState(false);

  // Load persisted folio payments when Room Details drawer is on Folio Details tab
  useEffect(() => {
    if (!drawerRoomNo || drawerTab !== 'folio' || !currentHotelSlug) {
      setDbFolioPayments([]);
      return;
    }
    let active = true;
    const roomObj = (state.frontDesk?.stays ?? []).find((st) => st.room === drawerRoomNo && st.status !== 'checked_out');
    const loadPayments = () => {
      fetchFolioPayments(currentHotelSlug, drawerRoomNo, roomObj?.bookingRef)
        .then((rows) => {
          if (active) setDbFolioPayments(Array.isArray(rows) ? rows : []);
        })
        .catch(() => {
          if (active) setDbFolioPayments([]);
        });
    };
    loadPayments();
    const detach = attachRealtimeListeners({
      scope: 'hotel',
      hotelSlug: currentHotelSlug,
      eventPrefixes: ['ROOM_UPDATED', 'STAY_'],
      onSync: loadPayments,
    });
    return () => {
      active = false;
      detach();
    };
  }, [drawerRoomNo, drawerTab, currentHotelSlug]); // eslint-disable-line react-hooks/exhaustive-deps

  // Quick Task Modal
  const [showAssignTaskModal, setShowAssignTaskModal] = useGmPopup('showAssignTaskModal', false);
  const [taskType, setTaskType] = useState('Turnover Deep Clean');
  const [taskAssignee, setTaskAssignee] = useState('Vikram Singh (Housekeeping)');
  const [taskPriority, setTaskPriority] = useState('Urgent');

  // Local state for dynamic room overrides (status / independent flag toggling from drawer)
  const [roomOverrides, setRoomOverrides] = useState<
    Record<string, Partial<RoomTileData>>
  >({});

  useEffect(() => {
    setRoomOverrides({});
  }, [state.customRooms]);

  const stays = state.frontDesk?.stays ?? [];
  const stateRooms = state.frontDesk?.rooms ?? [];
  const [cutoffTime, setCutoffTime] = useState<string>(() => loadHotelCutoffTime(currentHotelSlug));

  useEffect(() => {
    setCutoffTime(loadHotelCutoffTime(currentHotelSlug));
    return subscribeHotelCutoffTime(currentHotelSlug, setCutoffTime);
  }, [currentHotelSlug]);

  // Compute live rooms and floors dynamically from store scoped to current hotel
  const { allRooms, floors: activeFloors, floorInfo: activeFloorInfo } = useMemo(() => {
    return getComputedRoomsAndFloors(state, roomOverrides, currentHotelSlug);
  }, [state, roomOverrides, currentHotelSlug]);

  const floorsList = activeFloors;

  const todayIso = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const allStays = state.frontDesk?.stays ?? [];

  const isFutureOnlyExpected = (r: RoomTileData) => {
    if (r.occupied || !r.stay || r.stay.status !== 'expected') return false;
    const arrIso = parseStayDateIso(r.stay.arrivalDate ?? r.stay.arrival ?? r.checkInDate);
    return Boolean(arrIso && arrIso > todayIso);
  };

  // Ready: physically vacant, ready, no active operational flags, and either has no active stay
  // OR only has a future-dated reservation (e.g. booked Dec 25-30 while today is Dec 22).
  const isNeedToRepairRoom = (r: RoomTileData) =>
    r.maintenanceReadiness === 'need_to_repair' ||
    (r.readiness === 'out_of_order' && r.maintenanceReadiness !== 'repairing');
  const isRepairingRoom = (r: RoomTileData) => r.maintenanceReadiness === 'repairing';
  const isMaintenanceRoom = (r: RoomTileData) => isNeedToRepairRoom(r) || isRepairingRoom(r);

  // Booked: remains true throughout the stay even when Cleaning, Maintenance, Inspection, DND, or Check-Out are active.
  const isBookedRoom = (r: RoomTileData) =>
    Boolean(r.occupied || r.stay?.status === 'in_house');
  const isGuestCleaningRoom = (r: RoomTileData) =>
    Boolean(isBookedRoom(r) && r.cleaningCategory === 'guest_request');
  const isCheckoutCleaningRoom = (r: RoomTileData) =>
    !isBookedRoom(r) &&
    (!r.stay || isFutureOnlyExpected(r)) &&
    r.cleaningCategory === 'checkout';
  const isDirtyCleaningRoom = (r: RoomTileData) =>
    isGuestCleaningRoom(r) ||
    isCheckoutCleaningRoom(r) ||
    r.readiness === 'dirty' ||
    r.readiness === 'cleaning';
  const isRequiredInspectionRoom = (r: RoomTileData) =>
    Boolean(r.readiness === 'inspection_pending' || r.readiness === 'inspection_failed');

  const isReadyRoom = (r: RoomTileData) =>
    !isBookedRoom(r) &&
    !r.dnd &&
    r.readiness === 'ready' &&
    !isMaintenanceRoom(r) &&
    !isDirtyCleaningRoom(r) &&
    !isRequiredInspectionRoom(r) &&
    (!r.stay || isFutureOnlyExpected(r));
  // Check-In: rooms with an EXPECTED stay whose check-in date is today (also catches room_reservations).
  const isCheckInTodayRoom = (r: RoomTileData) => {
    if (
      r.stay?.status === 'expected' &&
      isScheduledForToday(r.stay.arrivalDate ?? r.stay.arrival ?? r.checkInDate)
    ) {
      return true;
    }
    return allStays.some(
      (st) =>
        st.room === r.no &&
        st.status === 'expected' &&
        isScheduledForToday(st.arrivalDate ?? st.arrival),
    );
  };
  const isCheckOutTodayRoom = (r: RoomTileData) =>
    Boolean(
      r.stay?.status === 'in_house' &&
      isScheduledForToday(r.stay.departureDate ?? r.stay.departure ?? r.checkOutDate),
    );

  // Compute live counts for left sidebar
  const counts = useMemo(() => {
    return {
      all: allRooms.length,
      ready: allRooms.filter(isReadyRoom).length,
      occupied: allRooms.filter(isBookedRoom).length,
      dirty_cleaning: allRooms.filter(isDirtyCleaningRoom).length,
      maintenance: allRooms.filter(isMaintenanceRoom).length,
      need_to_repair: allRooms.filter(isNeedToRepairRoom).length,
      repairing: allRooms.filter(isRepairingRoom).length,
      inspection: allRooms.filter(isRequiredInspectionRoom).length,
      checkin: allRooms.filter(isCheckInTodayRoom).length,
      checkout: allRooms.filter(isCheckOutTodayRoom).length,
      dnd: allRooms.filter((r) => r.dnd).length,
    };
  }, [allRooms]);

  // Room Readiness = (Total Ready & Vacant Rooms ÷ Total Active Hotel Rooms) × 100
  // Excludes Booked/Occupied, Dirty/Cleaning, Maintenance, Required Inspection, and DND rooms.
  const readinessPercent =
    counts.all > 0 ? Math.round((counts.ready / counts.all) * 100) : 0;

  // Filtered rooms
  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return allRooms.filter((r) => {
      // Floor filter
      if (selectedFloorFilter !== 'all' && r.floor !== selectedFloorFilter) return false;

      // Status filter
      if (activeStatusFilter === 'ready' && !isReadyRoom(r)) return false;
      if (activeStatusFilter === 'occupied' && !isBookedRoom(r)) return false;
      if (activeStatusFilter === 'dirty_cleaning' && !isDirtyCleaningRoom(r)) return false;
      if (activeStatusFilter === 'dirty_cleaning' && cleaningSubfilter === 'guest_request' && !isGuestCleaningRoom(r)) return false;
      if (activeStatusFilter === 'dirty_cleaning' && cleaningSubfilter === 'checkout' && !isCheckoutCleaningRoom(r)) return false;
      if (activeStatusFilter === 'maintenance' && !isMaintenanceRoom(r)) return false;
      if (activeStatusFilter === 'maintenance' && maintenanceSubfilter === 'need_to_repair' && !isNeedToRepairRoom(r)) return false;
      if (activeStatusFilter === 'maintenance' && maintenanceSubfilter === 'repairing' && !isRepairingRoom(r)) return false;
      if (activeStatusFilter === 'inspection' && !isRequiredInspectionRoom(r)) return false;
      if (activeStatusFilter === 'checkin' && !isCheckInTodayRoom(r)) return false;
      if (activeStatusFilter === 'checkout' && !isCheckOutTodayRoom(r)) return false;
      if (activeStatusFilter === 'dnd' && !r.dnd) return false;

      // Search query
      if (q) {
        const text = `${r.no} ${r.typeFull} ${r.guestName ?? ''} ${r.previousGuest ?? ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }

      return true;
    });
  }, [allRooms, activeStatusFilter, cleaningSubfilter, maintenanceSubfilter, selectedFloorFilter, searchQuery]);

  const toggleFloorCollapse = (fl: number) => {
    setCollapsedFloors((prev) => ({ ...prev, [fl]: !prev[fl] }));
  };

  // Active drawer room
  const drawerRoom = allRooms.find((r) => r.no === drawerRoomNo);

  // Synchronize browser history for the room details drawer to allow Back navigation
  useEffect(() => {
    if (canManageInventory || typeof window === 'undefined') return;
    const handlePopState = (e: PopStateEvent) => {
      const st = e.state;
      if (st && st.staffRole === 'front-desk') {
        if (!st.roomDrawer) {
          setDrawerRoomNo(null);
        } else {
          setDrawerRoomNo(st.roomDrawer);
        }
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [canManageInventory, setDrawerRoomNo]);

  const openRoomDrawer = (no: string) => {
    setDrawerRoomNo(no);
    setDrawerTab('overview');
    setSelectedFolioIds({});
    if (!canManageInventory && typeof window !== 'undefined') {
      window.history.pushState(
        { staffRole: 'front-desk', tab: 'rooms', roomDrawer: no },
        ''
      );
    }
  };

  const closeRoomDrawer = () => {
    setDrawerRoomNo(null);
    if (!canManageInventory && typeof window !== 'undefined' && window.history.state?.roomDrawer) {
      window.history.back();
    }
  };

  const handleCopyContact = async (field: 'phone' | 'email', value?: string) => {
    if (!value) return;
    const ok = await copyHotelLoginUrl(value);
    if (ok) {
      setCopiedField(field);
      setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 1800);
    }
  };

  const handlePassInspection = async () => {
    if (!drawerRoomNo) return;
    const roomNo = drawerRoomNo;
    const room = allRooms.find((r) => r.no === roomNo);
    const previous = roomOverrides[roomNo];
    const preserveGuestCleaning = Boolean(room?.occupied && room?.cleaningCategory === 'guest_request');
    const nextReadiness: Readiness = preserveGuestCleaning ? 'cleaning' : 'ready';

    setRoomOverrides((prev) => ({
      ...prev,
      [roomNo]: {
        ...(prev[roomNo] ?? {}),
        readiness: nextReadiness,
      },
    }));

    if (!currentHotelSlug) return;
    try {
      await updateHotelRoomStatus(currentHotelSlug, roomNo, {
        readiness: 'ready',
        ...(preserveGuestCleaning ? { cleaningCategory: 'guest_request' } : {}),
        floor: room?.floor,
        typeTag: room?.typeTag,
        typeFull: room?.typeFull,
      });
      notify(
        `Room ${roomNo} inspection passed — marked ${room?.occupied || room?.stay ? 'Booked' : 'Ready'}`,
      );
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fd-rooms-sync'));
      }
    } catch (err: unknown) {
      setRoomOverrides((prev) => {
        const next = { ...prev };
        if (previous) next[roomNo] = previous;
        else delete next[roomNo];
        return next;
      });
      notify(err instanceof Error ? err.message : 'Could not complete inspection sign-off.');
    }
  };

  return (
    <div
      className={cn(
        'flex-1 min-h-0 flex flex-col lg:flex-row gap-2.5 sm:gap-4 overflow-hidden w-full',
        canManageInventory ? 'h-full' : 'h-[calc(100dvh-70px)] lg:h-full',
      )}
    >
      {/* ============================================================== */}
      {/* 1A. MOBILE CONTROLS BAR: Pinned sticky header on mobile only   */}
      {/* ============================================================== */}
      <div className="lg:hidden shrink-0 rounded-2xl border border-white/10 bg-ink-900/95 p-2.5 sm:p-3 space-y-2 shadow-md backdrop-blur-md">
        {/* Search + GM Manage Rooms side-by-side sharing 100% row width */}
        <div className="flex items-center gap-2 w-full">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mist-400" />
            <input
              type="text"
              placeholder="Search room or guest..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="field w-full text-xs py-1.5 pl-8 pr-7 rounded-lg bg-black/40 border-white/10 text-mist-200 placeholder:text-mist-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-mist-400 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
          {canManageInventory && (
            <button
              type="button"
              onClick={() => setIsManageModalOpen(true)}
              className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 active:scale-95 transition cursor-pointer whitespace-nowrap"
              title="Manage rooms and floors"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
              <span>Manage Rooms</span>
            </button>
          )}
        </div>

        {/* Status Filter Chips (Scrollable touch row) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5" role="group" aria-label="Filter rooms by status">
          {[
            { id: 'all', label: 'All', count: counts.all, icon: BedDouble, tone: 'text-mist-300' },
            { id: 'ready', label: 'Ready', count: counts.ready, icon: CheckCircle2, tone: 'text-emerald-400' },
            { id: 'occupied', label: 'Booked', count: counts.occupied, icon: KeyRound, tone: 'text-sky-400' },
            { id: 'dirty_cleaning', label: 'Cleaning', count: counts.dirty_cleaning, icon: Sparkles, tone: 'text-amber-400' },
            { id: 'maintenance', label: 'Maintenance', count: counts.maintenance, icon: Wrench, tone: 'text-orange-400' },
            { id: 'inspection', label: 'Inspection', count: counts.inspection, icon: ShieldCheck, tone: 'text-slate-300' },
            { id: 'checkin', label: 'Check-In', count: counts.checkin, icon: LogIn, tone: 'text-cyan-300' },
            { id: 'checkout', label: 'Check-Out', count: counts.checkout, icon: LogOut, tone: 'text-amber-300' },
            ...(dndEnabled
              ? [{ id: 'dnd', label: 'DND', count: counts.dnd, icon: MoonStar, tone: 'text-rose-400' }]
              : []),
          ].map((item) => {
            const Icon = item.icon;
            const isSelected = activeStatusFilter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveStatusFilter(item.id as StatusFilterId)}
                className={cn(
                  'px-2.5 py-1 rounded-xl border text-[11px] font-semibold shrink-0 flex items-center gap-1 transition-all',
                  isSelected
                    ? 'border-cyan-400/40 bg-cyan-500/20 text-white shadow-xs'
                    : 'border-white/10 bg-white/[0.02] text-mist-300 hover:bg-white/5 hover:text-white'
                )}
              >
                <Icon className={cn('h-3 w-3 shrink-0', item.tone)} />
                <span>{item.label}</span>
                <span className={cn('px-1.5 py-0.2 rounded-md text-[10px] tabular-nums font-bold', isSelected ? 'bg-cyan-400 text-ink-950' : 'bg-white/10 text-mist-300')}>
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Single Top Floor Filter Row (mobile only; lower duplicate bar hidden on mobile) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 border-t border-white/5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-mist-400 shrink-0">Floors:</span>
          <button
            type="button"
            onClick={() => setSelectedFloorFilter('all')}
            className={cn(
              'px-2.5 py-1 rounded-lg border text-[11px] font-semibold shrink-0 transition',
              selectedFloorFilter === 'all'
                ? 'border-cyan-400/40 bg-cyan-500/20 text-cyan-200'
                : 'border-white/10 bg-white/[0.02] text-mist-300 hover:bg-white/5'
            )}
          >
            All Floors
          </button>
          {floorsList.map((fl) => (
            <button
              key={fl}
              type="button"
              onClick={() => setSelectedFloorFilter(fl)}
              className={cn(
                'px-2.5 py-1 rounded-lg border text-[11px] font-semibold shrink-0 transition',
                selectedFloorFilter === fl
                  ? 'border-cyan-400/40 bg-cyan-500/20 text-cyan-200'
                  : 'border-white/10 bg-white/[0.02] text-mist-300 hover:bg-white/5'
              )}
            >
              Floor {fl}
            </button>
          ))}
        </div>
      </div>

      {/* ============================================================== */}
      {/* 1B. DESKTOP LEFT COLUMN: Status Distribution & Filter Sidebar    */}
      {/* ============================================================== */}
      <div className="hidden lg:flex w-[250px] shrink-0 h-full flex-col justify-between p-4 rounded-2xl border border-white/10 bg-ink-900/80 shadow-lg overflow-y-auto">
        {/* Top Zone — ROOM STATUSES (Interactive Filter List with Counts & Progress Bar) */}
        <div className="space-y-4">
          <div>
            <p className="text-[10px] uppercase font-bold tracking-wider text-mist-400">
              Status Distribution
            </p>
            <h2 className="text-base font-bold text-white mt-0.5">Room Statuses</h2>

            {/* Room Readiness Progress Bar */}
            <div
              className="mt-3 space-y-1.5"
              title="Ready & Vacant rooms ÷ Total Active Hotel Rooms × 100 (excludes Booked, Cleaning, Maintenance, Required Inspection, and DND)"
            >
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-mist-300">Room Readiness</span>
                <span className="text-cyan-300 tabular-nums">{readinessPercent}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 rounded-full transition-all duration-300"
                  style={{ width: `${readinessPercent}%` }}
                />
              </div>
              <p className="text-[11px] text-mist-400 tabular-nums">
                {counts.ready} of {counts.all} Room{counts.all === 1 ? '' : 's'} Ready
              </p>
            </div>
          </div>

          {/* Interactive Status Filter Rows */}
          <div className="space-y-1" role="group" aria-label="Filter rooms by status">
            {[
              { id: 'all', label: 'All Rooms', count: counts.all, icon: BedDouble, tone: 'text-mist-300' },
              { id: 'ready', label: 'Ready', count: counts.ready, icon: CheckCircle2, tone: 'text-emerald-400' },
              { id: 'occupied', label: 'Booked', count: counts.occupied, icon: KeyRound, tone: 'text-sky-400' },
              { id: 'dirty_cleaning', label: 'Dirty / Cleaning', count: counts.dirty_cleaning, icon: Sparkles, tone: 'text-amber-400' },
              { id: 'maintenance', label: 'Maintenance', count: counts.maintenance, icon: Wrench, tone: 'text-orange-400' },
              { id: 'inspection', label: 'Required Inspection', count: counts.inspection, icon: ShieldCheck, tone: 'text-slate-300' },
              { id: 'checkin', label: 'Check-In', count: counts.checkin, icon: LogIn, tone: 'text-cyan-300' },
              { id: 'checkout', label: 'Check-Out', count: counts.checkout, icon: LogOut, tone: 'text-amber-300' },
              ...(dndEnabled
                ? [{ id: 'dnd', label: 'DND', count: counts.dnd, icon: MoonStar, tone: 'text-rose-400' }]
                : []),
            ].map((item) => {
              const Icon = item.icon;
              const isSelected = activeStatusFilter === item.id;
              return (
                <div key={item.id} className="space-y-1">
                  <button
                    type="button"
                    onClick={() => setActiveStatusFilter(item.id as StatusFilterId)}
                    className={cn(
                      'w-full flex items-center justify-between p-2.5 rounded-xl border text-xs font-semibold transition-all duration-150',
                      isSelected
                        ? 'border-cyan-400/40 bg-cyan-500/15 text-white shadow-sm'
                        : 'border-transparent text-mist-300 hover:bg-white/[0.04] hover:text-white',
                    )}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <Icon className={cn('h-3.5 w-3.5 shrink-0', item.tone)} />
                      <span className="truncate">{item.label}</span>
                    </div>
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-md text-[11px] tabular-nums font-bold shrink-0',
                        isSelected ? 'bg-cyan-400 text-ink-950' : 'bg-white/5 text-mist-300',
                      )}
                    >
                      {item.count}
                    </span>
                  </button>

                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 2. MIDDLE COLUMN: Inventory Matrix Room Grid (Matching Design) */}
      {/* ============================================================== */}
      <div className="flex-1 min-w-0 min-h-0 h-full flex flex-col rounded-xl sm:rounded-2xl border border-slate-200/80 dark:border-white/10 bg-[#f8fafc]/80 dark:bg-ink-900/60 p-2 sm:p-3 lg:p-5 shadow-lg overflow-hidden backdrop-blur-sm">
        {/* Horizontal Floor Filter Bar & Manage Button (Desktop only — mobile uses single top bar above) */}
        <div className="hidden lg:flex items-center justify-between gap-2.5 pb-2 shrink-0 border-b border-slate-200/80 dark:border-white/5">
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none min-w-0 py-0.5">
            <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-semibold text-xs shrink-0 mr-1">
              <Layers className="h-4 w-4 text-amber-500" />
              <span>Floor:</span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedFloorFilter('all')}
              className={cn(
                'rounded-full px-4 py-1.5 text-xs font-bold transition shrink-0 cursor-pointer',
                selectedFloorFilter === 'all'
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'bg-slate-200/80 text-slate-700 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              )}
            >
              All Floors
            </button>
            {activeFloors.map((fl) => (
              <button
                key={fl}
                type="button"
                onClick={() => setSelectedFloorFilter(fl)}
                className={cn(
                  'rounded-full px-4 py-1.5 text-xs font-bold transition shrink-0 cursor-pointer',
                  selectedFloorFilter === fl
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'bg-slate-200/80 text-slate-700 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                )}
              >
                Floor {fl}
              </button>
            ))}

          </div>

          {/* Manage Rooms button — strictly for General Manager */}
          {canManageInventory && (
            <div className="shrink-0 pl-1">
              <button
                type="button"
                onClick={() => setIsManageModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold border border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 active:scale-95 transition-all cursor-pointer shadow-xs whitespace-nowrap"
                title="Add or remove rooms and floors"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-amber-500" />
                <span>Manage Rooms</span>
              </button>
            </div>
          )}
        </div>


        {/* Cleaning Subfilters (only while Dirty / Cleaning is selected in the sidebar) */}
        {activeStatusFilter === 'dirty_cleaning' && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-3 shrink-0" role="group" aria-label="Cleaning subfilters">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0 mr-1">Cleaning Subfilters:</span>
            {([
              { id: 'all', label: 'All Cleaning' },
              ...(roomServiceEnabled ? [{ id: 'guest_request' as CleaningSubfilter, label: 'On Guest Request' }] : []),
              { id: 'checkout', label: 'Check-Out (Deep Cleaning)' },
            ] as { id: CleaningSubfilter; label: string }[]).map((sf) => (
              <button
                key={sf.id}
                type="button"
                aria-pressed={cleaningSubfilter === sf.id}
                onClick={() => setCleaningSubfilter(sf.id)}
                className={cn(
                  'rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition shrink-0 cursor-pointer whitespace-nowrap',
                  cleaningSubfilter === sf.id
                    ? 'border-amber-400/60 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'border-slate-300/70 dark:border-white/10 text-slate-600 dark:text-mist-300 hover:bg-slate-100 dark:hover:bg-white/5',
                )}
              >
                {sf.label}
              </button>
            ))}
          </div>
        )}

        {/* Maintenance Sub-stages (only while Maintenance is selected in the sidebar) */}
        {activeStatusFilter === 'maintenance' && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-3 shrink-0" role="group" aria-label="Maintenance stages">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0 mr-1">Maintenance Stage:</span>
            {([
              { id: 'all', label: `All (${counts.maintenance})` },
              { id: 'need_to_repair', label: `Need to Repair (${counts.need_to_repair})` },
              { id: 'repairing', label: `Repairing (${counts.repairing})` },
            ] as { id: MaintenanceSubfilter; label: string }[]).map((sf) => (
              <button
                key={sf.id}
                type="button"
                aria-pressed={maintenanceSubfilter === sf.id}
                onClick={() => setMaintenanceSubfilter(sf.id)}
                className={cn(
                  'rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition shrink-0 cursor-pointer whitespace-nowrap',
                  maintenanceSubfilter === sf.id
                    ? 'border-orange-400/60 bg-orange-500/15 text-orange-700 dark:text-orange-300'
                    : 'border-slate-300/70 dark:border-white/10 text-slate-600 dark:text-mist-300 hover:bg-slate-100 dark:hover:bg-white/5',
                )}
              >
                {sf.label}
              </button>
            ))}
          </div>
        )}

        {/* Matrix Header Title (Desktop only — mobile starts room cards directly below sticky filter header) */}
        <div className="hidden lg:block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mt-4 mb-3 shrink-0">
          INVENTORY MATRIX ({filteredRooms.length} ROOMS)
        </div>

        {/* Independently Scrollable Room Card Grid (3 compact columns on mobile, 4 on desktop) */}
        <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 lg:pr-1 pb-4 pt-1 lg:pt-0">
          {filteredRooms.length === 0 ? (
            <div className="p-12 text-center text-sm text-mist-400 flex flex-col items-center gap-2">
              <BedDouble className="h-8 w-8 text-mist-500" />
              <p>No rooms match the selected filters or search query.</p>
            </div>
          ) : (
            <div className="grid grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3 lg:gap-3.5">
              {filteredRooms.map((room) => {
                const isSelected = selectedRoomNo === room.no;
                const isOccupied = room.badgeStatus === 'OCCUPIED' || room.occupied;
                const overdueConflict = getOverdueCheckoutConflict(stays, room.stay, cutoffTime);
                const hasAssignedGuest = Boolean(
                  (isOccupied || room.stay?.status === 'in_house' || room.stay?.status === 'expected') &&
                  room.guestName,
                );

                const activeBadges = getRoomActiveBadges(room, {
                  dndEnabled,
                  isReady: isReadyRoom(room),
                  isCheckInToday: !isOccupied && isCheckInTodayRoom(room),
                  isCheckOutToday: isCheckOutTodayRoom(room),
                });

                return (
                  <button
                    key={room.no}
                    type="button"
                    onClick={() => {
                      setSelectedRoomNo(room.no);
                      openRoomDrawer(room.no);
                    }}
                    className={cn(
                      'rounded-xl lg:rounded-2xl p-2 sm:p-2.5 lg:p-4 text-left transition-all duration-200 cursor-pointer flex flex-col justify-between min-h-[100px] lg:min-h-[148px] relative group',
                      overdueConflict
                        ? 'bg-rose-50/90 border-2 border-rose-500 ring-1 lg:ring-2 ring-rose-500/35 shadow-md dark:bg-rose-500/15 dark:border-rose-500 dark:ring-rose-500/40'
                        : isSelected
                          ? 'bg-[#fffbeb] border-2 border-amber-400 ring-1 lg:ring-2 ring-amber-300/50 shadow-md dark:bg-amber-500/10 dark:border-amber-400 dark:ring-amber-400/30'
                          : 'bg-[#ffffff] border border-slate-200/90 hover:border-slate-300 shadow-xs hover:shadow-md dark:bg-[#0c1424]/90 dark:border-white/10 dark:hover:border-white/25 dark:hover:bg-[#111c33]'
                    )}
                  >
                    {overdueConflict && (
                      <div className="mb-1 inline-flex w-fit items-center gap-1 rounded-md bg-rose-600 px-1.5 py-0.5 text-[8px] lg:text-[10px] font-bold uppercase tracking-wide text-[#ffffff]">
                        <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                        <span className="truncate">Overdue / Conflict</span>
                      </div>
                    )}
                    {/* Top: Room No & Room Type */}
                    <div>
                      <div className="text-base sm:text-lg lg:text-2xl font-black text-slate-900 dark:text-white tracking-tight leading-none group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors">
                        {room.no}
                      </div>
                      <div className="text-[10px] lg:text-xs font-medium text-slate-500 dark:text-mist-400 mt-0.5 lg:mt-1 truncate">
                        {room.typeFull}
                      </div>
                    </div>

                    {/* Middle: Guest Name or Occupied / Vacant */}
                    <div className="my-1.5 lg:my-2.5">
                      {hasAssignedGuest ? (
                        <div className="text-[10px] lg:text-sm font-bold text-slate-900 dark:text-white truncate">
                          {room.stay?.status === 'expected' ? `Check-In · ${room.guestName}` : room.guestName}
                        </div>
                      ) : isOccupied ? (
                        <div className="text-[10px] lg:text-sm font-bold text-slate-800 dark:text-slate-200">
                          Occupied
                        </div>
                      ) : (
                        <div className="text-[10px] lg:text-xs italic text-slate-400 dark:text-mist-500 font-medium">
                          Vacant
                        </div>
                      )}
                    </div>

                    {/* Bottom: All Active Status Badges (left) & Floor (right) */}
                    <div className="flex items-end justify-between gap-1 pt-0.5 lg:pt-1 mt-auto">
                      <div className="flex items-center gap-0.5 lg:gap-1 flex-wrap min-w-0">
                        {activeBadges.map((badge) => (
                          <span
                            key={badge.key}
                            className={cn(
                              'text-[8px] sm:text-[9px] lg:text-[10px] font-bold px-1 lg:px-2 py-0.5 rounded lg:rounded-md uppercase tracking-wide leading-tight',
                              badge.className,
                            )}
                          >
                            {badge.label}
                          </span>
                        ))}
                      </div>
                      <span className="text-[9px] lg:text-xs font-medium text-slate-500 dark:text-mist-400 shrink-0">
                        Fl {room.floor}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ============================================================== */}
      {/* 3. CENTERED ROOM DETAILS & FOLIO MODAL                         */}
      {/* ============================================================== */}
      {drawerRoom && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-6 animate-fade-in"
          style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(4px)' }}
          onClick={closeRoomDrawer}
        >
          {/* Centered Rounded Modal Container */}
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[calc(100dvh-1.25rem)] sm:max-h-[calc(100vh-3.5rem)] rounded-[28px] bg-ink-950 border border-white/15 shadow-2xl flex flex-col justify-between overflow-hidden"
            role="dialog"
            aria-label={`Room ${drawerRoom.no} details`}
          >
            {/* Modal Header */}
            <div className="p-3 sm:p-5 border-b border-white/10 bg-white/[0.02] shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-2xl font-black text-white tracking-tight">
                      Room {drawerRoom.no}
                    </h3>
                    {drawerRoom.vip && <Badge tone="accent">VIP</Badge>}
                  </div>
                  <p className="text-xs text-mist-300 font-medium mt-0.5">
                    Floor {drawerRoom.floor} · {drawerRoom.typeFull}
                  </p>
                  {/* All active status badges on this room */}
                  <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                    {getRoomActiveBadges(drawerRoom, {
                      dndEnabled,
                      isReady: isReadyRoom(drawerRoom),
                      isCheckInToday: !isBookedRoom(drawerRoom) && isCheckInTodayRoom(drawerRoom),
                      isCheckOutToday: isCheckOutTodayRoom(drawerRoom),
                    }).map((badge) => (
                      <span
                        key={badge.key}
                        className={cn(
                          'text-[10px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wide leading-tight',
                          badge.className,
                        )}
                      >
                        {badge.label}
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closeRoomDrawer}
                  className="h-8 w-8 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-mist-400 hover:text-white transition cursor-pointer"
                  aria-label="Close room details"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {(drawerRoom.readiness === 'inspection_pending' || drawerRoom.readiness === 'inspection_failed') && (
                <button
                  type="button"
                  onClick={() => void handlePassInspection()}
                  className="mt-2.5 w-full py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-ink-950 text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Inspection Passed — Mark {drawerRoom.occupied || drawerRoom.stay ? 'Booked' : 'Ready'}
                  </span>
                </button>
              )}

              {/* Full-Width Sub-Tabs inside Centered Modal */}
              <div className="mt-2 sm:mt-3 w-full grid grid-cols-3 gap-1 rounded-2xl border border-white/10 bg-black/30 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setDrawerTab('overview')}
                  className={cn(
                    'py-1.5 px-1.5 rounded-xl text-center transition cursor-pointer truncate',
                    drawerTab === 'overview' ? 'accent-soft text-white' : 'text-mist-400 hover:text-white',
                  )}
                >
                  Overview &amp; Stay
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('folio')}
                  className={cn(
                    'py-1.5 px-1.5 rounded-xl text-center transition cursor-pointer truncate',
                    drawerTab === 'folio' ? 'accent-soft text-white' : 'text-mist-400 hover:text-white',
                  )}
                >
                  Folio Details
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('calendar')}
                  className={cn(
                    'py-1.5 px-1.5 rounded-xl text-center transition cursor-pointer truncate',
                    drawerTab === 'calendar' ? 'accent-soft text-white' : 'text-mist-400 hover:text-white',
                  )}
                >
                  Calendar
                </button>
              </div>
            </div>

            {/* Drawer Body Scroll Area */}
            <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-3 text-xs sm:p-4 sm:space-y-4">
              {/* TAB 1: OVERVIEW & STAY DETAILS */}
              {drawerTab === 'overview' && (
                <>
                  {/* Guest & Stay Summary (Shown ONLY when room is occupied or has an active stay) */}
                  {drawerRoom.occupied || drawerRoom.stay ? (
                    <div className="p-3 sm:p-4 rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-cyan-950/40 via-ink-900 to-ink-950 space-y-2.5 sm:space-y-3.5 shadow-lg">
                      {/* Header: Member Name & VIP / Stay Status Badge */}
                      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-white/10">
                        <div>
                          <span className="text-[10px] uppercase font-bold tracking-wider text-cyan-400">
                            Registered Guest Details
                          </span>
                          <h4 className="text-base font-extrabold text-white mt-0.5">
                            {drawerRoom.guestName || drawerRoom.stay?.guest || 'In-House Registered Guest'}
                          </h4>
                          <p className="text-[11px] text-mist-300">
                            Room {drawerRoom.no} · {drawerRoom.stay?.roomType || drawerRoom.typeFull} (Floor {drawerRoom.floor})
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          {drawerRoom.vipTier ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/30">
                              ★ {drawerRoom.vipTier}
                            </span>
                          ) : drawerRoom.vip ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/30">
                              ★ VIP Guest
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-400/20 text-cyan-300 border border-cyan-400/30">
                              {drawerRoom.stay?.status === 'expected' ? 'Expected Arrival' : 'In-House Guest'}
                            </span>
                          )}
                          <span
                            className={cn(
                              'text-[10px] font-semibold',
                              drawerRoom.stay?.status === 'expected' ? 'text-amber-300' : 'text-emerald-400',
                            )}
                          >
                            {drawerRoom.stay?.status === 'expected'
                              ? 'Awaiting Check-In'
                              : drawerRoom.stay?.departsToday
                                ? 'Checked-In · Departs Today'
                                : 'Checked-In & In-House'}
                          </span>
                        </div>
                      </div>

                      {/* Key Registered Stay Details Grid */}
                      {(() => {
                        const displayPhone = drawerRoom.guestPhone || drawerRoom.stay?.guestPhone;
                        const displayEmail = drawerRoom.guestEmail || drawerRoom.stay?.guestEmail;
                        return (
                          <div className="grid grid-cols-2 gap-1.5 text-xs sm:gap-2.5">
                            {/* Phone Number with Copy Button */}
                            <div className="col-span-2 p-2 sm:col-span-1 sm:p-2.5 rounded-xl bg-white/[0.03] border border-white/5 space-y-0.5 sm:space-y-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[10px] font-semibold text-mist-400 flex items-center gap-1.5">
                                  <Phone className="h-3 w-3 text-cyan-400" />
                                  Contact Phone
                                </span>
                                {displayPhone && (
                                  <button
                                    type="button"
                                    onClick={() => handleCopyContact('phone', displayPhone)}
                                    title="Copy phone number"
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-[10px] font-semibold text-mist-200 hover:text-white transition cursor-pointer"
                                  >
                                    {copiedField === 'phone' ? (
                                      <>
                                        <Check className="h-2.5 w-2.5 text-emerald-400" />
                                        <span className="text-emerald-400">Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-2.5 w-2.5" />
                                        <span>Copy</span>
                                      </>
                                    )}
                                  </button>
                                )}
                              </div>
                              {displayPhone ? (
                                <a
                                  href={`tel:${displayPhone}`}
                                  className="font-semibold text-white hover:text-cyan-300 transition text-[11px] truncate block select-all"
                                  title={displayPhone}
                                >
                                  {displayPhone}
                                </a>
                              ) : (
                                <span className="text-[11px] italic text-mist-500 block">Not provided</span>
                              )}
                            </div>

                            {/* Email Address with Copy Button */}
                            <div className="col-span-2 p-2 sm:col-span-1 sm:p-2.5 rounded-xl bg-white/[0.03] border border-white/5 space-y-0.5 sm:space-y-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[10px] font-semibold text-mist-400 flex items-center gap-1.5">
                                  <Mail className="h-3 w-3 text-cyan-400" />
                                  Email Address
                                </span>
                                {displayEmail && (
                                  <button
                                    type="button"
                                    onClick={() => handleCopyContact('email', displayEmail)}
                                    title="Copy email address"
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-[10px] font-semibold text-mist-200 hover:text-white transition cursor-pointer"
                                  >
                                    {copiedField === 'email' ? (
                                      <>
                                        <Check className="h-2.5 w-2.5 text-emerald-400" />
                                        <span className="text-emerald-400">Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-2.5 w-2.5" />
                                        <span>Copy</span>
                                      </>
                                    )}
                                  </button>
                                )}
                              </div>
                              {displayEmail ? (
                                <a
                                  href={`mailto:${displayEmail}`}
                                  className="font-semibold text-white hover:text-cyan-300 transition text-[11px] truncate block select-all"
                                  title={displayEmail}
                                >
                                  {displayEmail}
                                </a>
                              ) : (
                                <span className="text-[11px] italic text-mist-500 block">Not provided</span>
                              )}
                            </div>

                            {/* Booking Reference ID */}
                            <div className="p-2 sm:p-2.5 rounded-xl bg-white/[0.03] border border-white/5 space-y-0.5">
                              <span className="text-[10px] font-semibold text-mist-400 flex items-center gap-1.5">
                                <Hash className="h-3 w-3 text-amber-400" />
                                Booking Reference
                              </span>
                              <span className="font-mono font-bold text-amber-300 text-[11px] block truncate">
                                {drawerRoom.bookingRef ?? drawerRoom.stay?.bookingRef ?? drawerRoom.stay?.id ?? `STAY-${drawerRoom.no}`}
                              </span>
                            </div>

                            {/* Length of Stay & Party */}
                            <div className="p-2 sm:p-2.5 rounded-xl bg-white/[0.03] border border-white/5 space-y-0.5">
                              <span className="text-[10px] font-semibold text-mist-400 flex items-center gap-1.5">
                                <Clock className="h-3 w-3 text-sky-400" />
                                Duration &amp; Party
                              </span>
                              <span className="font-semibold text-white text-[11px] block">
                                {drawerRoom.duration ?? (drawerRoom.stay?.nights ? `${drawerRoom.stay.nights} Nights · ${drawerRoom.stay.guests ?? 1} Guest` : 'Registered Stay')}
                              </span>
                            </div>

                            {/* Check-In Date & Time */}
                            <div className="p-2 sm:p-2.5 rounded-xl bg-white/[0.03] border border-white/5 space-y-0.5">
                              <span className="text-[10px] font-semibold text-mist-400 flex items-center gap-1.5">
                                <Calendar className="h-3 w-3 text-emerald-400" />
                                Check-In
                              </span>
                              <span className="font-semibold text-emerald-300 text-[11px] block">
                                {drawerRoom.checkInDate ?? drawerRoom.stay?.arrival ?? 'Registered'}
                              </span>
                            </div>

                            {/* Check-Out Date & Time */}
                            <div className="p-2 sm:p-2.5 rounded-xl bg-white/[0.03] border border-white/5 space-y-0.5">
                              <span className="text-[10px] font-semibold text-mist-400 flex items-center gap-1.5">
                                <Calendar className="h-3 w-3 text-rose-400" />
                                Check-Out
                              </span>
                              <span className="font-semibold text-rose-300 text-[11px] block">
                                {drawerRoom.checkOutDate ?? drawerRoom.stay?.departure ?? 'Scheduled'}
                              </span>
                            </div>
                          </div>
                        );
                      })()}

                      {/* ID Verification & Registration Flags (from Add Stay) */}
                      {drawerRoom.stay && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <Badge tone={drawerRoom.stay.idChecked ? 'success' : 'warning'}>
                            {drawerRoom.stay.idChecked
                              ? `ID Verified${drawerRoom.stay.idDocType ? ` · ${drawerRoom.stay.idDocType}` : ''}`
                              : 'ID Check Pending'}
                          </Badge>
                          {drawerRoom.stay.earlyCheckIn && drawerRoom.stay.earlyCheckIn.status !== 'declined' && (
                            <Badge tone={drawerRoom.stay.earlyCheckIn.status === 'approved' ? 'success' : 'warning'}>
                              Early Check-In {drawerRoom.stay.earlyCheckIn.status === 'approved' ? 'Approved' : 'Requested'}
                            </Badge>
                          )}
                        </div>
                      )}

                      {/* Clickable Folio Balance Row -> opens Itemized Folio Page */}
                      <button
                        type="button"
                        onClick={() => setDrawerTab('folio')}
                        className="w-full p-2.5 rounded-xl bg-white/[0.03] hover:bg-emerald-500/[0.08] border border-white/5 hover:border-emerald-400/40 flex items-center justify-between text-xs transition-all cursor-pointer group text-left"
                        title="Click to inspect full itemized folio breakdown"
                      >
                        <div className="flex items-center gap-2">
                          <CreditCard className="h-3.5 w-3.5 text-emerald-400" />
                          <span className="text-mist-300 group-hover:text-white text-[11px] font-medium">
                            Folio Balance
                          </span>
                          <span className="text-[10px] text-cyan-400 font-semibold opacity-80 group-hover:opacity-100">
                            · View items
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-right">
                          <span className="font-bold text-emerald-400 text-xs">
                            {drawerLiveFolioBalance ?? drawerRoom.folioBalance ?? '₹0.00 (Settled)'}
                          </span>
                          {drawerRoom.stay?.cardMask && (
                            <span className="text-[10px] text-mist-400 font-mono">
                              · {drawerRoom.stay.cardMask}
                            </span>
                          )}
                          <ChevronRight className="h-3.5 w-3.5 text-mist-400 group-hover:text-emerald-300 group-hover:translate-x-0.5 transition-transform" />
                        </div>
                      </button>

                      {/* Special Preferences / Guest Notes */}
                      {(drawerRoom.preferences || drawerRoom.stay?.preferencesSummary || drawerRoom.stay?.dietarySummary) && (
                        <div className="p-2.5 rounded-xl bg-amber-500/[0.06] border border-amber-500/20 text-xs space-y-1">
                          <span className="text-[10px] uppercase font-bold tracking-wider text-amber-300">
                            Guest Preferences &amp; Requests
                          </span>
                          <p className="text-mist-200 text-[11px] leading-relaxed">
                            {drawerRoom.preferences ?? drawerRoom.stay?.preferencesSummary ?? drawerRoom.stay?.dietarySummary}
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.02] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] uppercase font-bold tracking-wider text-mist-400">
                          Room Status
                        </span>
                        <Badge tone={drawerRoom.readiness === 'ready' ? 'success' : drawerRoom.readiness === 'cleaning' || drawerRoom.readiness === 'dirty' || drawerRoom.readiness === 'inspection_pending' ? 'warning' : 'danger'}>
                          {drawerRoom.readiness === 'ready'
                            ? 'Vacant & Ready'
                            : drawerRoom.readiness === 'cleaning'
                              ? 'Turnover Cleaning'
                              : drawerRoom.readiness === 'inspection_pending' || drawerRoom.readiness === 'inspection_failed'
                                ? 'Required Inspection'
                                : drawerRoom.readiness === 'dirty'
                                  ? 'Dirty · Needs Turnover'
                                  : 'Out of Order'}
                        </Badge>
                      </div>
                      <div className="space-y-1">
                        <p className="text-white font-semibold">
                          {drawerRoom.readiness === 'ready'
                            ? 'Vacant · Available for Stay Assignment'
                            : drawerRoom.readiness === 'out_of_order'
                              ? 'Maintenance Required'
                              : 'Housekeeping Turnover Required'}
                        </p>
                        <p className="text-mist-400 text-[11px]">
                          {drawerRoom.readiness === 'ready'
                            ? 'No active guest assigned. Register a guest in Stays -> Add stay to occupy this room.'
                            : drawerRoom.readiness === 'out_of_order'
                              ? 'Room undergoing technical inspection and maintenance.'
                              : 'Pending housekeeping cleaning and inspection before next check-in.'}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Clean vacant state: no post-departure guest details shown after checkout */}

                  {/* Routine Cleaning Cycle Card (Requirement 7.B.2) */}
                  {drawerRoom.cleaningCategory === 'cycle' && drawerRoom.cycleInfo && (
                    <div className="p-3.5 rounded-xl border border-sky-500/30 bg-sky-500/[0.04] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] uppercase font-bold tracking-wider text-sky-300">
                          Routine Cleaning Cycle (SOP 3-Day Rule)
                        </span>
                        <Badge tone={drawerRoom.cycleInfo.isOverdue ? 'danger' : 'info'}>
                          {drawerRoom.cycleInfo.dueDay}
                        </Badge>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-mist-400">Cycle Policy</span>
                          <p className="font-semibold text-white mt-0.5">Every 3 Days</p>
                        </div>
                        <div>
                          <span className="text-mist-400">Scheduled Time</span>
                          <p className="font-semibold text-mist-200 mt-0.5">{drawerRoom.cycleInfo.nextScheduled}</p>
                        </div>
                        <div>
                          <span className="text-mist-400">Assigned Housekeeper</span>
                          <p className="font-semibold text-mist-200 mt-0.5">{drawerRoom.cleanerAssigned || 'Anita Sharma'}</p>
                        </div>
                        <div>
                          <span className="text-mist-400">Duplicate Check</span>
                          <p className="font-semibold text-emerald-400 mt-0.5">Protected (1 active/cycle)</p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Active Do Not Disturb (DND) Card */}
                  {dndEnabled && drawerRoom.dnd && (
                    <div className="p-3.5 rounded-xl border border-rose-500/35 bg-rose-500/[0.06] space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] uppercase font-bold tracking-wider text-rose-300 flex items-center gap-1.5">
                          <MoonStar className="h-3.5 w-3.5" /> Do Not Disturb Active
                        </span>
                        <Badge tone="danger">DND</Badge>
                      </div>
                      <p className="text-xs text-mist-200">
                        Duration: <strong className="text-white">{drawerRoom.dndDuration || 'Until Turned Off'}</strong>
                      </p>
                      {drawerRoom.dndInstructions && (
                        <p className="text-[11px] text-mist-300 italic">&ldquo;{drawerRoom.dndInstructions}&rdquo;</p>
                      )}
                    </div>
                  )}

                  {/* Check-Out Deep Cleaning Card (Automatic task created at Front Desk checkout) */}
                  {drawerRoom.cleaningCategory === 'checkout' && (
                    <div className="p-3.5 rounded-xl border border-violet-500/30 bg-violet-500/[0.04] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] uppercase font-bold tracking-wider text-violet-300">
                          Check-Out Cleanup
                        </span>
                        <Badge tone="info">Pending Assignment</Badge>
                      </div>
                      <p className="text-xs text-mist-200">
                        Guest checked out of Room {drawerRoom.no}. A deep-cleaning turnover task was created
                        and queued for Housekeeping — the room will be ready for inspection once it&apos;s completed.
                      </p>
                      <p className="text-[11px] text-mist-400">
                        Assigned Housekeeper: <strong className="text-white">{drawerRoom.cleanerAssigned || 'Unassigned'}</strong>
                      </p>
                    </div>
                  )}

                  {/* On Guest Request Cleaning Card (Requirement 7.B.1) */}
                  {drawerRoom.cleaningCategory === 'guest_request' && (
                    <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/[0.04] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] uppercase font-bold tracking-wider text-amber-300">
                          Guest Requested Cleaning
                        </span>
                        <Badge tone="warning">On-Demand Request</Badge>
                      </div>
                      <p className="text-xs text-mist-200">
                        Guest submitted a priority housekeeping request via Guest Portal for full room freshening and towel turnover.
                      </p>
                      <p className="text-[11px] text-mist-400">
                        Assigned Attendant: <strong className="text-white">{drawerRoom.cleanerAssigned || 'Sunita Rao'}</strong>
                      </p>
                    </div>
                  )}

                </>
              )}

              {/* TAB 2: ITEMIZED FOLIO DETAIL VIEW */}
              {drawerTab === 'folio' && (() => {
                const effectiveBalanceStr = drawerLiveFolioBalance ?? drawerRoom.folioBalance;
                const parsedLiveBalance = parseFloat(
                  String(effectiveBalanceStr || '').replace(/[^0-9.]/g, ''),
                );
                const liveNumericBalance = Number.isFinite(parsedLiveBalance) ? parsedLiveBalance : 0;

                const existingStoreLines = state.folios?.[drawerRoom.no] ?? [];
                const paidLineIds = new Set(existingStoreLines.filter((l) => l.paid).map((l) => l.id));

                const dbOrderLines: FolioLine[] = drawerDbOrders
                  .filter((ord) => ord.addedToFolio !== false && !['Rejected', 'Cancelled'].includes(ord.status))
                  .map((ord) => {
                    const id = `db-order-${ord.id}`;
                    return {
                      id,
                      label: `Dining (${ord.orderRef}) · ${ord.itemsSummary}`,
                      amount: Number(ord.finalAmount) || 0,
                      date: ord.createdAt,
                      paid: paidLineIds.has(id),
                    };
                  });

                for (const charge of serviceCharges) {
                  const id = `catalog-${charge.id}`;
                  dbOrderLines.push({
                    id, label: charge.title, amount: charge.amountMinor / 100,
                    date: charge.date, paid: paidLineIds.has(id),
                  });
                }
                const ordersTotal = Math.round(dbOrderLines.reduce((s, l) => s + l.amount, 0) * 100) / 100;
                const stayBaseBalance = Math.max(0, Math.round((liveNumericBalance - ordersTotal) * 100) / 100);

                const stayLines: FolioLine[] = [];
                if (drawerDbOrdersLoaded && stayBaseBalance > 0) {
                  const earlyFee = drawerEarlyCheckInFee > 0
                    ? drawerEarlyCheckInFee
                    : (drawerRoom.stay?.earlyCheckIn?.fee ?? 0);
                  const tariffAmount = Math.max(0, Math.round((stayBaseBalance - earlyFee) * 100) / 100);
                  if (tariffAmount > 0) {
                    const id = `be-folio-${drawerRoom.no}`;
                    stayLines.push({
                      id,
                      label: `${drawerRoom.typeFull || drawerRoom.typeTag || 'Room'} · Room Stay Tariff`,
                      amount: tariffAmount,
                      date: drawerRoom.stay?.arrival || 'Check-In',
                      paid: paidLineIds.has(id),
                    });
                  }
                  if (earlyFee > 0 && stayBaseBalance >= earlyFee) {
                    const id = `be-early-${drawerRoom.no}`;
                    stayLines.push({
                      id,
                      label: 'Early Check-In Fee',
                      amount: earlyFee,
                      date: drawerRoom.stay?.arrival || 'Check-In',
                      paid: paidLineIds.has(id),
                    });
                  }
                } else if (drawerDbOrdersLoaded && drawerDbOrders.length === 0 && !effectiveBalanceStr && existingStoreLines.length > 0) {
                  stayLines.push(...resolveStayFolioLines(state, drawerRoom.no, drawerRoom.stay));
                }

                const rawMergedLines: FolioLine[] = [...stayLines, ...dbOrderLines];

                const formatInr = (n: number) =>
                  `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                const { lines, totalCharges: baseTotalCharges, paidAmount, unpaidLines } = summarizeStayFolio(
                  rawMergedLines,
                  dbFolioPayments,
                  drawerRoom.stay?.paid ?? 0,
                );
                const parsedExtra = Number(extraAmountInput);
                const validExtraAmount =
                  Number.isFinite(parsedExtra) && parsedExtra > 0
                    ? Math.round(parsedExtra * 100) / 100
                    : 0;
                const extraLine: FolioLine | null = validExtraAmount > 0
                  ? {
                      id: `extra-${drawerRoom.no}-manual`,
                      label: extraDesc.trim() || 'Additional Payment / Extra Charge',
                      amount: validExtraAmount,
                      date: new Date().toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }),
                      paid: false,
                    }
                  : null;
                const totalCharges = Math.round((baseTotalCharges + validExtraAmount) * 100) / 100;
                const selectedLines = unpaidLines.filter((l) => selectedFolioIds[l.id]);
                const linesToCollect = extraLine ? [...selectedLines, extraLine] : selectedLines;
                const selectedAmount = Math.round(linesToCollect.reduce((sum, l) => sum + l.amount, 0) * 100) / 100;
                const outstanding = Math.max(0, Math.round((totalCharges - paidAmount) * 100) / 100);
                const projectedPaid = Math.min(totalCharges, Math.round((paidAmount + selectedAmount) * 100) / 100);
                const projectedBalance = Math.max(0, Math.round((totalCharges - projectedPaid) * 100) / 100);
                const isLightMode = state.theme === 'light';

                const toggleLine = (id: string) => {
                  setSelectedFolioIds((prev) => ({ ...prev, [id]: !prev[id] }));
                };

                const toggleSelectAllUnpaid = () => {
                  const allSelected = unpaidLines.length > 0 && unpaidLines.every((l) => selectedFolioIds[l.id]);
                  if (allSelected) {
                    setSelectedFolioIds({});
                  } else {
                    const next: Record<string, boolean> = {};
                    unpaidLines.forEach((l) => {
                      next[l.id] = true;
                    });
                    setSelectedFolioIds(next);
                  }
                };

                const openPaymentModal = () => {
                  if (linesToCollect.length === 0) return;
                  setFolioPayError(null);
                  setFolioPayMethod('Cash');
                  setFolioCashInput(selectedAmount.toFixed(2));
                  setFolioUpiInput('0.00');
                  setFolioUpiTxnId('');
                  setFolioPayModalOpen(true);
                };

                const handlePayMethodChange = (method: 'Cash' | 'UPI' | 'Cash + UPI') => {
                  setFolioPayMethod(method);
                  setFolioPayError(null);
                  if (method === 'Cash') {
                    setFolioCashInput(selectedAmount.toFixed(2));
                    setFolioUpiInput('0.00');
                  } else if (method === 'UPI') {
                    setFolioCashInput('0.00');
                    setFolioUpiInput(selectedAmount.toFixed(2));
                  } else {
                    const half = Math.round((selectedAmount / 2) * 100) / 100;
                    setFolioCashInput(half.toFixed(2));
                    setFolioUpiInput((Math.round((selectedAmount - half) * 100) / 100).toFixed(2));
                  }
                };

                const handleConfirmFolioPayment = async () => {
                  if (linesToCollect.length === 0 || folioPaySaving) return;
                  setFolioPayError(null);

                  const trimmedTxn = folioUpiTxnId.trim();
                  let cashAmt: number | undefined;
                  let upiAmt: number | undefined;

                  if (folioPayMethod === 'UPI') {
                    if (!trimmedTxn) {
                      setFolioPayError('Enter the UPI Transaction ID to confirm this payment.');
                      return;
                    }
                    upiAmt = selectedAmount;
                  } else if (folioPayMethod === 'Cash') {
                    cashAmt = selectedAmount;
                  } else {
                    const parsedCash = Number(folioCashInput);
                    const parsedUpi = Number(folioUpiInput);
                    if (!Number.isFinite(parsedCash) || !Number.isFinite(parsedUpi) || parsedCash <= 0 || parsedUpi <= 0) {
                      setFolioPayError('Enter valid positive amounts for both Cash and UPI.');
                      return;
                    }
                    if (Math.abs(parsedCash + parsedUpi - selectedAmount) > 0.01) {
                      setFolioPayError(`Cash + UPI (${formatInr(parsedCash + parsedUpi)}) must equal the selected total (${formatInr(selectedAmount)}).`);
                      return;
                    }
                    if (!trimmedTxn) {
                      setFolioPayError('Enter the UPI Transaction ID for the UPI portion of the split payment.');
                      return;
                    }
                    cashAmt = Math.round(parsedCash * 100) / 100;
                    upiAmt = Math.round(parsedUpi * 100) / 100;
                  }

                  const ids = linesToCollect.map((l) => l.id);
                  const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                  const nextBalanceLabel = projectedBalance > 0 ? formatInr(projectedBalance) : '₹0.00 (Settled)';

                  setFolioPaySaving(true);
                  try {
                    if (currentHotelSlug) {
                      const savedRows = await recordFolioPayment(currentHotelSlug, drawerRoom.no, {
                        stayRef: drawerRoom.stay?.bookingRef || drawerRoom.bookingRef,
                        items: linesToCollect.map((l) => ({ label: l.label, amount: l.amount })),
                        paymentMethod: folioPayMethod,
                        cashAmount: cashAmt,
                        upiAmount: upiAmt,
                        upiTransactionId: trimmedTxn || undefined,
                        paidAtLabel: nowLabel,
                        nextFolioBalance: nextBalanceLabel,
                      });
                      setDbFolioPayments((prev) => [...prev, ...savedRows]);
                    }

                    let balanceForBackend = '';
                    fdAction((s) => {
                      const withExtra = extraLine ? [...lines, extraLine] : lines;
                      const { result, nextBalanceLabel: nextBal } = confirmFolioLinesPayment(
                        s,
                        drawerRoom.no,
                        withExtra,
                        ids,
                        nowLabel,
                        {
                          method: folioPayMethod,
                          cashAmount: cashAmt,
                          upiAmount: upiAmt,
                          upiTransactionId: trimmedTxn || undefined,
                        },
                      );
                      balanceForBackend = nextBal;
                      return result;
                    });

                    setSelectedFolioIds({});
                    setExtraDesc('');
                    setExtraAmountInput('');
                    setFolioPayModalOpen(false);
                    setFolioUpiTxnId('');
                    if (balanceForBackend) {
                      setDrawerLiveFolioBalance(balanceForBackend);
                    }

                    if (currentHotelSlug && balanceForBackend) {
                      updateHotelFolioBalance(currentHotelSlug, drawerRoom.no, balanceForBackend).catch((err: unknown) => {
                        if (err instanceof ApiError && err.status === 404) return;
                        notify(
                          `Payment is shown here but could not be saved to the server: ${err instanceof Error ? err.message : 'please try again.'}`,
                        );
                      });
                    }
                    notify(`Payment of ${formatInr(selectedAmount)} recorded for Room ${drawerRoom.no}.`);
                  } catch (err: unknown) {
                    setFolioPayError(err instanceof Error ? err.message : 'Unable to save payment record.');
                  } finally {
                    setFolioPaySaving(false);
                  }
                };

                return (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setDrawerTab('overview')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-mist-200 hover:text-white transition cursor-pointer"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        <span>Back to Overview</span>
                      </button>
                      <Badge tone={outstanding > 0 ? 'warning' : 'success'}>
                        {outstanding > 0 ? `${formatInr(outstanding)} Due` : 'Settled (₹0.00)'}
                      </Badge>
                    </div>

                    {/* Folio Guest Header Summary */}
                    <div className="p-3.5 rounded-2xl border border-white/10 bg-white/[0.03] flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider font-bold text-cyan-400">
                          <Receipt className="h-3.5 w-3.5" />
                          <span>Itemized Room Folio</span>
                        </div>
                        <h4 className="text-sm font-bold text-white truncate mt-0.5">
                          {drawerRoom.guestName || drawerRoom.stay?.guest || `Room ${drawerRoom.no} Ledger`}
                        </h4>
                        <p className="text-[11px] text-mist-400 truncate">
                          {drawerRoom.checkInDate ?? 'Current Stay'}
                          {drawerRoom.checkOutDate ? ` → ${drawerRoom.checkOutDate}` : ''}
                        </p>
                      </div>
                      {drawerRoom.bookingRef && (
                        <span className="font-mono text-[10px] font-bold px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 shrink-0">
                          {drawerRoom.bookingRef}
                        </span>
                      )}
                    </div>

                    {/* Summary Stat Boxes */}
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2.5 rounded-xl border border-white/10 bg-white/[0.02]">
                        <div className="text-[10px] text-mist-400 uppercase font-semibold">Charges</div>
                        <div className="text-xs sm:text-sm font-bold text-white tabular-nums mt-0.5">
                          {formatInr(totalCharges)}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl border border-white/10 bg-white/[0.02]">
                        <div className="text-[10px] text-mist-400 uppercase font-semibold">Paid</div>
                        <div className="text-xs sm:text-sm font-bold text-emerald-400 tabular-nums mt-0.5">
                          {formatInr(paidAmount)}
                          {selectedAmount > 0 && (
                            <span className="block text-[10px] text-amber-300">
                              + {formatInr(selectedAmount)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl border border-white/10 bg-white/[0.02]">
                        <div className="text-[10px] text-mist-400 uppercase font-semibold">Balance</div>
                        <div
                          className={cn(
                            'text-xs sm:text-sm font-bold tabular-nums mt-0.5',
                            (selectedAmount > 0 ? projectedBalance : outstanding) > 0
                              ? 'text-amber-300'
                              : 'text-emerald-400',
                          )}
                        >
                          {formatInr(selectedAmount > 0 ? projectedBalance : outstanding)}
                        </div>
                      </div>
                    </div>

                    {/* Single Unified Folio Bills List (Unpaid & Paid together with checkboxes) */}
                    <div className="overflow-hidden rounded-xl border border-white/10 bg-white/[0.02]">
                      <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.02] px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-mist-400">
                        <span>Folio Bills &amp; Charges</span>
                        {unpaidLines.length > 0 ? (
                          <button
                            type="button"
                            onClick={toggleSelectAllUnpaid}
                            className="cursor-pointer font-semibold normal-case text-amber-300 transition hover:text-amber-200"
                          >
                            {unpaidLines.every((l) => selectedFolioIds[l.id]) ? 'Clear All' : 'Select All'}
                          </button>
                        ) : (
                          <span>Amount</span>
                        )}
                      </div>

                      {!drawerDbOrdersLoaded ? (
                        <div className="p-5 text-center text-mist-400 text-xs">
                          Loading itemized folio charges for Room {drawerRoom.no}...
                        </div>
                      ) : lines.length === 0 ? (
                        <div className="p-5 text-center text-mist-400 text-xs">
                          No charges on this folio.
                        </div>
                      ) : (
                        <ul className="divide-y divide-white/[0.08] text-sm">
                          {lines.map((l) => {
                            const isPaid = Boolean(l.paid);
                            const isChecked = isPaid || Boolean(selectedFolioIds[l.id]);
                            return (
                              <li key={l.id}>
                                <label
                                  className={cn(
                                    'flex items-center justify-between gap-3 px-3 py-2.5 transition',
                                    isPaid
                                      ? 'bg-emerald-500/[0.04] opacity-80 cursor-default'
                                      : isChecked
                                        ? 'bg-emerald-500/[0.08] cursor-pointer'
                                        : 'hover:bg-white/[0.03] cursor-pointer',
                                  )}
                                >
                                  <div className="flex min-w-0 items-center gap-2.5">
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      disabled={isPaid}
                                      onChange={() => {
                                        if (!isPaid) toggleLine(l.id);
                                      }}
                                      className="h-4 w-4 shrink-0 rounded border-white/25 bg-white/5 accent-emerald-500 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                                    />
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5 text-mist-200">
                                        <span className="min-w-0">{l.label}</span>
                                        {isPaid && <Badge tone="success">Paid</Badge>}
                                        {!isPaid && l.disputed && <Badge tone="warning">Disputed</Badge>}
                                        {isPaid && l.paymentMethod && <Badge tone="info">{l.paymentMethod}</Badge>}
                                      </div>
                                      <div className="text-[11px] text-mist-400 mt-0.5">
                                        {isPaid
                                          ? (l.paidAt ? `Confirmed at ${l.paidAt}` : 'Paid')
                                          : l.date}
                                        {isPaid && l.paymentMethod === 'Cash + UPI' && l.cashAmount !== undefined && l.upiAmount !== undefined && (
                                          <span> · Cash {formatInr(l.cashAmount)} + UPI {formatInr(l.upiAmount)}</span>
                                        )}
                                        {isPaid && l.upiTransactionId && (
                                          <span className="font-mono"> · TXN: {l.upiTransactionId}</span>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                  <span
                                    className={cn(
                                      'shrink-0 font-medium tabular-nums',
                                      isPaid ? 'text-emerald-400 font-semibold' : 'text-white',
                                    )}
                                  >
                                    {l.amount === 0 ? '₹0.00' : formatInr(l.amount)}
                                  </span>
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>

                    {/* Optional Additional Payment / Extra Charge Row */}
                    <div className={cn(
                      'rounded-xl border p-3 space-y-2',
                      isLightMode ? 'border-slate-200 bg-slate-50/80' : 'border-white/10 bg-white/[0.03]',
                    )}>
                      <div className="flex items-center justify-between gap-2">
                        <span className={cn('text-[10px] font-bold uppercase tracking-wider', isLightMode ? 'text-slate-600' : 'text-mist-400')}>
                          Additional Payment / Extra Charge (Optional)
                        </span>
                        {validExtraAmount > 0 && (
                          <span className="text-[11px] font-bold text-amber-500 tabular-nums">
                            + {formatInr(validExtraAmount)}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-[1fr_8.5rem] gap-2">
                        <input
                          type="text"
                          value={extraDesc}
                          onChange={(e) => setExtraDesc(e.target.value)}
                          placeholder="Description / Reason (optional)"
                          aria-label="Additional payment description"
                          className="field w-full text-xs"
                        />
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={extraAmountInput}
                          onChange={(e) => setExtraAmountInput(e.target.value)}
                          placeholder="Amount (₹)"
                          aria-label="Additional payment amount"
                          className="field w-full text-xs tabular-nums"
                        />
                      </div>
                    </div>

                    {/* Full-Width Confirm Payment Button -> Opens Payment Method Modal */}
                    {linesToCollect.length > 0 && (
                      <Button
                        variant="accent"
                        iconLeft={CheckCircle2}
                        onClick={openPaymentModal}
                        className="w-full justify-center py-3 text-sm font-bold whitespace-nowrap"
                      >
                        Confirm Payment ({formatInr(selectedAmount)})
                      </Button>
                    )}

                    {/* Payment Method Confirmation Modal (Cash / UPI / Cash + UPI) */}
                    {folioPayModalOpen && (
                      <Modal
                        title={`Confirm Payment · Room ${drawerRoom.no}`}
                        onClose={() => !folioPaySaving && setFolioPayModalOpen(false)}
                        footer={
                          <div className="flex w-full flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
                            <Button variant="subtle" onClick={() => setFolioPayModalOpen(false)} disabled={folioPaySaving}>
                              Back
                            </Button>
                            <Button
                              variant="accent"
                              iconLeft={CheckCircle2}
                              onClick={() => void handleConfirmFolioPayment()}
                              disabled={folioPaySaving}
                              className="w-full justify-center py-3 text-sm font-bold whitespace-nowrap"
                            >
                              {folioPaySaving ? 'Saving...' : 'Confirm & Settle Payment'}
                            </Button>
                          </div>
                        }
                      >
                        <div className="space-y-4">
                          <div className={cn(
                            'rounded-2xl border p-3.5 flex items-center justify-between gap-3',
                            isLightMode ? 'border-emerald-200 bg-emerald-50/70' : 'border-emerald-500/30 bg-emerald-500/10',
                          )}>
                            <div>
                              <p className={cn('text-[11px] font-bold uppercase tracking-wider', isLightMode ? 'text-emerald-700' : 'text-emerald-300')}>
                                Total to Collect
                              </p>
                              <p className={cn('text-xs mt-0.5', isLightMode ? 'text-slate-600' : 'text-mist-300')}>
                                {linesToCollect.length} selected bill item{linesToCollect.length === 1 ? '' : 's'} · {drawerRoom.guestName || drawerRoom.stay?.guest || `Room ${drawerRoom.no}`}
                              </p>
                            </div>
                            <p className={cn('text-xl font-black tabular-nums', isLightMode ? 'text-emerald-800' : 'text-emerald-300')}>
                              {formatInr(selectedAmount)}
                            </p>
                          </div>

                          <div className="space-y-2">
                            <span className="block text-xs font-medium text-mist-300">Select Payment Method</span>
                            <div className="grid grid-cols-3 gap-2">
                              {(['Cash', 'UPI', 'Cash + UPI'] as const).map((method) => {
                                const active = folioPayMethod === method;
                                return (
                                  <button
                                    key={method}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => handlePayMethodChange(method)}
                                    className={cn(
                                      'rounded-xl border px-3 py-2.5 text-xs font-bold transition cursor-pointer text-center',
                                      active
                                        ? 'chip-accent border-amber-400 shadow-sm'
                                        : isLightMode
                                          ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                                          : 'border-white/10 bg-white/[0.03] text-mist-200 hover:bg-white/[0.07]',
                                    )}
                                  >
                                    {method}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {folioPayMethod === 'Cash + UPI' && (
                            <div className={cn(
                              'grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border p-3.5',
                              isLightMode ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-white/[0.03]',
                            )}>
                              <div>
                                <label htmlFor="rd-cash-amount" className="mb-1 block text-xs font-medium text-mist-300">Cash Amount (₹) *</label>
                                <input
                                  id="rd-cash-amount"
                                  type="number"
                                  min={0.01}
                                  step="0.01"
                                  value={folioCashInput}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setFolioCashInput(val);
                                    const n = Number(val);
                                    if (Number.isFinite(n) && n >= 0 && n <= selectedAmount) {
                                      setFolioUpiInput((Math.round((selectedAmount - n) * 100) / 100).toFixed(2));
                                    }
                                    setFolioPayError(null);
                                  }}
                                  placeholder="0.00"
                                  className="field w-full"
                                />
                              </div>
                              <div>
                                <label htmlFor="rd-upi-amount" className="mb-1 block text-xs font-medium text-mist-300">UPI Amount (₹) *</label>
                                <input
                                  id="rd-upi-amount"
                                  type="number"
                                  min={0.01}
                                  step="0.01"
                                  value={folioUpiInput}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setFolioUpiInput(val);
                                    const n = Number(val);
                                    if (Number.isFinite(n) && n >= 0 && n <= selectedAmount) {
                                      setFolioCashInput((Math.round((selectedAmount - n) * 100) / 100).toFixed(2));
                                    }
                                    setFolioPayError(null);
                                  }}
                                  placeholder="0.00"
                                  className="field w-full"
                                />
                              </div>
                            </div>
                          )}

                          {(folioPayMethod === 'UPI' || folioPayMethod === 'Cash + UPI') && (
                            <div className="space-y-1.5">
                              <label htmlFor="rd-upi-txn" className="mb-1 block text-xs font-medium text-mist-300">UPI Transaction ID *</label>
                              <input
                                id="rd-upi-txn"
                                type="text"
                                value={folioUpiTxnId}
                                onChange={(e) => {
                                  setFolioUpiTxnId(e.target.value);
                                  setFolioPayError(null);
                                }}
                                placeholder="e.g. 435612345678 / UPI Ref No."
                                className="field w-full font-mono"
                              />
                            </div>
                          )}

                          {folioPayError && (
                            <p role="alert" className="text-xs font-semibold text-rose-400">
                              {folioPayError}
                            </p>
                          )}
                        </div>
                      </Modal>
                    )}

                    {drawerRoom.stay?.cardMask && (
                      <p className="text-[11px] text-mist-400 text-right font-mono">
                        Tokenized Card on File: {drawerRoom.stay.cardMask}
                      </p>
                    )}
                  </div>
                );
              })()}

              {/* TAB 4: CALENDAR */}
              {drawerTab === 'calendar' && (
                <RoomBookingCalendar roomNo={drawerRoom.no} />
              )}
            </div>

            {/* Modal Footer Actions */}
            <div className="p-2.5 sm:p-3.5 sm:px-5 border-t border-white/10 bg-black/40 shrink-0">
              <Button
                size="sm"
                variant="accent"
                iconLeft={Sparkles}
                onClick={() => setShowAssignTaskModal(true)}
                className="w-full text-xs"
              >
                Assign Task
              </Button>
            </div>
          </aside>
        </div>
      )}

      {/* Task Assignment Modal */}
      {showAssignTaskModal && drawerRoom && (
        <RouteModal
          slug={currentHotelSlug}
          title={`Assign Task · Room ${drawerRoom.no}`}
          roomNumber={drawerRoom.no}
          guestName={drawerRoom.guestName || drawerRoom.stay?.guest || undefined}
          checkoutRaw={drawerRoom.stay?.departureDate || drawerRoom.stay?.departure || null}
          onClose={() => setShowAssignTaskModal(false)}
          onConfirmMaintenanceTask={async (payload) => {
            const res = await createHotelMaintenanceIssue(currentHotelSlug, {
              roomNumber: payload.roomNumber,
              category: payload.category,
              subcategory: payload.subcategory,
              title: payload.title,
              description: payload.description,
              priority: payload.priority,
              photoUrl: payload.photoUrl,
              assigneeId: payload.assigneeId,
            });
            if (!res.issue) {
              throw new Error(res.error || 'Could not assign maintenance task.');
            }
            window.dispatchEvent(new CustomEvent('fd-rooms-sync'));
            notify(
              payload.assigneeName
                ? `Room ${drawerRoom.no} maintenance task assigned to ${payload.assigneeName}.`
                : `Room ${drawerRoom.no} maintenance task added to queue.`,
            );
          }}
          onConfirmDiningOrder={async (payload) => {
            const res = await placeHotelRoomOrderWithResult(currentHotelSlug, {
              roomNumber: drawerRoom.no,
              items: payload.items,
              taxAmount: payload.taxAmount,
              notes: payload.notes,
              requestedServiceAt: payload.requestedServiceAt,
            });
            if (!res.order) {
              throw new Error(res.error || 'Could not place dining order.');
            }
            window.dispatchEvent(new CustomEvent('fd-rooms-sync'));
            notify(`Dining order ${res.order.orderRef} sent to Dining Supervisor for Room ${drawerRoom.no}.`);
          }}
          onConfirmRoute={(payload) => {
            void (async () => {
              try {
                const description = payload.routingInstructions.trim() || `Task assigned to ${payload.routedTo}`;
                const request = await createStaffFrontDeskCase(currentHotelSlug, {
                  roomNumber: drawerRoom.no,
                  guestName: drawerRoom.guestName || drawerRoom.stay?.guest || `Room ${drawerRoom.no}`,
                  channel: 'front_desk',
                  category: 'Room Task',
                  description,
                  additionalInstructions: payload.routingInstructions,
                  attachments: [],
                });
                await actOnFrontDeskRequest(currentHotelSlug, request.id, payload);
                window.dispatchEvent(new CustomEvent('fd-rooms-sync'));
                notify(`Room ${drawerRoom.no} task routed to ${payload.assigneeName || payload.routedTo}.`);
              } catch (error) {
                notify(error instanceof Error ? error.message : 'Could not route the room task.');
              } finally {
                setShowAssignTaskModal(false);
              }
            })();
          }}
        />
      )}

      {/* Dynamic Floor & Room Management Modal (GM Only) */}
      {canManageInventory && (
        <ManageRoomsModal
          isOpen={isManageModalOpen}
          onClose={() => setIsManageModalOpen(false)}
        />
      )}
    </div>
  );
}
