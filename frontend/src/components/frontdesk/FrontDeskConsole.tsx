'use client';

import './frontdesk.css';
import { useLayoutEffect, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import { HotelLogo, isCustomImageLogo } from '@/components/shared/HotelLogo';
import { PortalSettingsModal } from '@/components/shared/PortalSettingsModal';
import {
  Activity,
  BedDouble,
  LayoutDashboard,
  Inbox,
  KeyRound,
  Landmark,
  LogIn,
  LogOut,
  PackageSearch,
  UserCheck,
  Crown,
  Bell,
  BellRing,
  BookOpen,
  ShieldAlert,
  User,
  Layers,
  X,
  Check,
  Radio,
  Menu,
  ArrowLeft,
  CircleAlert,
  ArrowUpRight,
  Calendar,
  Clock,
  CheckCircle2,
  Settings,
  Sparkles,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from 'lucide-react';
import {
  formatTimeFromMs,
  getVisibleDefaultTones,
  loadCustomTones,
  playAlarmTone,
  playConfiguredNotificationSound,
  stopActiveNotificationAudio,
  unlockAlarmAudio,
  type AlarmToneId,
} from '@/lib/alarmTone';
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
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Panel';
import { FeedList, type FeedEntryItem } from '@/components/shared/FeedList';
import { parseStayDateIso } from '@/lib/frontDesk';
import { FrontDeskLostFoundPanel } from '@/components/frontdesk/FrontDeskLostFoundPanel';
import { NotificationsPanel } from '@/components/frontdesk/NotificationsPanel';
import { StaffProfilePanel } from '@/components/frontdesk/StaffProfilePanel';
import { RequestsPanel, isDone, needsAction, type RequestCategory, type RequestSourceTab } from '@/components/frontdesk/RequestsPanel';
import { RoomsPanel } from '@/components/frontdesk/RoomsPanel';
import { StaysPanel } from '@/components/frontdesk/StaysPanel';
import { GuestRemindersPanel, type ReminderTab } from '@/components/frontdesk/GuestRemindersPanel';
import { VipPreviewPanel } from '@/components/frontdesk/VipPreviewPanel';
import type { FocusedVipTarget } from '@/components/vip/VipGuestsBoard';
import { FrontDeskPoliciesPanel } from '@/components/frontdesk/FrontDeskPoliciesPanel';
import { FrontDeskMobileDashboard } from '@/components/frontdesk/FrontDeskMobileDashboard';
import { CountUp, spotlight } from '@/lib/gestures';
import { getComputedRoomsAndFloors } from '@/lib/inventoryRooms';
import { useServiceVisibility } from '@/lib/useServiceVisibility';
import {
  fetchHotelFrontDeskRequests,
  fetchHotelNotifications,
  isFrontDeskRequestDone,
  markHotelNotificationRead,
  markHotelSectionNotificationsRead,
  subscribeHotelFrontDeskStream,
  type HotelNotificationDto,
} from '@/lib/frontDeskRequestsApi';
import { MobileHeadsUpBanner, type HeadsUpNotification } from '@/components/shared/MobileHeadsUpBanner';
import { DesktopFloatingToast, formatToastTimestamp } from '@/components/shared/DesktopFloatingToast';
import {
  addDaysToIso,
  estimateNightlyRoomRate,
  findConflictingNextBooking,
  formatIsoToShortDate,
  formatTime24To12,
  isPastCheckoutCutoff,
  loadHotelCutoffTime,
  subscribeHotelCutoffTime,
} from '@/lib/hotelCutoff';
import { syncHotelStay } from '@/lib/hotelStaysApi';
import { isWithin48Hours } from '@/lib/notificationExpiry';
import { useDemo } from '@/lib/store';
import { useAuth } from '@/lib/authContext';
import { fetchMyPolicies, type RolePolicyDto } from '@/lib/rolePoliciesApi';
import { PinchZoomPolicyContainer, PolicyHtmlRenderer } from '@/components/shared/RolePolicyViewer';
import { cn, formatGenderLabel } from '@/lib/utils';

export type TabId =
  | 'dashboard'
  | 'stays'
  | 'vip'
  | 'rooms'
  | 'requests'
  | 'lostfound'
  | 'reminders'
  | 'notifications'
  | 'profile'
  | 'policies';

const DASHBOARD_TAB: { id: TabId; label: string; icon: LucideIcon } = {
  id: 'dashboard',
  label: 'Dashboard',
  icon: LayoutDashboard,
};

type StaysFilterType = 'all' | 'arrivals' | 'inhouse' | 'departures';

const TABS: Array<{ id: TabId; label: string; icon: LucideIcon; group: 'operations' | 'services' }> = [
  { id: 'stays', label: 'Stays', icon: UserCheck, group: 'operations' },
  { id: 'vip', label: 'VIP guests', icon: Crown, group: 'operations' },
  { id: 'rooms', label: 'Rooms', icon: BedDouble, group: 'operations' },
  { id: 'requests', label: 'Requests', icon: Inbox, group: 'operations' },
  { id: 'lostfound', label: 'Lost & found', icon: PackageSearch, group: 'services' },
  { id: 'reminders', label: 'Reminders', icon: Bell, group: 'services' },
];

export function FrontDeskConsole({
  isZoomed: controlledZoomed,
  onToggleZoom,
  mobileSidebarOpen,
  onCloseMobileSidebar,
}: {
  isZoomed?: boolean;
  onToggleZoom?: () => void;
  mobileSidebarOpen?: boolean;
  onCloseMobileSidebar?: () => void;
} = {}) {
  const router = useRouter();
  const { user, logout } = useAuth();
  const [sidebarPolicies, setSidebarPolicies] = useState<RolePolicyDto[]>([]);
  const [sidebarProfileModalOpen, setSidebarProfileModalOpen] = useState(false);
  const [sidebarPolicyViewerOpen, setSidebarPolicyViewerOpen] = useState(false);
  const [sidebarSettingsOpen, setSidebarSettingsOpen] = useState(false);
  const [sidebarLogoutModalOpen, setSidebarLogoutModalOpen] = useState(false);

  const {
    state,
    currentHotelSlug,
    currentHotelName,
    currentHotelLogo,
    remindersBackendConnected,
    lostFoundBackendConnected,
    syncGuestReminders,
    syncLostFound,
    updateGuestReminder,
    updateGuestReminderStatus,
    setSoundEnabled,
    fdAction,
    notify,
  } = useDemo();
  const [cutoffTime, setCutoffTime] = useState<string>(() => loadHotelCutoffTime(currentHotelSlug));
  const conflictAlertedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setCutoffTime(loadHotelCutoffTime(currentHotelSlug));
    return subscribeHotelCutoffTime(currentHotelSlug, setCutoffTime);
  }, [currentHotelSlug]);

  // Automated Overstay Auto-Extension vs. Next-Booking Conflict Alert (runs based on hotel cutoff time)
  useEffect(() => {
    const runOverstayCheck = () => {
      const stays = state.frontDesk?.stays ?? [];
      if (stays.length === 0) return;
      const now = new Date();
      const pendingExtensions: Array<{
        stayId: string;
        room: string;
        guest: string;
        newDeparture: string;
        newNights: number;
        chargeId: string;
        rate: number;
        bookingRef?: string;
        guestEmail?: string;
        guestPhone?: string;
        roomType: string;
        checkInDate?: string;
        vip?: boolean;
        idDocType?: string;
        idDocNumber?: string;
      }> = [];

      for (const stay of stays) {
        if (stay.status !== 'in_house' || !stay.departureDate) continue;
        if (!isPastCheckoutCutoff(stay.departureDate, cutoffTime, now)) continue;

        const conflict = findConflictingNextBooking(stays, stay);
        if (conflict) {
          const alertKey = `${stay.id}-${stay.departureDate}-${cutoffTime}-${conflict.id}`;
          if (!conflictAlertedKeysRef.current.has(alertKey)) {
            conflictAlertedKeysRef.current.add(alertKey);
            const title = `Overdue Check-Out Conflict — Room ${stay.room}`;
            const message = `${stay.guest} is past ${formatTime24To12(cutoffTime)} checkout while ${conflict.guest} is booked next.`;
            notify(`${title}: ${message}`);
            if (isTauriApp()) {
              void sendDesktopNotification({
                dedupeKey: `overstay-${alertKey}`,
                title,
                body: message,
                kind: 'alert',
                badge: 'Conflict Alert',
                timestamp: formatToastTimestamp(now),
                hotelLogo: currentHotelLogo,
                hotelName: currentHotelName,
                theme: state.theme === 'light' ? 'light' : 'dark',
                action: { slug: currentHotelSlug || undefined, tab: 'stays', kind: 'alert' },
              });
            }
          }
          continue;
        }

        // Case A: Room is free for subsequent days — auto-extend +1 day & add +1 day room rate
        const nextDeparture = addDaysToIso(stay.departureDate, 1);
        const chargeId = `overstay-${stay.id}-${nextDeparture}`;
        const existingLines = state.folios?.[stay.room] ?? [];
        if (existingLines.some((l) => l.id === chargeId)) continue;

        const nightlyRate = estimateNightlyRoomRate(state, stay);
        pendingExtensions.push({
          stayId: stay.id,
          room: stay.room,
          guest: stay.guest,
          newDeparture: nextDeparture,
          newNights: (stay.nights || 1) + 1,
          chargeId,
          rate: nightlyRate,
          bookingRef: stay.bookingRef,
          guestEmail: stay.guestEmail,
          guestPhone: stay.guestPhone,
          roomType: stay.roomType,
          checkInDate: stay.arrivalDate,
          vip: stay.vip,
          idDocType: stay.idDocType,
          idDocNumber: stay.idDocNumber,
        });
      }

      if (pendingExtensions.length === 0) return;

      fdAction((s) => {
        const nextStays = (s.frontDesk?.stays ?? []).map((st) => {
          const ext = pendingExtensions.find((e) => e.stayId === st.id);
          if (!ext) return st;
          return {
            ...st,
            departureDate: ext.newDeparture,
            nights: ext.newNights,
          };
        });
        const nextFolios = { ...(s.folios ?? {}) };
        for (const ext of pendingExtensions) {
          const currentLines = [...(nextFolios[ext.room] ?? [])];
          if (!currentLines.some((l) => l.id === ext.chargeId) && ext.rate > 0) {
            currentLines.push({
              id: ext.chargeId,
              label: `Overstay extension (+1 night · ${formatIsoToShortDate(ext.newDeparture)})`,
              amount: ext.rate,
              date: formatIsoToShortDate(ext.newDeparture),
              paid: false,
            });
          }
          nextFolios[ext.room] = currentLines;
        }
        return {
          next: {
            ...s,
            folios: nextFolios,
            frontDesk: {
              ...s.frontDesk!,
              stays: nextStays,
            },
          },
          message: `${pendingExtensions.length} overdue stay${pendingExtensions.length === 1 ? '' : 's'} auto-extended.`,
        };
      });

      for (const ext of pendingExtensions) {
        notify(
          `Room ${ext.room} (${ext.guest}) auto-extended +1 day to ${formatIsoToShortDate(ext.newDeparture)}${ext.rate > 0 ? ` (+₹${ext.rate} room rate added to folio).` : '.'}`,
        );
        if (currentHotelSlug) {
          void syncHotelStay(currentHotelSlug, {
            roomNumber: ext.room,
            typeFull: ext.roomType,
            guestName: ext.guest,
            guestEmail: ext.guestEmail,
            guestPhone: ext.guestPhone,
            category: 'in_house',
            checkInDate: ext.checkInDate ? formatIsoToShortDate(ext.checkInDate) : undefined,
            checkOutDate: formatIsoToShortDate(ext.newDeparture),
            nights: ext.newNights,
            duration: `${ext.newNights} Night${ext.newNights === 1 ? '' : 's'} · 1 Guest`,
            bookingRef: ext.bookingRef,
            vip: Boolean(ext.vip),
            idDocType: ext.idDocType,
            idDocNumber: ext.idDocNumber,
          }).catch(() => {});
        }
      }
    };

    runOverstayCheck();
    const timer = window.setInterval(runOverstayCheck, 60_000);
    return () => window.clearInterval(timer);
  }, [state, cutoffTime, fdAction, notify, currentHotelSlug, currentHotelLogo, currentHotelName]);
  const isDemoHotel = !currentHotelSlug || currentHotelSlug === 'grand-adp';
  const { isServiceEnabled } = useServiceVisibility({
    scope: 'staff',
    hotelSlug: currentHotelSlug || 'grand-adp',
  });
  const requestsEnabled = isServiceEnabled('FRONT_DESK_REQUEST');
  const lostFoundEnabled = isServiceEnabled('LOST_AND_FOUND');
  const remindersEnabled = isServiceEnabled('REMINDER');
  const dndEnabled = isServiceEnabled('DND');
  const [localZoomed, setLocalZoomed] = useState(false);
  const isZoomed = controlledZoomed ?? localZoomed;
  const handleToggleZoom = onToggleZoom ?? (() => setLocalZoomed((z) => !z));

  // YouTube-style zoom shortcut: "F" zooms in to full screen, "Esc" zooms back out.
  // Ignored while the person is typing in a field so it never hijacks normal text entry.
  useEffect(() => {
    function onZoomShortcut(e: globalThis.KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isTyping =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target?.isContentEditable);
      if (isTyping) return;

      if (!isZoomed && (e.key === 'f' || e.key === 'F') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        handleToggleZoom();
      } else if (isZoomed && e.key === 'Escape') {
        e.preventDefault();
        handleToggleZoom();
      }
    }
    window.addEventListener('keydown', onZoomShortcut);
    return () => window.removeEventListener('keydown', onZoomShortcut);
  }, [isZoomed, handleToggleZoom]);
  const [tab, setTab] = useState<TabId>('stays');
  const [addStayRequest, setAddStayRequest] = useState(0);
  const [staysFilter, setStaysFilter] = useState<StaysFilterType>('all');
  const [reqCategory, setReqCategory] = useState<RequestCategory>('all');
  const [reqSourceTab, setReqSourceTab] = useState<RequestSourceTab>('guest_requests');
  const [focusRequestId, setFocusRequestId] = useState<number | null>(null);
  const [focusRequestTrigger, setFocusRequestTrigger] = useState(0);
  const [reminderTab, setReminderTab] = useState<ReminderTab>('all');
  const [reminderTabTrigger, setReminderTabTrigger] = useState(0);
  const [profileDrawerOpen, setProfileDrawerOpen] = useState(false);
  const [notificationsDrawerOpen, setNotificationsDrawerOpen] = useState(false);
  const [focusedVip, setFocusedVip] = useState<FocusedVipTarget | null>(null);
  const [pill, setPill] = useState({ left: 0, width: 0 });
  const [localSidebarOpen, setLocalSidebarOpen] = useState(false);
  const sidebarOpen = mobileSidebarOpen ?? localSidebarOpen;
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const setSidebarOpen = (open: boolean) => {
    setLocalSidebarOpen(open);
    if (!open) onCloseMobileSidebar?.();
  };
  const [mobileActivityOpen, setMobileActivityOpen] = useState(false);
  const [mobileActivityCollapsed, setMobileActivityCollapsed] = useState(true);
  const [dbRequestsCount, setDbRequestsCount] = useState<number>(0);

  useEffect(() => {
    if (!sidebarProfileModalOpen || !user) return;
    let active = true;
    fetchMyPolicies()
      .then((rows) => {
        if (active) setSidebarPolicies(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (active) setSidebarPolicies([]);
      });
    return () => {
      active = false;
    };
  }, [sidebarProfileModalOpen, user]);
  const [dbUnreadNotifCount, setDbUnreadNotifCount] = useState<number>(0);
  const [headsUpNotif, setHeadsUpNotif] = useState<HeadsUpNotification | null>(null);
  const seenFdPopupIdsRef = useRef<Set<string>>(new Set());
  const fdPopupInitializedRef = useRef(false);
  const refs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});
  const prev = useRef(0);

  // Global Front Desk manual alarm monitor & audio state (supports combined multi-room alerts)
  const [ringingReminderIds, setRingingReminderIds] = useState<string[]>([]);
  const [alarmFeedback, setAlarmFeedback] = useState<string | null>(null);
  const [alarmTone, setAlarmTone] = useState<AlarmToneId>(() => {
    if (typeof window === 'undefined') return 'chime';
    const available = [...getVisibleDefaultTones(), ...loadCustomTones()];
    const saved = window.localStorage.getItem('fd_alarm_tone_v1');
    if (saved && available.some((t) => t.id === saved)) return saved as AlarmToneId;
    return available[0]?.id ?? '';
  });
  const [trayMuted, setTrayMuted] = useState<boolean>(() => isDesktopNotificationsMuted());
  useEffect(() => {
    return subscribeDesktopMuteChange((muted) => {
      setTrayMuted(muted);
      if (muted) {
        stopActiveNotificationAudio();
      }
    });
  }, []);

  // Reuse the shared store `soundEnabled` flag combined with Windows tray mute state.
  const alarmMuted = state.soundEnabled === false || trayMuted;
  const snoozedUntilRef = useRef<Record<string, number>>({});
  const acknowledgedIdsRef = useRef<Set<string>>(new Set());
  const notifiedRingIdsRef = useRef<Set<string>>(new Set());
  const desktopNotifiedReminderIdsRef = useRef<Set<string>>(new Set());
  const alarmMutedRef = useRef(alarmMuted);
  const alarmToneRef = useRef(alarmTone);
  const hotelSoundRef = useRef<HotelNotificationSoundDto | null>(null);
  useEffect(() => {
    alarmMutedRef.current = alarmMuted;
    if (alarmMuted) {
      stopActiveNotificationAudio();
    }
  }, [alarmMuted]);
  useEffect(() => {
    alarmToneRef.current = alarmTone;
  }, [alarmTone]);

  // Sync Admin-configured per-hotel notification sound & refresh on NOTIFICATION_SOUND_UPDATED
  useEffect(() => {
    const slug = currentHotelSlug || 'grand-adp';
    let active = true;
    const loadSound = () => {
      void fetchHotelNotificationSound(slug)
        .then((cfg) => {
          if (active) hotelSoundRef.current = cfg;
        })
        .catch(() => {});
    };
    loadSound();
    const unsubSound = subscribeHotelFrontDeskStream(slug, (ev) => {
      if (ev?.type === 'NOTIFICATION_SOUND_UPDATED') {
        loadSound();
      }
    });
    return () => {
      active = false;
      unsubSound();
    };
  }, [currentHotelSlug]);

  const handleNavigateRef = useRef<(newTab: TabId, options?: { staysFilter?: StaysFilterType; reqSourceTab?: RequestSourceTab; reqCategory?: RequestCategory; reminderTab?: ReminderTab; focusRequestId?: number }) => void>(() => {});

  // Restore & navigate directly to the clicked conversation or reminder from Windows toast
  useEffect(() => {
    void ensureDesktopNotificationPermission();
    return subscribeDesktopNotificationClicks((action) => {
      if (action.tab === 'reminders') {
        handleNavigateRef.current('reminders');
        return;
      }
      if (action.requestId) {
        handleNavigateRef.current('requests', {
          reqSourceTab: 'guest_requests',
          focusRequestId: action.requestId,
        });
        return;
      }
      if (action.tab) {
        handleNavigateRef.current(action.tab as TabId);
      }
    });
  }, []);

  useEffect(() => {
    const onOpenProfile = () => setProfileDrawerOpen(true);
    const onOpenNotifs = () => setNotificationsDrawerOpen((open) => !open);
    window.addEventListener('fd-open-profile-drawer', onOpenProfile);
    window.addEventListener('fd-open-notifications-drawer', onOpenNotifs);
    return () => {
      window.removeEventListener('fd-open-profile-drawer', onOpenProfile);
      window.removeEventListener('fd-open-notifications-drawer', onOpenNotifs);
    };
  }, []);

  useEffect(() => {
    if (!currentHotelSlug) return;
    if (remindersEnabled) void syncGuestReminders('staff', currentHotelSlug);
    if (lostFoundEnabled) void syncLostFound('staff', currentHotelSlug);
    const onFocus = () => {
      if (remindersEnabled) void syncGuestReminders('staff', currentHotelSlug);
      if (lostFoundEnabled) void syncLostFound('staff', currentHotelSlug);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (remindersEnabled) void syncGuestReminders('staff', currentHotelSlug);
        if (lostFoundEnabled) void syncLostFound('staff', currentHotelSlug);
      }
    };
    const unsubStream = subscribeHotelFrontDeskStream(currentHotelSlug, (ev) => {
      const t = (ev?.type || '').toUpperCase();
      if (!t || t.startsWith('REMINDER_')) {
        if (remindersEnabled) void syncGuestReminders('staff', currentHotelSlug);
      }
      if (!t || t.startsWith('LOST_FOUND_')) {
        if (lostFoundEnabled) void syncLostFound('staff', currentHotelSlug);
      }
    });
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onVisibility);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubStream();
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onVisibility);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [currentHotelSlug, remindersEnabled, lostFoundEnabled, syncGuestReminders, syncLostFound]);

  useEffect(() => {
    if (tab === 'reminders' && remindersEnabled && currentHotelSlug) {
      void syncGuestReminders('staff', currentHotelSlug);
    }
    if (tab === 'lostfound' && lostFoundEnabled && currentHotelSlug) {
      void syncLostFound('staff', currentHotelSlug);
    }
  }, [tab, currentHotelSlug, remindersEnabled, lostFoundEnabled, syncGuestReminders, syncLostFound]);

  useEffect(() => {
    if (tab === 'requests' && !requestsEnabled) {
      setTab('stays');
    } else if (tab === 'lostfound' && !lostFoundEnabled) {
      setTab('stays');
    } else if (tab === 'reminders' && !remindersEnabled) {
      setTab('stays');
    }
  }, [tab, requestsEnabled, lostFoundEnabled, remindersEnabled]);

  // Unlock browser Web Audio on first Front Desk user interaction so scheduled alarms always ring
  useEffect(() => {
    const unlock = () => unlockAlarmAudio();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Trigger popup & alarm tone across all Front Desk pages when manual alarm times complete
  useEffect(() => {
    const checkDueReminders = () => {
      const nowMs = Date.now();
      const list = state.guestReminders ?? [];
      const dueIds: string[] = [];

      for (const rem of list) {
        if (rem.status !== 'pending') continue;
        if (
          rem.alarm?.state === 'unscheduled' ||
          rem.alarm?.state === 'acknowledged' ||
          rem.alarm?.state === 'completed'
        ) {
          continue;
        }
        if (acknowledgedIdsRef.current.has(rem.id)) continue;
        const snoozeUntil = snoozedUntilRef.current[rem.id];
        if (snoozeUntil && nowMs < snoozeUntil) continue;

        const alertAtMs = rem.alertAtMs;
        if (alertAtMs != null && Number.isFinite(alertAtMs) && nowMs >= alertAtMs) {
          dueIds.push(rem.id);
          if (!desktopNotifiedReminderIdsRef.current.has(rem.id) && rem.alarm?.state !== 'ringing') {
            desktopNotifiedReminderIdsRef.current.add(rem.id);
            const appVisible = document.visibilityState === 'visible';
            void (async () => {
              let playedInApp = false;
              const mutedNow = alarmMutedRef.current || isDesktopNotificationsMuted();
              if (!mutedNow) {
                if (appVisible) {
                  playedInApp = true; // Handled by ringingReminders loop below
                } else {
                  const cfg = hotelSoundRef.current;
                  const soundId = cfg?.soundId || alarmToneRef.current || 'chime';
                  const audioUrl = resolveNotificationAudioUrl(cfg?.customSoundUrl);
                  playedInApp = await playConfiguredNotificationSound(soundId, audioUrl);
                }
              }
              if (isTauriApp()) {
                await sendDesktopNotification({
                  dedupeKey: `reminder-${rem.id}-${alertAtMs}`,
                  title: rem.title ? `Reminder — ${rem.title}` : 'Operational Reminder Due',
                  body: rem.room
                    ? `Room ${rem.room} scheduled reminder requires attention.`
                    : 'A scheduled hotel reminder requires attention.',
                  kind: 'reminder',
                  badge: 'Reminder',
                  timestamp: formatToastTimestamp(alertAtMs),
                  hotelLogo: currentHotelLogo,
                  hotelName: currentHotelName,
                  theme: state.theme === 'light' ? 'light' : 'dark',
                  silent: mutedNow || isDesktopNotificationsMuted() || playedInApp,
                  action: {
                    slug: currentHotelSlug || undefined,
                    tab: 'reminders',
                    kind: 'reminder',
                  },
                });
              }
            })();
          }
          if (remindersBackendConnected && !notifiedRingIdsRef.current.has(rem.id) && rem.alarm?.state !== 'ringing') {
            notifiedRingIdsRef.current.add(rem.id);
            updateGuestReminder(rem.id, { alarm: { state: 'ringing', firedAtMs: nowMs } });
          }
        }
      }

      setRingingReminderIds((prev) => {
        if (prev.length === dueIds.length && prev.every((id, i) => id === dueIds[i])) {
          return prev;
        }
        return dueIds;
      });
    };

    checkDueReminders();
    const interval = window.setInterval(checkDueReminders, 1_000);
    return () => window.clearInterval(interval);
  }, [state.guestReminders, remindersBackendConnected, updateGuestReminder, currentHotelSlug]);

  const ringingReminders = (state.guestReminders ?? []).filter(
    (r) => ringingReminderIds.includes(r.id) && r.status === 'pending',
  );
  const ringingReminder = ringingReminders[0] ?? null;
  const ringingReminderId = ringingReminder?.id ?? null;
  const ringingKey = ringingReminders.map((r) => r.id).join(',');

  // Ring chosen alarm tone while one or more reminder alarms are active
  useEffect(() => {
    if (ringingReminders.length === 0 || alarmMuted) return;
    const playCurrentReminderTone = () => {
      const cfg = hotelSoundRef.current;
      const soundId = cfg?.soundId || alarmTone;
      const audioUrl = resolveNotificationAudioUrl(cfg?.customSoundUrl);
      void playConfiguredNotificationSound(soundId, audioUrl);
    };
    playCurrentReminderTone();
    const interval = window.setInterval(playCurrentReminderTone, 4_500);
    return () => window.clearInterval(interval);
  }, [ringingKey, ringingReminders.length, alarmMuted, alarmTone]);

  const handleSnoozeAlarm = (id: string, minutes: number, currentSnoozeCount = 0) => {
    const snoozeUntil = Date.now() + minutes * 60_000;
    snoozedUntilRef.current[id] = snoozeUntil;
    notifiedRingIdsRef.current.delete(id);
    desktopNotifiedReminderIdsRef.current.delete(id);
    setRingingReminderIds((prev) => prev.filter((itemId) => itemId !== id));
    if (remindersBackendConnected) {
      updateGuestReminder(id, {
        alertAtMs: snoozeUntil,
        alarm: { state: 'snoozed', snoozeCount: currentSnoozeCount + 1 },
      });
    }
    setAlarmFeedback(`Alarm snoozed for +${minutes} minutes.`);
    window.setTimeout(() => setAlarmFeedback(null), 4_000);
  };

  const handleCompleteAlarm = (id: string) => {
    acknowledgedIdsRef.current.add(id);
    delete snoozedUntilRef.current[id];
    setRingingReminderIds((prev) => prev.filter((itemId) => itemId !== id));
    updateGuestReminderStatus(id, 'completed');
    setAlarmFeedback('Reminder marked completed.');
    window.setTimeout(() => setAlarmFeedback(null), 4_000);
  };

  const handleSnoozeAllAlarms = (minutes: number) => {
    const snoozeUntil = Date.now() + minutes * 60_000;
    ringingReminders.forEach((rem) => {
      snoozedUntilRef.current[rem.id] = snoozeUntil;
      notifiedRingIdsRef.current.delete(rem.id);
      desktopNotifiedReminderIdsRef.current.delete(rem.id);
      if (remindersBackendConnected) {
        updateGuestReminder(rem.id, {
          alertAtMs: snoozeUntil,
          alarm: { state: 'snoozed', snoozeCount: (rem.alarm?.snoozeCount ?? 0) + 1 },
        });
      }
    });
    setRingingReminderIds([]);
    setAlarmFeedback(`Snoozed ${ringingReminders.length} alarm(s) for +${minutes} minutes.`);
    window.setTimeout(() => setAlarmFeedback(null), 4_000);
  };

  const handleCompleteAllAlarms = () => {
    const ids = ringingReminders.map((r) => r.id);
    ids.forEach((id) => {
      acknowledgedIdsRef.current.add(id);
      delete snoozedUntilRef.current[id];
      updateGuestReminderStatus(id, 'completed');
    });
    setRingingReminderIds([]);
    setAlarmFeedback(
      ids.length > 1 ? `Completed ${ids.length} room reminders.` : 'Reminder marked completed.',
    );
    window.setTimeout(() => setAlarmFeedback(null), 4_000);
  };

  const handleToneChange = (nextTone: AlarmToneId) => {
    setAlarmTone(nextTone);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('fd_alarm_tone_v1', nextTone);
    }
    if (!alarmMuted) {
      playAlarmTone(nextTone);
    }
  };

  const handleToggleMute = () => {
    const nextMuted = !(state.soundEnabled === false);
    setSoundEnabled(!nextMuted);
    if (nextMuted) {
      stopActiveNotificationAudio();
    } else if (!isDesktopNotificationsMuted()) {
      playAlarmTone(alarmTone);
    }
  };

  const handleClearReminderAlarmState = (id: string) => {
    delete snoozedUntilRef.current[id];
    acknowledgedIdsRef.current.delete(id);
    notifiedRingIdsRef.current.delete(id);
    desktopNotifiedReminderIdsRef.current.delete(id);
    setRingingReminderIds((prev) => prev.filter((itemId) => itemId !== id));
  };

  useEffect(() => {
    const slug = currentHotelSlug || 'grand-adp';
    let active = true;
    const syncCount = async (refreshRequests = true, refreshNotifications = true) => {
      const [reqsResult, notifsResult] = await Promise.allSettled([
        refreshRequests && requestsEnabled ? fetchHotelFrontDeskRequests(slug) : Promise.resolve(null),
        refreshNotifications ? fetchHotelNotifications(slug) : Promise.resolve(null),
      ]);
      if (!active) return;

      const reqs = reqsResult.status === 'fulfilled' ? reqsResult.value : null;
      if (refreshRequests && (reqs || !requestsEnabled)) {
        setDbRequestsCount(
          reqs ? reqs.filter((r) => r.seen === false || Boolean(r.fdUnread)).length : 0,
        );
      }

      if (!refreshNotifications) return;

      let notifCount = 0;
      let freshList: HotelNotificationDto[] = [];
      if (notifsResult.status === 'fulfilled' && notifsResult.value) {
        const nowMs = Date.now();
        freshList = notifsResult.value.filter((n) => {
          const ts = new Date(n.createdAt).getTime();
          return Number.isNaN(ts) || isWithin48Hours(ts, nowMs);
        });
        notifCount = freshList.length;
      } else if (reqs && requestsEnabled) {
        notifCount = reqs.filter((r) => Boolean(r.fdUnread)).length;
      } else {
        return;
      }
      setDbUnreadNotifCount(notifCount);
      window.dispatchEvent(new CustomEvent('fd-unread-count', { detail: notifCount }));

      if (freshList.length > 0) {
        if (!fdPopupInitializedRef.current) {
          freshList.forEach((n) => seenFdPopupIdsRef.current.add(String(n.id)));
          fdPopupInitializedRef.current = true;
        } else {
          const unseenList = [...freshList]
            .filter((n) => !seenFdPopupIdsRef.current.has(String(n.id)))
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          const newestUnseen = unseenList[0];
          if (newestUnseen) {
            freshList.forEach((n) => seenFdPopupIdsRef.current.add(String(n.id)));
            const dismissFdNotif = () => {
              void markHotelNotificationRead(slug, newestUnseen.id)
                .then(() => {
                  window.dispatchEvent(new CustomEvent('fd-notifications-updated'));
                })
                .catch(() => {});
            };
            const targetTab = (newestUnseen.actionTab || 'requests') as TabId;
            const hasAlert = unseenList.some((n) => /safety|alert|emergency/i.test(n.category || ''));
            const hasRouting = unseenList.some((n) => /rout|assign|transfer/i.test(`${n.category || ''} ${n.title || ''}`));
            const hasEscalation = unseenList.some((n) => /escalat|sla/i.test(`${n.category || ''} ${n.title || ''}`));
            const notifKind = hasEscalation
              ? 'escalation'
              : hasAlert
                ? 'alert'
                : hasRouting
                  ? 'routing'
                  : /message|reply/i.test(newestUnseen.category || '')
                    ? 'message'
                    : 'request';
            const batchKey = unseenList.map((n) => n.id).sort((a, b) => a - b).join('-');
            const badgeLabel = hasEscalation
              ? 'Escalation'
              : hasAlert
                ? 'Urgent Alert'
                : hasRouting
                  ? 'Routing'
                  : notifKind === 'message'
                    ? 'Guest Message'
                    : 'Front Desk';
            const toastTitle =
              newestUnseen.title ||
              (hasAlert
                ? 'Urgent Hotel Alert'
                : unseenList.length > 1
                  ? `${unseenList.length} New Front Desk Updates`
                  : notifKind === 'message'
                    ? 'New Guest Message'
                    : 'New Guest Service Request');
            const toastBody =
              newestUnseen.message ||
              (newestUnseen.roomNumber
                ? `Room ${newestUnseen.roomNumber} — click to open details.`
                : 'Click to review the update in Front Desk.');
            const toastTimestamp = formatToastTimestamp(newestUnseen.createdAt);

            void (async () => {
              let playedInApp = false;
              const mutedNow = alarmMutedRef.current || isDesktopNotificationsMuted();
              if (!mutedNow) {
                const cfg = hotelSoundRef.current;
                const soundId = cfg?.soundId || alarmToneRef.current || 'chime';
                const audioUrl = resolveNotificationAudioUrl(cfg?.customSoundUrl);
                playedInApp = await playConfiguredNotificationSound(soundId, audioUrl);
              }
              if (isTauriApp()) {
                await sendDesktopNotification({
                  dedupeKey: `fd-${batchKey}`,
                  title: toastTitle,
                  body: toastBody,
                  kind: notifKind,
                  badge: badgeLabel,
                  timestamp: toastTimestamp,
                  hotelLogo: currentHotelLogo,
                  hotelName: currentHotelName,
                  theme: state.theme === 'light' ? 'light' : 'dark',
                  // Avoid double sound: play custom/configured tone when WebView audio succeeds,
                  // otherwise fall back to native Windows sound.
                  silent: mutedNow || isDesktopNotificationsMuted() || playedInApp,
                  action: {
                    slug,
                    tab: targetTab,
                    requestId: newestUnseen.requestId ?? undefined,
                    kind: notifKind,
                  },
                });
              }
            })();
            if (!isTauriApp()) {
              setHeadsUpNotif({
                id: `fd-${newestUnseen.id}`,
                title: toastTitle,
                message: toastBody,
                kind: notifKind,
                badge: badgeLabel,
                timestamp: toastTimestamp,
                hotelLogo: currentHotelLogo,
                hotelName: currentHotelName,
                onTap: () => {
                  setHeadsUpNotif(null);
                  dismissFdNotif();
                  handleNavigate(targetTab, {
                    reqSourceTab: 'guest_requests',
                    focusRequestId: newestUnseen.requestId ?? undefined,
                  });
                },
                onDismiss: () => {
                  setHeadsUpNotif(null);
                  dismissFdNotif();
                },
                onMinimize: () => setHeadsUpNotif(null),
              });
            }
          }
        }
      } else if (!fdPopupInitializedRef.current) {
        fdPopupInitializedRef.current = true;
      }
    };
    void syncCount();
    const onNotifSync = (ev?: Event | { type?: string }) => {
      if (document.visibilityState !== 'visible' && !shouldRunRealtimeWhileHidden()) return;
      const type = ev && 'type' in ev && typeof ev.type === 'string' && ev.type === ev.type.toUpperCase()
        ? ev.type
        : '';
      if (type && !(type.startsWith('REQUEST_') || type.startsWith('NOTIFICATIONS_') || type.startsWith('GUEST_'))) {
        return;
      }
      if (type.startsWith('NOTIFICATIONS_')) void syncCount(false, true);
      else void syncCount(true, true);
    };
    window.addEventListener('fd-notifications-updated', onNotifSync);
    document.addEventListener('visibilitychange', onNotifSync);
    window.addEventListener('online', onNotifSync);
    const unsubscribeStream = subscribeHotelFrontDeskStream(slug, onNotifSync);
    return () => {
      active = false;
      window.removeEventListener('fd-notifications-updated', onNotifSync);
      document.removeEventListener('visibilitychange', onNotifSync);
      window.removeEventListener('online', onNotifSync);
      unsubscribeStream();
    };
  }, [currentHotelSlug, requestsEnabled]);

  const { stays = [], rooms = [], complaints = [] } = state.frontDesk ?? {};
  const queue = state.items.front_desk_coordinator ?? [];
  const arrivals = stays.filter((st) => st.status === 'expected');
  const inHouse = stays.filter((st) => st.status === 'in_house');
  const departing = inHouse.filter((st) => st.departsToday);
  const actionable = queue.filter(needsAction);
  const { allRooms: computedRooms } = getComputedRoomsAndFloors(state, undefined, currentHotelSlug);
  const todayIsoLocal = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  const readyRooms = computedRooms.filter((r) => {
    if (r.occupied || r.dnd || r.readiness !== 'ready') return false;
    if (!r.stay) return true;
    if (r.stay.status !== 'expected') return false;
    const arrIso = parseStayDateIso(r.stay.arrivalDate ?? r.stay.arrival ?? r.checkInDate);
    return Boolean(arrIso && arrIso > todayIsoLocal);
  });
  const pendingLfClaims = (state.lostFoundClaims ?? []).filter((c) => c.status === 'pending_verification').length;
  const openLfReports = (state.guestLostReports ?? []).filter(
    (r) => r.status !== 'Returned to Guest' && r.status !== 'Closed' && r.status !== 'Not Found',
  ).length;
  const claims = queue.filter((i) => i.category === 'lost_found' && !isDone(i));
  const lostFoundBadgeCount = lostFoundBackendConnected ? pendingLfClaims + openLfReports : claims.length;
  const vipCount = stays.filter((s) => s.vip && s.status !== 'checked_out').length;
  const vipInHouseCount = stays.filter((s) => s.vip && s.status === 'in_house').length;
  const pendingReminders = (state.guestReminders ?? []).filter((r) => r.status === 'pending');
  const roomsNeedingAction = computedRooms.filter(
    (r) =>
      r.readiness === 'dirty' ||
      r.readiness === 'cleaning' ||
      r.readiness === 'inspection_pending' ||
      r.readiness === 'inspection_failed' ||
      (r.occupied && r.cleaningCategory === 'guest_request'),
  ).length;
  const dndRoomsCount = computedRooms.filter((r) => r.dnd).length;

  const notifBadgeCount = dbUnreadNotifCount;

  const counts: Record<TabId, { n: number; alert: boolean }> = {
    dashboard: { n: 0, alert: false },
    stays: { n: arrivals.length, alert: arrivals.some((a) => !a.idChecked) },
    vip: { n: vipCount, alert: false },
    rooms: { n: roomsNeedingAction, alert: false },
    requests: { n: dbRequestsCount, alert: dbRequestsCount > 0 },
    lostfound: { n: lostFoundBadgeCount, alert: lostFoundBadgeCount > 0 },
    reminders: { n: pendingReminders.length, alert: Boolean(ringingReminder) },
    notifications: { n: notifBadgeCount, alert: notifBadgeCount > 0 },
    profile: { n: 0, alert: false },
    policies: { n: 0, alert: false },
  };

  const kpis: Array<{
    label: string;
    value: number;
    note: string;
    icon: LucideIcon;
    tab: TabId;
    options?: { reqSourceTab?: RequestSourceTab; staysFilter?: StaysFilterType; reminderTab?: ReminderTab };
  }> = [
      {
        label: 'Check-Ins Pending',
        value: arrivals.length,
        note:
          departing.length > 0
            ? `${departing.length} departing · ${inHouse.length} in-house`
            : `${inHouse.length} in-house stays`,
        icon: LogIn,
        tab: 'stays',
        options: { staysFilter: arrivals.length > 0 ? 'arrivals' : 'all' },
      },
      {
        label: 'VIP Guests',
        value: vipCount,
        note: `${vipInHouseCount} in-house · Priority care`,
        icon: Crown,
        tab: 'vip',
      },
      {
        label: 'Rooms Needing Action',
        value: roomsNeedingAction,
        note: dndEnabled ? `${readyRooms.length} ready · ${dndRoomsCount} DND` : `${readyRooms.length} ready`,
        icon: BedDouble,
        tab: 'rooms',
      },
      ...(requestsEnabled
        ? [
          {
            label: 'Guest Requests',
            value: dbRequestsCount,
            note: dbUnreadNotifCount > 0 ? `${dbUnreadNotifCount} unread alerts` : 'Active desk requests',
            icon: Inbox,
            tab: 'requests' as TabId,
            options: { reqSourceTab: 'guest_requests' as RequestSourceTab },
          },
        ]
        : []),
      ...(lostFoundEnabled
        ? [
          {
            label: 'Lost & Found',
            value: lostFoundBadgeCount,
            note: `${openLfReports} reports · ${pendingLfClaims} claims`,
            icon: PackageSearch,
            tab: 'lostfound' as TabId,
          },
        ]
        : []),
      ...(remindersEnabled
        ? [
          {
            label: 'Active Reminders',
            value: pendingReminders.length,
            note: ringingReminder ? 'Alarm ringing now' : 'Scheduled guest alarms',
            icon: Bell,
            tab: 'reminders' as TabId,
            options: { reminderTab: 'upcoming' as ReminderTab },
          },
        ]
        : []),
    ];

  const visibleTabs = TABS.filter((t) => {
    if (t.id === 'requests' && !requestsEnabled) return false;
    if (t.id === 'lostfound' && !lostFoundEnabled) return false;
    if (t.id === 'reminders' && !remindersEnabled) return false;
    return true;
  });

  // -------------------------------------------------------------
  // RELIABLE BROWSER & MOBILE HISTORY NAVIGATION (Prevents Logout)
  // -------------------------------------------------------------
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Check if initial window history already has front-desk state
    const isMobile = window.innerWidth < 1024;
    const currentState = window.history.state;
    if (currentState && currentState.staffRole === 'front-desk' && currentState.tab) {
      setTab(currentState.tab);
      if (currentState.staysFilter) setStaysFilter(currentState.staysFilter);
      if (currentState.reqSourceTab) setReqSourceTab(currentState.reqSourceTab);
    } else {
      // On mobile, default initial section is Dashboard; on desktop, default is Stays
      const initialTab: TabId = isMobile ? 'dashboard' : 'stays';
      setTab(initialTab);
      window.history.replaceState(
        { staffRole: 'front-desk', tab: initialTab, staysFilter: 'all' },
        ''
      );
    }

    const handlePopState = (e: PopStateEvent) => {
      const st = e.state;
      // Close mobile navigation drawer if open
      setSidebarOpen(false);
      setMobileActivityOpen(false);

      if (st && st.staffRole === 'front-desk') {
        if (st.tab) {
          setTab(st.tab);
          if (st.staysFilter) setStaysFilter(st.staysFilter);
          if (st.reqSourceTab) setReqSourceTab(st.reqSourceTab);
        }
      }
      // Allow browser Back to naturally exit the portal back to `/` (main website home page)
      // so Forward cleanly returns straight back to the active logged-in portal.
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleNavigate = (
    newTab: TabId,
    options?: {
      staysFilter?: StaysFilterType;
      reqSourceTab?: RequestSourceTab;
      reqCategory?: RequestCategory;
      reminderTab?: ReminderTab;
      focusRequestId?: number;
    }
  ) => {
    const sFilter = options?.staysFilter ?? 'all';
    const rSourceTab = options?.reqSourceTab ?? 'guest_requests';
    const rCategory = options?.reqCategory ?? 'all';
    const nextReminderTab = options?.reminderTab ?? 'all';

    setTab(newTab);
    setStaysFilter(sFilter);
    setReqSourceTab(rSourceTab);
    setReqCategory(rCategory);
    setReminderTab(nextReminderTab);
    setReminderTabTrigger((n) => n + 1);
    setSidebarOpen(false);
    setNotificationsDrawerOpen(false);

    if (options?.focusRequestId) {
      setFocusRequestId(options.focusRequestId);
      setFocusRequestTrigger((n) => n + 1);
    }

    if (
      currentHotelSlug &&
      (newTab === 'requests' ||
        newTab === 'lostfound' ||
        newTab === 'reminders' ||
        newTab === 'rooms')
    ) {
      void markHotelSectionNotificationsRead(currentHotelSlug, newTab)
        .then(() => {
          window.dispatchEvent(new CustomEvent('fd-notifications-updated'));
        })
        .catch(() => {});
    }

    if (typeof window !== 'undefined') {
      window.history.pushState(
        { staffRole: 'front-desk', tab: newTab, staysFilter: sFilter, reqSourceTab: rSourceTab },
        ''
      );
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  handleNavigateRef.current = handleNavigate;

  const handleActivityClick = (entry: FeedEntryItem) => {
    const text = `${entry.role} ${entry.text}`.toLowerCase();
    setMobileActivityOpen(false);

    if (/\bvip\b/.test(text) && !/\b(request|case|complaint|escalat|routed|message|reply)\b/.test(text)) {
      handleNavigate('vip');
      return;
    }
    if (remindersEnabled && /\b(reminder|alarm|wake[\s-]?up)\b/.test(text)) {
      handleNavigate('reminders');
      return;
    }
    if (lostFoundEnabled && /\b(lost\s*&?\s*found|lost and found|missing report|found item|claim)\b/.test(text)) {
      handleNavigate('lostfound');
      return;
    }
    if (/\b(do not disturb|dnd|out[\s-]?of[\s-]?order|dirty|clean|cleaning|housekeeping|inspection|repair|maintenance|marked ready)\b/.test(text)) {
      handleNavigate('rooms');
      return;
    }
    if (/\b(checked out|check[\s-]?out|departure)\b/.test(text)) {
      handleNavigate('stays', { staysFilter: 'departures' });
      return;
    }
    if (/\b(arriving|expected|upcoming|pre[\s-]?check[\s-]?in)\b/.test(text)) {
      handleNavigate('stays', { staysFilter: 'arrivals' });
      return;
    }
    if (/\b(checked in|check[\s-]?in)\b/.test(text)) {
      handleNavigate('stays', { staysFilter: 'inhouse' });
      return;
    }
    if (/\b(stay added|early check[\s-]?in|balance settled|folio|updated guest|guest information permanently deleted|moved|room change)\b/.test(text)) {
      handleNavigate('stays', { staysFilter: 'all' });
      return;
    }
    if (requestsEnabled && /\b(request|case|complaint|escalat|routed|message|reply|guest portal)\b/.test(text)) {
      handleNavigate('requests');
      return;
    }
    if (requestsEnabled && entry.role.toLowerCase().includes('guest')) {
      handleNavigate('requests');
      return;
    }
    handleNavigate('stays');
  };

  const idx = visibleTabs.findIndex((t) => t.id === tab);
  const swap = idx >= prev.current ? 'fd-swap-right' : 'fd-swap-left';
  useEffect(() => {
    prev.current = idx;
  }, [idx]);

  useLayoutEffect(() => {
    const measure = () => {
      const el = refs.current[tab];
      if (!el) return;
      setPill({ left: el.offsetLeft, width: el.offsetWidth });
      el.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [tab, isZoomed, visibleTabs.length, visibleTabs.map((t) => t.id).join(','), counts.vip.n, counts.reminders.n, counts.requests.n, counts.stays.n, counts.lostfound.n, counts.rooms.n, counts.notifications.n]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (visibleTabs.length === 0) return;
    let next = idx < 0 ? 0 : idx;
    if (e.key === 'ArrowRight') next = (next + 1) % visibleTabs.length;
    else if (e.key === 'ArrowLeft') next = (next - 1 + visibleTabs.length) % visibleTabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = visibleTabs.length - 1;
    else return;
    e.preventDefault();
    const target = visibleTabs[next];
    handleNavigate(target.id);
    refs.current[target.id]?.focus();
  }

  return (
    <div
      className="fd-console flex-1 min-h-0 flex flex-col overflow-visible lg:overflow-hidden w-full"
      onTouchStart={(event) => {
        const touch = event.touches[0];
        swipeStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
      }}
      onTouchEnd={(event) => {
        const start = swipeStart.current;
        swipeStart.current = null;
        const touch = event.changedTouches[0];
        if (!start || !touch || window.innerWidth >= 1024) return;
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        if (Math.abs(dx) < 65 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        if (sidebarOpen && dx < 0) setSidebarOpen(false);
        else if (!sidebarOpen && start.x < 40 && dx > 0) setSidebarOpen(true);
      }}
      onTouchCancel={() => { swipeStart.current = null; }}
    >

      {/* Desktop Workspace: Left Main Column + Right Recent Activity Sidebar */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3 overflow-visible lg:overflow-hidden">
        {/* Left Column: KPI Row + Section Navigation + Active Section Content */}
        <div className="flex-1 min-w-0 flex flex-col min-h-0 overflow-visible lg:overflow-hidden">
          {/* 2. Numeric Overview KPI Row (hidden when zoomed in) */}
          {!isZoomed && (
            <div className="hidden lg:block relative z-30 shrink-0 mb-2 sm:mb-2.5">
              <div
                className={cn(
                  'fd-stagger grid grid-cols-2 gap-2 sm:gap-2.5',
                  kpis.length <= 1
                    ? 'sm:grid-cols-1 xl:grid-cols-1'
                    : kpis.length === 2
                      ? 'sm:grid-cols-2 xl:grid-cols-2'
                      : kpis.length === 3
                        ? 'sm:grid-cols-3 xl:grid-cols-3'
                        : kpis.length === 4
                          ? 'sm:grid-cols-2 xl:grid-cols-4'
                          : kpis.length === 5
                            ? 'sm:grid-cols-3 xl:grid-cols-5'
                            : 'sm:grid-cols-3 xl:grid-cols-6',
                )}
              >
                {kpis.map((k, i) => {
                  const Icon = k.icon;
                  return (
                    <button
                      key={k.label}
                      type="button"
                      onClick={() => handleNavigate(k.tab, k.options)}
                      style={{ '--i': i } as CSSProperties}
                      className="panel fd-spot p-2 sm:px-3 sm:py-2 text-left cursor-pointer hover:border-emerald-400/50 hover:bg-white/[0.06] transition-all group"
                      {...spotlight}
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-[11px] font-medium text-mist-300 truncate mr-1.5 group-hover:text-emerald-300 transition-colors">{k.label}</p>
                        <span className="accent-soft grid h-6 w-6 place-items-center rounded-md shrink-0 group-hover:scale-105 transition-transform">
                          <Icon className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-cyan-300" aria-hidden />
                        </span>
                      </div>
                      <p className="mt-1 text-lg sm:text-xl font-bold tabular-nums text-white leading-tight">
                        <CountUp value={k.value} />
                      </p>
                      <p className="mt-0.5 text-[10px] text-mist-400 truncate">{k.note}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Main Workspace */}
          <div className="flex-1 min-h-0 flex flex-col overflow-visible lg:overflow-hidden">
            {/* Horizontal Section Navigation Bar */}
            <div className="hidden lg:flex shrink-0 mb-2 sm:mb-2.5 items-center w-full">
              <div
                className="fd-tabs flex-1 min-w-0 overflow-x-auto scroll-smooth"
                role="tablist"
                aria-label="Front Desk sections"
                onKeyDown={onKeyDown}
                onWheel={(e) => {
                  // Support mouse-wheel, Shift + mouse-wheel, and trackpads for horizontal navigation
                  if (e.deltaY !== 0 && !e.shiftKey) {
                    e.currentTarget.scrollLeft += e.deltaY * 0.85;
                  }
                }}
              >
                <span className="fd-tab-pill hidden lg:block" style={{ transform: `translateX(${pill.left}px)`, width: pill.width }} aria-hidden />
                {visibleTabs.map((t) => {
                  const Icon = t.icon;
                  const c = counts[t.id];
                  const selected = tab === t.id;
                  return (
                    <button
                      key={t.id}
                      ref={(el) => {
                        refs.current[t.id] = el;
                      }}
                      type="button"
                      role="tab"
                      id={`fd-tab-${t.id}`}
                      aria-selected={selected}
                      aria-controls={`fd-panel-${t.id}`}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => handleNavigate(t.id)}
                      className={cn(
                        'fd-tab flex-1 justify-center transition-colors',
                        selected ? 'text-white' : 'text-mist-300'
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden />
                      <span>{t.label}</span>
                      {c && c.n > 0 && (
                        <span className="fd-tab-count" data-alert={c.alert} aria-label={`${c.n} pending`}>
                          {c.n}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Main Section Content Area */}
            <div className={cn("flex-1 min-h-0 pr-0 lg:pr-1", isZoomed ? "pb-14" : "pb-2", tab === 'rooms' ? "flex flex-col overflow-visible lg:overflow-hidden" : "overflow-visible lg:overflow-y-auto space-y-4")}>
              {alarmFeedback && (
                <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-2 shrink-0">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{alarmFeedback}</span>
                </div>
              )}

              <div key={tab} id={`fd-panel-${tab}`} role="tabpanel" aria-labelledby={`fd-tab-${tab}`} className={cn(swap, tab === 'rooms' && "flex-1 min-h-0 flex flex-col overflow-visible lg:overflow-hidden")}>
                {/* On Mobile: Dashboard displays ONLY the complete Dashboard overview */}
                {tab === 'dashboard' && (
                  <div className="lg:hidden">
                    <FrontDeskMobileDashboard
                      stays={stays}
                      rooms={computedRooms}
                      queue={queue}
                      disputeCount={0}
                      complaints={complaints}
                      guestReminders={state.guestReminders ?? []}
                      kpis={kpis}
                      enabledModules={{
                        requests: requestsEnabled,
                        lostfound: lostFoundEnabled,
                        reminders: remindersEnabled,
                      }}
                      onNavigate={handleNavigate}
                      onOpenLiveActivity={() => setMobileActivityOpen(true)}
                      onAddStay={() => {
                        handleNavigate('stays');
                        setAddStayRequest((n) => n + 1);
                      }}
                    />
                  </div>
                )}

                {/* Stays Section - on desktop, default/dashboard falls back to Stays */}
                {(tab === 'stays' || tab === 'dashboard') && (
                  <div className={tab === 'dashboard' ? 'hidden lg:block' : 'block'}>
                    <StaysPanel
                      initialFilter={staysFilter}
                      addStayRequest={addStayRequest}
                      onAddStayOpened={() => setAddStayRequest(0)}
                      onOpenVipProfile={(stay) => {
                        setFocusedVip({ stayId: stay.id, room: stay.room, guest: stay.guest });
                        handleNavigate('vip');
                      }}
                    />
                  </div>
                )}
                {tab === 'vip' && (
                  <VipPreviewPanel
                    onSwitchTab={(t) => handleNavigate(t as TabId)}
                    initialFocusedVip={focusedVip}
                    onClearFocusedVip={() => setFocusedVip(null)}
                  />
                )}
                {tab === 'rooms' && <RoomsPanel />}
                {tab === 'requests' && requestsEnabled && (
                  <RequestsPanel
                    initialCategory={reqCategory}
                    initialSourceTab={reqSourceTab}
                    onRequestsCountChange={setDbRequestsCount}
                    focusRequestId={focusRequestId}
                    focusRequestTrigger={focusRequestTrigger}
                  />
                )}
                {tab === 'lostfound' && lostFoundEnabled && (
                  <FrontDeskLostFoundPanel
                    onOpenRequests={() => handleNavigate('requests', { reqSourceTab: 'guest_requests' })}
                  />
                )}
                {tab === 'reminders' && remindersEnabled && (
                  <GuestRemindersPanel
                    alarmTone={alarmTone}
                    alarmMuted={alarmMuted}
                    ringingReminderId={ringingReminderId}
                    initialTab={reminderTab}
                    initialTabTrigger={reminderTabTrigger}
                    onToneChange={handleToneChange}
                    onToggleMute={handleToggleMute}
                    onClearReminderAlarmState={handleClearReminderAlarmState}
                  />
                )}
                {tab === 'notifications' && <NotificationsPanel onNavigate={(t) => handleNavigate(t as TabId)} />}
                {(tab === 'profile' || tab === 'policies') && <StaffProfilePanel />}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Persistent Recent Activity Panel (hidden when zoomed in) */}
        {!isZoomed && (
          <aside
            aria-label="Recent activity"
            className="hidden lg:flex w-[273px] shrink-0 min-h-0 flex-col"
          >
            <div className="panel h-full flex flex-col min-h-0 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="accent-soft grid h-8 w-8 place-items-center rounded-xl shrink-0">
                    <Activity className="h-4 w-4 text-emerald-400" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm sm:text-base font-bold leading-tight text-white truncate">
                      Recent activity
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border bg-emerald-500/15 text-emerald-400 border-emerald-500/30 shrink-0">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Live</span>
                </span>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-3 pb-14">
                <FeedList limit={50} scope="front_desk" onSelectEntry={handleActivityClick} />
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Desktop Bottom-Right Corner Small Zoom In / Zoom Out Toggle (lg+) */}
      <button
        type="button"
        onClick={handleToggleZoom}
        aria-pressed={isZoomed}
        aria-label={isZoomed ? 'Zoom out to normal view' : 'Zoom in to full screen'}
        title={isZoomed ? 'Exit full screen view' : 'Zoom in to full screen view'}
        className={cn(
          'fixed bottom-4 right-4 z-40 hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-bold shadow-xl backdrop-blur-md transition-all cursor-pointer active:scale-95',
          isZoomed
            ? 'bg-amber-400 border-amber-500 text-slate-950 hover:bg-amber-300'
            : 'bg-ink-900/95 border-amber-500/70 text-white hover:border-amber-400 ring-1 ring-amber-400/30'
        )}
      >
        {isZoomed ? (
          <>
            <ZoomOut className="h-3.5 w-3.5 shrink-0" />
            <span>Zoom Out</span>
          </>
        ) : (
          <>
            <ZoomIn className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span>Zoom In</span>
          </>
        )}
      </button>

      {/* 4. Mobile Floating Quick-Action Pill for Live Feed (< lg) */}
      <button
        type="button"
        onClick={() => setMobileActivityOpen(true)}
        className="fixed bottom-5 right-4 z-40 lg:hidden flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-ink-900/95 border border-cyan-400/40 text-cyan-200 text-xs font-bold shadow-2xl backdrop-blur-md active:scale-95 transition-all"
        aria-label="Open live property activity feed"
      >
        <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
        <Activity className="h-3.5 w-3.5 text-cyan-300" />
        <span>Live Feed</span>
      </button>

      {/* 5. SLIDE-IN MOBILE NAVIGATION DRAWER (< lg) */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          {/* Subtle Backdrop Overlay */}
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm transition-opacity animate-fade-in"
            onClick={() => setSidebarOpen(false)}
            aria-hidden
          />

          {/* Compact Slide-In Navigation Drawer (Slides from left) */}
          <aside
            className="relative w-[310px] max-w-[85vw] h-full bg-ink-950 border-r border-white/15 z-10 shadow-2xl flex flex-col justify-between overflow-hidden animate-[fd-slide-from-left_0.25s_cubic-bezier(0.16,1,0.3,1)]"
            role="dialog"
            aria-label="Front Desk Navigation Sidebar"
          >
            {/* Drawer Header */}
            <div className="p-4 border-b border-white/10 bg-white/[0.02] shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={cn(
                      'h-10 w-10 flex items-center justify-center shrink-0 overflow-hidden',
                      !isCustomImageLogo(user?.hotelLogo ?? currentHotelLogo) &&
                        'rounded-xl bg-gradient-to-br from-cyan-400/20 to-sky-600/30 border border-cyan-400/40 font-black text-cyan-300 text-base shadow-sm',
                    )}
                  >
                    <HotelLogo
                      logo={user?.hotelLogo ?? currentHotelLogo}
                      alt={currentHotelName || 'Hotel logo'}
                      iconClassName="h-5 w-5"
                    />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-white tracking-tight leading-tight truncate">
                      {currentHotelName || 'The Grand ADP'}
                    </h2>
                    <p className="text-[11px] text-cyan-300 font-medium">Front Desk Console</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  className="h-8 w-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-mist-400 hover:text-white transition"
                  aria-label="Close navigation sidebar"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

            </div>

            {/* Drawer Scrollable Navigation Items */}
            <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
              {/* TOP: Dedicated Dashboard Overview */}
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-mist-400 mb-1 px-2.5">
                  Overview
                </p>
                <button
                  type="button"
                  onClick={() => handleNavigate('dashboard')}
                  className={cn(
                    'w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-left transition',
                    tab === 'dashboard'
                      ? 'border-cyan-400/50 bg-cyan-500/15 text-white font-bold'
                      : 'border-transparent text-mist-300 hover:bg-white/5 hover:text-white'
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <LayoutDashboard className={cn('h-4 w-4 shrink-0', tab === 'dashboard' ? 'text-cyan-300' : 'text-mist-400')} />
                    <span className="truncate font-semibold">Dashboard</span>
                  </div>
                  {tab === 'dashboard' && <Check className="h-3.5 w-3.5 text-cyan-300" />}
                </button>
              </div>

              {/* GROUP 1: Core Operations */}
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-mist-400 mb-1 px-2.5">
                  Core Operations
                </p>
                <div className="space-y-0.5">
                  {/* Stay (direct single menu item — nested sub-items removed) */}
                  <button
                    type="button"
                    onClick={() => handleNavigate('stays', { staysFilter: 'all' })}
                    className={cn(
                      'w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-left transition',
                      tab === 'stays'
                        ? 'border-cyan-400/50 bg-cyan-500/15 text-white font-bold'
                        : 'border-transparent text-mist-300 hover:bg-white/5 hover:text-white'
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserCheck className={cn('h-4 w-4 shrink-0', tab === 'stays' ? 'text-cyan-300' : 'text-mist-400')} />
                      <span className="truncate">Stay</span>
                    </div>
                    {tab === 'stays' && <Check className="h-3.5 w-3.5 text-cyan-300" />}
                  </button>

                  {/* Rooms */}
                  <button
                    type="button"
                    onClick={() => handleNavigate('rooms')}
                    className={cn(
                      'w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-left transition',
                      tab === 'rooms'
                        ? 'border-cyan-400/50 bg-cyan-500/15 text-white font-bold'
                        : 'border-transparent text-mist-300 hover:bg-white/5 hover:text-white'
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <BedDouble className={cn('h-4 w-4 shrink-0', tab === 'rooms' ? 'text-cyan-300' : 'text-mist-400')} />
                      <span className="truncate">Rooms</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-white/10 text-mist-300">
                        {counts.rooms.n}
                      </span>
                      {tab === 'rooms' && <Check className="h-3.5 w-3.5 text-cyan-300" />}
                    </div>
                  </button>

                  {/* VIP */}
                  <button
                    type="button"
                    onClick={() => handleNavigate('vip')}
                    className={cn(
                      'w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-left transition',
                      tab === 'vip'
                        ? 'border-cyan-400/50 bg-cyan-500/15 text-white font-bold'
                        : 'border-transparent text-mist-300 hover:bg-white/5 hover:text-white'
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Crown className={cn('h-4 w-4 shrink-0', tab === 'vip' ? 'text-amber-300' : 'text-amber-400/70')} />
                      <span className="truncate">Vip</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/30">
                        {vipCount}
                      </span>
                      {tab === 'vip' && <Check className="h-3.5 w-3.5 text-cyan-300" />}
                    </div>
                  </button>
                </div>
              </div>

              {/* GROUP 2: Guest Service & Recovery */}
              {(requestsEnabled || lostFoundEnabled || remindersEnabled) && (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-mist-400 mb-1 px-2.5">
                    Guest Services &amp; Recovery
                  </p>
                  <div className="space-y-0.5">
                    {/* Request */}
                    {requestsEnabled && (
                      <button
                        type="button"
                        onClick={() => handleNavigate('requests', { reqSourceTab: 'guest_requests' })}
                        className={cn(
                          'w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-left transition',
                          tab === 'requests'
                            ? 'border-cyan-400/50 bg-cyan-500/15 text-white font-bold'
                            : 'border-transparent text-mist-300 hover:bg-white/5 hover:text-white'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Inbox className={cn('h-4 w-4 shrink-0', tab === 'requests' ? 'text-cyan-300' : 'text-mist-400')} />
                          <span className="truncate">Request</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {dbRequestsCount > 0 && (
                            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-cyan-400 text-ink-950">
                              {dbRequestsCount}
                            </span>
                          )}
                          {tab === 'requests' && <Check className="h-3.5 w-3.5 text-cyan-300" />}
                        </div>
                      </button>
                    )}

                    {/* Lost & Found */}
                    {lostFoundEnabled && (
                      <button
                        type="button"
                        onClick={() => handleNavigate('lostfound')}
                        className={cn(
                          'w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-left transition',
                          tab === 'lostfound'
                            ? 'border-cyan-400/50 bg-cyan-500/15 text-white font-bold'
                            : 'border-transparent text-mist-300 hover:bg-white/5 hover:text-white'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <PackageSearch className={cn('h-4 w-4 shrink-0', tab === 'lostfound' ? 'text-cyan-300' : 'text-mist-400')} />
                          <span className="truncate">Lost &amp; Found</span>
                        </div>
                        {counts.lostfound.n > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/30">
                            {counts.lostfound.n}
                          </span>
                        )}
                      </button>
                    )}

                    {/* Guest Reminder */}
                    {remindersEnabled && (
                      <button
                        type="button"
                        onClick={() => handleNavigate('reminders')}
                        className={cn(
                          'w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-left transition',
                          tab === 'reminders'
                            ? 'border-cyan-400/50 bg-cyan-500/15 text-white font-bold'
                            : 'border-transparent text-mist-300 hover:bg-white/5 hover:text-white'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Bell className={cn('h-4 w-4 shrink-0', tab === 'reminders' ? 'text-cyan-300' : 'text-mist-400')} />
                          <span className="truncate">Guest Reminder</span>
                        </div>
                        {pendingReminders.length > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-white/10 text-mist-300">
                            {pendingReminders.length}
                          </span>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Drawer Footer: Profile directly above Sign Out */}
            <div className="p-3 border-t border-white/10 bg-white/[0.02] shrink-0 space-y-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  setSidebarPolicyViewerOpen(false);
                  setSidebarProfileModalOpen(true);
                }}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 text-mist-200 hover:text-white hover:bg-white/10 font-semibold transition cursor-pointer"
              >
                <User className="h-4 w-4 text-amber-300 shrink-0" />
                <span>Profile</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  setSidebarLogoutModalOpen(true);
                }}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 hover:bg-rose-500/25 hover:text-rose-200 font-bold transition cursor-pointer"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {sidebarLogoutModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          onClick={() => setSidebarLogoutModalOpen(false)}
          className="fixed inset-0 z-[130] flex h-screen w-screen items-center justify-center bg-black/70 p-4 backdrop-blur-md animate-in fade-in duration-150"
          role="presentation"
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="Confirm sign out"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-slate-200 dark:border-white/15 bg-[#ffffff] dark:bg-[#0b1325] p-5 sm:p-6 text-slate-900 dark:text-slate-100 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-500">
                <LogOut className="h-5 w-5" aria-hidden />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold">Sign out of Front Desk session?</h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  You will be returned to the login screen.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={() => setSidebarLogoutModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/10 bg-[#ffffff] dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setSidebarLogoutModalOpen(false);
                  await logout();
                  router.replace('/login');
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
              >
                Confirm Sign Out
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Centered Minimal Profile Modal (opened from mobile sidebar Profile button; no duplicate Sign Out) */}
      {sidebarProfileModalOpen && !sidebarPolicyViewerOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="Staff Profile"
          onClick={() => setSidebarProfileModalOpen(false)}
        >
          <div
            className={cn(
              'w-full max-w-sm max-h-[85vh] overflow-y-auto rounded-3xl border p-5 shadow-2xl space-y-4 text-xs',
              state.theme === 'light'
                ? 'border-slate-200 bg-[#ffffff] text-slate-900'
                : 'border-white/15 bg-[#0b1322] text-[#ffffff]',
            )}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className={cn('relative flex justify-center gap-3 pb-3 border-b', state.theme === 'light' ? 'border-slate-200' : 'border-white/10')}>
              <div className="flex flex-col items-center gap-2 min-w-0 text-center">
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-pink-400 to-rose-500 grid place-items-center font-bold text-[#ffffff] text-sm shrink-0 shadow-md">
                  {(user?.fullName || 'FD')
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((p) => p[0]?.toUpperCase() || '')
                    .join('') || 'FD'}
                </div>
                <div className="min-w-0">
                  <h2 className={cn('text-sm font-bold truncate', state.theme === 'light' ? 'text-slate-900' : 'text-[#ffffff]')}>{user?.fullName || 'Front Desk'}</h2>
                  <p className={cn('text-[11px] font-medium', state.theme === 'light' ? 'text-slate-500' : 'text-slate-400')}>Front Desk</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSidebarProfileModalOpen(false)}
                className={cn(
                  'absolute right-0 top-0 p-1.5 rounded-xl transition cursor-pointer shrink-0',
                  state.theme === 'light'
                    ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                    : 'text-slate-400 hover:text-[#ffffff] hover:bg-white/10',
                )}
                aria-label="Close profile modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Real Authenticated Account Details */}
            <div className="space-y-2">
              {user?.employeeCode && (
                <div className={cn('flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border', state.theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.04] border-white/10')}>
                  <span className={state.theme === 'light' ? 'text-slate-500' : 'text-slate-400'}>Employee ID</span>
                  <span className={cn('font-mono font-semibold', state.theme === 'light' ? 'text-slate-900' : 'text-[#ffffff]')}>{user.employeeCode}</span>
                </div>
              )}
              {user?.departmentName && (
                <div className={cn('flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border', state.theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.04] border-white/10')}>
                  <span className={state.theme === 'light' ? 'text-slate-500' : 'text-slate-400'}>Department</span>
                  <span className={cn('font-semibold', state.theme === 'light' ? 'text-slate-900' : 'text-[#ffffff]')}>{user.departmentName}</span>
                </div>
              )}
              {formatGenderLabel(user?.gender) && (
                <div className={cn('flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border', state.theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.04] border-white/10')}>
                  <span className={state.theme === 'light' ? 'text-slate-500' : 'text-slate-400'}>Gender</span>
                  <span className={cn('font-semibold', state.theme === 'light' ? 'text-slate-900' : 'text-[#ffffff]')}>{formatGenderLabel(user?.gender)}</span>
                </div>
              )}
              {user?.email && (
                <div className={cn('flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border', state.theme === 'light' ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.04] border-white/10')}>
                  <span className={state.theme === 'light' ? 'text-slate-500' : 'text-slate-400'}>Work Email</span>
                  <span className={cn('font-medium truncate', state.theme === 'light' ? 'text-slate-900' : 'text-[#ffffff]')}>{user.email}</span>
                </div>
              )}
            </div>

            {/* Minimal Policy & Settings Buttons (Policies if assigned, Settings always for Mobile Profile) */}
            <div className={cn('pt-3 border-t space-y-2', state.theme === 'light' ? 'border-slate-200' : 'border-white/10')}>
              {sidebarPolicies.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSidebarPolicyViewerOpen(true)}
                  className={cn(
                    'w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer',
                    state.theme === 'light'
                      ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                      : 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20',
                  )}
                >
                  <BookOpen className="h-4 w-4 shrink-0" />
                  <span>Policy</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setSidebarSettingsOpen(true)}
                className={cn(
                  'w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer',
                  state.theme === 'light'
                    ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20',
                )}
              >
                <Settings className="h-4 w-4 shrink-0" />
                <span>Settings</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Profile Settings Modal */}
      <PortalSettingsModal
        isOpen={sidebarSettingsOpen}
        onClose={() => setSidebarSettingsOpen(false)}
        showCutoffTimeSetting
      />

      {/* Centered Policy Viewer Modal (opened from the Profile modal "Policy" button) */}
      {sidebarPolicyViewerOpen && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="Policy"
          onClick={() => setSidebarPolicyViewerOpen(false)}
        >
          <div
            className={cn(
              'w-full max-w-lg max-h-[85vh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden',
              state.theme === 'light'
                ? 'border-slate-200 bg-[#ffffff] text-slate-900'
                : 'border-white/15 bg-[#0b1322] text-[#ffffff]',
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={cn('flex items-center justify-between gap-3 px-5 py-4 border-b shrink-0', state.theme === 'light' ? 'border-slate-200' : 'border-white/10')}>
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen className={cn('h-4 w-4 shrink-0', state.theme === 'light' ? 'text-amber-600' : 'text-amber-300')} />
                <h2 className={cn('text-sm font-bold truncate', state.theme === 'light' ? 'text-slate-900' : 'text-[#ffffff]')}>Policy</h2>
              </div>
              <button
                type="button"
                onClick={() => setSidebarPolicyViewerOpen(false)}
                className={cn(
                  'p-1.5 rounded-xl transition cursor-pointer shrink-0',
                  state.theme === 'light'
                    ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                    : 'text-slate-400 hover:text-[#ffffff] hover:bg-white/10',
                )}
                aria-label="Close policy modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <PinchZoomPolicyContainer isLight={state.theme === 'light'}>
              <div className="p-4 space-y-3">
                {sidebarPolicies.map((policy) => (
                  <div
                    key={policy.id}
                    className={cn(
                      'rounded-2xl border p-3 space-y-1.5',
                      state.theme === 'light'
                        ? 'border-slate-200 bg-slate-50/80'
                        : 'border-white/10 bg-white/[0.04]',
                    )}
                  >
                    <p className={cn('text-xs font-bold', state.theme === 'light' ? 'text-amber-700' : 'text-amber-300')}>
                      {policy.title}
                    </p>
                    <PolicyHtmlRenderer html={policy.contentHtml || ''} isLight={state.theme === 'light'} compact />
                  </div>
                ))}
              </div>
            </PinchZoomPolicyContainer>
          </div>
        </div>
      )}

      {/* 6. Mobile Live Property Activity Sheet (< lg) */}
      {mobileActivityOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-sm animate-fade-in">
          <div
            className="w-full sm:max-w-lg max-h-[85vh] bg-ink-950 border border-white/15 rounded-t-3xl sm:rounded-2xl p-4 flex flex-col overflow-hidden shadow-2xl animate-[fd-rise_0.25s_cubic-bezier(0.16,1,0.3,1)]"
            role="dialog"
            aria-label="Live Property Activity Feed"
          >
            {/* Activity Header */}
            <div className="flex items-center justify-between pb-3 border-b border-white/10 shrink-0">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">Live Property Activity</h3>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Live Feed</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileActivityOpen(false)}
                className="h-7 w-7 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-mist-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Activity Feed */}
            <div className="flex-1 overflow-y-auto py-3">
              <FeedList limit={50} scope="front_desk" onSelectEntry={handleActivityClick} />
            </div>
          </div>
        </div>
      )}

      {/* 7. Right-Side Detailed Staff Profile Floating Drawer */}
      {profileDrawerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-end p-2 sm:p-5 animate-fade-in">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px] transition-opacity"
            onClick={() => setProfileDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Staff Profile & Policies"
            className="relative z-10 w-[95vw] sm:w-[85vw] md:w-[60vw] lg:w-[48%] max-w-2xl h-[90vh] max-h-[90vh] rounded-3xl border border-white/10 bg-ink-950/95 shadow-2xl shadow-black/80 backdrop-blur-2xl flex flex-col overflow-hidden animate-slide-left ring-1 ring-white/10"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 shrink-0 bg-white/[0.02]">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <User className="h-4 w-4 text-amber-400" />
                  <span>Staff Profile &amp; Role Policies</span>
                </h2>
                <p className="text-xs text-mist-400">Sunita Patel · Station FD-02</p>
              </div>
              <button
                type="button"
                onClick={() => setProfileDrawerOpen(false)}
                className="rounded-xl p-2 text-mist-400 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Close profile drawer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 no-scrollbar">
              <StaffProfilePanel />
            </div>
          </aside>
        </div>
      )}

      {/* 8. Notifications: Mobile slide-down sheet directly from bottom of top bar (matches Guest Portal); Desktop right drawer */}
      {notificationsDrawerOpen && (
        <>
          {/* Mobile (< lg): exact Guest Portal style — slides down from bottom of 52px top bar, max 35dvh */}
          <div className="fixed inset-x-0 top-[52px] bottom-0 z-50 lg:hidden">
            <button
              type="button"
              aria-label="Close notifications"
              onClick={() => setNotificationsDrawerOpen(false)}
              className="absolute inset-0 h-full w-full bg-black/40 animate-fade-in"
            />
            <section
              role="dialog"
              aria-label="Notifications"
              className="absolute inset-x-0 top-0 flex max-h-[35dvh] w-full flex-col rounded-b-2xl border border-t-0 border-white/10 bg-ink-950/95 text-white shadow-xl backdrop-blur-2xl animate-slide-down"
            >
              <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pt-3 pb-2">
                <NotificationsPanel
                  compact
                  onNavigate={(targetTab) => {
                    setNotificationsDrawerOpen(false);
                    handleNavigate(targetTab as TabId);
                  }}
                />
              </div>
            </section>
          </div>

          {/* Desktop (lg+): existing right-side drawer */}
          <div className="hidden lg:flex fixed inset-0 z-50 items-center justify-end p-5 animate-fade-in">
            <div
              className="fixed inset-0 bg-black/40 backdrop-blur-[2px] transition-opacity"
              onClick={() => setNotificationsDrawerOpen(false)}
              aria-hidden="true"
            />
            <aside
              role="dialog"
              aria-modal="true"
              aria-label="Department Notifications"
              className="relative z-10 w-[48%] max-w-2xl h-[90vh] max-h-[90vh] rounded-3xl border border-white/10 bg-ink-950/95 shadow-2xl shadow-black/80 backdrop-blur-2xl flex flex-col overflow-hidden animate-slide-left ring-1 ring-white/10"
            >
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 shrink-0 bg-white/[0.02]">
                <div>
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <BellRing className="h-4 w-4 text-amber-400" />
                    <span>Notifications</span>
                  </h2>
                  <p className="text-xs text-mist-400">Front Desk Dispatch &amp; Handover Alerts</p>
                </div>
                <button
                  type="button"
                  onClick={() => setNotificationsDrawerOpen(false)}
                  className="rounded-xl p-2 text-mist-400 hover:text-white hover:bg-white/10 transition-colors"
                  aria-label="Close notifications drawer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-6 no-scrollbar">
                <NotificationsPanel
                  onNavigate={(targetTab) => {
                    setNotificationsDrawerOpen(false);
                    handleNavigate(targetTab as TabId);
                  }}
                />
              </div>
            </aside>
          </div>
        </>
      )}

      {/* Global Combined Front Desk Alarm Popup (renders above every page/tab/drawer) */}
      {ringingReminders.length > 0 &&
        (typeof document !== 'undefined'
          ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Front Desk Reminder Alarm Popup"
              className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
            >
              <div
                className="w-full max-w-md max-h-[80vh] flex flex-col rounded-2xl border-2 p-4 sm:p-5 shadow-[0_24px_80px_rgba(245,158,11,0.38)]"
                style={{
                  backgroundColor: '#0f172a',
                  borderColor: '#fbbf24',
                  color: '#ffffff',
                }}
              >
                <div className="flex items-center justify-between gap-2.5 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="h-9 w-9 rounded-xl flex items-center justify-center shadow-md shrink-0"
                      style={{ backgroundColor: '#fbbf24', color: '#0f172a' }}
                    >
                      <BellRing className="h-5 w-5 animate-bounce" />
                    </div>
                    <h3
                      className="text-base font-extrabold tracking-tight truncate"
                      style={{ color: '#ffffff' }}
                    >
                      {ringingReminders.length > 1
                        ? `${ringingReminders.length} Rooms Reminder Alert`
                        : `Room ${ringingReminders[0].room} Reminder Alert`}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleMute}
                    className="p-1.5 rounded-xl border transition shrink-0 cursor-pointer"
                    style={{
                      backgroundColor: '#1e293b',
                      borderColor: 'rgba(255, 255, 255, 0.25)',
                      color: alarmMuted ? '#fda4af' : '#fcd34d',
                    }}
                    title={alarmMuted ? 'Unmute alarm sound' : 'Mute alarm sound'}
                    aria-label={alarmMuted ? 'Unmute alarm sound' : 'Mute alarm sound'}
                  >
                    {alarmMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </button>
                </div>

                <div className="mt-3 flex-1 min-h-0 max-h-[42vh] overflow-y-auto space-y-2 pr-0.5">
                  {ringingReminders.map((rem) => {
                    const timeLabel = formatTimeFromMs(rem.alertAtMs) || rem.dueTime || rem.dueDateTime || 'Now';
                    const rawTitle = (rem.title || '').trim();
                    const rawText = (rem.text || '').trim();
                    const rawNote = (rem.specialInstructions || '').trim();
                    const isAutoScheduledText =
                      rawTitle && rawText.toLowerCase().startsWith(`${rawTitle.toLowerCase()} scheduled for`);
                    const reasonDetails = [
                      !isAutoScheduledText && rawText && rawText.toLowerCase() !== rawTitle.toLowerCase()
                        ? rawText
                        : '',
                      rawNote && rawNote.toLowerCase() !== rawText.toLowerCase() ? rawNote : '',
                    ]
                      .filter(Boolean)
                      .join(' — ');
                    const primaryReason = rawTitle || reasonDetails || 'Wake-Up / Guest Reminder';
                    const isCompactMulti = ringingReminders.length > 1;

                    return (
                      <div
                        key={rem.id}
                        className={`rounded-xl border ${isCompactMulti ? 'p-3 space-y-1.5' : 'p-3.5 space-y-1.5'}`}
                        style={{
                          backgroundColor: '#111c33',
                          borderColor: 'rgba(255, 255, 255, 0.22)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-extrabold" style={{ color: '#fbbf24' }}>
                            Room {rem.room}
                          </span>
                          <span
                            className="text-xs font-bold border px-2.5 py-0.5 rounded-full shrink-0"
                            style={{
                              color: '#ffffff',
                              backgroundColor: 'rgba(245, 158, 11, 0.25)',
                              borderColor: 'rgba(251, 191, 36, 0.65)',
                            }}
                          >
                            {timeLabel}
                          </span>
                        </div>

                        <p
                          className="text-sm font-bold leading-snug"
                          style={{ color: '#ffffff' }}
                        >
                          {primaryReason}
                        </p>
                        {rawTitle && reasonDetails && (
                          <p
                            className="text-xs font-medium leading-relaxed"
                            style={{ color: '#e2e8f0' }}
                          >
                            {reasonDetails}
                          </p>
                        )}

                        {isCompactMulti && (
                          <div className="flex items-center justify-end gap-1.5 pt-0.5">
                            <button
                              type="button"
                              onClick={() => handleSnoozeAlarm(rem.id, 5, rem.alarm?.snoozeCount)}
                              className="px-2 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer"
                              style={{
                                color: '#ffffff',
                                backgroundColor: '#1e293b',
                                borderColor: 'rgba(255, 255, 255, 0.25)',
                              }}
                            >
                              Snooze +5m
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCompleteAlarm(rem.id)}
                              className="px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer"
                              style={{
                                color: '#0f172a',
                                backgroundColor: '#fbbf24',
                              }}
                            >
                              Mark Completed
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div
                    className="inline-flex rounded-xl border p-0.5"
                    style={{
                      backgroundColor: '#090f1d',
                      borderColor: 'rgba(255, 255, 255, 0.25)',
                    }}
                  >
                    {[5, 10, 15].map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => handleSnoozeAllAlarms(mins)}
                        className="px-2.5 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer hover:bg-white/10"
                        style={{ color: '#f8fafc' }}
                      >
                        {mins === 5 ? 'Snooze +5m' : `+${mins}m`}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleCompleteAllAlarms}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold shadow-md transition cursor-pointer hover:opacity-95 ml-auto"
                    style={{
                      backgroundColor: '#fbbf24',
                      color: '#0f172a',
                    }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" style={{ color: '#0f172a' }} />
                    <span>{ringingReminders.length > 1 ? 'Mark All Completed' : 'Mark Completed'}</span>
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
          : null)}
      <MobileHeadsUpBanner notification={headsUpNotif} isLight={state.theme === 'light'} />
      <DesktopFloatingToast notification={headsUpNotif} isLight={state.theme === 'light'} />
    </div>
  );
}
