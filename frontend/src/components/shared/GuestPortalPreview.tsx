'use client';

import { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BedDouble,
  ChevronLeft,
  Hotel,
  House,
  LogOut,
  Moon,
  ShieldOff,
  MoonStar,
  Sun,
  Sparkles,
  ListChecks,
  Bell,
  User,
  Compass,
  type LucideIcon,
} from 'lucide-react';
import { HomeDashboard } from '@/components/guest/HomeDashboard';
import { AllServicesSection } from '@/components/guest/AllServicesSection';
import { isActiveRoomService, useRoomServiceRequests } from './RoomServiceRequests';
import { ActivitySection } from '@/components/guest/ActivitySection';
import { NotificationsHubSection } from '@/components/guest/NotificationsHubSection';
import { ProfileSection } from '@/components/guest/ProfileSection';
import { GuestInteractiveTour } from '@/components/guest/GuestInteractiveTour';
import { BotanicalBackground } from '@/components/guest/BotanicalBackground';
import { LuxuryBotanicalBackground } from '@/components/guest/LuxuryBotanicalBackground';
import { GuestSupportAssistant } from '@/components/guest/help/GuestSupportAssistant';
import { LanguageSelector } from '@/components/shared/LanguageSelector';
import { useGuestDndSync } from '@/components/guest/useGuestDndSync';
import { useEmergencyBroadcast } from '@/lib/emergencyBroadcast';
import { GuestConfirm, GuestPill } from '@/components/guest/guestUi';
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
import { fetchGuestFrontDeskRequests } from '@/lib/frontDeskRequestsApi';
import {
  GUEST_SUBTAB_SERVICE_MAP,
  useServiceVisibility,
} from '@/lib/useServiceVisibility';

