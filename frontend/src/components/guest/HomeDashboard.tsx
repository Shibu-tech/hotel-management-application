'use client';

import { isActiveRoomService, roomServiceStatusLabels } from '@/components/shared/RoomServiceRequests';
import type { RoomServiceRequest } from '@/lib/roomServiceApi';

import { useState, useMemo, useEffect } from 'react';
import {
  BedDouble,
  Bell,
  Clock,
  Flower2,
  HeartHandshake,
  ListChecks,
  MessageSquare,
  PackageSearch,
  Receipt,
  Sparkles,
  UtensilsCrossed,
  Wrench,
  ArrowRight,
  Send,
  AlertTriangle,
  CheckCircle2,
  Check,
  X,
  Hotel,
  Compass,
  Palmtree,
  PartyPopper,
} from 'lucide-react';
import { useDemo } from '@/lib/store';
import { fetchMyActiveGuestOrders, type BackendGuestOrderDto } from '@/lib/guestOrdersApi';
import { fetchGuestFrontDeskRequests, isFrontDeskRequestDone, type FrontDeskRequestDto } from '@/lib/frontDeskRequestsApi';
import { attachRealtimeListeners } from '@/lib/realtimeSync';
import { useI18n } from '@/lib/i18n';
import { useEmergencyBroadcast } from '@/lib/emergencyBroadcast';
import { cn } from '@/lib/utils';
import { GuestSheet } from '@/components/guest/guestUi';
import type { GuestTabProps } from '@/components/guest/types';
import { GuestAlarmTimePicker } from './GuestAlarmTimePicker';
import { ServiceRequestTimeline, type ServiceTimelineType } from './ActivitySection';
import { fetchGuestSession } from '@/lib/guestAuthApi';
import { useGuestPortalServices } from '@/lib/useServiceVisibility';

function toDateInputValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function toTimeInputValue(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function parse12HourTo24(val: string): string | null {
  const match = val.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;
  let h = Number(match[1]) % 12;
  if (match[3].toUpperCase() === 'PM') h += 12;
  return `${String(h).padStart(2, '0')}:${match[2]}`;
}

function parseCheckoutBound(raw?: string | null): { dateStr: string; timeStr: string } | null {
  if (!raw) return null;
  const value = raw.trim();
  const iso = value.match(/^(\d{4}-\d{2}-\d{2})(?:[T\s](\d{2}:\d{2}))?/);
  if (iso) return { dateStr: iso[1], timeStr: iso[2] ?? '11:00' };
  const dateWithTime = value.match(/(?:\w{3}\s+)?(\d{1,2}\s+[A-Za-z]{3}(?:\s+\d{4})?|[A-Za-z]{3}\s+\d{1,2},?\s*\d{0,4})(?:\s*[·,]\s*(\d{1,2}:\d{2}))?/);
  let parsed = new Date(dateWithTime?.[1] ?? value);
  if (Number.isNaN(parsed.getTime()) && dateWithTime) {
    const dayMonth = dateWithTime[1].match(/^(\d{1,2})\s+([A-Za-z]{3})(?:\s+(\d{4}))?$/);
    if (dayMonth) {
      const months: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
      const now = new Date();
      parsed = new Date(Number(dayMonth[3] ?? now.getFullYear()), months[dayMonth[2].toLowerCase()], Number(dayMonth[1]));
      if (!dayMonth[3] && parsed < new Date(now.getFullYear(), now.getMonth() - 6, now.getDate())) parsed.setFullYear(parsed.getFullYear() + 1);
    }
  }
  if (Number.isNaN(parsed.getTime())) return null;
  return {
    dateStr: toDateInputValue(parsed),
    timeStr: dateWithTime?.[2] ?? (/:\d{2}/.test(value) ? toTimeInputValue(parsed) : '11:00'),
  };
}

interface PendingTimelineItem {
  id: string;
  type: 'service' | 'dining' | 'reminder' | 'message' | 'complaint' | 'lost_found';
  category?: string;
  timelineType: ServiceTimelineType;
  rawStatus: string;
  ref?: string;
  serviceName: string;
  description?: string;
  instructions?: string;
  location?: string;
  routedTo?: string;
  hasStaffReply?: boolean;
  staffUpdates?: Array<{ sender: string; text: string; at?: string }>;
  status: string;
  rawDate: string;
  timestamp: string;
}

function formatTimestamp(raw?: string): string {
  if (!raw) return 'Recently';
  try {
    const d = new Date(raw);
    if (!isNaN(d.getTime())) {
      const now = new Date();
      const isToday = d.toDateString() === now.toDateString();
      const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return isToday
        ? `Today, ${timeStr}`
        : `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${timeStr}`;
    }
  } catch {
    // fallback
  }
  return raw;
}

function getItemIcon(type: string, category?: string) {
  if (type === 'dining' || category === 'room_service') return UtensilsCrossed;
  if (type === 'reminder') return Clock;
  if (type === 'message' || category === 'front_desk') return MessageSquare;
  if (type === 'complaint') return HeartHandshake;
  if (type === 'lost_found') return PackageSearch;
  if (category === 'maintenance') return Wrench;
  if (category === 'spa' || category === 'concierge' || category === 'recreation') return Flower2;
  return Sparkles;
}

function getStatusStyle(status: string) {
  switch (status) {
    case 'In Progress':
      return {
        dot: 'bg-emerald-400 ring-emerald-400/30 shadow-[0_0_12px_rgba(52,211,153,0.6)] animate-pulse',
        badge: 'bg-emerald-400/15 text-emerald-300 border-emerald-400/40 ring-1 ring-emerald-400/20 font-bold',
      };
    case 'Assigned':
      return {
        dot: 'bg-sky-400 ring-sky-400/30 shadow-[0_0_12px_rgba(56,189,248,0.5)]',
        badge: 'bg-sky-400/15 text-sky-300 border-sky-400/30 font-bold',
      };
    case 'Accepted':
      return {
        dot: 'bg-indigo-400 ring-indigo-400/30 shadow-[0_0_12px_rgba(129,140,248,0.5)]',
        badge: 'bg-indigo-400/15 text-indigo-300 border-indigo-400/30 font-bold',
      };
    case 'Pending':
    default:
      return {
        dot: 'bg-amber-400 ring-amber-400/30 shadow-[0_0_12px_rgba(251,191,36,0.5)]',
        badge: 'bg-amber-400/15 text-amber-300 border-amber-400/30 font-bold',
      };
  }
}

export function HomeDashboard({
  room, guestName, onNavigate, roomServiceRequests,
}: GuestTabProps & { roomServiceRequests?: RoomServiceRequest[] | null }) {
  const { t, formatMoney } = useI18n();
  const {
    state,
    submitGuestMessageToFrontDesk,
    createGuestReminder,
  } = useDemo();

  const { isServiceEnabled } = useGuestPortalServices();
  const diningEnabled = isServiceEnabled('DINING');
  const roomServiceEnabled = isServiceEnabled('ROOM_SERVICE');
  const maintenanceEnabled = isServiceEnabled('MAINTENANCE');
  const frontDeskEnabled = isServiceEnabled('FRONT_DESK_REQUEST');
  const remindersEnabled = isServiceEnabled('REMINDER');
  const lostFoundEnabled = isServiceEnabled('LOST_AND_FOUND');
  const eventsEnabled = isServiceEnabled('EVENT_CELEBRATION');


  // Front Desk Emergency Broadcast (Default active, dismissed upon guest acknowledgement)
  const { alert: emergencyAlert, isBroadcastActive, isAcknowledged, acknowledge } = useEmergencyBroadcast();
  const [alertDetailModalOpen, setAlertDetailModalOpen] = useState(false);

  // Interactive Quick Action Sheet states

  const [fdSheetOpen, setFdSheetOpen] = useState(false);
  const [fdSubject, setFdSubject] = useState('Luggage assistance request');
  const [fdMessage, setFdMessage] = useState('');


  const [reminderSheetOpen, setReminderSheetOpen] = useState(false);
  const [remTitle, setRemTitle] = useState('Wake-up Call');
  const [remCustomDesc, setRemCustomDesc] = useState('');
  const [remTime, setRemTime] = useState('07:00 AM');
  const [remDate, setRemDate] = useState(() => toDateInputValue(new Date()));
  const [remCheckoutRaw, setRemCheckoutRaw] = useState<string | null>(null);
  const [remValidationError, setRemValidationError] = useState<string | null>(null);
  const [remNotes, setRemNotes] = useState('Please ring room telephone twice');

  useEffect(() => {
    let active = true;
    fetchGuestSession().then((result) => {
      if (!active) return;
      if (result.status === 'active') {
        setRemCheckoutRaw(result.session.checkOutDate ?? null);
      } else {
        const stay = (state.frontDesk?.stays ?? []).find((item) => item.room === room && item.status === 'in_house');
        setRemCheckoutRaw(stay?.departureDate ?? stay?.departure ?? null);
      }
    });
    return () => {
      active = false;
    };
  }, [room, state.frontDesk?.stays]);

  const nowForRem = new Date();
  const remMinDate = toDateInputValue(nowForRem);
  const remCheckoutBound = parseCheckoutBound(remCheckoutRaw);
  const remMaxDate = remCheckoutBound?.dateStr;
  const remMinTime = remDate === remMinDate ? toTimeInputValue(nowForRem) : undefined;
  const remMaxTime = remCheckoutBound && remDate === remCheckoutBound.dateStr ? remCheckoutBound.timeStr : undefined;

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [selectedPendingItemId, setSelectedPendingItemId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedPendingItemId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedPendingItemId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPendingItemId]);

  function showToast(msg: string) {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  }

  function handleSendFdMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!fdMessage.trim()) return;
    submitGuestMessageToFrontDesk(room, fdSubject, fdMessage.trim());
    setFdSheetOpen(false);
    setFdMessage('');
    showToast('Message sent to Front Desk');
  }

  function handleSendReminder(e: React.FormEvent) {
    e.preventDefault();
    if (remTitle === 'Others' && !remCustomDesc.trim()) {
      showToast('Please provide a description for the reminder.');
      return;
    }

    const time24 = parse12HourTo24(remTime);
    if (!remDate || !time24) {
      setRemValidationError('Choose a valid reminder date and time.');
      return;
    }
    const selectedAt = new Date(`${remDate}T${time24}:00`);
    if (Number.isNaN(selectedAt.getTime())) {
      setRemValidationError('Choose a valid reminder date and time.');
      return;
    }
    if (selectedAt.getTime() < Date.now()) {
      setRemValidationError('Reminder date and time cannot be in the past.');
      return;
    }
    if (remCheckoutBound) {
      const checkoutAt = new Date(`${remCheckoutBound.dateStr}T${remCheckoutBound.timeStr}:00`);
      if (!Number.isNaN(checkoutAt.getTime()) && selectedAt.getTime() > checkoutAt.getTime()) {
        setRemValidationError('Reminder date and time cannot be after checkout.');
        return;
      }
    }

    const finalTitle = remTitle === 'Others' ? (remCustomDesc.trim() || 'Custom Reminder') : remTitle;
    const finalDetails = remTitle === 'Others'
      ? `${remCustomDesc.trim()} — scheduled for ${remDate}, ${remTime}.${remNotes ? ` Note: ${remNotes}` : ''}`
      : `${remTitle} scheduled for ${remDate}, ${remTime}.${remNotes ? ` Note: ${remNotes}` : ''}`;

    createGuestReminder({
      guestName,
      room,
      title: finalTitle,
      text: finalDetails,
      dueDateTime: `${remDate}, ${remTime}`,
      dueDate: remDate,
      dueTime: remTime,
      requestedAtMs: selectedAt.getTime(),
      priority: 'normal',
      assignedTo: 'Front Desk Coordinator',
      specialInstructions: remNotes || undefined,
      alarm: { state: 'unscheduled' },
    });
    setReminderSheetOpen(false);
    setRemCustomDesc('');
    setRemValidationError(null);
    showToast(`Reminder "${finalTitle}" sent for ${remDate}, ${remTime}`);
  }

  // Deduplicate work items
  const allItems = Object.values(state.items ?? {}).flat();
  const seenIds = new Set<string>();
  const uniqueItems: typeof allItems = [];
  for (const item of allItems) {
    if (item && item.id && !seenIds.has(item.id)) {
      seenIds.add(item.id);
      uniqueItems.push(item);
    }
  }

  const [dbActiveOrders, setDbActiveOrders] = useState<BackendGuestOrderDto[]>([]);
  const [dbFrontDeskRequests, setDbFrontDeskRequests] = useState<FrontDeskRequestDto[]>([]);

  useEffect(() => {
    let active = true;
    const syncOrders = (event?: import('@/lib/frontDeskRequestsApi').RealtimeEvent) => {
      if (diningEnabled && (!event || event.type?.startsWith('ORDER_'))) {
        fetchMyActiveGuestOrders().then((orders) => {
          if (active) setDbActiveOrders(orders);
        }).catch(() => { });
      } else if (!diningEnabled) {
        setDbActiveOrders([]);
      }
      if (frontDeskEnabled && (!event || /^(REQUEST_|GUEST_)/.test(event.type || ''))) {
        fetchGuestFrontDeskRequests()
          .then((reqs) => {
            if (active) setDbFrontDeskRequests(reqs);
          })
          .catch(() => {
            // Ignore when offline preview without guest session
          });
      } else if (!frontDeskEnabled) {
        setDbFrontDeskRequests([]);
      }
    };
    syncOrders();
    const detach = attachRealtimeListeners({
      scope: 'guest',
      eventPrefixes: ['ORDER_', 'REQUEST_', 'NOTIFICATIONS_', 'GUEST_'],
      onSync: syncOrders,
    });
    return () => {
      active = false;
      detach();
    };
  }, [room, diningEnabled, frontDeskEnabled]);

  // PENDING REQUESTS TIMELINE (Excludes Completed, Delivered, Cancelled, Resolved, Rejected)
  const pendingItems = useMemo(() => {
    const list: PendingTimelineItem[] = (roomServiceRequests ?? []).filter(isActiveRoomService).map((request) => ({
      id: `rs-${request.id}`,
      type: 'service',
      category: 'housekeeping',
      timelineType: /clean|turnover/i.test(request.title || '') ? 'cleaning' : 'amenities',
      rawStatus: request.status,
      ref: request.reference || request.id,
      serviceName: request.title,
      description: request.description,
      status: roomServiceStatusLabels[request.status],
      rawDate: request.createdAt,
      timestamp: formatTimestamp(request.createdAt),
    }));

    const dbRefs = new Set(dbActiveOrders.map((ord) => ord.orderRef).filter(Boolean));

    // 0. Live DB guest dining orders (authoritative status from supervisor updates)
    for (const ord of dbActiveOrders) {
      if (['Completed', 'Delivered', 'Cancelled', 'Closed', 'Rejected', 'Resolved'].includes(ord.status)) {
        continue;
      }
      let status: 'Pending' | 'Accepted' | 'Assigned' | 'In Progress' = 'Pending';
      if (ord.status === 'Accepted') status = 'Accepted';
      else if (ord.status === 'Assigned') status = 'Assigned';
      else if (
        ['In Progress', 'Preparing', 'Preparing in Kitchen', 'Ready', 'Out for Delivery', 'On the way'].includes(ord.status)
      ) {
        status = 'In Progress';
      }

      list.push({
        id: `db-ord-${ord.id}`,
        type: 'dining',
        category: 'room_service',
        timelineType: 'dining',
        rawStatus: ord.status || status,
        ref: ord.orderRef,
        serviceName: `Dining order ${ord.orderRef}`,
        description: ord.itemsSummary,
        status,
        rawDate: ord.createdAt || '',
        timestamp: formatTimestamp(ord.createdAt),
      });
    }

    // 1. Service requests & Dining orders (skip local dining orders already backed by DB)
    for (const item of uniqueItems) {
      if (!item.guest || item.room !== room) continue;
      if (item.ref && dbRefs.has(item.ref)) continue;
      // AUTOMATIC REMOVAL: Exclude completed, delivered, cancelled, closed, rejected, resolved
      if (['Completed', 'Delivered', 'Cancelled', 'Closed', 'Rejected', 'Resolved'].includes(item.status)) {
        continue;
      }

      let status: 'Pending' | 'Accepted' | 'Assigned' | 'In Progress' = 'Pending';
      if (item.status === 'Accepted') status = 'Accepted';
      else if (item.status === 'Assigned') status = 'Assigned';
      else if (
        ['In Progress', 'Preparing', 'Preparing in Kitchen', 'Ready', 'Out for Delivery', 'On the way'].includes(item.status)
      ) {
        status = 'In Progress';
      }

      const itemCat = (item.category || '').toLowerCase();
      const itemTimelineType: ServiceTimelineType =
        itemCat === 'room_service'
          ? 'dining'
          : itemCat === 'maintenance'
            ? 'maintenance'
            : itemCat === 'housekeeping' && /clean|turnover/i.test(item.title)
              ? 'cleaning'
              : 'amenities';

      list.push({
        id: `item-${item.id}`,
        type: item.category === 'room_service' ? 'dining' : 'service',
        category: item.category,
        timelineType: itemTimelineType,
        rawStatus: item.status || status,
        ref: item.ref,
        serviceName: item.title,
        description: item.description,
        status,
        rawDate: item.createdAt || '',
        timestamp: formatTimestamp(item.createdAt),
      });
    }

    // 2. Active Reminders
    for (const rem of state.guestReminders ?? []) {
      if (rem.room !== room) continue;
      if (rem.status === 'dismissed') continue;

      list.push({
        id: `rem-${rem.id}`,
        type: 'reminder',
        timelineType: 'reminder',
        rawStatus: rem.status || 'pending',
        ref: rem.caseRef,
        serviceName: rem.title || 'Scheduled Reminder',
        description: rem.text,
        instructions: rem.specialInstructions,
        status: 'Pending',
        rawDate: rem.createdAt || new Date().toISOString(),
        timestamp: rem.dueDateTime || formatTimestamp(rem.createdAt),
      });
    }

    // 3. Pending Front Desk Requests (live PostgreSQL records)
    for (const req of dbFrontDeskRequests) {
      if (isFrontDeskRequestDone(req.status)) continue;
      const updates = (req.replies ?? []).map((reply) => ({
        sender: reply.sender === 'front_desk' ? 'Front Desk' : 'You',
        text: reply.text,
        at: formatTimestamp(reply.at),
      }));
      list.push({
        id: `fd-db-${req.id}`,
        type: 'message',
        category: 'front_desk',
        timelineType: 'front_desk',
        rawStatus: req.status || 'Submitted',
        ref: `FD-${req.id}`,
        serviceName: `Front Desk: ${req.category}`,
        description: req.description,
        routedTo: req.routedTo || undefined,
        hasStaffReply: (req.replies ?? []).some((r) => r.sender === 'front_desk'),
        staffUpdates: updates,
        status: req.replies && req.replies.length > 0 ? 'In Progress' : req.status || 'Submitted',
        rawDate: req.createdAt || new Date().toISOString(),
        timestamp: formatTimestamp(req.createdAt),
      });
    }

    // 4. Active Complaints
    for (const cmp of state.guestComplaints ?? []) {
      if (cmp.room !== room) continue;
      if (['Resolved', 'Rejected', 'Cancelled', 'Closed'].includes(cmp.status)) continue;
      const cmpDate = (cmp as any).createdAt || (cmp as any).submittedAt || new Date().toISOString();
      const cmpUpdates = Array.isArray((cmp as any).messages)
        ? (cmp as any).messages.map((m: any) => ({
          sender: m.sender === 'guest' ? 'You' : 'Front Desk',
          text: m.text || m.message || '',
          at: m.timestamp || m.at,
        }))
        : undefined;

      list.push({
        id: `cmp-${cmp.id}`,
        type: 'complaint',
        timelineType: 'complaint',
        rawStatus: cmp.status || 'Pending',
        ref: cmp.id,
        serviceName: cmp.category ? `Complaint: ${cmp.category}` : 'Service Issue',
        description: cmp.description,
        hasStaffReply: Boolean(cmpUpdates?.some((u: { sender: string }) => u.sender === 'Front Desk')),
        staffUpdates: cmpUpdates,
        status: cmp.status === 'In Progress' ? 'In Progress' : cmp.status === 'Assigned' ? 'Assigned' : 'Pending',
        rawDate: cmpDate,
        timestamp: formatTimestamp(cmpDate),
      });
    }

    // 5. Active Lost & Found Reports
    for (const rpt of state.guestLostReports ?? []) {
      if (rpt.room !== room) continue;
      if (['Resolved', 'Returned', 'Closed', 'Cancelled'].includes(rpt.status)) continue;
      const rptLocation = (rpt as any).lastLocation || (rpt as any).location;
      const rptDate = (rpt as any).reportedAt || (rpt as any).createdAt || new Date().toISOString();
      const rptUpdates = Array.isArray((rpt as any).history)
        ? (rpt as any).history.map((h: any) => ({
          sender: h.status || 'Update',
          text: h.note || h.message || '',
          at: h.time || h.at,
        }))
        : undefined;

      list.push({
        id: `lf-${rpt.id}`,
        type: 'lost_found',
        timelineType: 'lost_found',
        rawStatus: rpt.status || 'Reported',
        ref: (rpt as any).ref || rpt.id,
        serviceName: `Lost & Found: ${rpt.itemName}`,
        description: rpt.description,
        location: rptLocation || undefined,
        staffUpdates: rptUpdates,
        status: 'Pending',
        rawDate: rptDate,
        timestamp: formatTimestamp(rptDate),
      });
    }

    // Sort chronologically, newest at the top
    return list.sort((a, b) => b.rawDate.localeCompare(a.rawDate));
  }, [
    uniqueItems,
    roomServiceRequests,
    state.guestReminders,
    dbFrontDeskRequests,
    state.guestComplaints,
    state.guestLostReports,
    room,
  ]);

  return (
    <div className="space-y-6 sm:space-y-8 max-w-6xl xl:max-w-7xl mx-auto pb-12 w-full max-w-full min-w-0 overflow-x-hidden box-border">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="guest-card flex items-start gap-2.5 border-emerald-400/40 bg-emerald-400/10 px-4 py-3 text-xs text-white shadow-lg animate-in fade-in duration-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <p className="font-semibold text-emerald-300">{toastMessage}</p>
        </div>
      )}

      {/* CONDITIONAL FRONT DESK EMERGENCY BROADCAST BANNER (Default active, dismissed upon guest acknowledgement) */}
      {isBroadcastActive && emergencyAlert && !isAcknowledged && (
        <div className="guest-card p-3 sm:p-4 border-rose-500/50 bg-rose-500/15 flex items-center justify-between gap-2.5 sm:gap-4 shadow-md transition-all animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
            <span className="grid h-8 w-8 sm:h-9 sm:w-9 place-items-center rounded-xl bg-rose-500/25 text-rose-400 shrink-0">
              <AlertTriangle className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="px-1.5 py-0.2 rounded text-[9px] sm:text-[10px] font-extrabold uppercase bg-rose-500 text-white tracking-wider shrink-0">
                  {emergencyAlert.severity || 'Urgent'}
                </span>
                <p className="text-xs sm:text-sm font-bold text-white truncate">{emergencyAlert.title}</p>
              </div>
              <p className="text-[11px] sm:text-xs text-rose-200/90 truncate mt-0.5">{emergencyAlert.description}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAlertDetailModalOpen(true)}
              className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-bold hover:bg-rose-400 transition-colors shadow-sm"
            >
              View
            </button>
            <button
              type="button"
              onClick={() => acknowledge(emergencyAlert.id)}
              className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-lg bg-white/10 hover:bg-emerald-500 text-mist-200 hover:text-white border border-white/15 text-xs font-bold transition-all shadow-sm"
              title="Acknowledge and dismiss notice"
              aria-label="Acknowledge and dismiss notice"
            >
              <Check className="h-3.5 w-3.5 text-emerald-400 hover:text-white" />
              <span className="hidden sm:inline">Acknowledge</span>
            </button>
          </div>
        </div>
      )}

      {/* 1. COMPACT LUXURY HOTEL HEADER */}
      <div
        data-guest-section="welcome-card"
        className="guest-card p-4 sm:p-6 lg:p-7 flex flex-row items-center justify-between gap-3 sm:gap-6 border border-cyan-500/20 shadow-sm relative overflow-hidden"
      >
        <div className="flex items-center gap-3 sm:gap-5 min-w-0">
          <div className="grid h-11 w-11 sm:h-14 sm:w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-cyan-400/25 to-cyan-600/10 border border-cyan-400/35 text-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.25)]">
            <Hotel className="h-5 w-5 sm:h-7 sm:w-7" />
          </div>
          <div className="min-w-0 space-y-0.5 sm:space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-[10px] sm:text-xs font-black uppercase tracking-[0.22em] text-cyan-400">
                The Grand ADP
              </span>
              <span className="hidden sm:inline-block text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-mist-400 border-l border-white/10 pl-2.5">
                Luxury Resort &amp; Suites
              </span>
            </div>
            <h1 className="text-base sm:text-2xl lg:text-3xl font-extrabold text-white tracking-tight truncate">
              {t('guest.welcomeGuest', { name: guestName.split(' ')[0] })}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl border border-white/10 bg-white/5 hover:border-cyan-400/40 text-xs sm:text-sm font-semibold text-mist-200 hover:text-white flex items-center gap-1.5 sm:gap-2 transition-all shadow-sm group whitespace-nowrap"
            title="View Room & Stay Details"
          >
            <BedDouble className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-cyan-400 group-hover:scale-110 transition-transform" />
            <span>{t('guest.roomBadge', { room })}</span>
          </button>
        </div>
      </div>

      {/* 2. QUICK SERVICES (PRIMARY SECTION) */}
      <section
        data-guest-section="services-grid"
        className="space-y-3"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-cyan-400" />
            <span>Quick Services</span>
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('services')}
            className="text-xs sm:text-sm font-semibold text-cyan-300 hover:text-cyan-200 flex items-center gap-1.5 transition-colors group"
          >
            <span>All Services</span>
            <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
          </button>
        </div>

        {/* 6 Essential Quick Services in a 2-Column Mobile Grid (3 rows x 2 cols on mobile, 6 cols on desktop) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3.5 lg:gap-4">
          {/* 1. Dining */}
          {diningEnabled && (
            <button
              data-guest-section="quick-dining"
              type="button"
              onClick={() => onNavigate('services', 'dining')}
              className="relative overflow-hidden guest-tile p-3 sm:p-3.5 lg:p-4 text-left flex flex-row items-center gap-2.5 sm:gap-3 hover:border-cyan-400/40 hover:bg-white/[0.04] hover:shadow-[0_6px_20px_rgba(34,211,238,0.12)] transition-all group min-w-0 w-full box-border min-h-[72px] sm:min-h-[78px] lg:min-h-[82px]"
            >
              {/* Subtle oversized faded background watermark icon in bottom-right corner */}
              <div className="absolute -right-2 -bottom-2 opacity-[0.05] group-hover:opacity-[0.12] group-hover:scale-105 transition-all text-white pointer-events-none">
                <UtensilsCrossed className="h-16 w-16 sm:h-18 sm:w-18 lg:h-20 lg:w-20 transform -rotate-12" />
              </div>

              <span className="grid h-[42px] w-[42px] sm:h-12 sm:w-12 place-items-center rounded-xl sm:rounded-2xl shadow-sm bg-amber-400/15 text-amber-300 border border-amber-400/20 group-hover:scale-105 transition-transform p-2 sm:p-2.5 shrink-0 z-10">
                <UtensilsCrossed className="h-5 w-5 sm:h-6 sm:w-6" />
              </span>

              <div className="flex flex-col justify-center min-w-0 flex-1 z-10">
                <p className="text-xs sm:text-sm font-bold text-white group-hover:text-cyan-300 transition-colors truncate leading-tight">
                  Dining
                </p>
                <p className="text-[10px] sm:text-xs text-mist-400 group-hover:text-mist-200 truncate mt-0.5 font-medium leading-tight">
                  Menu &amp; Order
                </p>
              </div>
            </button>
          )}

          {/* 2. Room Service */}
          {roomServiceEnabled && (
            <button
              data-guest-section="quick-room-service"
              type="button"
              onClick={() => onNavigate('services', 'room_service')}
              className="relative overflow-hidden guest-tile p-3 sm:p-3.5 lg:p-4 text-left flex flex-row items-center gap-2.5 sm:gap-3 hover:border-cyan-400/40 hover:bg-white/[0.04] hover:shadow-[0_6px_20px_rgba(34,211,238,0.12)] transition-all group min-w-0 w-full box-border min-h-[72px] sm:min-h-[78px] lg:min-h-[82px]"
            >
              <div className="absolute -right-2 -bottom-2 opacity-[0.05] group-hover:opacity-[0.12] group-hover:scale-105 transition-all text-white pointer-events-none">
                <Sparkles className="h-16 w-16 sm:h-18 sm:w-18 lg:h-20 lg:w-20 transform -rotate-12" />
              </div>

              <span className="grid h-[42px] w-[42px] sm:h-12 sm:w-12 place-items-center rounded-xl sm:rounded-2xl shadow-sm bg-cyan-400/15 text-cyan-300 border border-cyan-400/20 group-hover:scale-105 transition-transform p-2 sm:p-2.5 shrink-0 z-10">
                <Sparkles className="h-5 w-5 sm:h-6 sm:w-6" />
              </span>

              <div className="flex flex-col justify-center min-w-0 flex-1 z-10">
                <p className="text-xs sm:text-sm font-bold text-white group-hover:text-cyan-300 transition-colors truncate leading-tight">
                  Room Service
                </p>
                <p className="text-[10px] sm:text-xs text-mist-400 group-hover:text-mist-200 truncate mt-0.5 font-medium leading-tight">
                  Amenities &amp; Care
                </p>
              </div>
            </button>
          )}

          {/* 3. Maintenance */}
          {maintenanceEnabled && (
            <button
              data-guest-section="quick-maintenance"
              type="button"
              onClick={() => onNavigate('services', 'maintenance')}
              className="relative overflow-hidden guest-tile p-3 sm:p-3.5 lg:p-4 text-left flex flex-row items-center gap-2.5 sm:gap-3 hover:border-cyan-400/40 hover:bg-white/[0.04] hover:shadow-[0_6px_20px_rgba(34,211,238,0.12)] transition-all group min-w-0 w-full box-border min-h-[72px] sm:min-h-[78px] lg:min-h-[82px]"
            >
              <div className="absolute -right-2 -bottom-2 opacity-[0.05] group-hover:opacity-[0.12] group-hover:scale-105 transition-all text-white pointer-events-none">
                <Wrench className="h-16 w-16 sm:h-18 sm:w-18 lg:h-20 lg:w-20 transform -rotate-12" />
              </div>

              <span className="grid h-[42px] w-[42px] sm:h-12 sm:w-12 place-items-center rounded-xl sm:rounded-2xl shadow-sm bg-sky-400/15 text-sky-300 border border-sky-400/20 group-hover:scale-105 transition-transform p-2 sm:p-2.5 shrink-0 z-10">
                <Wrench className="h-5 w-5 sm:h-6 sm:w-6" />
              </span>

              <div className="flex flex-col justify-center min-w-0 flex-1 z-10">
                <p className="text-xs sm:text-sm font-bold text-white group-hover:text-cyan-300 transition-colors truncate leading-tight">
                  Maintenance
                </p>
                <p className="text-[10px] sm:text-xs text-mist-400 group-hover:text-mist-200 truncate mt-0.5 font-medium leading-tight">
                  Room Repairs
                </p>
              </div>
            </button>
          )}

          {/* 4. Front Desk */}
          {frontDeskEnabled && (
            <button
              data-guest-section="front-desk"
              type="button"
              onClick={() => onNavigate('services', 'front_desk')}
              className="relative overflow-hidden guest-tile p-3 sm:p-3.5 lg:p-4 text-left flex flex-row items-center gap-2.5 sm:gap-3 hover:border-cyan-400/40 hover:bg-white/[0.04] hover:shadow-[0_6px_20px_rgba(34,211,238,0.12)] transition-all group min-w-0 w-full box-border min-h-[72px] sm:min-h-[78px] lg:min-h-[82px]"
            >
              <div className="absolute -right-2 -bottom-2 opacity-[0.05] group-hover:opacity-[0.12] group-hover:scale-105 transition-all text-white pointer-events-none">
                <MessageSquare className="h-16 w-16 sm:h-18 sm:w-18 lg:h-20 lg:w-20 transform -rotate-12" />
              </div>

              <span className="grid h-[42px] w-[42px] sm:h-12 sm:w-12 place-items-center rounded-xl sm:rounded-2xl shadow-sm bg-indigo-400/15 text-indigo-300 border border-indigo-400/20 group-hover:scale-105 transition-transform p-2 sm:p-2.5 shrink-0 z-10">
                <MessageSquare className="h-5 w-5 sm:h-6 sm:w-6" />
              </span>

              <div className="flex flex-col justify-center min-w-0 flex-1 z-10">
                <p className="text-xs sm:text-sm font-bold text-white group-hover:text-cyan-300 transition-colors truncate leading-tight">
                  Front Desk
                </p>
                <p className="text-[10px] sm:text-xs text-mist-400 group-hover:text-mist-200 truncate mt-0.5 font-medium leading-tight">
                  24/7 Desk Support
                </p>
              </div>
            </button>
          )}

          {/* 5. Reminders */}
          {remindersEnabled && (
            <button
              type="button"
              onClick={() => setReminderSheetOpen(true)}
              className="relative overflow-hidden guest-tile p-3 sm:p-3.5 lg:p-4 text-left flex flex-row items-center gap-2.5 sm:gap-3 hover:border-cyan-400/40 hover:bg-white/[0.04] hover:shadow-[0_6px_20px_rgba(34,211,238,0.12)] transition-all group min-w-0 w-full box-border min-h-[72px] sm:min-h-[78px] lg:min-h-[82px]"
            >
              <div className="absolute -right-2 -bottom-2 opacity-[0.05] group-hover:opacity-[0.12] group-hover:scale-105 transition-all text-white pointer-events-none">
                <Bell className="h-16 w-16 sm:h-18 sm:w-18 lg:h-20 lg:w-20 transform -rotate-12" />
              </div>

              <span className="grid h-[42px] w-[42px] sm:h-12 sm:w-12 place-items-center rounded-xl sm:rounded-2xl shadow-sm bg-amber-400/15 text-amber-300 border border-amber-400/20 group-hover:scale-105 transition-transform p-2 sm:p-2.5 shrink-0 z-10">
                <Bell className="h-5 w-5 sm:h-6 sm:w-6" />
              </span>

              <div className="flex flex-col justify-center min-w-0 flex-1 z-10">
                <p className="text-xs sm:text-sm font-bold text-white group-hover:text-cyan-300 transition-colors truncate leading-tight">
                  Reminders
                </p>
                <p className="text-[10px] sm:text-xs text-mist-400 group-hover:text-mist-200 truncate mt-0.5 font-medium leading-tight">
                  Wake-up Calls
                </p>
              </div>
            </button>
          )}

          {/* 6. Lost & Found */}
          {lostFoundEnabled && (
            <button
              type="button"
              onClick={() => onNavigate('lost_found')}
              className="relative overflow-hidden guest-tile p-3 sm:p-3.5 lg:p-4 text-left flex flex-row items-center gap-2.5 sm:gap-3 hover:border-cyan-400/40 hover:bg-white/[0.04] hover:shadow-[0_6px_20px_rgba(34,211,238,0.12)] transition-all group min-w-0 w-full box-border min-h-[72px] sm:min-h-[78px] lg:min-h-[82px]"
            >
              <div className="absolute -right-2 -bottom-2 opacity-[0.05] group-hover:opacity-[0.12] group-hover:scale-105 transition-all text-white pointer-events-none">
                <PackageSearch className="h-16 w-16 sm:h-18 sm:w-18 lg:h-20 lg:w-20 transform -rotate-12" />
              </div>

              <span className="grid h-[42px] w-[42px] sm:h-12 sm:w-12 place-items-center rounded-xl sm:rounded-2xl shadow-sm bg-teal-400/15 text-teal-300 border border-teal-400/20 group-hover:scale-105 transition-transform p-2 sm:p-2.5 shrink-0 z-10">
                <PackageSearch className="h-5 w-5 sm:h-6 sm:w-6" />
              </span>

              <div className="flex flex-col justify-center min-w-0 flex-1 z-10">
                <p className="text-xs sm:text-sm font-bold text-white group-hover:text-cyan-300 transition-colors truncate leading-tight">
                  Lost &amp; Found
                </p>
                <p className="text-[10px] sm:text-xs text-mist-400 group-hover:text-mist-200 truncate mt-0.5 font-medium leading-tight">
                  Item Inquiries
                </p>
              </div>
            </button>
          )}
        </div>
      </section>

      {/* 3. PENDING REQUESTS TIMELINE */}
      <section
        data-guest-section="pending-requests"
        className="space-y-3 w-full max-w-full min-w-0 overflow-x-hidden box-border"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2.5">
              <ListChecks className="h-5 w-5 text-cyan-400" />
              <span>Pending Requests</span>
            </h2>
            {pendingItems.length > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-cyan-400 text-ink-950">
                {pendingItems.length}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('activity')}
            className="text-xs sm:text-sm font-semibold text-cyan-300 hover:text-cyan-200 flex items-center gap-1.5 transition-colors group"
          >
            <span>History</span>
            <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
          </button>
        </div>

        {/* 4. REAL-WORLD TIMELINE LIST (ALIGNED STATUS TRACK) */}
        {pendingItems.length === 0 ? (
          <div className="guest-card p-8 text-center text-xs sm:text-sm text-mist-400 flex flex-col items-center justify-center gap-2.5 border border-white/5">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-white/5 text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
            </span>
            <p className="font-semibold text-mist-200">You&apos;re all caught up!</p>
            <p className="text-xs text-mist-400">No active pending requests for Room {room}.</p>
          </div>
        ) : (
          <div className="space-y-3 sm:space-y-3.5 w-full max-w-full min-w-0 box-border">
            {pendingItems.map((item, idx) => {
              const ItemIcon = getItemIcon(item.type, item.category);
              const style = getStatusStyle(item.status);
              const isLast = idx === pendingItems.length - 1;

              return (
                <div key={item.id} className="relative flex items-stretch gap-2.5 sm:gap-4 group w-full max-w-full min-w-0 box-border">
                  {/* Dedicated Aligned Timeline Track (Node + Connector) */}
                  <div className="flex flex-col items-center shrink-0 w-6 sm:w-7 pt-4">
                    {/* Glowing Aligned Status Dot */}
                    <div className="relative flex items-center justify-center">
                      <span
                        className={cn(
                          'h-3.5 w-3.5 sm:h-4 sm:w-4 rounded-full ring-4 transition-transform group-hover:scale-125 duration-200 shadow-md',
                          style.dot
                        )}
                      />
                    </div>
                    {/* Continuous Vertical Connector */}
                    {!isLast && (
                      <div className="w-0.5 flex-1 bg-gradient-to-b from-white/20 via-white/10 to-transparent mt-2 min-h-[30px]" />
                    )}
                  </div>

                  {/* Timeline Card */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedPendingItemId(item.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedPendingItemId(item.id);
                      }
                    }}
                    className="guest-card flex-1 min-w-0 w-full max-w-full overflow-hidden box-border p-3.5 sm:p-4.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 hover:border-cyan-400/40 hover:bg-white/[0.03] transition-all cursor-pointer shadow-sm group-hover:shadow-[0_4px_24px_rgba(0,0,0,0.25)]"
                  >
                    <div className="min-w-0 flex-1 overflow-hidden space-y-1">
                      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 overflow-hidden">
                        <span className="grid h-8 w-8 sm:h-9 sm:w-9 place-items-center rounded-xl bg-white/5 text-cyan-300 border border-white/5 shrink-0 group-hover:scale-105 transition-transform">
                          <ItemIcon className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
                        </span>
                        <p className="text-sm sm:text-base font-bold text-white truncate group-hover:text-cyan-300 transition-colors min-w-0">
                          {item.serviceName}
                        </p>
                      </div>
                      {item.description && (
                        <p className="text-xs sm:text-sm text-mist-300 line-clamp-1 pl-10.5 sm:pl-12 min-w-0 break-words">
                          {item.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2.5 sm:gap-4 shrink-0 pl-10.5 sm:pl-0 min-w-0 max-w-full flex-wrap sm:flex-nowrap">
                      <span className="text-xs text-mist-400 font-mono flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-mist-400" />
                        <span>{item.timestamp}</span>
                      </span>
                      <span
                        className={cn(
                          'px-3 py-1 rounded-full text-xs font-bold border tracking-wide shadow-sm',
                          style.badge
                        )}
                      >
                        {item.status}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* CENTERED PENDING REQUEST DETAIL MODAL */}
      {selectedPendingItemId && (() => {
        const activeItem = pendingItems.find((p) => p.id === selectedPendingItemId);
        if (!activeItem) return null;
        const ItemIcon = getItemIcon(activeItem.type, activeItem.category);
        const style = getStatusStyle(activeItem.status);
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150"
            onClick={() => setSelectedPendingItemId(null)}
            role="presentation"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={activeItem.serviceName}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-3xl border border-white/15 bg-ink-900 p-5 sm:p-6 text-white shadow-2xl space-y-4"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-cyan-500/15 text-cyan-300 border border-cyan-400/20">
                    <ItemIcon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-white leading-snug break-words">
                      {activeItem.serviceName}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-mist-400">
                      {activeItem.ref && (
                        <span className="font-mono text-amber-300">{activeItem.ref}</span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {activeItem.timestamp}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPendingItemId(null)}
                  aria-label="Close request details"
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-mist-300 hover:bg-white/10 hover:text-white transition"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Status pill */}
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn('px-3 py-1 rounded-full text-xs font-bold border tracking-wide', style.badge)}>
                  {activeItem.status}
                </span>
                {activeItem.routedTo && (
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-medium border border-sky-400/25 bg-sky-500/10 text-sky-300">
                    Routed to {activeItem.routedTo}
                  </span>
                )}
              </div>

              {/* Live Progress Timeline (same component used inside My Activity) */}
              <ServiceRequestTimeline
                type={activeItem.timelineType}
                status={activeItem.rawStatus}
                createdAt={activeItem.rawDate}
                hasStaffReply={activeItem.hasStaffReply}
              />

              {/* Description / Instructions / Location */}
              {(activeItem.description || activeItem.instructions || activeItem.location) && (
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2 text-xs">
                  {activeItem.description && (
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-mist-400 mb-0.5">
                        Details
                      </p>
                      <p className="text-mist-200 leading-relaxed whitespace-pre-wrap break-words">
                        {activeItem.description}
                      </p>
                    </div>
                  )}
                  {activeItem.instructions && (
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-mist-400 mb-0.5">
                        Instructions
                      </p>
                      <p className="text-mist-200 leading-relaxed whitespace-pre-wrap break-words">
                        {activeItem.instructions}
                      </p>
                    </div>
                  )}
                  {activeItem.location && (
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-mist-400 mb-0.5">
                        Last Known Location
                      </p>
                      <p className="text-mist-200 break-words">{activeItem.location}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Staff Messages & Updates */}
              {activeItem.staffUpdates && activeItem.staffUpdates.length > 0 && (
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                    Messages &amp; Updates
                  </p>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {activeItem.staffUpdates.map((upd, i) => (
                      <div
                        key={i}
                        className={cn(
                          'rounded-xl border p-2.5 text-xs',
                          upd.sender === 'Front Desk'
                            ? 'border-sky-400/20 bg-sky-500/10 text-sky-100'
                            : 'border-white/10 bg-white/[0.03] text-mist-200',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-bold text-[11px]">{upd.sender}</span>
                          {upd.at && <span className="text-[10px] text-mist-400 font-mono">{upd.at}</span>}
                        </div>
                        <p className="leading-relaxed whitespace-pre-wrap break-words">{upd.text}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}


      {/* EMERGENCY ADVISORY DETAIL & ACKNOWLEDGEMENT MODAL */}
      {alertDetailModalOpen && emergencyAlert && (
        <GuestSheet
          title="Front Desk Emergency Advisory"
          onClose={() => setAlertDetailModalOpen(false)}
          footer={
            <div className="flex items-center gap-2 w-full">
              <button
                type="button"
                onClick={() => setAlertDetailModalOpen(false)}
                className="flex-1 py-2.5 px-3 rounded-xl border border-white/10 text-xs font-semibold text-mist-300 hover:text-white"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  acknowledge(emergencyAlert.id);
                  setAlertDetailModalOpen(false);
                }}
                className="flex-2 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold shadow-md flex items-center justify-center gap-1.5 transition-all"
              >
                <Check className="h-4 w-4" />
                <span>✓ Acknowledge &amp; Dismiss</span>
              </button>
            </div>
          }
        >
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/30 space-y-2">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase bg-rose-500 text-white">
                  {emergencyAlert.severity}
                </span>
                {emergencyAlert.location && (
                  <span className="text-[11px] font-semibold text-rose-300">
                    &bull; {emergencyAlert.location}
                  </span>
                )}
                <span className="text-[10px] text-mist-400 ml-auto font-mono">
                  {emergencyAlert.timestamp}
                </span>
              </div>
              <h3 className="text-sm font-bold text-white">{emergencyAlert.title}</h3>
              <p className="text-xs text-rose-100/90 leading-relaxed">{emergencyAlert.description}</p>
            </div>

            <div className="space-y-2 text-mist-300 leading-relaxed bg-white/5 p-3 rounded-xl border border-white/5">
              <p className="font-semibold text-white text-xs">Safety Instructions &amp; Guidance:</p>
              <ul className="list-disc list-inside space-y-1 text-[11px]">
                <li>Engineering and Security patrols have been dispatched on site.</li>
                <li>All primary guest elevators and exits remain fully monitored.</li>
                <li>No immediate evacuation required. Duty Managers are on standby 24/7.</li>
                <li>Contact Front Desk via portal chat or room telephone line 0 for queries.</li>
              </ul>
            </div>

            <button
              type="button"
              onClick={() => {
                acknowledge(emergencyAlert.id);
                setAlertDetailModalOpen(false);
              }}
              className="w-full p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 flex items-center justify-center gap-2 font-bold text-xs transition-all"
            >
              <Check className="h-4 w-4 text-emerald-400" />
              <span>Mark as Read &bull; Acknowledge Notice</span>
            </button>
          </div>
        </GuestSheet>
      )}

      {/* QUICK FRONT DESK MESSAGE SHEET */}
      {fdSheetOpen && (
        <GuestSheet
          title="Message Front Desk"
          onClose={() => setFdSheetOpen(false)}
          footer={
            <div className="flex items-center gap-2 w-full">
              <button
                type="button"
                onClick={() => setFdSheetOpen(false)}
                className="flex-1 py-2.5 px-3 rounded-xl border border-white/10 text-xs font-semibold text-mist-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!fdMessage.trim()}
                onClick={handleSendFdMessage}
                className="flex-2 py-2.5 px-3 rounded-xl bg-amber-400 text-ink-950 text-xs font-bold hover:bg-amber-300 shadow-md disabled:opacity-40 flex items-center justify-center gap-1.5"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Send Message</span>
              </button>
            </div>
          }
        >
          <form onSubmit={handleSendFdMessage} className="space-y-3.5 text-xs">
            <div className="space-y-1">
              <label htmlFor="qfd-subj" className="text-mist-300 font-semibold block">
                Subject
              </label>
              <select
                id="qfd-subj"
                value={fdSubject}
                onChange={(e) => setFdSubject(e.target.value)}
                className="guest-field w-full px-3 py-2 text-xs text-white"
              >
                <option value="Luggage assistance request" className="bg-ink-900 text-white">
                  Luggage assistance request
                </option>
                <option value="Extra room amenities inquiry" className="bg-ink-900 text-white">
                  Extra room amenities inquiry
                </option>
                <option value="Transportation / Taxi booking" className="bg-ink-900 text-white">
                  Transportation / Taxi booking
                </option>
                <option value="Late departure assistance" className="bg-ink-900 text-white">
                  Late departure assistance
                </option>
                <option value="General Front Desk inquiry" className="bg-ink-900 text-white">
                  General Front Desk inquiry
                </option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="qfd-msg" className="text-mist-300 font-semibold block">
                Message <span className="text-amber-400">*</span>
              </label>
              <textarea
                id="qfd-msg"
                required
                rows={3}
                value={fdMessage}
                onChange={(e) => setFdMessage(e.target.value)}
                placeholder="How can our Front Desk coordinator assist you?"
                className="guest-field w-full px-3 py-2 text-xs text-white"
              />
            </div>
          </form>
        </GuestSheet>
      )}

      {/* QUICK REMINDER SHEET */}
      {reminderSheetOpen && (
        <GuestSheet
          title="Schedule a Reminder"
          onClose={() => setReminderSheetOpen(false)}
          footer={
            <div className="flex items-center gap-2 w-full">
              <button
                type="button"
                onClick={() => setReminderSheetOpen(false)}
                className="flex-1 py-2.5 px-3 rounded-xl border border-white/10 text-xs font-semibold text-mist-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSendReminder}
                disabled={remTitle === 'Others' && !remCustomDesc.trim()}
                className="flex-2 py-2.5 px-3 rounded-xl bg-amber-400 text-ink-950 text-xs font-bold hover:bg-amber-300 shadow-md flex items-center justify-center gap-1.5 disabled:opacity-40"
              >
                <Clock className="h-3.5 w-3.5" />
                <span>Set Reminder</span>
              </button>
            </div>
          }
        >
          <form onSubmit={handleSendReminder} className="space-y-3.5 text-xs">
            <div className="space-y-1">
              <label htmlFor="qrem-type" className="text-mist-300 font-semibold block">
                Reminder Type
              </label>
              <select
                id="qrem-type"
                value={remTitle}
                onChange={(e) => setRemTitle(e.target.value)}
                className="guest-field w-full px-3 py-2 text-xs text-white"
              >
                <option value="Wake-up Call" className="bg-ink-900 text-white">
                  Wake-up Call
                </option>
                <option value="Airport Taxi Transfer" className="bg-ink-900 text-white">
                  Airport Taxi Transfer
                </option>
                <option value="Luggage Collection" className="bg-ink-900 text-white">
                  Luggage Collection
                </option>
                <option value="Checkout Reminder" className="bg-ink-900 text-white">
                  Checkout Reminder
                </option>
                <option value="Others" className="bg-ink-900 text-white">
                  Others
                </option>
              </select>
            </div>

            {/* Custom Reminder Description (Mandatory for Others) */}
            {remTitle === 'Others' && (
              <div className="space-y-1 animate-in fade-in duration-150">
                <label htmlFor="qrem-custom-desc" className="text-mist-300 font-semibold block">
                  Custom Reminder Description *
                </label>
                <input
                  id="qrem-custom-desc"
                  type="text"
                  required
                  value={remCustomDesc}
                  onChange={(e) => setRemCustomDesc(e.target.value)}
                  placeholder="e.g. Call for medication reminder, verify taxi arrived..."
                  className="guest-field w-full px-3 py-2 text-xs text-white"
                />
              </div>
            )}

            {/* Unified Date Picker + Customised Alarm-Style Time Picker */}
            <div className="space-y-2.5">
              <div className="space-y-1">
                <label htmlFor="qrem-date" className="text-mist-300 font-semibold block">
                  Date *
                </label>
                <input
                  id="qrem-date"
                  type="date"
                  required
                  value={remDate}
                  min={remMinDate}
                  max={remMaxDate}
                  onChange={(e) => {
                    setRemDate(e.target.value);
                    setRemValidationError(null);
                  }}
                  className="guest-field w-full px-3 py-2 text-xs text-white focus:border-cyan-400/50 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <span className="text-mist-300 font-semibold block">Time *</span>
                <GuestAlarmTimePicker
                  id="qrem-time-alarm"
                  value={remTime}
                  minTime={remMinTime}
                  maxTime={remMaxTime}
                  onChange={(newTime) => {
                    setRemTime(newTime);
                    setRemValidationError(null);
                  }}
                  showImmediately={false}
                />
              </div>

              {remValidationError && (
                <p className="text-[11px] text-rose-300" role="alert">
                  {remValidationError}
                </p>
              )}
              <p className="text-[10px] text-cyan-300/90">
                Sent to Front Desk for {remDate}, {remTime}. Staff will set the alarm manually.
              </p>
            </div>

            <div className="space-y-1">
              <label htmlFor="qrem-inst" className="text-mist-300 font-semibold block">
                Instructions
              </label>
              <input
                id="qrem-inst"
                type="text"
                value={remNotes}
                onChange={(e) => setRemNotes(e.target.value)}
                placeholder="e.g. Please ring room telephone twice"
                className="guest-field w-full px-3 py-2 text-xs text-white"
              />
            </div>
          </form>
        </GuestSheet>
      )}

      {/* FLOATING ACTION: PLAN AN EVENT */}
      {eventsEnabled && state.eventsConfig?.enabled !== false && (
        <button
          type="button"
          onClick={() => onNavigate('services', 'events_celebrations')}
          className="fixed bottom-20 md:bottom-8 right-4 sm:right-6 z-40 flex items-center gap-2.5 px-4 py-3 rounded-full bg-gradient-to-r from-amber-400 via-amber-300 to-amber-500 text-ink-950 text-xs sm:text-sm font-bold shadow-xl shadow-amber-500/25 hover:shadow-amber-500/40 hover:scale-105 active:scale-95 transition-all border border-amber-300/60 ring-2 ring-ink-950 group"
          aria-label="Plan an Event or Celebration"
          title="Plan an Event or Celebration with our VIP team"
        >
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-ink-950 opacity-40" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-ink-950" />
          </span>
          <PartyPopper className="h-4 w-4 sm:h-5 sm:w-5 text-ink-950 group-hover:rotate-12 transition-transform" />
          <span className="font-extrabold tracking-wide">Plan an Event 🎉</span>
        </button>
      )}
    </div>
  );
}
