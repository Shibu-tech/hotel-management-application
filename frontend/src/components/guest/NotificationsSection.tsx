'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Check, X } from 'lucide-react';
import {
  fetchGuestFrontDeskRequests,
  markGuestFrontDeskRequestRead,
  matchesRealtimeEvent,
  subscribeGuestFrontDeskStream,
  type FrontDeskRequestDto,
} from '@/lib/frontDeskRequestsApi';
import { isWithin48Hours, parseNotificationTimestamp } from '@/lib/notificationExpiry';
import { useDemo } from '@/lib/store';
import type { GuestTabProps } from './types';
import type { GuestNotification, HotelAlert, AlertCategory, AlertSeverity } from '@/types/demo';

type Entry = {
  id: string;
  title: string;
  message: string;
  date: string;
  time: string;
  read: boolean;
  stamp: number;
  notification?: GuestNotification;
  alert?: HotelAlert;
  requestId?: number;
};

function NotificationCard({ entry, onOpen, onRead }: { entry: Entry; onOpen: () => void; onRead: () => void }) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const [offset, setOffset] = useState(0);
  return (
    <div
      className="guest-card relative overflow-hidden"
      style={{ touchAction: 'pan-y' }}
      onTouchStart={(e) => { start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; swiped.current = false; }}
      onTouchMove={(e) => {
        if (!start.current) return;
        const dx = e.touches[0].clientX - start.current.x;
        const dy = e.touches[0].clientY - start.current.y;
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) setOffset(dx);
      }}
      onTouchEnd={() => {
        if (Math.abs(offset) > 65) { swiped.current = true; onRead(); }
        setOffset(0); start.current = null;
      }}
      onTouchCancel={() => { setOffset(0); start.current = null; }}
    >
      <div className="flex items-center transition-transform" style={{ transform: `translateX(${offset}px)`, transitionDuration: offset ? '0ms' : '180ms' }}>
        <button
          type="button"
          onClick={() => { if (!swiped.current) onOpen(); swiped.current = false; }}
          className="flex min-w-0 flex-1 items-start gap-3 p-3.5 text-left hover:bg-white/5 focus-visible:outline focus-visible:outline-amber-400"
        >
          <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${entry.read ? 'bg-white/15' : 'bg-amber-400'}`} />
          <span className="min-w-0 flex-1">
            <span className={`block text-sm font-semibold ${entry.read ? 'text-mist-200' : 'text-white'}`}>{entry.title}</span>
            <span className="mt-1 block text-xs leading-relaxed text-mist-300">{entry.message}</span>
            <span className="mt-1.5 block text-[11px] text-mist-400">{entry.date} {entry.time}</span>
          </span>
        </button>
        {!entry.read && (
          <button
            type="button"
            onClick={onRead}
            aria-label={`Mark ${entry.title} as read`}
            className="mr-3 hidden h-8 w-8 shrink-0 place-items-center rounded-full text-mist-400 hover:bg-white/10 hover:text-amber-300 md:grid"
          >
            <Check className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

export function NotificationsSection({ room, hotelSlug, onNavigate }: GuestTabProps) {
  const { state, markGuestNotificationRead } = useDemo();
  const [requests, setRequests] = useState<FrontDeskRequestDto[]>([]);
  const [readAlerts, setReadAlerts] = useState<string[]>([]);
  const [selectedAlert, setSelectedAlert] = useState<HotelAlert | null>(null);
  const storageKey = `guest-alerts-read:${hotelSlug || ''}:${room}`;

  useEffect(() => {
    try { setReadAlerts(JSON.parse(localStorage.getItem(storageKey) || '[]')); } catch { setReadAlerts([]); }
  }, [storageKey]);

  useEffect(() => {
    let active = true;
    const sync = () => {
      if (document.visibilityState !== 'visible') return;
      fetchGuestFrontDeskRequests().then((items) => { if (active) setRequests(items); }).catch(() => {});
    };
    fetchGuestFrontDeskRequests().then((items) => { if (active) setRequests(items); }).catch(() => {});
    const unsubscribe = subscribeGuestFrontDeskStream((event) => {
      if (matchesRealtimeEvent(event, ['REQUEST_', 'GUEST_', 'REMINDER_', 'LOST_FOUND_'])) sync();
    });
    window.addEventListener('guest-notifications-updated', sync);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('online', sync);
    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener('guest-notifications-updated', sync);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('online', sync);
    };
  }, [room]);

  const entries = useMemo(() => {
    const nowMs = Date.now();

    const personal: Entry[] = (state.guestNotifications ?? [])
      .filter((n) => n.room === room)
      .map((n) => ({
        ...n,
        notification: n,
        stamp: n.createdAtMs || parseNotificationTimestamp(n.date, n.time),
      }))
      // Enforce strict 2-day (48-hour) auto-expiration
      .filter((e) => e.stamp <= 0 || isWithin48Hours(e.stamp, nowMs));

    const desk: Entry[] = requests.flatMap((r) => {
      const replies = (r.replies ?? []).filter((reply) => reply.sender === 'front_desk');
      const reply = replies[replies.length - 1];
      const hasStageUpdate = Boolean(
        r.status && !['Submitted', 'Open'].includes(r.status),
      );
      if (!reply && !r.guestUnread && !r.resolutionNotes && !hasStageUpdate) return [];
      const rawUpdated = r.updatedAt || r.createdAt;
      const dateObj = new Date(rawUpdated);
      const stamp = Number.isNaN(dateObj.getTime()) ? parseNotificationTimestamp(rawUpdated) : dateObj.getTime();
      // Enforce strict 2-day (48-hour) auto-expiration
      if (stamp > 0 && !isWithin48Hours(stamp, nowMs)) return [];

      const stageMsg =
        reply?.text ||
        r.resolutionNotes ||
        (r.status === 'Forwarded' && r.routedTo
          ? `Your request has been routed to ${r.routedTo}.`
          : `Status updated: ${r.status}`);

      return [{
        id: `desk-${r.id}`,
        requestId: r.id,
        title: `Front Desk · ${r.category}${r.status && r.status !== 'Submitted' ? ` (${r.status})` : ''}`,
        message: stageMsg,
        date: Number.isNaN(dateObj.getTime()) ? '' : dateObj.toLocaleDateString(),
        time: Number.isNaN(dateObj.getTime()) ? '' : dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        read: !r.guestUnread,
        stamp: stamp || 0,
      }];
    });

    const safety: HotelAlert[] = (state.safetyAlerts ?? [])
      .filter((s) => s.status === 'broadcast_active' && s.broadcastScope === 'hotel_wide')
      .map((s) => ({
        id: `sft-${s.id}`,
        ref: s.ref,
        title: s.title,
        description: s.description,
        category: 'Safety Alerts' as AlertCategory,
        severity: (s.priority === 'critical' ? 'Critical' : s.priority === 'urgent' ? 'High' : 'Medium') as AlertSeverity,
        timestamp: s.broadcastAt || s.reportedAt,
        location: s.location,
        affectedFloors: s.affectedFloors,
        active: true,
        guidance: 'Please follow directions from hotel staff.',
      }));

    const alerts: Entry[] = [...safety, ...(state.hotelAlerts ?? [])]
      .filter((a, i, all) =>
        a.active &&
        (!a.affectedFloors?.length || a.affectedFloors.includes('all') || a.affectedFloors.includes(room[0])) &&
        all.findIndex((x) => x.id === a.id) === i,
      )
      .map((a) => ({
        id: `alert-${a.id}`,
        title: a.title,
        message: a.description,
        date: a.timestamp,
        time: '',
        read: readAlerts.includes(a.id),
        stamp: parseNotificationTimestamp(a.timestamp),
        alert: a,
      }))
      .filter((e) => e.stamp <= 0 || isWithin48Hours(e.stamp, nowMs));

    return [...personal, ...desk, ...alerts].sort((a, b) => b.stamp - a.stamp);
  }, [state.guestNotifications, state.hotelAlerts, state.safetyAlerts, room, requests, readAlerts]);

  function markRead(entry: Entry) {
    if (entry.read) return;
    if (entry.alert) {
      setReadAlerts((prev) => {
        const next = [...new Set([...prev, entry.alert!.id])];
        try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch {}
        return next;
      });
    } else if (entry.requestId !== undefined) {
      setRequests((prev) => prev.map((r) => (r.id === entry.requestId ? { ...r, guestUnread: false } : r)));
      void markGuestFrontDeskRequestRead(entry.requestId)
        .then(() => window.dispatchEvent(new CustomEvent('guest-notifications-updated')))
        .catch(() => {});
    } else if (entry.notification) {
      markGuestNotificationRead(entry.notification.id);
    }
  }

  function open(entry: Entry) {
    markRead(entry);
    if (entry.alert) { setSelectedAlert(entry.alert); return; }
    if (entry.requestId !== undefined) { onNavigate('services', 'front_desk'); return; }
    const n = entry.notification;
    if (!n) return;
    const description = `${n.title} ${n.message}`.toLowerCase();
    if (n.category === 'Service Request Updates' && (!n.targetSubtab || n.targetSubtab === 'book')) {
      if (/dining|food|meal|kitchen/.test(description)) { onNavigate('services', 'dining'); return; }
      if (/housekeeping|linen|towel|cleaning/.test(description)) { onNavigate('activity'); return; }
    }
    if (n.targetTab) { onNavigate(n.targetTab, n.targetSubtab); return; }
    if (n.category === 'Service Request Updates') onNavigate('activity');
    else if (n.category === 'Reminder Updates') onNavigate('services', 'reminders');
    else if (n.category === 'Front Desk Messages') onNavigate('services', 'front_desk');
    else if (n.category === 'Payment/Billing Updates') onNavigate('profile', 'folio');
    else if (n.category === 'Complaint Updates') onNavigate('complaints');
    else onNavigate('home');
  }

  return (
    <section className="mx-auto w-full max-w-2xl space-y-3 pb-8" aria-label="Notifications">
      <h1 className="text-lg font-bold text-white">Notifications</h1>
      {entries.length ? (
        <div className="space-y-2">
          {entries.map((entry) => (
            <NotificationCard key={entry.id} entry={entry} onOpen={() => open(entry)} onRead={() => markRead(entry)} />
          ))}
        </div>
      ) : (
        <p className="flex items-center gap-2 py-4 text-sm text-mist-400">
          <Bell className="h-4 w-4" /> No notifications yet.
        </p>
      )}
      {selectedAlert && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/65 p-4 backdrop-blur-sm" onClick={() => setSelectedAlert(null)}>
          <div role="dialog" aria-modal="true" aria-label={selectedAlert.title} className="w-full max-w-sm space-y-3 rounded-2xl border border-white/10 bg-ink-900 p-5 text-white" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="float-right text-mist-300" aria-label="Close notice" onClick={() => setSelectedAlert(null)}>
              <X className="h-4 w-4" />
            </button>
            <h2 className="font-bold">{selectedAlert.title}</h2>
            <p className="text-sm">{selectedAlert.description}</p>
            {selectedAlert.guidance && <p className="text-xs text-mist-300">{selectedAlert.guidance}</p>}
            {selectedAlert.location && <p className="text-xs text-mist-300">{selectedAlert.location}</p>}
          </div>
        </div>
      )}
    </section>
  );
}
