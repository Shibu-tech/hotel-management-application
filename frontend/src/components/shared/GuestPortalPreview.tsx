'use client';

import { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  BedDouble,
  ChevronLeft,
  Hotel,
  House,
  Sparkles,
  ListChecks,
  Bell,
  RefreshCw,
  User,
  type LucideIcon,
} from 'lucide-react';
import { HomeDashboard } from '@/components/guest/HomeDashboard';
import { AllServicesSection } from '@/components/guest/AllServicesSection';
import { isActiveRoomService, useRoomServiceRequests } from './RoomServiceRequests';
import { ActivitySection } from '@/components/guest/ActivitySection';
import { NotificationsHubSection } from '@/components/guest/NotificationsHubSection';
import { NotificationsSection } from '@/components/guest/NotificationsSection';
import { ProfileSection } from '@/components/guest/ProfileSection';
import { BotanicalBackground } from '@/components/guest/BotanicalBackground';
import { LuxuryBotanicalBackground } from '@/components/guest/LuxuryBotanicalBackground';
import { GuestSupportAssistant } from '@/components/guest/help/GuestSupportAssistant';
import { LanguageSelector } from '@/components/shared/LanguageSelector';
import { HotelLogo, isCustomImageLogo } from '@/components/shared/HotelLogo';
import { GuestDndQuickAction } from '@/components/guest/GuestDndQuickAction';
import { useEmergencyBroadcast } from '@/lib/emergencyBroadcast';
import { GuestConfirm } from '@/components/guest/guestUi';
import { getApiBaseUrl } from '@/lib/authApi';
import { attachRealtimeListeners } from '@/lib/realtimeSync';
import type { GuestTabId, GuestMainSection } from '@/components/guest/types';
import { guests } from '@/lib/mockData';
import { BASE_ROOM_INVENTORY_27 } from '@/lib/inventoryRooms';
import { useDemo } from '@/lib/store';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  fetchGuestSession,
  logoutGuestPortalSession,
  type GuestSessionInfo,
} from '@/lib/guestAuthApi';
import { fetchGuestFrontDeskRequests, markGuestFrontDeskRequestRead, type FrontDeskRequestDto } from '@/lib/frontDeskRequestsApi';
import { MobileHeadsUpBanner, type HeadsUpNotification } from '@/components/shared/MobileHeadsUpBanner';
import { isStoreNotificationFresh, isWithin48Hours } from '@/lib/notificationExpiry';
import {
  GUEST_SUBTAB_SERVICE_MAP,
  useServiceVisibility,
} from '@/lib/useServiceVisibility';

/** The 5 navigation sections */
const NAV: { id: GuestMainSection; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'services', label: 'Services', icon: Sparkles },
  { id: 'activity', label: 'My Activity', icon: ListChecks },
  { id: 'profile', label: 'Profile', icon: User },
];

const NAV_MAP: Record<string, GuestMainSection> = {
  home: 'home',
  services: 'services',
  activity: 'activity',
  notifications: 'notifications',
  profile: 'profile',
  // Backward compatibility mappings
  alerts: 'notifications',
  complaints: 'services',
  lost_found: 'services',
  dining: 'services',
  room_service: 'services',
  events_celebrations: 'services',
  housekeeping: 'services',
  maintenance: 'services',
  spa: 'services',
  front_desk: 'services',
  compensation: 'services',
  reminders: 'services',
  requests: 'activity',
  folio: 'profile',
};

