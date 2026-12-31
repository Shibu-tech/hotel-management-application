'use client';

import { useGmPopup, dismissOutside } from '@/components/executive/GmNavigation';

function isTopBarSafetyAlert(notif: any): boolean {
  const cat = (notif.category || '').toLowerCase();
  const title = (notif.title || '').toLowerCase();
  const msg = (notif.message || '').toLowerCase();
  const dept = (notif.department || '').toLowerCase();
  const itemId = (notif.itemId || '').toLowerCase();
  return (
    cat === 'safety' ||
    cat === 'safety_alert' ||
    dept.includes('safety') ||
    dept.includes('security') ||
    itemId.startsWith('alert-') ||
    itemId.startsWith('alt-') ||
    itemId.startsWith('sec-') ||
    itemId.startsWith('sft-') ||
    title.includes('safety') ||
    title.includes('fire') ||
    title.includes('smoke') ||
    title.includes('hazard') ||
    title.includes('emergency') ||
    title.includes('broadcast') ||
    msg.includes('safety alert') ||
    msg.includes('life safety')
  );
}

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell,
  Check,
  CheckCheck,
  Hotel,
  House,
  LogOut,
  Menu,
  Moon,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sun,
  User,
  X,
  ChevronDown,
  ArrowUpRight,
  Building,
  Clock,
  MapPin,
  Mail,
  CreditCard,
  QrCode,
  Settings,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { RolePoliciesViewerModal } from '@/components/shared/RolePolicyViewer';
import { fetchMyPolicies, type RolePolicyDto } from '@/lib/rolePoliciesApi';
import {
  fetchHotelNotifications,
  markHotelNotificationRead,
  subscribeHotelFrontDeskStream,
  type HotelNotificationDto,
} from '@/lib/frontDeskRequestsApi';
import {
  ensureDesktopNotificationPermission,
  isDesktopNotificationsMuted,
  isTauriApp,
  sendDesktopNotification,
  shouldRunRealtimeWhileHidden,
  subscribeDesktopMuteChange,
  subscribeDesktopNotificationClicks,
} from '@/lib/desktopNotifications';
import {
  fetchHotelNotificationSound,
  resolveNotificationAudioUrl,
  type HotelNotificationSoundDto,
} from '@/lib/notificationSoundApi';
import { playConfiguredNotificationSound, stopActiveNotificationAudio } from '@/lib/alarmTone';
import { isStoreNotificationFresh } from '@/lib/notificationExpiry';
import { SwipeableNotificationItem } from '@/components/shared/SwipeableNotificationItem';
import { MobileHeadsUpBanner, type HeadsUpNotification } from '@/components/shared/MobileHeadsUpBanner';
import { DesktopFloatingToast, formatToastTimestamp } from '@/components/shared/DesktopFloatingToast';
import { GestureGuideModal } from '@/components/shared/GestureGuideModal';
import { LanguageSelector } from '@/components/shared/LanguageSelector';
import { HotelLogo, isCustomImageLogo } from '@/components/shared/HotelLogo';
import { HotelQrCodeModal } from '@/components/executive/HotelQrCodeModal';
import { FrontDeskSettingsModal } from '@/components/frontdesk/FrontDeskSettingsModal';
import { useDemo } from '@/lib/store';
import { useAuth } from '@/lib/authContext';
import { useI18n } from '@/lib/i18n';
import { HOME_ACCENT, quickLinks, roles, roleById } from '@/lib/roles';
import { accentVars, cn, formatGenderLabel } from '@/lib/utils';
import type { ActiveId, RoleId, StaffAccount } from '@/types/demo';

interface TopBarProps {
  active: ActiveId;
  showRail?: boolean;
  hideGestureButton?: boolean;
  onToggleSidebar?: () => void;
}

