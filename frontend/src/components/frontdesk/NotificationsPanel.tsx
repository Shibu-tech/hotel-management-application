'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Check,
  CheckCheck,
  Clock,
  MessageSquare,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Panel';
import {
  actOnFrontDeskRequest,
  fetchHotelFrontDeskRequests,
  fetchHotelNotifications,
  markAllHotelNotificationsRead,
  markHotelNotificationRead,
  subscribeHotelFrontDeskStream,
  type HotelNotificationDto,
} from '@/lib/frontDeskRequestsApi';
import { isWithin48Hours } from '@/lib/notificationExpiry';
import { shouldRunRealtimeWhileHidden } from '@/lib/desktopNotifications';
import { SwipeableNotificationItem } from '@/components/shared/SwipeableNotificationItem';
import { useDemo } from '@/lib/store';

function formatNotifTime(raw?: string | null): string {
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

function sortNotifications(items: HotelNotificationDto[]): HotelNotificationDto[] {
  const now = Date.now();
  return [...items]
    .filter((n) => {
      const ts = new Date(n.createdAt).getTime();
      return Number.isNaN(ts) || isWithin48Hours(ts, now);
    })
    .sort((a, b) => {
      const vipRank = Number(b.category.toUpperCase().includes('VIP')) - Number(a.category.toUpperCase().includes('VIP'));
      if (vipRank !== 0) return vipRank;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
}

export function NotificationsPanel({
  onNavigate,
  compact = false,
}: {
  onNavigate?: (tab: string) => void;
  compact?: boolean;
}) {
  const { notify, currentHotelSlug } = useDemo();
  const slug = currentHotelSlug || 'grand-adp';
  const [notifications, setNotifications] = useState<HotelNotificationDto[]>([]);
  const [loading, setLoading] = useState(true);

  const syncNotifications = useCallback(
    async (showLoader = false) => {
      if (showLoader) setLoading(true);
      try {
        const list = await fetchHotelNotifications(slug);
        setNotifications(sortNotifications(list));
      } catch {
        // Fallback: derive unread items from front-desk requests if notifications endpoint is unavailable
        try {
          const reqs = await fetchHotelFrontDeskRequests(slug);
          const derived: HotelNotificationDto[] = reqs
            .filter((r) => Boolean(r.fdUnread))
            .map((r) => {
              const guestReplies = (r.replies ?? []).filter((rep) => rep.sender === 'guest');
              const lastGuestRep = guestReplies.length > 0 ? guestReplies[guestReplies.length - 1] : null;
              return {
                id: -r.id,
                hotelId: r.hotelId,
                requestId: r.id,
                category: lastGuestRep ? 'GUEST_MESSAGE' : 'GUEST_REQUEST',
                title: lastGuestRep
                  ? `Message from ${r.guestName} · ${r.category}`
                  : `New request · ${r.category}`,
                message: lastGuestRep ? lastGuestRep.text : r.description,
                roomNumber: r.roomNumber,
                guestName: r.guestName,
                actionTab: 'requests',
                createdAt: r.updatedAt || r.createdAt,
              };
            });
          setNotifications(sortNotifications(derived));
        } catch {
          // Ignore transient fetch errors
        }
      } finally {
        if (showLoader) setLoading(false);
      }
    },
    [slug],
  );

  useEffect(() => {
    void syncNotifications(true);
    const onSync = (ev?: Event | { type?: string }) => {
      if (document.visibilityState !== 'visible' && !shouldRunRealtimeWhileHidden()) return;
      const type = ev && 'type' in ev && typeof ev.type === 'string' && ev.type === ev.type.toUpperCase()
        ? ev.type
        : '';
      if (type && !type.startsWith('NOTIFICATIONS_')) {
        return;
      }
      void syncNotifications(false);
    };
    window.addEventListener('fd-notifications-updated', onSync);
    document.addEventListener('visibilitychange', onSync);
    window.addEventListener('online', onSync);
    const unsubscribeStream = subscribeHotelFrontDeskStream(slug, onSync);
    return () => {
      window.removeEventListener('fd-notifications-updated', onSync);
      document.removeEventListener('visibilitychange', onSync);
      window.removeEventListener('online', onSync);
      unsubscribeStream();
    };
  }, [syncNotifications, slug]);

  async function handleDismissOne(item: HotelNotificationDto, navigateAfter = false) {
    setNotifications((prev) => prev.filter((n) => n.id !== item.id));
    try {
      if (item.id > 0) {
        await markHotelNotificationRead(slug, item.id);
      } else if (item.requestId) {
        await actOnFrontDeskRequest(slug, item.requestId, { action: 'MARK_READ' });
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fd-notifications-updated'));
      }
    } catch {
      void syncNotifications(false);
    }
    if (navigateAfter && onNavigate) {
      onNavigate(item.actionTab || 'requests');
    }
  }

  async function handleMarkAllRead() {
    const current = notifications;
    setNotifications([]);
    try {
      await markAllHotelNotificationsRead(slug);
    } catch {
      for (const item of current) {
        if (item.requestId) {
          await actOnFrontDeskRequest(slug, item.requestId, { action: 'MARK_READ' }).catch(() => {});
        }
      }
    } finally {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fd-notifications-updated'));
      }
      notify?.('All notifications cleared');
    }
  }

  if (compact) {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">Notifications</h2>
          {notifications.length > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              className="text-[11px] font-semibold text-mist-400 hover:text-white"
            >
              Clear
            </button>
          )}
        </div>
        {loading ? (
          <p className="py-3 text-xs text-mist-400">Loading notifications...</p>
        ) : notifications.length === 0 ? (
          <p className="flex items-center gap-2 py-3 text-xs text-mist-400">
            <Bell className="h-3.5 w-3.5" /> No notifications yet.
          </p>
        ) : (
          <div className="space-y-2">
            {notifications.map((item) => (
              <SwipeableNotificationItem
                key={item.id}
                onDismiss={() => void handleDismissOne(item, false)}
              >
                <button
                  type="button"
                  onClick={() => void handleDismissOne(item, true)}
                  className="flex w-full items-start gap-2.5 rounded-xl border border-amber-400/25 bg-white/[0.06] p-2.5 text-left text-white"
                >
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-400" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold truncate">{item.title}</span>
                    <span className="mt-0.5 block text-[11px] text-mist-300 leading-snug line-clamp-2">{item.message}</span>
                    <span className="mt-1 block text-[10px] text-mist-400">{formatNotifTime(item.createdAt)}</span>
                  </span>
                </button>
              </SwipeableNotificationItem>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Panel
        title="Notifications"
        icon={Bell}
        action={
          notifications.length > 0 ? (
            <Button
              size="sm"
              variant="subtle"
              iconLeft={CheckCheck}
              onClick={() => void handleMarkAllRead()}
              className="text-xs"
            >
              Mark All Read
            </Button>
          ) : undefined
        }
      >
        {loading ? (
          <div className="p-6 text-center text-xs text-mist-400">
            Loading notifications...
          </div>
        ) : notifications.length === 0 ? (
          <div className="p-8 text-center text-xs text-mist-400">
            No new notifications.
          </div>
        ) : (
          <div className="space-y-2">
            {notifications.map((item) => {
              const isMsg = item.category === 'GUEST_MESSAGE';
              const isVipNotification = item.category.toUpperCase().includes('VIP');
              const Icon = isMsg ? MessageSquare : Bell;

              return (
                <SwipeableNotificationItem
                  key={item.id}
                  onDismiss={() => void handleDismissOne(item, false)}
                >
                  <div
                    className="p-2.5 sm:p-3 rounded-xl border border-white/15 bg-white/[0.04] transition-all text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <div
                        className={`h-7 w-7 rounded-lg shrink-0 flex items-center justify-center border mt-0.5 ${
                          isVipNotification
                            ? 'bg-amber-400/20 border-amber-300/50 text-amber-200'
                            : isMsg
                            ? 'bg-cyan-500/15 border-cyan-400/30 text-cyan-300'
                            : 'bg-amber-400/15 border-amber-400/30 text-amber-300'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {item.roomNumber && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-400/25">
                              Room {item.roomNumber}
                            </span>
                          )}
                          {isVipNotification && <span className="px-1.5 py-0.5 rounded text-[9px] font-black tracking-wide bg-amber-400/15 text-amber-200 border border-amber-300/30">VIP</span>}
                          <span className="font-bold text-white text-xs truncate">
                            {item.title}
                          </span>
                        </div>

                        <p className="text-mist-200 text-[11px] leading-snug line-clamp-2">
                          {item.message}
                        </p>

                        <div className="flex items-center gap-2 text-[10px] text-mist-400 pt-0.5">
                          <span className="flex items-center gap-1">
                            <Clock className="h-2.5 w-2.5" />
                            <span>{formatNotifTime(item.createdAt)}</span>
                          </span>
                          {item.guestName && (
                            <span>
                              · <strong className="text-mist-200">{item.guestName}</strong>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      <Button
                        size="sm"
                        variant="subtle"
                        onClick={() => void handleDismissOne(item, true)}
                        className="text-xs py-1 h-7"
                      >
                        View
                      </Button>
                      <button
                        type="button"
                        onClick={() => void handleDismissOne(item, false)}
                        title="Mark read & dismiss"
                        aria-label="Mark notification read"
                        className="h-7 w-7 rounded-lg border border-emerald-400/30 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 hover:text-white grid place-items-center transition cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </SwipeableNotificationItem>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}