/** The 5 navigation sections */
const NAV: { id: GuestMainSection; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'services', label: 'Services', icon: Sparkles },
  { id: 'activity', label: 'My Activity', icon: ListChecks },
  { id: 'notifications', label: 'Notifications', icon: Bell },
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
  dnd: 'services',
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
  const { state, setTheme, setGuestThemeOption, currentHotelSlug, setCurrentHotelSlug, currentHotelName, syncGuestReminders, syncLostFound } = useDemo();
  const guestThemeOption = state.guestThemeOption || 'classic';
  const { t } = useI18n();
  const isAuthenticatedGuestRoute = Boolean(hotelSlug);
  const resolvedServiceSlug =
    hotelSlug || currentHotelSlug || 'grand-adp';
  const { isServiceEnabled } = useServiceVisibility({
    scope: isAuthenticatedGuestRoute ? 'guest' : 'public',
    hotelSlug: resolvedServiceSlug,
  });
  const [sessionState, setSessionState] = useState<'loading' | 'active' | 'revoked' | 'none'>(
    isAuthenticatedGuestRoute ? 'loading' : 'none',
  );
  const [activeSession, setActiveSession] = useState<GuestSessionInfo | null>(null);
  const [revocationMessage, setRevocationMessage] = useState<string>('');
  const sessionVerifiedRef = useRef(false);
  const lastHotelIdRef = useRef<number | null>(null);

  const verifyGuestSession = useCallback(async () => {
    if (!isAuthenticatedGuestRoute) return;
    const res = await fetchGuestSession();
    if (res.status === 'active') {
      if (hotelSlug && res.session.hotelSlug !== hotelSlug) {
        sessionVerifiedRef.current = false;
        setActiveSession(null);
        setRevocationMessage(
          'Your active room session belongs to another property. Please scan this hotel’s QR code.',
        );
        setSessionState('revoked');
        return;
      }
      lastHotelIdRef.current = res.session.hotelId;
      sessionVerifiedRef.current = true;
      setActiveSession(res.session);
      setRevocationMessage('');
      setSessionState('active');
      return;
    }
    if (res.status === 'revoked') {
      sessionVerifiedRef.current = false;
      setActiveSession(null);
      setRevocationMessage(res.message);
      setSessionState('revoked');
      return;
    }
    if (!sessionVerifiedRef.current) {
      setRevocationMessage('Unable to verify your stay session. Please scan the hotel QR code again.');
      setSessionState('revoked');
    }
  }, [isAuthenticatedGuestRoute, hotelSlug]);

  useEffect(() => {
    if (!isAuthenticatedGuestRoute) return;
    void verifyGuestSession();
    const onFocus = () => {
      void verifyGuestSession();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void verifyGuestSession();
      }
    };
    const interval = window.setInterval(() => {
      void verifyGuestSession();
    }, 15_000);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isAuthenticatedGuestRoute, verifyGuestSession]);

  useEffect(() => {
    if (activeSession?.hotelSlug) {
      setCurrentHotelSlug(activeSession.hotelSlug, activeSession.hotelName);
    }
  }, [activeSession?.hotelSlug, activeSession?.hotelName, setCurrentHotelSlug]);

  useEffect(() => {
    if (!isAuthenticatedGuestRoute || sessionState !== 'active') return;
    if (isServiceEnabled('REMINDER')) void syncGuestReminders('guest');
    if (isServiceEnabled('LOST_AND_FOUND')) void syncLostFound('guest');
    const onFocus = () => {
      if (isServiceEnabled('REMINDER')) void syncGuestReminders('guest');
      if (isServiceEnabled('LOST_AND_FOUND')) void syncLostFound('guest');
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (isServiceEnabled('REMINDER')) void syncGuestReminders('guest');
        if (isServiceEnabled('LOST_AND_FOUND')) void syncLostFound('guest');
      }
    };
    const interval = window.setInterval(() => {
      if (isServiceEnabled('REMINDER')) void syncGuestReminders('guest');
      if (isServiceEnabled('LOST_AND_FOUND')) void syncLostFound('guest');
    }, 10_000);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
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
  const [tourOpen, setTourOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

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
  const isLight = state.theme === 'light';

  // Top-bar Do Not Disturb quick toggle (mobile). Same backend-synced state as Services -> Do Not Disturb,
  // so Front Desk's Rooms > DND list updates too.
  const headerDnd = useGuestDndSync(room, undefined, { enabled: isAuthenticatedGuestRoute && valid });
  const [dndToast, setDndToast] = useState<string | null>(null);
  useEffect(() => {
    if (!dndToast) return;
    const id = window.setTimeout(() => setDndToast(null), 2500);
    return () => window.clearTimeout(id);
  }, [dndToast]);

  async function handleHeaderDndToggle() {
    const next = !headerDnd.isDndActive;
    const ok = await headerDnd.setDnd(next);
    setDndToast(
      ok ? (next ? 'Do Not Disturb is on' : 'Do Not Disturb is off') : 'Could not update Do Not Disturb. Please try again.',
    );
  }

  // Listen for custom open-guest-tour event
  useEffect(() => {
    const handleOpen = () => setTourOpen(true);
    window.addEventListener('open-guest-tour', handleOpen);
    return () => window.removeEventListener('open-guest-tour', handleOpen);
  }, []);

  const roomService = useRoomServiceRequests(
    undefined,
    isAuthenticatedGuestRoute && valid && isServiceEnabled('ROOM_SERVICE'),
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

  useEffect(() => {
    if (!isAuthenticatedGuestRoute || !valid || !isServiceEnabled('FRONT_DESK_REQUEST')) {
      setDbUnreadNotifCount(0);
      return;
    }
    let active = true;
    const sync = () => {
      fetchGuestFrontDeskRequests()
        .then((reqs) => {
          if (active) setDbUnreadNotifCount(reqs.filter((r) => Boolean(r.guestUnread)).length);
        })
        .catch(() => {});
    };
    sync();
    const timer = window.setInterval(sync, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isAuthenticatedGuestRoute, valid, room, isServiceEnabled]);

  // Unread personal notifications count for badge
  const unreadNotifCount = useMemo(() => {
    return (state.guestNotifications ?? []).filter((n) => n.room === room && !n.read).length + dbUnreadNotifCount;
  }, [state.guestNotifications, room, dbUnreadNotifCount]);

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
        initialSubtab: subtab,
      }
    : null;

  const activeNav = NAV_MAP[tab] ?? 'home';

  return (
    <div className="guest-stage" data-guest-theme-option={guestThemeOption}>
      {guestThemeOption === 'emerald' && <BotanicalBackground />}
      {guestThemeOption === 'burgundy' && <LuxuryBotanicalBackground />}
      <div className="guest-frame guest-shell w-full max-w-full overflow-x-hidden box-border relative z-10">
        {isAuthenticatedGuestRoute && sessionState === 'loading' ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center min-h-[500px]">
            <div className="h-10 w-10 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin" />
            <p className="mt-4 text-sm font-semibold">Verifying room portal access...</p>
            <p className="guest-muted mt-1 text-xs">Checking active stay registration with Front Desk</p>
          </div>
        ) : !valid || !guest || !tabProps ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center min-h-[500px]">
            <span className="grid h-14 w-14 place-items-center rounded-2xl border border-rose-400/30 bg-rose-500/10 text-rose-500">
              <ShieldOff className="h-7 w-7" aria-hidden />
            </span>
            <h1 className="mt-4 text-xl font-bold">
              {roomMismatch
                ? 'Room mismatch'
                : revoked
                  ? 'QR session ended'
                  : 'Invalid QR link'}
            </h1>
            <p className="guest-muted mt-2 max-w-xs text-sm">
              {roomMismatch && activeSession
                ? `Your stay is registered to Room ${activeSession.roomNumber}, not Room ${propRoom}.`
                : revoked
                  ? revocationMessage ||
                    'This room session ended after checkout or a room move. Ask Front Desk for a new code.'
                  : 'This link does not match a verified stay. Scan the QR code with your registered phone number or email.'}
            </p>
            <div className="mt-4">
              <GuestPill tone={roomMismatch || revoked ? 'warning' : 'danger'}>
                {roomMismatch ? 'Wrong Room' : revoked ? 'Session ended' : 'Not verified'}
              </GuestPill>
            </div>
            {roomMismatch && activeSession ? (
              <Link href={activeSession.redirectUrl} className="btn btn-accent btn-md mt-6">
                Open Room {activeSession.roomNumber} Portal
              </Link>
            ) : (
              <Link
                href={lastHotelIdRef.current ? `/${lastHotelIdRef.current}` : '/'}
                className="btn btn-accent btn-md mt-6"
              >
                {isAuthenticatedGuestRoute && lastHotelIdRef.current
                  ? 'Scan QR / Sign in again'
                  : 'Back to home'}
              </Link>
            )}
          </div>
        ) : (
          <>
            {/* RESPONSIVE LUXURY HEADER */}
            <header
              className="guest-surface guest-header flex shrink-0 items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6 lg:px-8 xl:px-12 py-2.5 sm:py-3.5 border-b border-white/10"
              style={{ paddingTop: 'calc(0.65rem + env(safe-area-inset-top, 0px))' }}
            >
              {/* Brand & Room Info */}
              <div className="flex min-w-0 items-center gap-3 sm:gap-3.5">
                <span
                  className="grid h-10 w-10 sm:h-11 sm:w-11 shrink-0 place-items-center rounded-xl shadow-md cursor-pointer"
                  style={{ background: 'linear-gradient(135deg, rgb(var(--a)), rgb(var(--b)))', color: 'var(--on-a)' }}
                  onClick={() => handleNavigate('home')}
                >
                  <Hotel className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden />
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
              <div data-tour="tour-header-controls" className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
                <LanguageSelector isLight={isLight} variant="compact" />

                {/* Do Not Disturb quick toggle: minimal moon symbol, mobile only */}
                <button
                  type="button"
                  onClick={() => void handleHeaderDndToggle()}
                  disabled={headerDnd.isUpdating}
                  aria-pressed={headerDnd.isDndActive}
                  aria-label={headerDnd.isDndActive ? 'Turn off Do Not Disturb' : 'Turn on Do Not Disturb'}
                  title={headerDnd.isDndActive ? 'Do Not Disturb is on. Tap to turn off' : 'Do Not Disturb is off. Tap to turn on'}
                  className={cn(
                    'guest-chip-btn md:hidden grid h-8 w-8 place-items-center rounded-full transition-colors disabled:opacity-60',
                    headerDnd.isDndActive
                      ? 'border-rose-400/60 bg-rose-500/20 text-rose-400'
                      : 'text-mist-400 hover:border-amber-400/40 hover:text-amber-300',
                  )}
                >
                  <MoonStar className={cn('h-4 w-4', headerDnd.isDndActive && 'fill-rose-400/30')} aria-hidden />
                </button>

                {/* Take Tour Button */}
                <button
                  type="button"
                  onClick={() => setTourOpen(true)}
                  className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl border border-white/10 hover:border-amber-400/40 text-mist-300 hover:text-amber-300 text-xs sm:text-sm font-semibold transition-all"
                  title="Interactive App Guide"
                >
                  <Compass className="h-4 w-4 text-amber-400" />
                  <span className="hidden md:inline">{t('guest.appGuide')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTheme(isLight ? 'dark' : 'light')}
                  aria-label={isLight ? 'Switch to dark theme' : 'Switch to light theme'}
                  className="guest-chip-btn grid h-8 w-8 sm:h-9 sm:w-9 place-items-center rounded-full hover:border-amber-400/40"
                  title={isLight ? 'Switch to dark theme' : 'Switch to light theme'}
                >
                  {isLight ? <Moon className="h-4 w-4" aria-hidden /> : <Sun className="h-4 w-4" aria-hidden />}
                </button>

                <button
                  type="button"
                  onClick={() => setLogoutOpen(true)}
                  aria-label="Log out"
                  className="guest-chip-btn grid h-8 w-8 sm:h-9 sm:w-9 place-items-center rounded-full hover:border-rose-400/40"
                  title="Logout"
                >
                  <LogOut className="h-4 w-4 text-mist-400 hover:text-rose-400" aria-hidden />
                </button>
              </div>
            </header>

            {dndToast && (
              <div
                role="status"
                className="pointer-events-none absolute left-1/2 top-16 z-50 -translate-x-1/2 rounded-full border border-white/10 bg-ink-950/90 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg"
              >
                {dndToast}
              </div>
            )}

            {/* MAIN CONTENT AREA */}
            <div ref={scrollRef} className="guest-scroll w-full max-w-full overflow-x-hidden box-border">
              <div className="px-3 sm:px-8 lg:px-12 xl:px-16 py-4 sm:py-7 lg:py-9 max-w-[1540px] mx-auto w-full box-border overflow-x-hidden">
                <TabPanel tab={tab} subtab={subtab} tabProps={tabProps} roomService={roomService} />
              </div>
            </div>

            {/* MOBILE BOTTOM NAVIGATION BAR (Hidden on md/lg screens) */}
            <nav
              aria-label="Guest Navigation"
              className="guest-tabbar shrink-0 md:hidden"
              style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
            >
              <div className="grid grid-cols-5 gap-0.5 px-1 py-1.5">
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
              const backTarget = lastHotelIdRef.current ? `/${lastHotelIdRef.current}` : '/';
              if (isAuthenticatedGuestRoute) {
                await logoutGuestPortalSession();
              }
              setLogoutOpen(false);
              router.push(backTarget);
            }}
          />
        )}

        {/* INTERACTIVE NAVIGATION ONBOARDING GUIDE */}
        {valid && guest && (
          <GuestInteractiveTour
            room={room}
            guestName={guest.name}
            isOpen={tourOpen}
            onClose={() => setTourOpen(false)}
            onNavigate={handleNavigate}
            isLight={isLight}
          />
        )}

        {/* 24/7 GUIDED SUPPORT ASSISTANT (GUEST-HELP-01) */}
        {valid && guest && ![tab, subtab].some(id => id === 'room_service' || id === 'housekeeping') && (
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
    case 'dnd':
      return <AllServicesSection {...tabProps} initialSubtab="dnd" />;
    case 'folio':
      return <ProfileSection {...tabProps} />;
    case 'requests':
      return <ActivitySection {...tabProps} roomService={roomService} />;

    default:
      return <HomeDashboard {...tabProps} roomServiceRequests={roomService.requests} />;
  }
}