export function GuestPortalPreview({
  room: propRoom,
  token,
  hotelSlug,
}: {
  room: string;
  token: string;
  hotelSlug?: string;
}) {
  const router = useRouter();
  const { state, setGuestThemeOption, currentHotelSlug, setCurrentHotelSlug, currentHotelName, currentHotelLogo, syncGuestReminders, syncLostFound, markGuestNotificationRead } = useDemo();
  const guestThemeOption = state.guestThemeOption || 'classic';
  const { t } = useI18n();
  const isAuthenticatedGuestRoute = Boolean(hotelSlug);
  const resolvedServiceSlug =
    hotelSlug || currentHotelSlug || 'grand-adp';
  const { isServiceEnabled, loaded: servicesLoaded } = useServiceVisibility({
    scope: isAuthenticatedGuestRoute ? 'guest' : 'public',
    hotelSlug: resolvedServiceSlug,
  });
  const [sessionState, setSessionState] = useState<'loading' | 'active' | 'revoked' | 'none'>(
    isAuthenticatedGuestRoute ? 'loading' : 'none',
  );
  const [activeSession, setActiveSession] = useState<GuestSessionInfo | null>(null);
  const sessionVerifiedRef = useRef(false);
  const lastHotelIdRef = useRef<number | null>(null);
  const redirectingRef = useRef(false);

  const resolveGuestLoginUrl = useCallback(async (): Promise<string> => {
    const roomQuery = propRoom ? `?room=${encodeURIComponent(propRoom)}` : '';
    let resolvedId: number | null = lastHotelIdRef.current;

    if (!resolvedId && typeof window !== 'undefined') {
      try {
        const cached = window.localStorage.getItem(`guest_qr_hotel_id:${resolvedServiceSlug}`);
        const parsed = cached ? Number(cached) : NaN;
        if (Number.isInteger(parsed) && parsed > 0) {
          resolvedId = parsed;
        }
      } catch {
        // ignore storage errors
      }
    }

    if (!resolvedId) {
      try {
        const res = await fetch(`${getApiBaseUrl()}/hotels/public-list`, {
          headers: { Accept: 'application/json' },
        });
        if (res.ok) {
          const list = (await res.json()) as Array<{ id: number; slug: string }>;
          const match = Array.isArray(list)
            ? list.find((h) => h.slug?.toLowerCase() === resolvedServiceSlug.toLowerCase())
            : undefined;
          if (match && match.id > 0) {
            resolvedId = match.id;
            lastHotelIdRef.current = match.id;
          }
        }
      } catch {
        // fallback below
      }
    }

    if (resolvedId && resolvedId > 0) {
      return `/${resolvedId}${roomQuery}`;
    }
    return '/';
  }, [propRoom, resolvedServiceSlug]);

  const verifyGuestSession = useCallback(async () => {
    if (!isAuthenticatedGuestRoute) return;
    const res = await fetchGuestSession();
    if (res.status === 'active') {
      if (hotelSlug && res.session.hotelSlug !== hotelSlug) {
        sessionVerifiedRef.current = false;
        setActiveSession(null);
        setSessionState('revoked');
        return;
      }
      lastHotelIdRef.current = res.session.hotelId;
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(
            `guest_qr_hotel_id:${res.session.hotelSlug}`,
            String(res.session.hotelId),
          );
        } catch {
          // ignore storage errors
        }
      }
      sessionVerifiedRef.current = true;
      setActiveSession(res.session);
      setSessionState('active');
      return;
    }
    if (res.status === 'revoked') {
      sessionVerifiedRef.current = false;
      setActiveSession(null);
      setSessionState('revoked');
      return;
    }
    if (!sessionVerifiedRef.current) {
      setSessionState('revoked');
    }
  }, [isAuthenticatedGuestRoute, hotelSlug]);

  useEffect(() => {
    if (!isAuthenticatedGuestRoute) return;
    void verifyGuestSession();
    const detach = attachRealtimeListeners({
      scope: 'guest',
      eventPrefixes: ['STAY_', 'ROOM_', 'HOTEL_'],
      onSync: () => {
        void verifyGuestSession();
      },
    });
    return () => {
      detach();
    };
  }, [isAuthenticatedGuestRoute, verifyGuestSession]);

  useEffect(() => {
    if (activeSession?.hotelSlug) {
      setCurrentHotelSlug(activeSession.hotelSlug, activeSession.hotelName, activeSession.hotelLogo);
    }
  }, [activeSession?.hotelSlug, activeSession?.hotelName, activeSession?.hotelLogo, setCurrentHotelSlug]);

  useEffect(() => {
    if (!isAuthenticatedGuestRoute || sessionState !== 'active') return;
    if (isServiceEnabled('REMINDER')) void syncGuestReminders('guest');
    if (isServiceEnabled('LOST_AND_FOUND')) void syncLostFound('guest');
    const detach = attachRealtimeListeners({
      scope: 'guest',
      eventPrefixes: ['REMINDER_', 'LOST_FOUND_'],
      onSync: (event) => {
        if ((!event || event.type?.startsWith('REMINDER_')) && isServiceEnabled('REMINDER')) {
          void syncGuestReminders('guest');
        }
        if ((!event || event.type?.startsWith('LOST_FOUND_')) && isServiceEnabled('LOST_AND_FOUND')) {
          void syncLostFound('guest');
        }
      },
    });
    return () => {
      detach();
    };
  }, [isAuthenticatedGuestRoute, sessionState, isServiceEnabled, syncGuestReminders, syncLostFound]);

  const room = activeSession?.roomNumber || propRoom || (isAuthenticatedGuestRoute ? '' : '402');

  const getNavLabel = (id: GuestMainSection) => {
    switch (id) {
      case 'home':
        return t('nav.home');
      case 'services':
        return t('guest.services');
      case 'activity':
        return t('guest.activity');
      case 'notifications':
        return t('nav.notifications');
      case 'profile':
        return t('guest.profile');
      default:
        return id;
    }
  };
  const [tab, setTab] = useState<GuestTabId>('home');
  const [subtab, setSubtab] = useState<string | undefined>(undefined);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [notificationSheetOpen, setNotificationSheetOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshingPull, setIsRefreshingPull] = useState(false);
  const pullStartRef = useRef<{ x: number; y: number } | null>(null);
  const PULL_THRESHOLD = 68;

  const isScrollAtTop = () => {
    const el = scrollRef.current;
    const containerTop = el ? el.scrollTop : 0;
    const windowTop = typeof window !== 'undefined' ? window.scrollY : 0;
    return containerTop <= 0 && windowTop <= 0;
  };

  const handlePullTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isRefreshingPull || e.touches.length !== 1) return;
    if (!isScrollAtTop()) {
      pullStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target?.closest('[role="dialog"], [aria-modal="true"], input, textarea, select')) {
      pullStartRef.current = null;
      return;
    }
    pullStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handlePullTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!pullStartRef.current || isRefreshingPull || e.touches.length !== 1) return;
    if (!isScrollAtTop()) {
      pullStartRef.current = null;
      if (pullDistance !== 0) setPullDistance(0);
      return;
    }
    const dx = e.touches[0].clientX - pullStartRef.current.x;
    const dy = e.touches[0].clientY - pullStartRef.current.y;
    if (dy > 8 && Math.abs(dy) > Math.abs(dx) * 1.2) {
      const damped = Math.min(96, Math.round((dy - 8) * 0.55));
      setPullDistance(damped);
    } else if (dy <= 0 && pullDistance !== 0) {
      setPullDistance(0);
    }
  };

  const handlePullTouchEnd = () => {
    if (!pullStartRef.current) return;
    const shouldRefresh = pullDistance >= PULL_THRESHOLD;
    pullStartRef.current = null;
    if (shouldRefresh) {
      setIsRefreshingPull(true);
      setPullDistance(52);
      window.setTimeout(() => {
        window.location.reload();
      }, 150);
    } else {
      setPullDistance(0);
    }
  };

  const stay = (state.frontDesk?.stays ?? []).find((st) => st.room === room && st.status === 'in_house');
  const guest = activeSession
    ? {
        room: activeSession.roomNumber,
        name: activeSession.guestName,
        checkout: activeSession.checkOutDate || 'Today',
      }
    : !isAuthenticatedGuestRoute
      ? guests.find((g) => g.room === room) ??
        (stay ? { room: stay.room, name: stay.guest, checkout: stay.departure } : undefined)
      : undefined;
  const localRevoked = Boolean(room) && (state.revokedRooms ?? []).includes(room);
  const roomMismatch = Boolean(
    isAuthenticatedGuestRoute &&
      propRoom &&
      activeSession &&
      activeSession.roomNumber !== propRoom,
  );
  const revoked = sessionState === 'revoked' || localRevoked;
  const valid = isAuthenticatedGuestRoute
    ? sessionState === 'active' && !roomMismatch && Boolean(activeSession) && !localRevoked
    : Boolean(guest) && token === 'demo-token' && !localRevoked;

  // Direct redirect to Guest Portal Login Page whenever session is invalid, checked out, or expired
  useEffect(() => {
    if (isAuthenticatedGuestRoute && sessionState === 'loading') return;
    if (roomMismatch && activeSession?.redirectUrl) {
      if (!redirectingRef.current) {
        redirectingRef.current = true;
        router.replace(activeSession.redirectUrl);
      }
      return;
    }
    if (!valid || !guest) {
      if (redirectingRef.current) return;
      redirectingRef.current = true;
      const redirectToGuestLogin = async () => {
        if (isAuthenticatedGuestRoute) {
          await logoutGuestPortalSession();
        }
        const target = isAuthenticatedGuestRoute ? await resolveGuestLoginUrl() : '/';
        router.replace(target);
      };
      void redirectToGuestLogin();
    } else {
      redirectingRef.current = false;
    }
  }, [
    isAuthenticatedGuestRoute,
    sessionState,
    roomMismatch,
    activeSession,
    valid,
    guest,
    resolveGuestLoginUrl,
    router,
  ]);
  const isLight = state.theme === 'light';

  const [dndToast, setDndToast] = useState<string | null>(null);
  useEffect(() => {
    if (!dndToast) return;
    const id = window.setTimeout(() => setDndToast(null), 2500);
    return () => window.clearTimeout(id);
  }, [dndToast]);

  const roomService = useRoomServiceRequests(
    undefined,
    isAuthenticatedGuestRoute && valid && (isServiceEnabled('ROOM_SERVICE') || isServiceEnabled('SPA')),
    activeSession?.bookingRef ?? undefined,
  );

  // Active activity count for badge
  const activeActivityCount = useMemo(() => {
    const allItems = Object.values(state.items ?? {}).flat();
    const activeTasks = allItems.filter(
      (i) => i.guest && i.room === room && !['Completed', 'Delivered', 'Cancelled', 'Closed'].includes(i.status),
    ).length;
    const pendingReminders = (state.guestReminders ?? []).filter(
      (r) => r.room === room && r.status !== 'completed',
    ).length;
    return activeTasks + pendingReminders + (roomService.requests?.filter(isActiveRoomService).length ?? 0);
  }, [state.items, state.guestReminders, room, roomService.requests]);

  const [dbUnreadNotifCount, setDbUnreadNotifCount] = useState(0);
  const [headsUpNotif, setHeadsUpNotif] = useState<HeadsUpNotification | null>(null);
  const seenGuestPopupIdsRef = useRef<Set<string>>(new Set());
  const guestPopupInitRef = useRef(false);
  const seenGuestReqPopupIdsRef = useRef<Set<string>>(new Set());
  const guestReqPopupInitRef = useRef(false);

  useEffect(() => {
    if (!isAuthenticatedGuestRoute || !valid || !isServiceEnabled('FRONT_DESK_REQUEST')) {
      setDbUnreadNotifCount(0);
      return;
    }
    let active = true;
    const sync = () => {
      fetchGuestFrontDeskRequests()
        .then((reqs) => {
          if (!active) return;
          const nowMs = Date.now();
          const unreadFresh = reqs.filter((r) => {
            if (!r.guestUnread) return false;
            const ts = new Date(r.updatedAt || r.createdAt).getTime();
            return Number.isNaN(ts) || isWithin48Hours(ts, nowMs);
          });
          setDbUnreadNotifCount(unreadFresh.length);

          if (!guestReqPopupInitRef.current) {
            unreadFresh.forEach((r) => seenGuestReqPopupIdsRef.current.add(`${r.id}-${r.updatedAt || r.createdAt}`));
            guestReqPopupInitRef.current = true;
          } else {
            const newest: FrontDeskRequestDto | undefined = [...unreadFresh]
              .sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime())
              .find((r) => !seenGuestReqPopupIdsRef.current.has(`${r.id}-${r.updatedAt || r.createdAt}`));
            if (newest) {
              unreadFresh.forEach((r) => seenGuestReqPopupIdsRef.current.add(`${r.id}-${r.updatedAt || r.createdAt}`));
              const guestReplies = (newest.replies ?? []).filter((rep) => rep.sender !== 'guest');
              const lastReply = guestReplies.length > 0 ? guestReplies[guestReplies.length - 1] : null;
              const clearReq = () => {
                void markGuestFrontDeskRequestRead(newest.id)
                  .then(() => {
                    window.dispatchEvent(new CustomEvent('guest-notifications-updated'));
                  })
                  .catch(() => {});
              };
              setHeadsUpNotif({
                id: `guest-req-${newest.id}-${newest.updatedAt || newest.createdAt}`,
                title: lastReply ? `Front Desk · ${newest.category}` : `Update · ${newest.category}`,
                message: lastReply ? lastReply.text : `Status: ${newest.status}`,
                kind: lastReply ? 'message' : 'request',
                onTap: () => {
                  setHeadsUpNotif(null);
                  clearReq();
                  handleNavigate('activity');
                },
                onDismiss: () => {
                  setHeadsUpNotif(null);
                  clearReq();
                },
                onMinimize: () => setHeadsUpNotif(null),
              });
            }
          }
        })
        .catch(() => {});
    };
    sync();
    window.addEventListener('guest-notifications-updated', sync);
    const detach = attachRealtimeListeners({
      scope: 'guest',
      eventPrefixes: ['REQUEST_', 'GUEST_', 'REMINDER_', 'LOST_FOUND_'],
      onSync: sync,
    });
    return () => {
      active = false;
      window.removeEventListener('guest-notifications-updated', sync);
      detach();
    };
  }, [isAuthenticatedGuestRoute, valid, room, isServiceEnabled]);

  // Unread personal notifications count for badge (strictly within 48 hours)
  const unreadGuestStoreNotifs = useMemo(() => {
    const nowMs = Date.now();
    return (state.guestNotifications ?? []).filter(
      (n) => n.room === room && !n.read && isStoreNotificationFresh(n, nowMs),
    );
  }, [state.guestNotifications, room]);

  const unreadNotifCount = unreadGuestStoreNotifs.length + dbUnreadNotifCount;

  useEffect(() => {
    if (!guestPopupInitRef.current) {
      unreadGuestStoreNotifs.forEach((n) => seenGuestPopupIdsRef.current.add(n.id));
      guestPopupInitRef.current = true;
      return;
    }
    const newest = unreadGuestStoreNotifs.find((n) => !seenGuestPopupIdsRef.current.has(n.id));
    if (newest) {
      unreadGuestStoreNotifs.forEach((n) => seenGuestPopupIdsRef.current.add(n.id));
      setHeadsUpNotif({
        id: `guest-notif-${newest.id}`,
        title: newest.title,
        message: newest.message,
        kind: /message|reply|front desk/i.test(newest.title) ? 'message' : 'request',
        onTap: () => {
          setHeadsUpNotif(null);
          markGuestNotificationRead(newest.id);
          handleNavigate('activity');
        },
        onDismiss: () => {
          setHeadsUpNotif(null);
          markGuestNotificationRead(newest.id);
        },
        onMinimize: () => setHeadsUpNotif(null),
      });
    }
  }, [unreadGuestStoreNotifs, markGuestNotificationRead]); // eslint-disable-line react-hooks/exhaustive-deps

  const { alert: emergencyAlert, isBroadcastActive } = useEmergencyBroadcast();

  // Critical alerts count for badge - only active when Front Desk broadcast is live
  const criticalAlertsCount = isBroadcastActive && emergencyAlert ? 1 : 0;

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [tab, subtab]);

  useEffect(() => {
    const tabSvc = GUEST_SUBTAB_SERVICE_MAP[tab];
    if (tabSvc && !isServiceEnabled(tabSvc)) {
      setTab('home');
      setSubtab(undefined);
      return;
    }
    if (subtab) {
      const subSvc = GUEST_SUBTAB_SERVICE_MAP[subtab];
      if (subSvc && !isServiceEnabled(subSvc)) {
        setSubtab(undefined);
      }
    }
  }, [tab, subtab, isServiceEnabled]);

    // Browser History API integration for hardware / browser back button
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Seed initial root state if not already set
    if (!window.history.state || !window.history.state.portal) {
      window.history.replaceState({ portal: true, tab: 'home', subtab: undefined }, '');
    }

    const onPopState = (event: PopStateEvent) => {
      const state = event.state;
      if (state && state.portal && state.tab) {
        setTab(state.tab as GuestTabId);
        setSubtab(state.subtab);
      } else {
        // Fallback safely to home tab - never exit or log the user out
        setTab('home');
        setSubtab(undefined);
        window.history.pushState({ portal: true, tab: 'home', subtab: undefined }, '');
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function handleNavigate(targetTab: GuestTabId, targetSubtab?: string) {
    if (tab === targetTab && subtab === targetSubtab) return;
    setTab(targetTab);
    setSubtab(targetSubtab);

    // Auto-clear matching guest notifications when opening the relevant section
    const roomNotifs = (state.guestNotifications ?? []).filter((n) => n.room === room && !n.read);
    if (roomNotifs.length > 0) {
      let cleared = false;
      for (const n of roomNotifs) {
        const text = `${n.title} ${n.message} ${n.category} ${n.targetTab ?? ''} ${n.targetSubtab ?? ''}`.toLowerCase();
        const shouldClear =
          (targetTab === 'services' &&
            targetSubtab === 'front_desk' &&
            (n.targetSubtab === 'front_desk' || /front desk|message|reply/.test(text))) ||
          (targetTab === 'services' &&
            targetSubtab === 'reminders' &&
            (n.targetSubtab === 'reminders' || /reminder|wake.?up|alarm/.test(text))) ||
          (targetTab === 'services' &&
            targetSubtab === 'lost_found' &&
            (n.targetTab === 'lost_found' || n.targetSubtab === 'lost_found' || /lost|found|item|claim/.test(text))) ||
          (targetTab === 'activity' &&
            /request|order|booking|progress|routed|forwarded|completed|resolved|acknowledged/.test(text));
        if (shouldClear) {
          markGuestNotificationRead(n.id);
          cleared = true;
        }
      }
      if (cleared && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('guest-notifications-updated'));
      }
    }

    if (typeof window !== 'undefined') {
      window.history.pushState(
        { portal: true, tab: targetTab, subtab: targetSubtab },
        ''
      );
    }
  }

  const resolvedHotelSlug = activeSession?.hotelSlug || hotelSlug || currentHotelSlug || 'grand-adp';
  const resolvedRoomType =
    activeSession?.roomType ||
    stay?.roomType ||
    (state.customRooms ?? []).find((r) => r.no === room)?.typeFull ||
    BASE_ROOM_INVENTORY_27.find((r) => r.no === room)?.typeFull ||
    null;

  const tabProps = guest
    ? {
        room,
        roomType: resolvedRoomType,
        hotelSlug: resolvedHotelSlug,
        isAuthenticatedGuest: isAuthenticatedGuestRoute,
        guestName: guest.name,
        guestEmail: activeSession?.guestEmail ?? stay?.guestEmail ?? null,
        guestPhone: activeSession?.guestPhone ?? stay?.guestPhone ?? null,
        onNavigate: handleNavigate,
        onLogout: () => setLogoutOpen(true),
        initialSubtab: subtab,
      }
    : null;

  const activeNav = NAV_MAP[tab] ?? 'home';

  return (
    <div className="guest-stage" data-guest-theme-option={guestThemeOption}>
      {guestThemeOption === 'emerald' && <BotanicalBackground />}
      {guestThemeOption === 'burgundy' && <LuxuryBotanicalBackground />}
      <div className="guest-frame guest-shell w-full max-w-full overflow-x-clip box-border relative z-10">
        {isAuthenticatedGuestRoute && sessionState === 'loading' ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center min-h-[500px]">
            <div className="h-10 w-10 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin" />
            <p className="mt-4 text-sm font-semibold">Verifying room portal access...</p>
            <p className="guest-muted mt-1 text-xs">Checking active stay registration with Front Desk</p>
          </div>
        ) : !valid || !guest || !tabProps ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center min-h-[500px]">
            <div className="h-10 w-10 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin" />
            <p className="mt-4 text-sm font-semibold">Redirecting to guest sign-in...</p>
          </div>
        ) : (
          <>
            {/* RESPONSIVE LUXURY HEADER */}
            <header
              className="guest-surface guest-header relative z-40 flex shrink-0 items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6 lg:px-8 xl:px-12 py-2.5 sm:py-3.5 border-b border-white/10"
              style={{ paddingTop: 'calc(0.65rem + env(safe-area-inset-top, 0px))' }}
            >
              {/* Brand & Room Info */}
              <div className="flex min-w-0 items-center gap-3 sm:gap-3.5">
                <span
                  className={cn(
                    'grid h-10 w-10 sm:h-11 sm:w-11 shrink-0 place-items-center cursor-pointer overflow-hidden',
                    !isCustomImageLogo(activeSession?.hotelLogo ?? currentHotelLogo) &&
                      'rounded-xl shadow-md',
                  )}
                  style={
                    isCustomImageLogo(activeSession?.hotelLogo ?? currentHotelLogo)
                      ? undefined
                      : { background: 'linear-gradient(135deg, rgb(var(--a)), rgb(var(--b)))', color: 'var(--on-a)' }
                  }
                  onClick={() => handleNavigate('home')}
                >
                  <HotelLogo
                    logo={activeSession?.hotelLogo ?? currentHotelLogo}
                    alt={activeSession?.hotelName || currentHotelName || 'Hotel logo'}
                    iconClassName="h-5 w-5 sm:h-6 sm:w-6"
                  />
                </span>
                <div
                  className="min-w-0 cursor-pointer"
                  onClick={() => handleNavigate('profile')}
                  title="View Profile & Stay"
                >
                  <div className="flex items-center gap-2">
                    <span className="block truncate text-xs sm:text-sm lg:text-base font-black tracking-tight text-white hover:text-amber-300 transition-colors">
                      {activeSession?.hotelName || currentHotelName || 'The Grand ADP'}
                    </span>
                  </div>
                  <span className="guest-muted flex items-center gap-1.5 text-[10px] sm:text-xs">
                    <BedDouble className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-amber-400" aria-hidden /> Room {room} · {guest.name}
                  </span>
                </div>
              </div>

              {/* DESKTOP TOP NAVIGATION BAR (Visible on md/lg screens) */}
              <nav className="hidden md:flex items-center gap-1.5 p-1 rounded-xl bg-black/20 border border-white/5">
                {NAV.map((t) => {
                  const Icon = t.icon;
                  const active = activeNav === t.id;
                  const hasActivityBadge = t.id === 'activity' && activeActivityCount > 0;
                  const hasNotifBadge = t.id === 'notifications' && unreadNotifCount > 0;
                  const hasCriticalAlert = t.id === 'notifications' && criticalAlertsCount > 0;

                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleNavigate(t.id)}
                      className={cn(
                        'flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all relative',
                        active
                          ? 'bg-amber-400 text-ink-950 font-bold shadow-sm'
                          : 'text-mist-300 hover:text-white hover:bg-white/5'
                      )}
                    >
                      <Icon className="h-4 w-4 sm:h-4.5 sm:w-4.5 shrink-0" />
                      <span>{getNavLabel(t.id)}</span>
                      {hasActivityBadge && (
                        <span
                          className={cn(
                            'px-1.5 py-0.2 rounded-full text-[10px] font-bold',
                            active ? 'bg-black/20 text-ink-950' : 'bg-amber-400 text-ink-950'
                          )}
                        >
                          {activeActivityCount}
                        </span>
                      )}
                      {hasNotifBadge && (
                        <span
                          className={cn(
                            'px-1.5 py-0.2 rounded-full text-[9px] font-bold',
                            active ? 'bg-black/20 text-ink-950' : 'bg-amber-400 text-ink-950'
                          )}
                        >
                          {unreadNotifCount}
                        </span>
                      )}
                      {hasCriticalAlert && !hasNotifBadge && (
                        <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Header Right Actions */}
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
                <LanguageSelector isLight={isLight} variant="compact" />
                <button type="button" onClick={() => {
                  if (window.matchMedia('(max-width: 767px)').matches) setNotificationSheetOpen((open) => !open);
                  else handleNavigate('notifications');
                }}
                  aria-label={`Notifications${unreadNotifCount ? `, ${unreadNotifCount} unread` : ''}`}
                  aria-current={activeNav === 'notifications' ? 'page' : undefined}
                  className="guest-chip-btn relative grid h-8 w-8 sm:h-9 sm:w-9 place-items-center rounded-full hover:border-amber-400/40">
                  <Bell className="h-4 w-4" aria-hidden />
                  {(unreadNotifCount > 0 || criticalAlertsCount > 0) && <span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-ink-950" />}
                </button>

                {isAuthenticatedGuestRoute && valid && servicesLoaded && isServiceEnabled('DND') && (
                  <GuestDndQuickAction key={resolvedServiceSlug + ':' + room} room={room} onNotice={setDndToast} />
                )}

              </div>
              {notificationSheetOpen && tabProps && (
                <div className="absolute inset-x-0 top-full z-50 h-[100dvh] md:hidden">
                  <button type="button" aria-label="Close notifications" onClick={() => setNotificationSheetOpen(false)}
                    className="absolute inset-0 h-full w-full bg-black/40 animate-fade-in" />
                  <section role="dialog" aria-label="Notifications"
                    className="absolute inset-x-0 top-0 flex max-h-[35dvh] w-full flex-col rounded-b-2xl border border-t-0 border-[var(--gs-border)] bg-[var(--gs-surface)] text-[color:var(--gs-text)] shadow-xl animate-slide-down">
                    <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pt-3 pb-2">
                      <NotificationsSection {...tabProps} onNavigate={(target, subtab) => {
                        setNotificationSheetOpen(false);
                        handleNavigate(target, subtab);
                      }} />
                    </div>
                  </section>
                </div>
              )}
            </header>

            {dndToast && (
              <div
                role="status"
                className="pointer-events-none absolute left-1/2 top-16 z-50 -translate-x-1/2 rounded-full border border-white/10 bg-ink-950/90 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg"
              >
                {dndToast}
              </div>
            )}

            {/* MAIN CONTENT AREA (supports pull-to-refresh from anywhere when at top) */}
            <div
              ref={scrollRef}
              onTouchStart={handlePullTouchStart}
              onTouchMove={handlePullTouchMove}
              onTouchEnd={handlePullTouchEnd}
              onTouchCancel={handlePullTouchEnd}
              className="guest-scroll relative w-full max-w-full overflow-x-clip box-border"
            >
              {(pullDistance > 0 || isRefreshingPull) && (
                <div
                  aria-live="polite"
                  className="pointer-events-none flex items-center justify-center overflow-hidden transition-[height] duration-150"
                  style={{ height: `${pullDistance}px` }}
                >
                  <div
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold shadow-sm',
                      isLight
                        ? 'border-slate-200 bg-white/95 text-slate-700'
                        : 'border-white/15 bg-ink-900/95 text-amber-300',
                    )}
                  >
                    <RefreshCw
                      className={cn('h-3.5 w-3.5', isRefreshingPull && 'animate-spin')}
                      style={!isRefreshingPull ? { transform: `rotate(${pullDistance * 4}deg)` } : undefined}
                    />
                    <span>
                      {isRefreshingPull
                        ? 'Refreshing...'
                        : pullDistance >= PULL_THRESHOLD
                          ? 'Release to refresh'
                          : 'Pull to refresh'}
                    </span>
                  </div>
                </div>
              )}
              <div className={cn('px-3 sm:px-8 lg:px-12 xl:px-16 max-w-[1540px] mx-auto w-full box-border overflow-x-clip',
                tab === 'profile' || tab === 'folio' ? 'guest-profile-viewport flex min-h-full flex-col py-3 md:min-h-0 sm:py-5' : 'py-4 sm:py-7 lg:py-9')}>
                <TabPanel tab={tab} subtab={subtab} tabProps={tabProps} roomService={roomService} />
              </div>
            </div>

            {/* MOBILE BOTTOM NAVIGATION BAR (Hidden on md/lg screens) */}
            <nav
              aria-label="Guest Navigation"
              className="guest-tabbar shrink-0 md:hidden"
              style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
            >
              <div className="grid grid-cols-4 gap-0.5 px-1 py-1.5">
                {NAV.map((t) => {
                  const Icon = t.icon;
                  const active = activeNav === t.id;
                  const hasActivityBadge = t.id === 'activity' && activeActivityCount > 0;
                  const hasNotifBadge = t.id === 'notifications' && unreadNotifCount > 0;
                  const hasCriticalAlert = t.id === 'notifications' && criticalAlertsCount > 0;

                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      onClick={() => handleNavigate(t.id)}
                      className="guest-tab-btn flex flex-col items-center gap-1 rounded-xl px-1 py-1.5 relative transition-all"
                    >
                      <div className="relative">
                        <Icon className={cn('h-5 w-5 transition-transform', active && 'scale-110 text-amber-400')} aria-hidden />
                        {hasActivityBadge && (
                          <span className="absolute -top-1 -right-1.5 px-1 min-w-[14px] h-3.5 rounded-full bg-amber-400 text-ink-950 font-bold text-[9px] flex items-center justify-center ring-2 ring-ink-950">
                            {activeActivityCount}
                          </span>
                        )}
                        {hasNotifBadge && (
                          <span className="absolute -top-1 -right-1.5 px-1 min-w-[14px] h-3.5 rounded-full bg-amber-400 text-ink-950 font-bold text-[9px] flex items-center justify-center ring-2 ring-ink-950">
                            {unreadNotifCount}
                          </span>
                        )}
                        {hasCriticalAlert && !hasNotifBadge && (
                          <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-ink-950 animate-pulse" />
                        )}
                      </div>
                      <span className={cn('text-[10px] font-semibold leading-none truncate max-w-full', active && 'text-amber-400 font-bold')}>
                        {getNavLabel(t.id)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </nav>
          </>
        )}


        {/* LOGOUT CONFIRMATION MODAL */}
        {logoutOpen && (
          <GuestConfirm
            title="Log out of the guest portal?"
            body={
              isAuthenticatedGuestRoute
                ? 'You will be signed out of this room portal. Scan the hotel QR code with your phone or email to enter again.'
                : "You'll return to the demo home page. Your requests, messages and folio stay saved."
            }
            confirmLabel="Log out"
            onCancel={() => setLogoutOpen(false)}
            onConfirm={async () => {
              if (isAuthenticatedGuestRoute) {
                await logoutGuestPortalSession();
              }
              const backTarget = isAuthenticatedGuestRoute ? await resolveGuestLoginUrl() : '/';
              setLogoutOpen(false);
              router.replace(backTarget);
            }}
          />
        )}

        {/* 24/7 GUIDED SUPPORT ASSISTANT (GUEST-HELP-01) */}
        {valid && guest && isServiceEnabled('AI_ASSISTANT') && ![tab, subtab].some(id => id === 'room_service' || id === 'housekeeping') && (
          <GuestSupportAssistant
            room={room}
            guestName={guest.name}
            token={token}
            onNavigate={handleNavigate}
            isLight={isLight}
          />
        )}

        {/* Sheets and dialogs render here */}
        <div id="guest-overlay-root" />
      </div>
      <MobileHeadsUpBanner notification={headsUpNotif} isLight={isLight} />
    </div>
  );
}

function TabPanel({
  tab,
  subtab,
  tabProps,
  roomService,
}: {
  roomService: ReturnType<typeof useRoomServiceRequests>;
  tab: GuestTabId;
  subtab?: string;
  tabProps: {
    room: string;
    roomType?: string | null;
    hotelSlug?: string | null;
    isAuthenticatedGuest?: boolean;
    guestName: string;
    guestEmail?: string | null;
    guestPhone?: string | null;
    onNavigate: (t: GuestTabId, subtab?: string) => void;
    onLogout: () => void;
    initialSubtab?: string;
  };
}) {
  switch (tab) {
    case 'home':
      return <HomeDashboard {...tabProps} roomServiceRequests={roomService.requests} />;
    case 'services':
      return <AllServicesSection {...tabProps} initialSubtab={subtab as any} />;
    case 'activity':
      return <ActivitySection {...tabProps} roomService={roomService} />;
    case 'notifications':
      return <NotificationsHubSection {...tabProps} initialSubtab={subtab as any} />;
    case 'profile':
      return <ProfileSection {...tabProps} initialSubtab={subtab as any} />;

    // Direct / backward-compatible links
    case 'alerts':
      return <NotificationsHubSection {...tabProps} initialSubtab="alerts" />;
    case 'complaints':
      return <AllServicesSection {...tabProps} initialSubtab="complaints" />;
    case 'lost_found':
      return <AllServicesSection {...tabProps} initialSubtab="lost_found" />;
    case 'dining':
      return <AllServicesSection {...tabProps} initialSubtab="dining" />;
    case 'events_celebrations':
      return <AllServicesSection {...tabProps} initialSubtab="events_celebrations" />;
    case 'room_service':
    case 'housekeeping':
      return <AllServicesSection {...tabProps} initialSubtab="room_service" />;
    case 'maintenance':
      return <AllServicesSection {...tabProps} initialSubtab="maintenance" />;
    case 'spa':
      return <AllServicesSection {...tabProps} initialSubtab="spa" />;
    case 'concierge':
      return <AllServicesSection {...tabProps} initialSubtab="concierge" />;
    case 'recreation':
      return <AllServicesSection {...tabProps} initialSubtab="recreation" />;
    case 'front_desk':
      return <AllServicesSection {...tabProps} initialSubtab="front_desk" />;
    case 'compensation':
      return <AllServicesSection {...tabProps} initialSubtab="compensation" />;
    case 'reminders':
      return <AllServicesSection {...tabProps} initialSubtab="reminders" />;
    case 'folio':
      return <ProfileSection {...tabProps} />;
    case 'requests':
      return <ActivitySection {...tabProps} roomService={roomService} />;

    default:
      return <HomeDashboard {...tabProps} roomServiceRequests={roomService.requests} />;
  }
}