export function TopBar({ active, showRail = true, hideGestureButton = false, onToggleSidebar }: TopBarProps) {
  const router = useRouter();
  const { t } = useI18n();
  const { user, logout, revalidateSession } = useAuth();
  const [myPolicies, setMyPolicies] = useState<RolePolicyDto[]>([]);
  const demo = useDemo();
  const { state, reset, setTheme, markNotificationRead, clearAllNotifications, currentHotelName, currentHotelSlug, currentHotelLogo, setCurrentHotelLogo } = demo;
  const gm = active === 'general_manager' || active === 'executive_viewer';
  const [guideOpen, setGuideOpen] = useGmPopup('gestureGuideOpen', false);
  const gestureGuideOpen = gm ? guideOpen : demo.gestureGuideOpen;
  const setGestureGuideOpen = gm ? setGuideOpen : demo.setGestureGuideOpen;
  const [logoutModalOpen, setLogoutModalOpen] = useGmPopup('logoutModalOpen', false);
  const [policiesModalOpen, setPoliciesModalOpen] = useGmPopup('policiesModalOpen', false);
  const [notifDropdownOpen, setNotifDropdownOpen] = useGmPopup('notifDropdownOpen', false);
  const [gmQrModalOpen, setGmQrModalOpen] = useState(false);
  const [fdSettingsModalOpen, setFdSettingsModalOpen] = useState(false);
  const [notifCategory, setNotifCategory] = useState<'all' | 'safety'>('all');
  const notifRef = useRef<HTMLDivElement>(null);
  const [profileCardOpen, setProfileCardOpen] = useGmPopup('profileCardOpen', false);
  const profileRef = useRef<HTMLDivElement>(null);

  const isRole = active !== 'home' && active !== 'guest' && active !== 'site';
  const roleId = isRole ? (active as RoleId) : null;
  const role = roleId ? roleById[roleId] : null;

  const isDispatcherSupervisor =
    roleId === 'department_dispatcher_supervisor' ||
    roleId === 'department_dispatcher' ||
    roleId === 'department_supervisor';

  const shouldHideGestureButton =
    hideGestureButton ||
    isDispatcherSupervisor ||
    roleId === 'front_desk_coordinator' ||
    roleId === 'general_manager' ||
    roleId === 'executive_viewer';

  const staff = user && roleId ? {
    name: user.fullName,
    employeeId: user.employeeCode,
    department: user.departmentName,
    email: user.email,
  } : null;
  const isLight = state.theme === 'light';
  const isFd = roleId === 'front_desk_coordinator';
  const resolvedHotelLogo = isRole ? (user?.hotelLogo ?? currentHotelLogo) : null;

  useEffect(() => {
    if (isRole && user?.hotelLogo !== undefined) {
      setCurrentHotelLogo(user.hotelLogo || null);
    }
  }, [isRole, user?.hotelLogo, setCurrentHotelLogo]);

  const [fdUnreadCount, setFdUnreadCount] = useState(0);
  useEffect(() => {
    if (!user || !isRole) {
      setMyPolicies([]);
      return;
    }
    let active = true;
    const loadPolicies = () => {
      fetchMyPolicies()
        .then((rows) => {
          if (active) setMyPolicies(Array.isArray(rows) ? rows : []);
        })
        .catch(() => {
          if (active) setMyPolicies([]);
        });
    };
    loadPolicies();

    const hotelSlugForStream = user.hotelSlug || currentHotelSlug;
    let unsubscribe: (() => void) | undefined;
    if (hotelSlugForStream) {
      unsubscribe = subscribeHotelFrontDeskStream(hotelSlugForStream, (event) => {
        if (event?.type === 'HOTEL_UPDATED') {
          void revalidateSession();
          return;
        }
        loadPolicies();
      });
    }
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [user, isRole, currentHotelSlug, revalidateSession]);
  useEffect(() => {
    if (!isFd) return;
    const onCount = (e: Event) => {
      const detail = (e as CustomEvent<number>).detail;
      if (typeof detail === 'number') setFdUnreadCount(detail);
    };
    window.addEventListener('fd-unread-count', onCount);
    return () => window.removeEventListener('fd-unread-count', onCount);
  }, [isFd]);

  // Notifications for this specific active role (strictly within 48 hours)
  const nowMsForNotifs = Date.now();
  const roleNotifications = (state.notifications ?? []).filter(
    (n) => (!roleId || n.roleId === roleId) && isStoreNotificationFresh(n, nowMsForNotifs),
  );
  const storeUnreadCount = roleNotifications.filter((n) => !n.read).length;

  // Live backend GM escalation notifications (Front Desk escalations + Supervisor task escalations)
  const [gmBackendNotifs, setGmBackendNotifs] = useState<HotelNotificationDto[]>([]);
  const seenGmEscIdsRef = useRef<Set<number>>(new Set());
  const gmEscInitializedRef = useRef(false);

  const unreadCount = isFd
    ? fdUnreadCount
    : gm
      ? storeUnreadCount + gmBackendNotifs.length
      : storeUnreadCount;

  const [headsUpNotif, setHeadsUpNotif] = useState<HeadsUpNotification | null>(null);
  const seenStaffPopupIdsRef = useRef<Set<string>>(new Set());
  const staffPopupInitializedRef = useRef(false);
  const hotelSoundRef = useRef<HotelNotificationSoundDto | null>(null);
  const [trayMuted, setTrayMuted] = useState<boolean>(() => isDesktopNotificationsMuted());
  const isSoundMuted = state.soundEnabled === false || trayMuted;
  const isSoundMutedRef = useRef(isSoundMuted);

  useEffect(() => {
    isSoundMutedRef.current = isSoundMuted;
    if (isSoundMuted) {
      stopActiveNotificationAudio();
    }
  }, [isSoundMuted]);

  useEffect(() => {
    return subscribeDesktopMuteChange((muted) => {
      setTrayMuted(muted);
      if (muted) {
        stopActiveNotificationAudio();
      }
    });
  }, []);

  useEffect(() => {
    if (!isRole || isFd) return;
    const slug = currentHotelSlug || user?.hotelSlug;
    if (!slug) return;
    let active = true;
    const loadSound = () => {
      void fetchHotelNotificationSound(slug)
        .then((cfg) => {
          if (active) hotelSoundRef.current = cfg;
        })
        .catch(() => {});
    };
    loadSound();
    const unsub = subscribeHotelFrontDeskStream(slug, (ev) => {
      if (ev?.type === 'NOTIFICATION_SOUND_UPDATED') {
        loadSound();
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [isRole, isFd, currentHotelSlug, user?.hotelSlug]);

  useEffect(() => {
    if (!gm) return;
    const slug = currentHotelSlug || user?.hotelSlug;
    if (!slug) return;
    let active = true;

    const isGmEscalation = (n: HotelNotificationDto) => {
      const cat = (n.category || '').toUpperCase();
      const tab = (n.actionTab || '').toLowerCase();
      return (
        cat.includes('ESCALATION') ||
        tab === 'escalations' ||
        (n.title || '').toLowerCase().includes('escalat')
      );
    };

    const loadGmEscalations = async () => {
      try {
        const list = await fetchHotelNotifications(slug);
        if (!active) return;
        const escs = list.filter(isGmEscalation);
        setGmBackendNotifs(escs);

        if (!gmEscInitializedRef.current) {
          escs.forEach((n) => seenGmEscIdsRef.current.add(n.id));
          gmEscInitializedRef.current = true;
          return;
        }

        const unseen = escs.filter((n) => !seenGmEscIdsRef.current.has(n.id));
        if (unseen.length > 0) {
          unseen.forEach((n) => seenGmEscIdsRef.current.add(n.id));
          const newest = unseen[0];
          const muted = isSoundMutedRef.current || isDesktopNotificationsMuted();
          let playedInApp = false;
          if (!muted) {
            const cfg = hotelSoundRef.current;
            playedInApp = await playConfiguredNotificationSound(
              cfg?.soundId || 'chime',
              resolveNotificationAudioUrl(cfg?.customSoundUrl),
            );
          }
          const escTitle = newest.title || 'SLA Escalation Alert';
          const escBody = newest.message || 'An item has been escalated for General Manager attention.';
          const escTime = formatToastTimestamp(newest.createdAt);
          if (isTauriApp()) {
            await sendDesktopNotification({
              dedupeKey: `gm-esc-${newest.id}`,
              title: escTitle,
              body: escBody,
              kind: 'escalation',
              badge: 'Escalation',
              timestamp: escTime,
              hotelLogo: resolvedHotelLogo,
              hotelName: user?.hotelName || currentHotelName || null,
              theme: isLight ? 'light' : 'dark',
              silent: muted || isDesktopNotificationsMuted() || playedInApp,
              action: {
                slug,
                tab: 'front-desk-ops',
                requestId: newest.requestId ?? undefined,
                kind: 'escalation',
              },
            });
          } else {
            setHeadsUpNotif({
              id: `gm-esc-${newest.id}`,
              title: escTitle,
              message: escBody,
              kind: 'escalation',
              badge: 'Escalation',
              timestamp: escTime,
              hotelLogo: resolvedHotelLogo,
              hotelName: user?.hotelName || currentHotelName || null,
              onTap: () => {
                setHeadsUpNotif(null);
                void markHotelNotificationRead(slug, newest.id).then(() => {
                  setGmBackendNotifs((prev) => prev.filter((item) => item.id !== newest.id));
                }).catch(() => {});
                window.dispatchEvent(new CustomEvent('gm-open-escalations'));
              },
              onDismiss: () => {
                setHeadsUpNotif(null);
                void markHotelNotificationRead(slug, newest.id).then(() => {
                  setGmBackendNotifs((prev) => prev.filter((item) => item.id !== newest.id));
                }).catch(() => {});
              },
              onMinimize: () => setHeadsUpNotif(null),
            });
          }
        }
      } catch {
        // Ignore transient network errors
      }
    };

    void loadGmEscalations();
    const onStream = (ev?: { type?: string }) => {
      if (document.visibilityState !== 'visible' && !shouldRunRealtimeWhileHidden()) return;
      const t = (ev?.type || '').toUpperCase();
      if (!t || t.includes('ESCALAT') || t.startsWith('NOTIFICATIONS_') || t === 'REQUEST_ESCALATE') {
        void loadGmEscalations();
      }
    };
    const unsub = subscribeHotelFrontDeskStream(slug, onStream);
    return () => {
      active = false;
      unsub();
    };
  }, [gm, currentHotelSlug, user?.hotelSlug]);

  useEffect(() => {
    if (!isRole || isFd) return;
    void ensureDesktopNotificationPermission();
    return subscribeDesktopNotificationClicks((action) => {
      if (action.tab === 'notifications') {
        setNotifDropdownOpen(true);
      }
    });
  }, [isRole, isFd, setNotifDropdownOpen]);

  useEffect(() => {
    if (!isRole || isFd) return;
    const unread = roleNotifications.filter((n) => !n.read);
    if (!staffPopupInitializedRef.current) {
      unread.forEach((n) => seenStaffPopupIdsRef.current.add(n.id));
      staffPopupInitializedRef.current = true;
      return;
    }
    const newest = unread.find((n) => !seenStaffPopupIdsRef.current.has(n.id));
    if (newest) {
      unread.forEach((n) => seenStaffPopupIdsRef.current.add(n.id));
      const isAlert = isTopBarSafetyAlert(newest);
      const isRouting = /rout|assign|transfer/i.test(`${newest.title} ${newest.message ?? ''}`);
      const staffKind = isAlert ? 'alert' : isRouting ? 'routing' : newest.itemId ? 'task' : 'request';
      const staffBadge = isAlert
        ? 'Urgent Alert'
        : isRouting
          ? 'Routing'
          : role?.name || 'Operations';
      const staffTime = formatToastTimestamp(newest.createdAtMs ?? newest.timestamp);
      void (async () => {
        const cfg = hotelSoundRef.current;
        const muted = isSoundMutedRef.current || isDesktopNotificationsMuted();
        let playedInApp = false;
        if (!muted) {
          playedInApp = await playConfiguredNotificationSound(
            cfg?.soundId || 'chime',
            resolveNotificationAudioUrl(cfg?.customSoundUrl),
          );
        }
        if (isTauriApp()) {
          await sendDesktopNotification({
            dedupeKey: `staff-${newest.id}`,
            title: newest.title || (isAlert ? 'Safety Alert' : newest.itemId ? 'Staff Task Update' : 'Operations Update'),
            body: newest.message || 'Click to review the update.',
            kind: staffKind,
            badge: staffBadge,
            timestamp: staffTime,
            hotelLogo: resolvedHotelLogo,
            hotelName: user?.hotelName || currentHotelName || null,
            theme: isLight ? 'light' : 'dark',
            silent: muted || isDesktopNotificationsMuted() || playedInApp,
            action: { tab: 'notifications', kind: staffKind },
          });
        }
      })();
      if (!isTauriApp()) {
        setHeadsUpNotif({
          id: `staff-${newest.id}`,
          title: newest.title,
          message: newest.message ?? '',
          kind: staffKind,
          badge: staffBadge,
          timestamp: staffTime,
          hotelLogo: resolvedHotelLogo,
          hotelName: user?.hotelName || currentHotelName || null,
          onTap: () => {
            setHeadsUpNotif(null);
            markNotificationRead(newest.id);
            setNotifDropdownOpen(true);
          },
          onDismiss: () => {
            setHeadsUpNotif(null);
            markNotificationRead(newest.id);
          },
          onMinimize: () => setHeadsUpNotif(null),
        });
      }
    }
  }, [isRole, isFd, roleNotifications, markNotificationRead, setNotifDropdownOpen]);

  // Close notification & profile popovers on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotifDropdownOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setProfileCardOpen(false);
      }
    }
    if (notifDropdownOpen || profileCardOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [notifDropdownOpen, profileCardOpen]);

  async function handleLogoutConfirm() {
    setLogoutModalOpen(false);
    await logout();
    router.replace('/login');
  }

  return (
    <>
      <header className="sticky top-0 z-40 shrink-0 border-b border-white/[0.06] bg-ink-950/80 backdrop-blur-xl">
        <div
          className={cn(
            "mx-auto flex items-center justify-between gap-3",
            isFd || isDispatcherSupervisor
              ? "max-w-[1720px] px-3 sm:px-6 lg:px-9 py-2 min-h-[58px]"
              : gm
                ? "max-w-[1600px] px-3 sm:px-6 lg:px-9 py-2 min-h-[58px]"
                : "max-w-[94rem] px-4 sm:px-6 lg:px-9 py-2 min-h-[58px]"
          )}
        >
          {(isFd || isDispatcherSupervisor || gm) && onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              className="lg:hidden h-10 w-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-mist-200 hover:text-white hover:bg-white/10 active:scale-95 transition shrink-0 cursor-pointer"
              aria-label="Open navigation sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}

          {/* Brand & Home Navigation */}
          <Link
            href="/"
            className="flex items-center gap-3 min-w-0 transition-opacity hover:opacity-90"
            title={isRole ? `${currentHotelName || 'Helloreception'} · View Public Website` : 'Helloreception · View Public Website'}
          >
            <span
              className={cn(
                "shrink-0 overflow-hidden flex items-center justify-center",
                isRole && isCustomImageLogo(resolvedHotelLogo)
                  ? "h-10 w-10"
                  : "icon-tile h-10 w-10 rounded-xl"
              )}
              style={isRole && isCustomImageLogo(resolvedHotelLogo) ? undefined : accentVars(role ?? HOME_ACCENT)}
            >
              {isRole ? (
                <HotelLogo
                  logo={resolvedHotelLogo}
                  alt={currentHotelName || 'Hotel logo'}
                  iconClassName="h-[22px] w-[22px]"
                />
              ) : (
                <Hotel className="h-[22px] w-[22px]" aria-hidden />
              )}
            </span>
            <span className="leading-tight min-w-0">
              <span className="flex items-center gap-2 min-w-0">
                <span className="block font-display text-base sm:text-lg leading-snug text-white truncate">
                  {currentHotelName || 'The Grand ADP'}
                </span>
                {!(isFd || isDispatcherSupervisor || gm) && currentHotelSlug && currentHotelSlug !== 'grand-adp' && (
                  <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/40">
                    {currentHotelSlug}
                  </span>
                )}
              </span>
              <span className="block uppercase text-mist-400 truncate text-[10px] tracking-[0.2em]">
                {isFd
                  ? 'Front Desk'
                  : isDispatcherSupervisor
                    ? 'Supervisor'
                    : gm
                      ? 'General Manager'
                      : isRole
                        ? `${role?.name} Portal`
                        : 'Resort · Staff Portals'}
              </span>
            </span>
          </Link>

          {/* Right Header Content */}
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            {isRole && staff ? (
              /* Authentic Employee Account Header (exact order: Bell -> Theme -> Language -> Profile) */
              <div className="flex items-center gap-2 sm:gap-3">
                {/* 1. Notifications Bell with Popover */}
                <div className="relative" ref={notifRef}>
                  <button
                    type="button"
                    onClick={() => {
                      if (isFd) {
                        window.dispatchEvent(new CustomEvent('fd-open-notifications-drawer'));
                        return;
                      }
                      setNotifDropdownOpen(!notifDropdownOpen);
                      setProfileCardOpen(false);
                    }}
                    className="relative grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-mist-300 transition-colors hover:border-white/20 hover:bg-white/[0.08] hover:text-white"
                    title="In-app role notifications"
                    aria-label={`Notifications, ${unreadCount} unread`}
                  >
                    <Bell className="h-[18px] w-[18px]" aria-hidden />
                    {unreadCount > 0 && (
                      <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white shadow-sm animate-pulse">
                        {unreadCount}
                      </span>
                    )}
                  </button>

                  {/* Desktop Notification Popover Dropdown (GM & other roles) */}
                  {notifDropdownOpen && (
                    <div className="hidden lg:block absolute right-0 top-full mt-2 w-96 rounded-2xl border border-white/10 bg-ink-900/95 p-4 shadow-2xl backdrop-blur-2xl z-50">
                      <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-white">Notifications</h3>
                          {unreadCount > 0 && (
                            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                              {unreadCount} unread
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {roleNotifications.length > 0 && (
                            <button
                              type="button"
                              onClick={() => clearAllNotifications(roleId ?? undefined)}
                              className="text-[11px] text-mist-400 hover:text-white transition-colors"
                            >
                              Clear
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setNotifDropdownOpen(false)}
                            className="text-mist-400 hover:text-white"
                          >
                            <X className="h-4 w-4" aria-hidden />
                          </button>
                        </div>
                      </div>

                      <div className="mt-2.5 max-h-72 space-y-2 overflow-y-auto no-scrollbar">
                        {gm && gmBackendNotifs.map((esc) => (
                          <div
                            key={`gm-esc-${esc.id}`}
                            onClick={() => {
                              const slug = currentHotelSlug || user?.hotelSlug;
                              if (slug) {
                                void markHotelNotificationRead(slug, esc.id)
                                  .then(() => setGmBackendNotifs((prev) => prev.filter((n) => n.id !== esc.id)))
                                  .catch(() => {});
                              }
                              setNotifDropdownOpen(false);
                              window.dispatchEvent(new CustomEvent('gm-open-escalations'));
                            }}
                            className="flex items-start justify-between gap-2.5 rounded-xl p-2.5 transition-colors text-left bg-amber-500/10 text-white border border-amber-400/35 hover:bg-amber-500/20 cursor-pointer"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-semibold text-amber-300 truncate">{esc.title || 'GM Escalation'}</p>
                                <span className="text-[10px] text-amber-200/80 shrink-0">
                                  {esc.roomNumber ? `Room ${esc.roomNumber}` : 'Escalated'}
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-mist-200 leading-snug">{esc.message}</p>
                            </div>
                          </div>
                        ))}
                        {roleNotifications.length === 0 && (!gm || gmBackendNotifs.length === 0) ? (
                          <p className="py-5 text-center text-xs text-mist-400">No new notifications for your shift.</p>
                        ) : (
                          roleNotifications.map((notif) => (
                            <div
                              key={notif.id}
                              className={cn(
                                'flex items-start justify-between gap-2.5 rounded-xl p-2.5 transition-colors text-left',
                                notif.read ? 'bg-white/[0.02] text-mist-300' : 'bg-white/[0.06] text-white border border-white/10',
                              )}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-xs font-semibold truncate">{notif.title}</p>
                                  <span className="text-[10px] text-mist-400 shrink-0">{notif.timestamp}</span>
                                </div>
                                <p className="mt-0.5 text-xs text-mist-300 leading-snug">{notif.message}</p>
                              </div>
                              {!notif.read && (
                                <button
                                  type="button"
                                  onClick={() => markNotificationRead(notif.id)}
                                  className="shrink-0 text-mist-400 hover:text-emerald-400 p-1"
                                  title="Mark as read"
                                >
                                  <Check className="h-3.5 w-3.5" aria-hidden />
                                </button>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. Light Mode / Dark Mode Toggle (Desktop only; moved into mobile Profile -> Settings) */}
                <button
                  type="button"
                  onClick={() => setTheme(isLight ? 'dark' : 'light')}
                  className="hidden lg:grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-mist-300 transition-colors hover:border-white/20 hover:bg-white/[0.08] hover:text-white"
                  title={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
                  aria-label="Toggle theme"
                >
                  {isLight ? <Moon className="h-[18px] w-[18px]" aria-hidden /> : <Sun className="h-[18px] w-[18px]" aria-hidden />}
                </button>

                {/* 3. Language Selector (Desktop only; moved into mobile Profile -> Settings) */}
                <div className="hidden lg:block">
                  <LanguageSelector
                    isLight={isLight}
                    variant="pill"
                  />
                </div>

                {/* Gesture Guide Emoji Button (Only emoji, no text) - hidden in Department Dispatcher / Supervisor portal */}
                {!shouldHideGestureButton && (
                  <button
                    type="button"
                    onClick={() => setGestureGuideOpen(true)}
                    className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-base transition-all hover:border-amber-400/40 hover:bg-amber-400/10 hover:scale-105 active:scale-95 cursor-pointer"
                    title="Gesture & Keyboard Shortcuts"
                    aria-label="Gesture and keyboard shortcut instructions"
                  >
                    🖐️
                  </button>
                )}

                {/* 4. Profile Button / Avatar (extreme far-right edge; hidden on mobile for Front Desk, Supervisor & GM — moved to sidebar drawer) */}
                <div className={cn('relative', (isFd || isDispatcherSupervisor || gm) && 'hidden lg:block')} ref={profileRef}>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileCardOpen(!profileCardOpen);
                      setNotifDropdownOpen(false);
                    }}
                    className={cn(
                      'flex items-center gap-2.5 py-1 pl-1.5 pr-3 rounded-full border shadow-inner transition-all text-left focus:outline-none focus:ring-2 focus:ring-amber-400/30 cursor-pointer',
                      profileCardOpen
                        ? isLight
                          ? 'border-amber-400 bg-white shadow-md'
                          : 'border-amber-400/50 bg-white/[0.1] shadow-lg shadow-amber-400/10'
                        : isLight
                          ? 'border-slate-300 bg-white hover:border-slate-400'
                          : 'border-white/10 bg-white/[0.04] hover:border-white/20 hover:bg-white/[0.08]'
                    )}
                    style={isLight ? { backgroundColor: '#ffffff' } : undefined}
                    title="Click to view logged-in profile & role authority policies"
                    aria-expanded={profileCardOpen}
                  >
                    <div
                      className="grid h-8 w-8 place-items-center rounded-full text-xs font-bold text-white shadow-sm shrink-0"
                      style={{
                        background: `linear-gradient(135deg, rgb(${role?.accent ?? '52 211 153'}), rgb(${role?.accent2 ?? '16 185 129'}))`,
                      }}
                    >
                      {staff.name
                        .split(' ')
                        .map((n: string) => n[0])
                        .join('')
                        .slice(0, 2)}
                    </div>
                    <div className="hidden text-left sm:block">
                      <p
                        className="text-xs font-bold leading-tight flex items-center gap-1"
                        style={{ color: isLight ? '#0f172a' : '#ffffff' }}
                      >
                        <span>{staff.name}</span>
                        <ChevronDown
                          className={cn(
                            'h-3 w-3 transition-transform duration-200',
                            profileCardOpen
                              ? isLight ? 'rotate-180 text-amber-600' : 'rotate-180 text-amber-300'
                              : isLight ? 'text-slate-500' : 'text-mist-400'
                          )}
                        />
                      </p>
                      <p
                        className="text-[10px] leading-tight font-medium"
                        style={{ color: isLight ? '#334155' : '#94a3b8' }}
                      >
                        {role?.name}
                      </p>
                    </div>
                    <span className="h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-emerald-400/20" title="Active on duty" />
                  </button>

                  {/* Profile Details Dropdown Card */}
                  {profileCardOpen && (
                    <div
                      className={cn(
                        'staff-profile-card absolute right-0 top-full mt-2 w-84 sm:w-96 rounded-3xl p-5 z-50 animate-in fade-in zoom-in-95 duration-150 backdrop-blur-2xl shadow-2xl overflow-hidden border-2',
                        isLight
                          ? 'border-slate-300 shadow-[0_25px_60px_-15px_rgba(1,31,75,0.18)]'
                          : 'border-slate-600/90 shadow-[0_25px_60px_-10px_rgba(0,0,0,0.95),0_0_0_1px_rgba(255,255,255,0.15)] ring-1 ring-amber-400/30'
                      )}
                      style={{
                        backgroundColor: isLight ? '#ffffff' : '#121a2e',
                        color: isLight ? '#0f172a' : '#ffffff',
                      }}
                    >
                      {/* Top ambient luxury highlight line */}
                      <div className="absolute top-0 left-6 right-6 h-[2px] bg-gradient-to-r from-transparent via-amber-400/60 to-transparent" />

                      {/* Card Header with Avatar & Online Badge */}
                      <div
                        className="flex items-start justify-between pb-4 border-b"
                        style={{ borderColor: isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.15)' }}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className="grid h-12 w-12 place-items-center rounded-2xl text-base font-bold text-white shadow-md border shrink-0"
                            style={{
                              background: `linear-gradient(135deg, rgb(${role?.accent ?? '52 211 153'}), rgb(${role?.accent2 ?? '16 185 129'}))`,
                              borderColor: isLight ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.2)',
                            }}
                          >
                            {staff.name
                              .split(' ')
                              .map((n: string) => n[0])
                              .join('')
                              .slice(0, 2)}
                          </div>
                          <div className="min-w-0">
                            <h3
                              className="font-display text-base font-bold truncate tracking-tight"
                              style={{ color: isLight ? '#0f172a' : '#ffffff' }}
                            >
                              {staff.name}
                            </h3>
                            <p
                              className="text-xs truncate font-semibold profile-dept-text mt-0.5"
                              style={{ color: isLight ? '#1e40af' : '#93c5fd' }}
                            >
                              {role?.name || 'Staff'}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setProfileCardOpen(false)}
                          className={cn(
                            'rounded-xl p-1.5 transition-colors cursor-pointer',
                            isLight
                              ? 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                              : 'text-slate-300 hover:bg-white/10 hover:text-white'
                          )}
                          title="Close profile card"
                        >
                          <X className="h-4 w-4" aria-hidden />
                        </button>
                      </div>

                      <dl className="my-4 space-y-2.5 text-xs">
                        {([
                          ['Employee ID', staff.employeeId],
                          ['Department', staff.department],
                          ['Gender', formatGenderLabel(user?.gender)],
                          ['Work Email', staff.email],
                        ] as const).filter(([, value]) => Boolean(value?.trim())).map(([label, value]) => (
                          <div key={label} className="flex items-start justify-between gap-4">
                            <dt className={isLight ? 'text-slate-500' : 'text-mist-400'}>{label}</dt>
                            <dd className="text-right font-medium break-all">{value}</dd>
                          </div>
                        ))}
                      </dl>
                      {/* Conditional Policies & Authority Card (only when policies exist for this role) + Sign Out */}
                      <div
                        className="pt-2 space-y-2 border-t"
                        style={{ borderColor: isLight ? '#e2e8f0' : 'rgba(51, 65, 85, 0.8)' }}
                      >
                        {myPolicies.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setProfileCardOpen(false);
                              setPoliciesModalOpen(true);
                            }}
                            className={cn(
                              'w-full flex items-center justify-between p-3 rounded-2xl border transition text-left group shadow-sm cursor-pointer',
                              isLight
                                ? 'border-amber-300 hover:border-amber-400 hover:bg-amber-100/70'
                                : 'border-amber-400/50 bg-gradient-to-r from-amber-500/20 to-amber-600/10 hover:from-amber-500/30 hover:to-amber-600/20 text-white shadow-amber-400/10'
                            )}
                            style={isLight ? { backgroundColor: '#fffbeb' } : undefined}
                            title="View published service policies and authority"
                          >
                            <div className="flex items-center gap-2.5">
                              <div
                                className="grid h-8 w-8 place-items-center rounded-xl border shrink-0"
                                style={{
                                  backgroundColor: isLight ? '#fef3c7' : 'rgba(251, 191, 36, 0.25)',
                                  color: isLight ? '#b45309' : '#fcd34d',
                                  borderColor: isLight ? '#fde68a' : 'rgba(251, 191, 36, 0.5)',
                                }}
                              >
                                <ShieldCheck className="h-4 w-4" aria-hidden />
                              </div>
                              <div>
                                <p
                                  className="text-xs font-bold transition-colors"
                                  style={{ color: isLight ? '#78350f' : '#ffffff' }}
                                >
                                  Service Policies &amp; Authority
                                </p>
                                <p
                                  className="text-[10px]"
                                  style={{ color: isLight ? '#92400e' : 'rgba(252, 211, 77, 0.9)' }}
                                >
                                  {myPolicies.length} published {myPolicies.length === 1 ? 'policy' : 'policies'}
                                </p>
                              </div>
                            </div>
                            <ArrowUpRight
                              className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                              style={{ color: isLight ? '#b45309' : '#fcd34d' }}
                            />
                          </button>
                        )}

                        {/* Front Desk Desktop Only: Settings button directly above Sign Out */}
                        {isFd && (
                          <button
                            type="button"
                            onClick={() => {
                              setProfileCardOpen(false);
                              setFdSettingsModalOpen(true);
                            }}
                            className={cn(
                              'w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-semibold border transition cursor-pointer',
                              isLight
                                ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                                : 'border-amber-400/35 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 hover:text-white'
                            )}
                          >
                            <Settings className="h-3.5 w-3.5" aria-hidden />
                            <span>Settings</span>
                          </button>
                        )}

                        {/* General Manager Desktop: My Hotel QR Code button directly above Sign Out */}
                        {gm && (
                          <button
                            type="button"
                            onClick={() => {
                              setProfileCardOpen(false);
                              setGmQrModalOpen(true);
                            }}
                            className={cn(
                              'w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-semibold border transition cursor-pointer',
                              isLight
                                ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                                : 'border-amber-400/35 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 hover:text-white'
                            )}
                          >
                            <QrCode className="h-3.5 w-3.5" aria-hidden />
                            <span>My Hotel QR Code</span>
                          </button>
                        )}

                        {/* Sign out link inside profile card */}
                        <button
                          type="button"
                          onClick={() => {
                            setProfileCardOpen(false);
                            setLogoutModalOpen(true);
                          }}
                          className={cn(
                            'w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-semibold border transition cursor-pointer',
                            isLight
                              ? 'border-rose-200 hover:bg-rose-100'
                              : 'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 hover:text-white'
                          )}
                          style={isLight ? { backgroundColor: '#fff1f2', color: '#be123c' } : undefined}
                        >
                          <LogOut className="h-3.5 w-3.5" aria-hidden />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

              </div>
            ) : (
              /* Public / Portal Login View Controls */
              <div className="flex items-center gap-2">
                <LanguageSelector isLight={isLight} variant="compact" />
                <button
                  type="button"
                  onClick={() => setTheme(isLight ? 'dark' : 'light')}
                  className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-mist-300 transition-colors hover:border-white/20 hover:bg-white/[0.08] hover:text-white"
                  title={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
                  aria-label="Toggle theme"
                >
                  {isLight ? <Moon className="h-4 w-4" aria-hidden /> : <Sun className="h-4 w-4" aria-hidden />}
                </button>
                <Button size="sm" variant="subtle" iconLeft={RotateCcw} onClick={reset} title="Reset demo data to initial state">
                  <span className="hidden md:inline">{t('common.clear')}</span>
                  <span className="sr-only md:hidden">{t('common.clear')}</span>
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* The 9-Role Switcher Rail is ONLY rendered when active === 'home' (/login) */}
        {!isRole && showRail && (
          <nav aria-label="Switch staff portal" className="border-t border-white/[0.05]">
            <div className="no-scrollbar mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 py-2 sm:px-6">
              <Link href="/login" className="rail-chip" style={accentVars(HOME_ACCENT)} aria-current={active === 'home' ? 'page' : undefined}>
                <House className="h-3.5 w-3.5" aria-hidden />
                Staff Login
              </Link>
              <span className="mx-1 h-4 w-px flex-none bg-white/10" aria-hidden />
              {roles.map((r) => {
                const Icon = r.icon;
                return (
                  <Link
                    key={r.id}
                    href={r.path}
                    className="rail-chip"
                    style={accentVars(r)}
                    aria-current={(active as string) === r.id ? 'page' : undefined}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden />
                    {r.short}
                  </Link>
                );
              })}
              <span className="mx-1 h-4 w-px flex-none bg-white/10" aria-hidden />
              {quickLinks.map((link) => {
                const Icon = link.icon;
                return (
                  <Link
                    key={link.id}
                    href={link.href}
                    className="rail-chip"
                    style={accentVars(link)}
                    aria-current={active === link.id ? 'page' : undefined}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden />
                    {link.short}
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
        {/* Mobile Slide-Down Notification Sheet (exact match to Guest Portal — drops from bottom of top bar) */}
        {isRole && !isFd && notifDropdownOpen && (
          <div className="absolute inset-x-0 top-full z-50 h-[100dvh] lg:hidden">
            <button
              type="button"
              aria-label="Close notifications"
              onClick={() => setNotifDropdownOpen(false)}
              className="absolute inset-0 h-full w-full bg-black/40 animate-fade-in"
            />
            <section
              role="dialog"
              aria-label="Notifications"
              className="absolute inset-x-0 top-0 flex max-h-[35dvh] w-full flex-col rounded-b-2xl border border-t-0 border-white/10 bg-ink-950/95 text-white shadow-xl backdrop-blur-2xl animate-slide-down"
            >
              <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pt-3 pb-2 space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white">Notifications</h2>
                  {roleNotifications.length > 0 && (
                    <button
                      type="button"
                      onClick={() => clearAllNotifications(roleId ?? undefined)}
                      className="text-[11px] font-semibold text-mist-400 hover:text-white"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {roleNotifications.length === 0 && (!gm || gmBackendNotifs.length === 0) ? (
                  <p className="flex items-center gap-2 py-3 text-xs text-mist-400">
                    <Bell className="h-3.5 w-3.5" /> No notifications yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {gm && gmBackendNotifs.map((esc) => (
                      <div
                        key={`gm-esc-mobile-${esc.id}`}
                        onClick={() => {
                          const slug = currentHotelSlug || user?.hotelSlug;
                          if (slug) {
                            void markHotelNotificationRead(slug, esc.id)
                              .then(() => setGmBackendNotifs((prev) => prev.filter((n) => n.id !== esc.id)))
                              .catch(() => {});
                          }
                          setNotifDropdownOpen(false);
                          window.dispatchEvent(new CustomEvent('gm-open-escalations'));
                        }}
                        className="flex items-start gap-2.5 rounded-xl border border-amber-400/35 bg-amber-500/10 p-2.5 text-left text-white cursor-pointer"
                      >
                        <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-400" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-amber-300 truncate">{esc.title || 'GM Escalation'}</p>
                          <p className="mt-0.5 text-[11px] text-mist-200 leading-snug">{esc.message}</p>
                        </div>
                      </div>
                    ))}
                    {roleNotifications.map((notif) => (
                      <SwipeableNotificationItem
                        key={notif.id}
                        onDismiss={() => markNotificationRead(notif.id)}
                      >
                        <div
                          className={cn(
                            'flex items-start gap-2.5 rounded-xl border p-2.5 text-left',
                            notif.read
                              ? 'border-white/5 bg-white/[0.02] text-mist-300'
                              : 'border-amber-400/25 bg-white/[0.06] text-white',
                          )}
                        >
                          <span
                            className={cn(
                              'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                              notif.read ? 'bg-white/15' : 'bg-amber-400',
                            )}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold truncate">{notif.title}</p>
                            <p className="mt-0.5 text-[11px] text-mist-300 leading-snug">{notif.message}</p>
                            <p className="mt-1 text-[10px] text-mist-400">{notif.timestamp}</p>
                          </div>
                        </div>
                      </SwipeableNotificationItem>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

      </header>

      {/* Realistic Logout Confirmation Modal */}
      {logoutModalOpen && staff && (
        <div onClick={gm ? dismissOutside(() => setLogoutModalOpen(false)) : undefined} className="fixed inset-0 z-[130] flex h-screen w-screen items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-ink-900 p-6 text-white shadow-2xl">
            <div className="flex items-start gap-4">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-rose-400/30 bg-rose-500/10 text-rose-400">
                <LogOut className="h-6 w-6" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-lg text-white">Sign out of employee session?</h3>
                <p className="mt-1 text-xs text-mist-300">
                  You are currently logged in as <strong className="text-white">{staff.name}</strong> ({role?.name}).
                </p>
                <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-mist-300 space-y-1">
                  {staff.employeeId && <p><span className="text-mist-400">Employee ID:</span> {staff.employeeId}</p>}

                  <p className="text-[11px] text-mist-400 mt-1">Unsaved client-side inputs will be stored in your browser session.</p>
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => setLogoutModalOpen(false)}
                className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-mist-200 hover:border-white/20 hover:bg-white/[0.08] hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleLogoutConfirm}
                className="rounded-xl border border-rose-400/40 bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-rose-600/30 hover:bg-rose-500 transition-colors"
              >
                Confirm Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Published Role Policies Viewer Modal */}
      {gm && (
        <HotelQrCodeModal
          isOpen={gmQrModalOpen}
          onClose={() => setGmQrModalOpen(false)}
        />
      )}
      {isFd && (
        <FrontDeskSettingsModal
          isOpen={fdSettingsModalOpen}
          onClose={() => setFdSettingsModalOpen(false)}
        />
      )}
      {policiesModalOpen && myPolicies.length > 0 && (
        <RolePoliciesViewerModal
          isOpen={policiesModalOpen}
          onClose={() => setPoliciesModalOpen(false)}
          policies={myPolicies}
          roleLabel={role?.name || user?.role || 'Staff'}
          isLight={isLight}
        />
      )}
      {/* Reusable Gesture & Shortcut Guide Modal */}
      {!shouldHideGestureButton && (
        <GestureGuideModal
          isOpen={gestureGuideOpen}
          onClose={() => setGestureGuideOpen(false)}
        />
      )}
      {isRole && !isFd && (
        <>
          <MobileHeadsUpBanner notification={headsUpNotif} isLight={isLight} />
          <DesktopFloatingToast notification={headsUpNotif} isLight={isLight} />
        </>
      )}
    </>
  );
}
