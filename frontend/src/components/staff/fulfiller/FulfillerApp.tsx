'use client';

import { Suspense, useState, useEffect, useRef, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  Bell,
  Building2,
  CheckCircle2,
  Gauge,
  Globe,
  ListChecks,
  LogOut,
  Moon,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useDemo } from '@/lib/store';
import { useAuth } from '@/lib/authContext';
import { fetchHotelEmployees } from '@/lib/hotelEmployeesApi';
import { registerFulfillerPushNotifications } from '@/lib/pushNotifications';
import {
  ensureDesktopNotificationPermission,
  isDesktopNotificationsMuted,
  isTauriApp,
  sendDesktopNotification,
  subscribeDesktopMuteChange,
  subscribeDesktopNotificationClicks,
} from '@/lib/desktopNotifications';
import { subscribeHotelFrontDeskStream, fetchHotelNotifications } from '@/lib/frontDeskRequestsApi';
import {
  fetchHotelNotificationSound,
  resolveNotificationAudioUrl,
  type HotelNotificationSoundDto,
} from '@/lib/notificationSoundApi';
import { playConfiguredNotificationSound, stopActiveNotificationAudio } from '@/lib/alarmTone';
import { useServiceVisibility } from '@/lib/useServiceVisibility';
import { seedItems, seedNotifications } from '@/lib/mockData';
import { useI18n } from '@/lib/i18n';
import { LanguageSelector } from '@/components/shared/LanguageSelector';
import { HotelLogo, isCustomImageLogo } from '@/components/shared/HotelLogo';
import { MobileHeadsUpBanner, type HeadsUpNotification } from '@/components/shared/MobileHeadsUpBanner';
import { DesktopFloatingToast, formatToastTimestamp } from '@/components/shared/DesktopFloatingToast';
import { SwipeableNotificationItem } from '@/components/shared/SwipeableNotificationItem';
import { cn } from '@/lib/utils';
import { FulfillerTasksTab } from './FulfillerTasksTab';
import { FulfillerNotificationsTab } from './FulfillerNotificationsTab';
import { FulfillerProfileTab } from './FulfillerProfileTab';
import { FulfillerPoliciesTab } from './FulfillerPoliciesTab';
import { SlaMonitorView } from '@/components/shared/SlaMonitorView';
import { useFulfillerI18n } from './fulfillerI18n';
import {
  FULFILLER_PROFILES,
  type FulfillerDeptKey,
  type FulfillerProfile,
  taskMatchesFulfillerDept,
  isTaskAssignedToProfile,
} from './fulfillerProfiles';
import { playChime } from './chime';
import { BreakRequestModal } from './BreakRequestModal';
import { useBreakRequest, type DutyRequestRecord } from './breakRequests';
import type { DutyStatusRequest, ShiftScheduleRecord, StaffAccount } from '@/types/demo';

type FulfillerTab = 'tasks' | 'sla' | 'notifications' | 'policies' | 'profile';

type NavbarDutyStatusKey =
  | 'loading'
  | 'pending_duty_request'
  | 'on_duty'
  | 'on_break'
  | 'off_duty'
  | 'scheduled'
  | 'on_leave'
  | 'shift_conflict';

interface ResolvedNavbarDutyStatus {
  key: NavbarDutyStatusKey;
  pendingTitle?: string;
}

function matchesEmployeeIdentity(
  record: {
    employeeId?: string;
    employeeCode?: string | null;
    employeeName?: string;
    name?: string;
    email?: string;
  },
  employeeCode: string,
  employeeName: string,
  employeeEmail: string,
): boolean {
  const recCode = (record.employeeCode || record.employeeId || '').trim().toLowerCase();
  if (employeeCode && recCode && recCode === employeeCode.toLowerCase()) return true;
  const recEmail = (record.email || '').trim().toLowerCase();
  if (employeeEmail && recEmail && recEmail === employeeEmail.toLowerCase()) return true;
  const recName = (record.employeeName || record.name || '').trim().toLowerCase();
  if (employeeName && recName && recName === employeeName.toLowerCase()) return true;
  return false;
}

/**
 * Resolves the fulfiller's real working status strictly from confirmed availability,
 * pending/approved/rejected/completed duty requests, and active shift schedule records.
 * Pending duty requests always take precedence over On Duty so unapproved requests are
 * never displayed as active On Duty.
 */
function resolveNavbarDutyStatus(params: {
  isLoading: boolean;
  breakRequest: DutyRequestRecord | null;
  pendingDutyRequest?: DutyRequestRecord | DutyStatusRequest | null;
  hasPendingShiftChange: boolean;
  matchedStaff?: StaffAccount;
  matchedShift?: ShiftScheduleRecord;
  globalAvailability?: 'on_duty' | 'break' | 'off_duty';
}): ResolvedNavbarDutyStatus {
  const {
    isLoading,
    breakRequest,
    pendingDutyRequest,
    hasPendingShiftChange,
    matchedStaff,
    matchedShift,
    globalAvailability,
  } = params;

  if (isLoading) {
    return { key: 'loading' };
  }

  // Pending duty request must never be interpreted as confirmed On Duty
  if (breakRequest?.status === 'pending') {
    return {
      key: 'pending_duty_request',
      pendingTitle: breakRequest.title || breakRequest.reason,
    };
  }
  if (pendingDutyRequest) {
    const reqStatus = 'requestedStatus' in pendingDutyRequest ? pendingDutyRequest.requestedStatus : undefined;
    const label =
      reqStatus === 'break'
        ? 'Break Requested'
        : reqStatus === 'off_duty'
          ? 'Off Duty Requested'
          : reqStatus === 'on_duty'
            ? 'On Duty Requested'
            : 'Duty request';
    return { key: 'pending_duty_request', pendingTitle: label };
  }
  if (hasPendingShiftChange) {
    return { key: 'pending_duty_request', pendingTitle: 'Emergency Shift Relief' };
  }

  if (matchedStaff?.status === 'inactive') {
    return { key: 'off_duty' };
  }

  // Respect terminal or non-working shift schedule states for the employee
  if (matchedShift) {
    if (matchedShift.status === 'completed' || matchedShift.status === 'off') {
      return { key: 'off_duty' };
    }
    if (matchedShift.status === 'leave') {
      return { key: 'on_leave' };
    }
    if (matchedShift.status === 'conflict') {
      return { key: 'shift_conflict' };
    }
  }

  // Confirmed break or off-duty from staff record or active fulfiller state
  const confirmedAvail = matchedStaff?.availability ?? globalAvailability;
  if (confirmedAvail === 'break') {
    return { key: 'on_break' };
  }
  if (confirmedAvail === 'off_duty') {
    return { key: 'off_duty' };
  }

  if (matchedShift?.status === 'scheduled' && !matchedStaff?.availability) {
    return { key: 'scheduled' };
  }

  if (confirmedAvail === 'on_duty') {
    return { key: 'on_duty' };
  }

  return { key: 'off_duty' };
}

function FulfillerAppContent() {
  const { tr, trPhrase } = useFulfillerI18n();
  const router = useRouter();
  const { user, loading: authLoading, logout, updateMyDutyStatus } = useAuth();
  const {
    state,
    currentHotelSlug,
    hydrated,
    currentHotelName,
    currentHotelLogo,
    setCurrentHotelLogo,
    setPersona,
    setSoundEnabled,
    setTheme,
    toasts,
    setFulfillerAvailability,
    notify,
    markNotificationRead,
  } = useDemo();
  const [activeTab, setActiveTabState] = useState<FulfillerTab>('tasks');

  const setActiveTab = useCallback((nextTab: FulfillerTab) => {
    setActiveTabState((prev) => {
      if (prev === nextTab) return prev;
      if (typeof window !== 'undefined') {
        window.history.pushState({ fulfillerTab: nextTab }, '');
      }
      return nextTab;
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    (window as unknown as { __FULFILLER_ACTIVE_TAB__?: string }).__FULFILLER_ACTIVE_TAB__ = activeTab;
  }, [activeTab]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.history.state?.fulfillerTab) {
      window.history.replaceState({ fulfillerTab: 'tasks' }, '');
    }
    const onPopState = (event: PopStateEvent) => {
      const tabFromHistory = event.state?.fulfillerTab as FulfillerTab | undefined;
      setActiveTabState(tabFromHistory || 'tasks');
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      delete (window as unknown as { __FULFILLER_ACTIVE_TAB__?: string }).__FULFILLER_ACTIVE_TAB__;
    };
  }, []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notifDropdownOpen, setNotifDropdownOpen] = useState(false);
  const [breakModalOpen, setBreakModalOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const { breakRequest } = useBreakRequest();
  const scrollRef = useRef<HTMLDivElement>(null);
  const prevTaskCountRef = useRef<number | null>(null);

  const backendAvailability: 'on_duty' | 'break' | 'off_duty' | undefined =
    user?.dutyStatus === 'ON_BREAK'
      ? 'break'
      : user?.dutyStatus === 'OFF_DUTY'
        ? 'off_duty'
        : user?.dutyStatus === 'ON_DUTY'
          ? 'on_duty'
          : undefined;
  const currentAvail = backendAvailability ?? state.fulfillerAvailability ?? 'on_duty';

  useEffect(() => {
    if (backendAvailability && hydrated && state.fulfillerAvailability !== backendAvailability) {
      setFulfillerAvailability(backendAvailability);
    }
  }, [backendAvailability, hydrated, setFulfillerAvailability, state.fulfillerAvailability]);

  const handleSyncAvailability = (next: 'on_duty' | 'break' | 'off_duty') => {
    setFulfillerAvailability(next);
    if (user) {
      const mapped = next === 'break' ? 'ON_BREAK' : next === 'off_duty' ? 'OFF_DUTY' : 'ON_DUTY';
      void updateMyDutyStatus(mapped).catch(() => {
        // Keep optimistic UI state; next refresh reconciles
      });
    }
  };

  const searchParams = useSearchParams();
  const rawParam = (searchParams?.get('dept') || '').toLowerCase();

  const getInitialDept = (): FulfillerDeptKey => {
    if (rawParam.includes('well') || rawParam.includes('spa')) return 'wellness';
    if (rawParam.includes('maint') || rawParam.includes('eng')) return 'maintenance';
    if (rawParam.includes('fnb') || rawParam.includes('food') || rawParam.includes('dining')) return 'fnb';
    if (state.activeDispatcherDept === 'Wellness') return 'wellness';
    if (state.activeDispatcherDept === 'Maintenance & Engineering') return 'maintenance';
    if (state.activeDispatcherDept === 'Food & Beverages') return 'fnb';
    return 'housekeeping';
  };

  const [fallbackDeptKey, setFallbackDeptKey] = useState<FulfillerDeptKey>(getInitialDept);
  const [dbSupervisorName, setDbSupervisorName] = useState<string | null>(null);
  const [dbSupervisorCode, setDbSupervisorCode] = useState<string | null>(null);

  const dbDeptKey: FulfillerDeptKey | null = (() => {
    const dbDept = (user?.departmentName || '').toLowerCase();
    if (!dbDept) return null;
    if (dbDept.includes('well') || dbDept.includes('spa')) return 'wellness';
    if (dbDept.includes('maint') || dbDept.includes('eng')) return 'maintenance';
    if (dbDept.includes('fnb') || dbDept.includes('food') || dbDept.includes('bev') || dbDept.includes('dining')) return 'fnb';
    if (dbDept.includes('house') || dbDept === 'room service') return 'housekeeping';
    return null;
  })();
  const activeDeptKey: FulfillerDeptKey = dbDeptKey || fallbackDeptKey;

  useEffect(() => {
    if (!user?.hotelSlug) {
      setDbSupervisorName(null);
      setDbSupervisorCode(null);
      return;
    }
    let active = true;
    const matchesDept = (deptName: string | null | undefined, key: FulfillerDeptKey) => {
      const d = (deptName || '').toLowerCase();
      if (key === 'maintenance') return d.includes('maint') || d.includes('eng');
      if (key === 'housekeeping') return d === user.departmentName?.toLowerCase();
      if (key === 'fnb') return d.includes('fnb') || d.includes('food') || d.includes('bev') || d.includes('dining');
      if (key === 'wellness') return d.includes('well') || d.includes('spa');
      return false;
    };
    fetchHotelEmployees(user.hotelSlug)
      .then((employees) => {
        if (!active) return;
        const sup = employees.find(
          (emp) =>
            emp.active &&
            String(emp.role || '').toUpperCase() === 'SUPERVISOR' &&
            matchesDept(emp.departmentName, activeDeptKey),
        );
        setDbSupervisorName(sup?.fullName || null);
        setDbSupervisorCode(sup?.employeeCode || null);
      })
      .catch(() => {
        if (active) {
          setDbSupervisorName(null);
          setDbSupervisorCode(null);
        }
      });
    return () => {
      active = false;
    };
  }, [user?.hotelSlug, user?.departmentName, activeDeptKey]);

  useEffect(() => {
    if (dbDeptKey) {
      if (fallbackDeptKey !== dbDeptKey) setFallbackDeptKey(dbDeptKey);
      return;
    }
    if (rawParam.includes('well') || rawParam.includes('spa')) setFallbackDeptKey('wellness');
    else if (rawParam.includes('maint') || rawParam.includes('eng')) setFallbackDeptKey('maintenance');
    else if (rawParam.includes('fnb') || rawParam.includes('food') || rawParam.includes('dining')) setFallbackDeptKey('fnb');
    else if (rawParam.includes('house')) setFallbackDeptKey('housekeeping');
  }, [dbDeptKey, fallbackDeptKey, rawParam]);

  useEffect(() => {
    if (user?.hotelLogo !== undefined) {
      setCurrentHotelLogo(user.hotelLogo || null);
    }
  }, [user?.hotelLogo, setCurrentHotelLogo]);

  const baseProfile: FulfillerProfile = FULFILLER_PROFILES[activeDeptKey] || FULFILLER_PROFILES.housekeeping;
  const { isServiceEnabled } = useServiceVisibility({
    scope: 'staff',
    hotelSlug: user?.hotelSlug || currentHotelSlug || 'grand-adp',
  });
  const tasksServiceEnabled =
    activeDeptKey === 'maintenance'
      ? isServiceEnabled('MAINTENANCE')
      : activeDeptKey === 'wellness'
        ? isServiceEnabled('SPA')
        : activeDeptKey === 'fnb'
          ? isServiceEnabled('DINING') || isServiceEnabled('EVENT_CELEBRATION')
          : isServiceEnabled('ROOM_SERVICE');

  const slaMonitorEnabled = isServiceEnabled('SLA_MONITOR');

  useEffect(() => {
    if (!tasksServiceEnabled && activeTab === 'tasks') {
      setActiveTab('policies');
    } else if (!slaMonitorEnabled && activeTab === 'sla') {
      setActiveTab(tasksServiceEnabled ? 'tasks' : 'policies');
    }
  }, [tasksServiceEnabled, slaMonitorEnabled, activeTab]);
  const profile: FulfillerProfile = user
    ? {
      deptKey: activeDeptKey,
      departmentName: user.departmentName || baseProfile.departmentName,
      employeeName: user.fullName || user.email || '',
      employeeId: user.employeeCode || '',
      roleTitle: user.departmentName ? `${user.departmentName} Task Fulfiller` : 'Task Fulfiller',
      assignedWork: '',
      assignedWorkDescription: '',
      assignedWorkTags: [],
      avatarInitials: (user.fullName || user.email || 'TF')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() || '')
        .join('') || 'TF',
      colorGradient: baseProfile.colorGradient,
      badgeTone: baseProfile.badgeTone,
      supervisorName: dbSupervisorName || '',
      supervisorCode: dbSupervisorCode || '',
      zone: '',
      email: user.email || '',
      gender: user.gender || null,
    }
    : {
      ...baseProfile,
      supervisorName: dbSupervisorName || '',
      supervisorCode: dbSupervisorCode || '',
    };

  // Set persona on mount
  useEffect(() => {
    setPersona('task_fulfiller');
  }, [setPersona]);

  // Register Android FCM push notifications when logged in on Capacitor
  useEffect(() => {
    if (!user?.userId) return;
    let cleanup: (() => void) | undefined;
    void registerFulfillerPushNotifications({
      onForegroundNotification: (title, body) => {
        notify(body ? `${title}: ${body}` : title);
      },
      onNotificationTap: () => {
        setActiveTab('tasks');
      },
    }).then((fn) => {
      cleanup = fn;
    });
    return () => {
      cleanup?.();
    };
  }, [user?.userId, notify]);

  // Audio chime trigger when new task enters queue
  const tasks = state.items.task_fulfiller ?? [];
  const [trayMuted, setTrayMuted] = useState<boolean>(() => isDesktopNotificationsMuted());
  useEffect(() => {
    return subscribeDesktopMuteChange((muted) => {
      setTrayMuted(muted);
      if (muted) {
        stopActiveNotificationAudio();
      }
    });
  }, []);
  const isSoundOn = (state.soundEnabled ?? true) && !trayMuted;
  useEffect(() => {
    if (!isSoundOn) {
      stopActiveNotificationAudio();
    }
  }, [isSoundOn]);

  useEffect(() => {
    if (prevTaskCountRef.current !== null && tasks.length > prevTaskCountRef.current) {
      if (isSoundOn && !isDesktopNotificationsMuted()) {
        playChime();
      }
    }
    prevTaskCountRef.current = tasks.length;
  }, [tasks.length, isSoundOn]);

  // Scroll to top on tab change
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeTab, activeDeptKey]);

  const seedItemIds = new Set([
    ...(seedItems.task_fulfiller ?? []).map((t) => t.id),
    ...(seedItems.department_dispatcher ?? []).map((t) => t.id),
    ...(seedItems.department_dispatcher_supervisor ?? []).map((t) => t.id),
  ]);
  const seedNotifIds = new Set((seedNotifications ?? []).map((n) => n.id));

  const isDbBackedDept =
    activeDeptKey === 'fnb' || activeDeptKey === 'housekeeping' || activeDeptKey === 'maintenance';

  const activeTaskCount = tasks.filter(
    (t) =>
      !(isDbBackedDept && seedItemIds.has(t.id)) &&
      taskMatchesFulfillerDept(t, activeDeptKey) &&
      isTaskAssignedToProfile(t, profile) &&
      (t.status === 'Assigned' || t.status === 'Accepted' || t.status === 'In progress'),
  ).length;
  const [backendReassignNotifs, setBackendReassignNotifs] = useState<Array<{
    id: string;
    title: string;
    message: string;
    timestamp: string;
    createdAtMs?: number;
    read: boolean;
    roleId: 'task_fulfiller';
    department?: string;
    itemId?: string;
  }>>([]);
  const seenBackendNotifIdsRef = useRef<Set<number>>(new Set());
  const backendNotifInitRef = useRef(false);

  useEffect(() => {
    const slug = currentHotelSlug || user?.hotelSlug;
    const myName = (user?.fullName || profile.employeeName || '').trim().toLowerCase();
    if (!slug || !myName) return;
    let active = true;

    const loadMyReassignNotifs = () => {
      void fetchHotelNotifications(slug)
        .then((rows) => {
          if (!active || !Array.isArray(rows)) return;
          const mine = rows.filter((n) => {
            const cat = (n.category || '').toUpperCase();
            if (cat !== 'TASK_REASSIGNED_IN' && cat !== 'TASK_REASSIGNED_OUT' && cat !== 'TASK_REASSIGN_REJECTED') {
              return false;
            }
            const target = (n.guestName || '').trim().toLowerCase();
            return target === myName;
          });

          const mapped = mine.map((n) => ({
            id: `db-reassign-notif-${n.id}`,
            title: n.title,
            message: n.message,
            timestamp: n.createdAt
              ? new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : 'Just now',
            createdAtMs: n.createdAt ? new Date(n.createdAt).getTime() : Date.now(),
            read: false,
            roleId: 'task_fulfiller' as const,
            department: user?.departmentName || undefined,
            itemId: undefined,
          }));
          setBackendReassignNotifs(mapped);

          if (!backendNotifInitRef.current) {
            mine.forEach((n) => seenBackendNotifIdsRef.current.add(n.id));
            backendNotifInitRef.current = true;
            return;
          }
          const newest = mine.find((n) => !seenBackendNotifIdsRef.current.has(n.id));
          mine.forEach((n) => seenBackendNotifIdsRef.current.add(n.id));
          if (newest) {
            notify(`${newest.title}: ${newest.message}`);
            setHeadsUpNotif({
              id: `db-reassign-notif-${newest.id}`,
              title: newest.title,
              message: newest.message,
              kind: newest.category === 'TASK_REASSIGN_REJECTED' ? 'alert' : 'task',
              onTap: () => {
                setHeadsUpNotif(null);
                setActiveTab('tasks');
              },
              onDismiss: () => setHeadsUpNotif(null),
              onMinimize: () => setHeadsUpNotif(null),
            });
          }
        })
        .catch(() => {});
    };

    loadMyReassignNotifs();
    const unsub = subscribeHotelFrontDeskStream(slug, (ev) => {
      const t = (ev?.type || '').toUpperCase();
      if (!t || t === 'NOTIFICATIONS_UPDATED' || t.startsWith('MAINTENANCE_')) {
        loadMyReassignNotifs();
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [currentHotelSlug, user?.hotelSlug, user?.fullName, user?.departmentName, profile.employeeName, notify]);

  const notifications = [
    ...backendReassignNotifs,
    ...(state.notifications ?? []).filter(
      (n) =>
        !(isDbBackedDept && seedNotifIds.has(n.id)) &&
        n.roleId === 'task_fulfiller' &&
        (n.department
          ? taskMatchesFulfillerDept({ department: n.department } as any, activeDeptKey)
          : true),
    ),
  ];
  const safetyAlerts = state.safetyAlerts ?? [];
  const unacknowledgedSafetyAlerts = safetyAlerts.filter(
    (a) =>
      a.status === 'broadcast_active' &&
      !(a.acknowledgedBy ?? []).includes(profile.employeeName) &&
      !(a.acknowledgedBy ?? []).includes(profile.employeeId) &&
      !(a.acknowledgedBy ?? []).includes('task_fulfiller'),
  );
  const unreadNotifCount =
    notifications.filter((n) => !n.read).length + unacknowledgedSafetyAlerts.length;

  const [headsUpNotif, setHeadsUpNotif] = useState<HeadsUpNotification | null>(null);
  const seenFulfillerPopupIdsRef = useRef<Set<string>>(new Set());
  const fulfillerPopupInitRef = useRef(false);
  const hotelSoundRef = useRef<HotelNotificationSoundDto | null>(null);

  useEffect(() => {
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
  }, [currentHotelSlug, user?.hotelSlug]);

  useEffect(() => {
    void ensureDesktopNotificationPermission();
    return subscribeDesktopNotificationClicks((action) => {
      if (action.tab === 'tasks' || action.tab === 'notifications') {
        setActiveTab(action.tab);
      }
    });
  }, []);

  useEffect(() => {
    const unread = notifications.filter((n) => !n.read);
    if (!fulfillerPopupInitRef.current) {
      unread.forEach((n) => seenFulfillerPopupIdsRef.current.add(n.id));
      fulfillerPopupInitRef.current = true;
      return;
    }
    const newest = unread.find((n) => !seenFulfillerPopupIdsRef.current.has(n.id));
    if (newest) {
      unread.forEach((n) => seenFulfillerPopupIdsRef.current.add(n.id));
      const isAlert = /safety|alert|emergency/i.test(newest.title);
      const isRouting = /rout|assign|transfer/i.test(`${newest.title} ${newest.message}`);
      const fulfillerKind = isAlert ? 'alert' : isRouting ? 'routing' : newest.itemId ? 'task' : 'request';
      const fulfillerBadge = isAlert
        ? 'Urgent Alert'
        : isRouting
          ? 'Task Routing'
          : newest.itemId
            ? 'Task Assigned'
            : 'Shift Update';
      const fulfillerLogo = user?.hotelLogo ?? currentHotelLogo ?? null;
      const fulfillerHotelName = user?.hotelName || currentHotelName || null;
      const fulfillerTime = formatToastTimestamp(newest.createdAtMs ?? newest.timestamp);
      void (async () => {
        const cfg = hotelSoundRef.current;
        const allowSound = isSoundOn && !isDesktopNotificationsMuted();
        let playedInApp = false;
        if (allowSound) {
          playedInApp = await playConfiguredNotificationSound(
            cfg?.soundId || 'chime',
            resolveNotificationAudioUrl(cfg?.customSoundUrl),
          );
        }
        if (isTauriApp()) {
          await sendDesktopNotification({
            dedupeKey: `fulfiller-${newest.id}`,
            title: trPhrase(newest.title) || (isAlert ? 'Safety Alert' : newest.itemId ? 'Task Assigned' : 'Shift Update'),
            body: trPhrase(newest.message) || 'Click to view task details.',
            kind: fulfillerKind,
            badge: fulfillerBadge,
            timestamp: fulfillerTime,
            hotelLogo: fulfillerLogo,
            hotelName: fulfillerHotelName,
            theme: state.theme === 'light' ? 'light' : 'dark',
            silent: !allowSound || isDesktopNotificationsMuted() || playedInApp,
            action: { tab: newest.itemId ? 'tasks' : 'notifications', kind: fulfillerKind },
          });
        }
      })();
      if (!isTauriApp()) {
        setHeadsUpNotif({
          id: `fulfiller-${newest.id}`,
          title: trPhrase(newest.title),
          message: trPhrase(newest.message),
          kind: fulfillerKind,
          badge: fulfillerBadge,
          timestamp: fulfillerTime,
          hotelLogo: fulfillerLogo,
          hotelName: fulfillerHotelName,
          onTap: () => {
            setHeadsUpNotif(null);
            markNotificationRead(newest.id);
            setActiveTab(newest.itemId ? 'tasks' : 'notifications');
          },
          onDismiss: () => {
            setHeadsUpNotif(null);
            markNotificationRead(newest.id);
          },
          onMinimize: () => setHeadsUpNotif(null),
        });
      }
    }
  }, [notifications, markNotificationRead, trPhrase, isSoundOn]);

  const isLight = state.theme === 'light';
  const lookupEmployeeCode = (user?.employeeCode || (!authLoading && !user ? profile.employeeId : '')).trim();
  const lookupEmployeeName = (user?.fullName || (!authLoading && !user ? profile.employeeName : '')).trim();
  const lookupEmployeeEmail = (user?.email || (!authLoading && !user ? profile.email : '')).trim();

  const matchedStaff = (state.staffAccounts ?? []).find((s) =>
    matchesEmployeeIdentity(s, lookupEmployeeCode, lookupEmployeeName, lookupEmployeeEmail),
  );
  const matchedShift = (state.shiftSchedules ?? []).find((s) =>
    matchesEmployeeIdentity(s, lookupEmployeeCode, lookupEmployeeName, ''),
  );
  const pendingRosterDutyReq = (state.dutyStatusRequests ?? []).find(
    (r) =>
      r.status === 'pending' &&
      matchesEmployeeIdentity(r, lookupEmployeeCode, lookupEmployeeName, ''),
  );

  const hotelDisplayName = (user?.hotelName || (!authLoading ? currentHotelName : '')).trim();
  const hotelSubtitle = (
    (user as { hotelSubtitle?: string | null; hotelTagline?: string | null } | null)?.hotelSubtitle ||
    (user as { hotelTagline?: string | null } | null)?.hotelTagline ||
    ''
  ).trim();
  const employeeDisplayName = (user?.fullName || (!authLoading ? profile.employeeName : '')).trim();

  const resolvedDutyStatus = resolveNavbarDutyStatus({
    isLoading: (authLoading && !user) || !hydrated,
    breakRequest,
    pendingDutyRequest: pendingRosterDutyReq ?? null,
    hasPendingShiftChange: state.shiftChangeRequest?.status === 'pending',
    matchedStaff,
    matchedShift,
    globalAvailability: backendAvailability ?? state.fulfillerAvailability,
  });

  const dutyStatusMeta = (() => {
    switch (resolvedDutyStatus.key) {
      case 'loading':
        return {
          label: tr('loadingStatus'),
          title: tr('loadingStatus'),
          badgeClass: isLight
            ? 'bg-[#f4f4f5] text-[#52525b] border-[#d4d4d8]'
            : 'bg-[#71717a]/20 text-[#d4d4d8] border-[#a1a1aa]/30',
          dotClass: isLight ? 'bg-[#71717a] animate-pulse' : 'bg-[#a1a1aa] animate-pulse',
        };
      case 'pending_duty_request':
        return {
          label: tr('pendingDutyRequest'),
          title: tr('dutyTitlePending', {
            title: trPhrase(resolvedDutyStatus.pendingTitle || 'Duty request'),
            supervisor: profile.supervisorName,
          }),
          badgeClass: isLight
            ? 'bg-[#fffbeb] text-[#b45309] border-[#fcd34d] hover:border-[#f59e0b]'
            : 'bg-[#f59e0b]/18 text-[#fcd34d] border-[#f59e0b]/45 hover:border-[#fbbf24]/70',
          dotClass: isLight ? 'bg-[#f59e0b] animate-pulse' : 'bg-[#fbbf24] animate-pulse',
        };
      case 'on_break':
        return {
          label: tr('onBreak'),
          title: tr('dutyTitleBreak'),
          badgeClass: isLight
            ? 'bg-[#f0f9ff] text-[#0369a1] border-[#7dd3fc] hover:border-[#0ea5e9]'
            : 'bg-[#0ea5e9]/18 text-[#7dd3fc] border-[#38bdf8]/45 hover:border-[#38bdf8]/70',
          dotClass: isLight ? 'bg-[#0ea5e9] animate-pulse' : 'bg-[#38bdf8] animate-pulse',
        };
      case 'off_duty':
        return {
          label: tr('offDuty'),
          title: tr('dutyTitleOff'),
          badgeClass: isLight
            ? 'bg-[#f4f4f5] text-[#52525b] border-[#d4d4d8] hover:border-[#a1a1aa]'
            : 'bg-[#71717a]/20 text-[#d4d4d8] border-[#a1a1aa]/30 hover:border-[#d4d4d8]/50',
          dotClass: isLight ? 'bg-[#71717a]' : 'bg-[#a1a1aa]',
        };
      case 'scheduled':
        return {
          label: tr('statusScheduled'),
          title: tr('dutyTitleScheduled', { supervisor: profile.supervisorName }),
          badgeClass: isLight
            ? 'bg-[#eef2ff] text-[#4338ca] border-[#a5b4fc] hover:border-[#6366f1]'
            : 'bg-[#818cf8]/18 text-[#c7d2fe] border-[#818cf8]/40 hover:border-[#a5b4fc]/70',
          dotClass: isLight ? 'bg-[#6366f1]' : 'bg-[#818cf8]',
        };
      case 'on_leave':
        return {
          label: tr('statusOnLeave'),
          title: tr('dutyTitleLeave', { supervisor: profile.supervisorName }),
          badgeClass: isLight
            ? 'bg-[#f4f4f5] text-[#52525b] border-[#d4d4d8]'
            : 'bg-[#71717a]/20 text-[#d4d4d8] border-[#a1a1aa]/30',
          dotClass: isLight ? 'bg-[#71717a]' : 'bg-[#a1a1aa]',
        };
      case 'shift_conflict':
        return {
          label: tr('statusShiftConflict'),
          title: tr('dutyTitleConflict', { supervisor: profile.supervisorName }),
          badgeClass: isLight
            ? 'bg-[#fff1f2] text-[#be123c] border-[#fda4af] hover:border-[#f43f5e]'
            : 'bg-[#f43f5e]/18 text-[#fda4af] border-[#f43f5e]/45 hover:border-[#fb7185]/70',
          dotClass: isLight ? 'bg-[#f43f5e] animate-pulse' : 'bg-[#fb7185] animate-pulse',
        };
      case 'on_duty':
      default:
        return {
          label: tr('onDuty'),
          title: tr('dutyTitleOn', { supervisor: profile.supervisorName }),
          badgeClass: isLight
            ? 'bg-[#ecfdf5] text-[#047857] border-[#6ee7b7] hover:border-[#34d399]'
            : 'bg-[#10b981]/18 text-[#6ee7b7] border-[#10b981]/45 hover:border-[#34d399]/70',
          dotClass: isLight ? 'bg-[#10b981]' : 'bg-[#34d399]',
        };
    }
  })();

  const activeDeptLabel = trPhrase(user?.departmentName || matchedStaff?.department || profile.departmentName);
  const activeZoneLabel = trPhrase(matchedStaff?.floorZone || matchedShift?.floorZone || profile.zone);
  const activeLocationLine = activeZoneLabel ? `${activeDeptLabel} · ${activeZoneLabel}` : activeDeptLabel;

  async function handleLogoutConfirm() {
    setLogoutModalOpen(false);
    await logout();
    router.replace('/login');
  }

  return (
    <div
      translate="no"
      className={cn(
        'fulfiller-root notranslate fixed inset-0 flex flex-col overflow-hidden transition-colors duration-300',
        isLight
          ? 'fulfiller-light bg-[#fbfaf7] text-[#353229]'
          : 'fulfiller-dark bg-gradient-to-b from-[#0c0c0e] via-[#121215] to-[#09090b]',
      )}
    >
      {/* Scoped Theme Styles for Task Fulfiller: Matching Department Manager warm luxury palette in Light Mode */}
      <style>{`
        .fulfiller-root.fulfiller-dark {
          --page: 12 12 14;
          --ink-950: 20 20 23;
          --ink-900: 28 28 32;
          --ink-850: 33 33 38;
          --ink-800: 42 41 47;
          --ink-700: 58 54 58;
          --ink-600: 78 72 74;
          --white: 247 244 237; /* Cream-coloured primary text */
          --mist-100: 247 244 237;
          --mist-200: 236 228 217;
          --mist-300: 217 206 190; /* Warm beige */
          --mist-400: 166 152 134; /* Warm taupe */
          --mist-500: 128 116 102; /* Subtle brown */
          --a: 223 193 135; /* Champagne-gold */
          --b: 200 169 110; /* Muted gold */
          --on-a: #141417;
          --t-emerald: 200 169 110;
          --t-amber: 223 193 135;
          --t-sky: 212 184 150;
          --t-rose: 206 142 122;
          --t-violet: 196 166 128;
          color: #f7f4ed;
        }

        .fulfiller-root.fulfiller-light {
          --warm-canvas: #fbfaf7;
          --warm-panel: #ffffff;
          --warm-sidebar: #fbfaf7;
          --warm-soft: #f6f3ec;
          --warm-highlight: #ebe2cc;
          --warm-selected: #ded6c1;
          --warm-line: #e7e2d7;
          --warm-control: #b7b09e;
          --warm-ink: #353229;
          --warm-muted: #686252;
          --warm-primary: #353229;
          --warm-on-primary: #ffffff;
          --warm-focus: #8b7550;
          --warm-shadow: 0 4px 18px rgba(53, 50, 41, 0.04);

          --page: 251 250 247;
          --ink-950: 255 255 255;
          --ink-900: 255 255 255;
          --ink-850: 251 250 247;
          --ink-800: 246 243 236;
          --ink-700: 235 226 204;
          --ink-600: 222 214 193;
          --white: 53 50 41;
          --mist-100: 53 50 41;
          --mist-200: 65 60 50;
          --mist-300: 104 98 82;
          --mist-400: 140 132 114;
          --mist-500: 183 176 158;
          --a: 53 50 41;
          --b: 183 176 158;
          --on-a: #ffffff;
          --t-emerald: 53 50 41;
          --t-amber: 139 117 80;
          --t-sky: 104 98 82;
          --t-rose: 153 27 27;
          --t-violet: 104 98 82;
          color: #353229;
        }

        /* Dark Theme Overrides */
        .fulfiller-dark #fulfiller-phone-shell {
          background-color: #141417 !important;
          border-color: rgba(165, 130, 95, 0.24) !important;
        }
        .fulfiller-dark header {
          background-color: rgba(24, 24, 28, 0.95) !important;
          border-color: rgba(165, 130, 95, 0.24) !important;
        }
        .fulfiller-dark nav {
          background-color: rgba(24, 24, 28, 0.95) !important;
          border-color: rgba(165, 130, 95, 0.24) !important;
        }
        .fulfiller-dark .border-white\/10,
        .fulfiller-dark .border-white\/20,
        .fulfiller-dark .border-white\/\[0\.08\],
        .fulfiller-dark .border-white\/\[0\.06\],
        .fulfiller-dark .border-white\/\[0\.04\],
        .fulfiller-dark .border-white\/\[0\.03\],
        .fulfiller-dark .border-white\/\[0\.02\],
        .fulfiller-dark .border-emerald-500\/40,
        .fulfiller-dark .border-emerald-500\/30,
        .fulfiller-dark .border-emerald-500\/20,
        .fulfiller-dark .border-emerald-400\/40,
        .fulfiller-dark .border-emerald-400\/30,
        .fulfiller-dark .border-emerald-400\/20,
        .fulfiller-dark .border-amber-400\/40,
        .fulfiller-dark .border-amber-400\/30,
        .fulfiller-dark .border-amber-400\/20,
        .fulfiller-dark .border-sky-500\/30,
        .fulfiller-dark .border-purple-400\/30 {
          border-color: rgba(165, 130, 95, 0.24) !important;
        }
        .fulfiller-dark .bg-white\/\[0\.03\],
        .fulfiller-dark .bg-white\/\[0\.04\],
        .fulfiller-dark .bg-white\/\[0\.02\],
        .fulfiller-dark .bg-white\/\[0\.06\],
        .fulfiller-dark .bg-emerald-500\/\[0\.03\],
        .fulfiller-dark .bg-emerald-500\/\[0\.06\],
        .fulfiller-dark .bg-emerald-500\/10,
        .fulfiller-dark .bg-amber-400\/\[0\.03\],
        .fulfiller-dark .bg-amber-400\/\[0\.04\],
        .fulfiller-dark .bg-amber-400\/10,
        .fulfiller-dark .bg-purple-400\/\[0\.04\] {
          background-color: #1c1c20 !important;
        }
        .fulfiller-dark .text-white {
          color: #f7f4ed !important;
        }
        .fulfiller-dark .text-mist-200,
        .fulfiller-dark .text-mist-300 {
          color: #d9cebe !important;
        }
        .fulfiller-dark .text-mist-400,
        .fulfiller-dark .text-mist-500 {
          color: #a69886 !important;
        }
        .fulfiller-dark .text-emerald-400,
        .fulfiller-dark .text-emerald-300,
        .fulfiller-dark .text-amber-400,
        .fulfiller-dark .text-amber-300,
        .fulfiller-dark .text-amber-200,
        .fulfiller-dark .text-sky-400 {
          color: #dfc187 !important;
        }
        .fulfiller-dark .bg-emerald-500,
        .fulfiller-dark .bg-emerald-600,
        .fulfiller-dark .bg-amber-400,
        .fulfiller-dark .bg-sky-500 {
          background-color: #c8a96e !important;
          color: #141417 !important;
        }
        .fulfiller-dark button.bg-emerald-500:hover,
        .fulfiller-dark button.bg-amber-400:hover,
        .fulfiller-dark button.bg-sky-500:hover {
          background-color: #dfc187 !important;
          color: #141417 !important;
        }
        .fulfiller-dark .bg-emerald-500\/20,
        .fulfiller-dark .bg-emerald-400\/20,
        .fulfiller-dark .bg-amber-400\/20,
        .fulfiller-dark .bg-amber-500\/20,
        .fulfiller-dark .bg-sky-400\/20,
        .fulfiller-dark .bg-purple-400\/20 {
          background-color: rgba(200, 169, 110, 0.16) !important;
          color: #dfc187 !important;
          border-color: rgba(165, 130, 95, 0.35) !important;
        }

        /* Department Manager Light Theme Overrides */
        .fulfiller-light #fulfiller-phone-shell {
          background-color: #fbfaf7 !important;
          border-color: #e7e2d7 !important;
          color: #353229 !important;
        }
        .fulfiller-light header {
          background-color: rgba(255, 255, 255, 0.98) !important;
          border-color: #e7e2d7 !important;
          box-shadow: 0 1px 3px rgba(53, 50, 41, 0.03) !important;
        }
        .fulfiller-light nav {
          background-color: rgba(255, 255, 255, 0.98) !important;
          border-color: #e7e2d7 !important;
          box-shadow: 0 -4px 18px rgba(53, 50, 41, 0.04) !important;
        }
        .fulfiller-light .border-white\/10,
        .fulfiller-light .border-white\/20,
        .fulfiller-light .border-white\/\[0\.08\],
        .fulfiller-light .border-white\/\[0\.06\],
        .fulfiller-light .border-white\/\[0\.04\],
        .fulfiller-light .border-white\/\[0\.03\],
        .fulfiller-light .border-white\/\[0\.02\],
        .fulfiller-light .border-slate-300\/70,
        .fulfiller-light .border-slate-300\/80,
        .fulfiller-light .border-slate-200,
        .fulfiller-light .border-emerald-500\/40,
        .fulfiller-light .border-emerald-500\/30,
        .fulfiller-light .border-emerald-400\/40,
        .fulfiller-light .border-amber-400\/40,
        .fulfiller-light .border-\[rgba\(165\,130\,95\,0\.18\)\],
        .fulfiller-light .border-\[rgba\(165\,130\,95\,0\.2\)\],
        .fulfiller-light .border-\[rgba\(165\,130\,95\,0\.24\)\],
        .fulfiller-light .border-\[rgba\(165\,130\,95\,0\.25\)\],
        .fulfiller-light .border-\[rgba\(165\,130\,95\,0\.28\)\],
        .fulfiller-light .border-\[rgba\(165\,130\,95\,0\.3\)\],
        .fulfiller-light .border-\[rgba\(165\,130\,95\,0\.35\)\],
        .fulfiller-light .border-\[rgba\(165\,130\,95\,0\.4\)\] {
          border-color: #e7e2d7 !important;
        }
        .fulfiller-light .bg-white\/\[0\.03\],
        .fulfiller-light .bg-white\/\[0\.04\],
        .fulfiller-light .bg-white\/\[0\.02\],
        .fulfiller-light .bg-white\/\[0\.06\],
        .fulfiller-light .bg-emerald-500\/\[0\.03\],
        .fulfiller-light .bg-emerald-500\/\[0\.06\],
        .fulfiller-light .bg-amber-400\/\[0\.03\],
        .fulfiller-light .bg-amber-400\/\[0\.04\],
        .fulfiller-light .bg-\[\#1a1918\],
        .fulfiller-light .bg-\[\#14120e\],
        .fulfiller-light .bg-\[\#161513\],
        .fulfiller-light .bg-\[\#1c1c20\],
        .fulfiller-light .bg-\[\#1e1c1a\],
        .fulfiller-light .bg-\[\#141417\],
        .fulfiller-light .bg-\[\#18181c\],
        .fulfiller-light .bg-ink-950,
        .fulfiller-light .bg-ink-900 {
          background-color: #ffffff !important;
          color: #353229 !important;
          border-color: #e7e2d7 !important;
          box-shadow: 0 4px 18px rgba(53, 50, 41, 0.04), 0 1px 3px rgba(53, 50, 41, 0.02);
        }

        /* High-Contrast Department Manager Text Colors */
        .fulfiller-light :not(button):not([class*="bg-[#353229]"]):not(.btn-dark).text-white,
        .fulfiller-light :not(button):not([class*="bg-[#353229]"]):not(.btn-dark).text-\[\#f7f4ed\],
        .fulfiller-light :not(button):not([class*="bg-[#353229]"]):not(.btn-dark).text-mist-100 {
          color: #353229 !important;
        }
        .fulfiller-light .text-\[\#ded6c9\],
        .fulfiller-light .text-\[\#d9cebe\],
        .fulfiller-light .text-mist-200,
        .fulfiller-light .text-mist-300 {
          color: #686252 !important;
        }
        .fulfiller-light .text-\[\#d4b896\],
        .fulfiller-light .text-\[\#a89f91\],
        .fulfiller-light .text-\[\#a69886\],
        .fulfiller-light .text-mist-400,
        .fulfiller-light .text-mist-500 {
          color: #8c8472 !important;
        }
        .fulfiller-light .text-\[\#dfc187\],
        .fulfiller-light .text-\[\#c8a96e\] {
          color: #8b7550 !important;
        }
        .fulfiller-light .text-emerald-600,
        .fulfiller-light .text-emerald-400,
        .fulfiller-light .text-emerald-300 {
          color: #353229 !important;
        }
        .fulfiller-light .text-amber-600,
        .fulfiller-light .text-amber-500,
        .fulfiller-light .text-amber-400,
        .fulfiller-light .text-amber-300 {
          color: #8b7550 !important;
        }
        .fulfiller-light .text-sky-600,
        .fulfiller-light .text-sky-400,
        .fulfiller-light .text-sky-300 {
          color: #4a5568 !important;
        }
        .fulfiller-light .text-rose-200,
        .fulfiller-light .text-rose-200\/90,
        .fulfiller-light .text-rose-300,
        .fulfiller-light .text-rose-400 {
          color: #991b1b !important;
        }

        /* Dark Luxury Primary Action Buttons in Light Mode: Guaranteed white text */
        .fulfiller-light button.bg-\[\#353229\],
        .fulfiller-light button.bg-\[\#353229\] *,
        .fulfiller-light button[class*="bg-[#353229]"],
        .fulfiller-light button[class*="bg-[#353229]"] *,
        .fulfiller-light [class*="bg-[#353229]"] button,
        .fulfiller-light [class*="bg-[#353229]"] button * {
          color: #ffffff !important;
        }
        .fulfiller-light button.bg-\[\#353229\]:hover,
        .fulfiller-light button[class*="bg-[#353229]"]:hover {
          background-color: #484438 !important;
          color: #ffffff !important;
        }

        /* Department Manager Style Action Buttons */
        .fulfiller-light .bg-emerald-500,
        .fulfiller-light .bg-emerald-600,
        .fulfiller-light .bg-amber-400,
        .fulfiller-light .bg-sky-500 {
          background-color: #353229 !important;
          color: #ffffff !important;
          border: 1px solid #353229 !important;
          font-weight: 600 !important;
        }
        .fulfiller-light button.bg-emerald-500:hover,
        .fulfiller-light button.bg-amber-400:hover,
        .fulfiller-light button.bg-sky-500:hover {
          background-color: #484438 !important;
          border-color: #484438 !important;
          color: #ffffff !important;
        }
        .fulfiller-light .bg-emerald-500\/20,
        .fulfiller-light .bg-emerald-400\/20,
        .fulfiller-light .bg-amber-400\/20,
        .fulfiller-light .bg-sky-400\/20,
        .fulfiller-light .bg-purple-400\/20 {
          background-color: #f6f3ec !important;
          color: #353229 !important;
          border-color: #e7e2d7 !important;
        }

        /* Department Manager Inputs, Selects & Modals */
        .fulfiller-light textarea,
        .fulfiller-light input[type="text"],
        .fulfiller-light input[type="search"],
        .fulfiller-light select {
          background-color: #ffffff !important;
          color: #353229 !important;
          border-color: #b7b09e !important;
          border-radius: 7px !important;
        }
        .fulfiller-light textarea:focus,
        .fulfiller-light input[type="text"]:focus,
        .fulfiller-light input[type="search"]:focus,
        .fulfiller-light select:focus {
          border-color: #8b7550 !important;
          outline: 2px solid #8b7550 !important;
          outline-offset: 1px !important;
        }
        .fulfiller-light textarea::placeholder,
        .fulfiller-light input::placeholder {
          color: #8c8472 !important;
        }
      `}</style>

      {/* Full-Screen Fluid Responsive Container */}
      <div
        id="fulfiller-phone-shell"
        className={cn(
          'relative flex flex-col w-full h-full overflow-hidden transition-colors duration-300',
          isLight
            ? 'bg-[#fbfaf7] text-[#353229]'
            : 'bg-[#141417] text-[#f7f4ed]',
        )}
      >
        {/* In-App Toast Notification Banner */}
        {toasts && toasts.length > 0 && (
          <div className="absolute top-16 inset-x-3 sm:inset-x-6 z-[60] pointer-events-none flex flex-col items-center gap-2">
            {toasts.map((t) => (
              <div
                key={t.id}
                className={cn(
                  'toast-in pointer-events-auto w-full max-w-md flex items-start gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs shadow-2xl animate-in slide-in-from-top-3 duration-200 backdrop-blur-xl',
                  isLight
                    ? 'border-[#e7e2d7] bg-[#ffffff] text-[#353229] shadow-[0_12px_40px_rgba(53,50,41,0.12)]'
                    : 'border-[rgba(165,130,95,0.4)] bg-[#1c1c20]/95 text-[#f7f4ed]',
                )}
              >
                <CheckCircle2 className={cn('mt-0.5 h-4 w-4 shrink-0', isLight ? 'text-[#353229]' : 'text-[#c8a96e]')} />
                <div className="min-w-0 flex-1">
                  <p className={cn('font-bold leading-snug', isLight ? 'text-[#353229]' : 'text-[#f7f4ed]')}>{trPhrase(t.text)}</p>
                  <p
                    className={cn(
                      'mt-0.5 text-[10px] uppercase font-mono tracking-wider font-semibold',
                      isLight ? 'text-[#686252]' : 'text-[#a69886]',
                    )}
                  >
                    {tr('taskNotification')}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Responsive Header Bar: Mobile, Tablet & Desktop */}
        <header
          className={cn(
            'shrink-0 border-b px-4 sm:px-6 lg:px-9 py-2 min-h-[58px] z-40 transition-colors duration-300 flex items-center',
            isLight
              ? 'border-[#e7e2d7] bg-[#ffffff]/98 backdrop-blur-xl text-[#353229] shadow-xs'
              : 'border-[rgba(165,130,95,0.24)] bg-[#18181c]/95 text-[#f7f4ed] backdrop-blur-xl',
          )}
        >
          <div className="flex w-full items-center justify-between gap-3">
            {/* Top-Left Brand, Employee & Working Status Identity */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <div
                  aria-hidden="true"
                  className={cn(
                    'grid h-10 w-10 place-items-center shrink-0 transition-colors overflow-hidden',
                    isCustomImageLogo(user?.hotelLogo ?? currentHotelLogo)
                      ? 'bg-transparent border-0 shadow-none'
                      : cn(
                          'rounded-xl border shadow-sm',
                          isLight
                            ? 'border-[#ded6c1] bg-[#f6f3ec] text-[#353229]'
                            : 'border-[rgba(200,169,110,0.35)] bg-[#23201b] text-[#dfc187]',
                        ),
                  )}
                >
                  <HotelLogo
                    logo={user?.hotelLogo ?? currentHotelLogo}
                    alt={hotelDisplayName || 'Hotel logo'}
                    iconClassName="h-[22px] w-[22px]"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <h1
                      className={cn(
                        'text-xs sm:text-sm md:text-base font-bold tracking-tight truncate',
                        isLight ? 'text-[#353229]' : 'text-[#f7f4ed]',
                      )}
                      title={hotelDisplayName || undefined}
                    >
                      {hotelDisplayName || tr('loadingProperty')}
                    </h1>
                    {hotelSubtitle && (
                      <span
                        className={cn(
                          'hidden md:inline-block shrink-0 text-[10px] font-mono font-semibold uppercase tracking-wider truncate max-w-[180px]',
                          isLight ? 'text-[#8b7550]' : 'text-[#d4b896]',
                        )}
                      >
                        {trPhrase(hotelSubtitle)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 mt-0.5 min-w-0 flex-wrap">
                    <span
                      className={cn(
                        'text-[11px] sm:text-xs font-semibold truncate max-w-[140px] sm:max-w-[200px]',
                        isLight ? 'text-[#353229]' : 'text-[#ded6c9]',
                      )}
                      title={employeeDisplayName || undefined}
                    >
                      {employeeDisplayName || tr('loadingEmployee')}
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setBreakModalOpen(true);
                      }}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-bold border transition-all cursor-pointer shrink-0 whitespace-nowrap',
                        dutyStatusMeta.badgeClass,
                      )}
                      title={dutyStatusMeta.title}
                    >
                      <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', dutyStatusMeta.dotClass)} />
                      <span>{dutyStatusMeta.label}</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSyncAvailability(currentAvail === 'off_duty' ? 'on_duty' : 'off_duty');
                      }}
                      className={cn(
                        'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-bold border transition-all cursor-pointer shrink-0 whitespace-nowrap',
                        currentAvail === 'off_duty'
                          ? isLight
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                            : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                          : isLight
                            ? 'bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100'
                            : 'bg-rose-500/15 border-rose-500/40 text-rose-300 hover:bg-rose-500/25',
                      )}
                      title={currentAvail === 'off_duty' ? 'Switch to On Duty' : 'Switch to Off Duty'}
                    >
                      <span>{currentAvail === 'off_duty' ? 'Go On Duty' : 'Go Off Duty'}</span>
                    </button>

                    {activeLocationLine && (
                      <span
                        className={cn(
                          'text-[10px] sm:text-[11px] truncate font-medium min-w-0',
                          isLight ? 'text-[#686252]' : 'text-[#a69886]',
                        )}
                        title={activeLocationLine}
                      >
                        {activeLocationLine}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Header Actions: Settings Popup, Notification Symbol, Sign Out */}
            <div className="flex items-center gap-1.5 shrink-0">
              {/* Settings Button + Popup Card (hidden on mobile — moved into Profile -> Settings) */}
              <div className="relative hidden">
                <button
                  type="button"
                  onClick={() => {
                    setNotifDropdownOpen(false);
                    setSettingsOpen((prev) => !prev);
                  }}
                  aria-expanded={settingsOpen}
                  aria-haspopup="dialog"
                  aria-label={tr('settings')}
                  title={tr('settings')}
                  className={cn(
                    'grid h-8 w-8 place-items-center rounded-lg border transition-colors cursor-pointer',
                    settingsOpen
                      ? isLight
                        ? 'border-[#b7b09e] bg-[#ebe2cc] text-[#353229] ring-2 ring-[#ded6c1]'
                        : 'border-[#dfc187] bg-[#c8a96e]/20 text-[#dfc187] ring-2 ring-[#dfc187]/25'
                      : isLight
                        ? 'border-[#e7e2d7] bg-[#ffffff] text-[#353229] hover:bg-[#f6f3ec] hover:border-[#b7b09e]'
                        : 'border-[rgba(165,130,95,0.24)] bg-[#1f1f24] text-[#d9cebe] hover:text-[#f7f4ed] hover:border-[rgba(195,160,115,0.4)]',
                  )}
                >
                  <Settings className="h-3.5 w-3.5" />
                </button>

                {settingsOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px]"
                      onClick={() => setSettingsOpen(false)}
                    />
                    <div
                      role="dialog"
                      aria-label={tr('settings')}
                      className={cn(
                        'absolute right-0 top-10 z-50 w-72 sm:w-80 rounded-2xl border p-3.5 shadow-2xl transition-all animate-in fade-in slide-in-from-top-2 duration-150',
                        isLight
                          ? 'border-[#e7e2d7] bg-[#ffffff] text-[#353229] shadow-[0_12px_36px_rgba(53,50,41,0.16)]'
                          : 'border-[rgba(165,130,95,0.35)] bg-[#1a1918] text-[#f7f4ed] shadow-2xl',
                      )}
                    >
                      {/* Popup Header */}
                      <div className="flex items-center justify-between border-b pb-2 mb-3 border-inherit">
                        <div className="flex items-center gap-1.5">
                          <Settings className={cn('h-3.5 w-3.5', isLight ? 'text-[#8b7550]' : 'text-[#dfc187]')} />
                          <span className="text-xs font-bold">{tr('settings')}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSettingsOpen(false)}
                          className={cn(
                            'grid h-6 w-6 place-items-center rounded-md text-xs cursor-pointer',
                            isLight ? 'hover:bg-[#f6f3ec] text-[#8c8472]' : 'hover:bg-white/10 text-[#a89f91]',
                          )}
                          title={tr('close')}
                          aria-label={tr('close')}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="space-y-3">
                        {/* 1. Sound / Chime Toggle */}
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {isSoundOn ? (
                              <Volume2 className={cn('h-4 w-4 shrink-0', isLight ? 'text-[#353229]' : 'text-[#dfc187]')} />
                            ) : (
                              <VolumeX className={cn('h-4 w-4 shrink-0', isLight ? 'text-[#8c8472]' : 'text-[#a69886]')} />
                            )}
                            <div className="min-w-0">
                              <p className={cn('text-xs font-semibold truncate', isLight ? 'text-[#353229]' : 'text-[#f7f4ed]')}>
                                {tr('taskChimeSound')}
                              </p>
                              <p className={cn('text-[10px] truncate', isLight ? 'text-[#8c8472]' : 'text-[#a69886]')}>
                                {tr('playChimeDesc')}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSoundEnabled(!isSoundOn)}
                            className={cn(
                              'relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-out',
                              isSoundOn
                                ? isLight
                                  ? 'bg-[#353229]'
                                  : 'bg-[#c8a96e]'
                                : isLight
                                  ? 'bg-[#ded6c1]'
                                  : 'bg-white/20',
                            )}
                            title={isSoundOn ? tr('muteTaskChime') : tr('enableTaskChime')}
                            aria-label={tr('toggleTaskChime')}
                            aria-pressed={isSoundOn}
                          >
                            <span
                              className={cn(
                                'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-out',
                                isSoundOn ? 'translate-x-4' : 'translate-x-0',
                              )}
                            />
                          </button>
                        </div>

                        {/* 2. Language Switch (English, Hindi, Odia) */}
                        <div
                          className={cn(
                            'flex items-center justify-between gap-3 border-t pt-3',
                            isLight ? 'border-[#e7e2d7]' : 'border-white/[0.08]',
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Globe className={cn('h-4 w-4 shrink-0', isLight ? 'text-[#8b7550]' : 'text-[#dfc187]')} />
                            <div className="min-w-0">
                              <p className={cn('text-xs font-semibold truncate', isLight ? 'text-[#353229]' : 'text-[#f7f4ed]')}>
                                {tr('languageLabel')}
                              </p>
                              <p className={cn('text-[10px] truncate', isLight ? 'text-[#8c8472]' : 'text-[#a69886]')}>
                                {tr('languageDesc')}
                              </p>
                            </div>
                          </div>
                          <LanguageSelector
                            isLight={isLight}
                            variant="compact"
                          />
                        </div>

                        {/* 3. Color Theme Toggle */}
                        <div
                          className={cn(
                            'flex items-center justify-between gap-3 border-t pt-3',
                            isLight ? 'border-[#e7e2d7]' : 'border-white/[0.08]',
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {isLight ? (
                              <Sun className="h-4 w-4 shrink-0 text-amber-600" />
                            ) : (
                              <Moon className="h-4 w-4 shrink-0 text-[#dfc187]" />
                            )}
                            <div className="min-w-0">
                              <p className={cn('text-xs font-semibold truncate', isLight ? 'text-[#353229]' : 'text-[#f7f4ed]')}>
                                {tr('colorTheme')}
                              </p>
                              <p className={cn('text-[10px] truncate', isLight ? 'text-[#8c8472]' : 'text-[#a69886]')}>
                                {isLight ? tr('currentlyLightMode') : tr('currentlyDarkMode')}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setTheme(isLight ? 'dark' : 'light')}
                            className={cn(
                              'shrink-0 rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer',
                              isLight
                                ? 'border-[#e7e2d7] bg-[#f6f3ec] text-[#353229] hover:bg-[#ebe2cc]'
                                : 'border-[rgba(165,130,95,0.3)] bg-white/[0.04] text-[#ded6c9] hover:text-white',
                            )}
                            title={isLight ? tr('switchToDarkMode') : tr('switchToLightMode')}
                            aria-label={tr('toggleTheme')}
                          >
                            {isLight ? tr('switchToDark') : tr('switchToLight')}
                          </button>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Notification Symbol Button with Recent Messages Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    setNotifDropdownOpen((prev) => !prev);
                  }}
                  className={cn(
                    'relative grid h-9 w-9 place-items-center rounded-xl border transition-colors cursor-pointer',
                    notifDropdownOpen || activeTab === 'notifications'
                      ? isLight
                        ? 'border-[#b7b09e] bg-[#ebe2cc] text-[#353229] ring-2 ring-[#ded6c1]'
                        : 'border-[#dfc187] bg-[#c8a96e]/20 text-[#dfc187] ring-2 ring-[#dfc187]/25'
                      : isLight
                        ? 'border-[#e7e2d7] bg-[#ffffff] text-[#353229] hover:bg-[#f6f3ec] hover:border-[#b7b09e]'
                        : 'border-[rgba(165,130,95,0.24)] bg-[#1f1f24] text-[#d9cebe] hover:text-[#f7f4ed] hover:border-[rgba(195,160,115,0.4)]',
                  )}
                  title={unreadNotifCount > 0 ? tr('unreadNotifsTitle', { count: unreadNotifCount }) : tr('notificationsAlertsTitle')}
                  aria-label={tr('viewNotificationsAria')}
                >
                  <Bell className="h-[18px] w-[18px]" />
                  {unreadNotifCount > 0 && (
                    <span
                      className={cn(
                        'absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[8px] font-extrabold shadow-sm animate-pulse',
                        isLight ? 'bg-[#353229] text-[#ffffff]' : 'bg-[#c8a96e] text-[#141417]',
                      )}
                    >
                      {unreadNotifCount}
                    </span>
                  )}
                </button>

                {/* Recent Notifications Dropdown Popover */}
                {notifDropdownOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px]"
                      onClick={() => setNotifDropdownOpen(false)}
                    />
                    <div
                      className={cn(
                        'absolute right-0 top-10 z-50 w-80 sm:w-96 rounded-2xl border p-3 shadow-2xl transition-all animate-in fade-in slide-in-from-top-2 duration-150',
                        isLight
                          ? 'border-[#e7e2d7] bg-[#ffffff] text-[#353229] shadow-[0_12px_36px_rgba(53,50,41,0.16)]'
                          : 'border-[rgba(165,130,95,0.35)] bg-[#1a1918] text-[#f7f4ed] shadow-2xl',
                      )}
                    >
                      {/* Dropdown Header */}
                      <div className="flex items-center justify-between border-b pb-2 mb-2 border-inherit">
                        <div className="flex items-center gap-1.5">
                          <Bell className={cn('h-3.5 w-3.5', isLight ? 'text-[#8b7550]' : 'text-[#dfc187]')} />
                          <span className="text-xs font-bold">{tr('recentMessages')}</span>
                          {unreadNotifCount > 0 && (
                            <span
                              className={cn(
                                'rounded-full px-1.5 py-0.2 text-[9px] font-mono font-bold',
                                isLight ? 'bg-[#353229] text-white' : 'bg-[#dfc187] text-[#14120e]',
                              )}
                            >
                              {tr('newBadge', { count: unreadNotifCount })}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setNotifDropdownOpen(false)}
                          className={cn(
                            'grid h-6 w-6 place-items-center rounded-md text-xs cursor-pointer',
                            isLight ? 'hover:bg-[#f6f3ec] text-[#8c8472]' : 'hover:bg-white/10 text-[#a89f91]',
                          )}
                          title={tr('close')}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Dropdown List */}
                      <div className="max-h-72 overflow-y-auto space-y-1.5 no-scrollbar">
                        {unacknowledgedSafetyAlerts.length > 0 && (
                          <div
                            onClick={() => {
                              setNotifDropdownOpen(false);
                              setActiveTab('notifications');
                            }}
                            className={cn(
                              'flex items-start gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors',
                              isLight
                                ? 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100'
                                : 'border-rose-500/40 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20',
                            )}
                          >
                            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-500 mt-0.5 animate-pulse" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-[11px] truncate">{tr('securityAlertBroadcast')}</span>
                                <span className="text-[9px] font-mono uppercase bg-rose-500 text-white px-1.5 py-0.2 rounded font-bold">{tr('live')}</span>
                              </div>
                              <p className="text-[11px] line-clamp-1 mt-0.5">
                                {trPhrase(unacknowledgedSafetyAlerts[0].description)}
                              </p>
                            </div>
                          </div>
                        )}

                        {notifications.length === 0 && unacknowledgedSafetyAlerts.length === 0 ? (
                          <div className="py-7 text-center">
                            <Bell className="h-6 w-6 mx-auto opacity-30 mb-1" />
                            <p className={cn('text-xs font-medium', isLight ? 'text-[#8c8472]' : 'text-[#a89f91]')}>
                              {tr('noRecentMessages')}
                            </p>
                          </div>
                        ) : (
                          notifications.slice(0, 4).map((notif) => (
                            <SwipeableNotificationItem
                              key={notif.id}
                              onDismiss={() => markNotificationRead(notif.id)}
                            >
                            <div
                              onClick={() => {
                                if (!notif.read) markNotificationRead(notif.id);
                                setNotifDropdownOpen(false);
                                if (notif.itemId) {
                                  setActiveTab('tasks');
                                } else {
                                  setActiveTab('notifications');
                                }
                              }}
                              className={cn(
                                'flex items-start gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors text-left',
                                isLight
                                  ? notif.read
                                    ? 'border-[#e7e2d7] bg-[#fbfaf7] text-[#686252] hover:bg-[#f6f3ec]'
                                    : 'border-[#b7b09e] bg-[#ffffff] text-[#353229] font-medium hover:bg-[#f6f3ec]'
                                  : notif.read
                                    ? 'border-white/5 bg-white/[0.02] text-[#ded6c9] hover:bg-white/[0.05]'
                                    : 'border-[rgba(200,169,110,0.3)] bg-[rgba(200,169,110,0.08)] text-[#f7f4ed] font-medium hover:bg-[rgba(200,169,110,0.12)]',
                              )}
                            >
                              <span
                                className={cn(
                                  'h-2 w-2 rounded-full shrink-0 mt-1',
                                  notif.read
                                    ? 'bg-transparent'
                                    : isLight
                                      ? 'bg-[#353229]'
                                      : 'bg-[#dfc187]',
                                )}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[11px] font-bold truncate">{trPhrase(notif.title)}</span>
                                  <span className="text-[9px] font-mono opacity-70 shrink-0">{notif.timestamp}</span>
                                </div>
                                <p className="text-[11px] line-clamp-1 opacity-80 mt-0.5">{trPhrase(notif.message)}</p>
                              </div>
                            </div>
                            </SwipeableNotificationItem>
                          ))
                        )}
                      </div>

                      {/* Dropdown Footer: See All Button */}
                      <button
                        type="button"
                        onClick={() => {
                          setNotifDropdownOpen(false);
                          setActiveTab('notifications');
                        }}
                        className={cn(
                          'w-full mt-2.5 pt-2 border-t flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border-inherit shadow-2xs',
                          isLight
                            ? 'bg-[#f6f3ec] hover:bg-[#ebe2cc] text-[#353229]'
                            : 'bg-white/[0.05] hover:bg-white/[0.1] text-[#dfc187]',
                        )}
                      >
                        <span>{tr('seeAllNotificationsAlerts')}</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                  </>
                )}
              </div>

              {/* Desktop 2. Light Mode / Dark Mode Toggle */}
              <button
                type="button"
                onClick={() => setTheme(isLight ? 'dark' : 'light')}
                className={cn(
                  'hidden lg:grid h-9 w-9 place-items-center rounded-xl border transition-colors cursor-pointer',
                  isLight
                    ? 'border-[#e7e2d7] bg-[#ffffff] text-[#353229] hover:bg-[#f6f3ec] hover:border-[#b7b09e]'
                    : 'border-[rgba(165,130,95,0.24)] bg-[#1f1f24] text-[#d9cebe] hover:text-[#f7f4ed] hover:border-[rgba(195,160,115,0.4)]',
                )}
                title={isLight ? tr('switchToDarkMode') : tr('switchToLightMode')}
                aria-label={tr('toggleTheme')}
              >
                {isLight ? <Moon className="h-[18px] w-[18px]" aria-hidden /> : <Sun className="h-[18px] w-[18px]" aria-hidden />}
              </button>

              {/* Desktop 3. Language Selector */}
              <div className="hidden lg:block">
                <LanguageSelector
                  isLight={isLight}
                  variant="pill"
                />
              </div>

              {/* Desktop 4. Profile Button / Avatar (extreme right edge) */}
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  setNotifDropdownOpen(false);
                  setActiveTab('profile');
                }}
                className={cn(
                  'hidden lg:flex items-center gap-2.5 rounded-full border py-1 pl-1.5 pr-3 text-xs transition-colors cursor-pointer',
                  activeTab === 'profile'
                    ? isLight
                      ? 'border-amber-500 bg-amber-50 text-[#353229]'
                      : 'border-[#dfc187] bg-[#c8a96e]/20 text-[#f7f4ed]'
                    : isLight
                      ? 'border-[#e7e2d7] bg-[#ffffff] text-[#353229] hover:bg-[#f6f3ec]'
                      : 'border-[rgba(165,130,95,0.24)] bg-[#1f1f24] text-[#d9cebe] hover:text-[#f7f4ed]',
                )}
                title="View profile & sign out"
                aria-label="Open profile"
              >
                <span className="grid h-8 w-8 place-items-center rounded-full bg-amber-500 text-xs font-bold text-slate-950 shrink-0">
                  {(employeeDisplayName || 'SF')
                    .split(' ')
                    .filter(Boolean)
                    .map((n: string) => n[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </span>
                <span className="max-w-[110px] truncate font-semibold hidden xl:inline">
                  {employeeDisplayName || 'Profile'}
                </span>
              </button>

              {/* Sign Out Button in Navbar (hidden on mobile — Profile tab has Log Out & Settings) */}
              <button
                type="button"
                onClick={() => setLogoutModalOpen(true)}
                className={cn(
                  'hidden items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer',
                  isLight
                    ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 hover:border-rose-400'
                    : 'border-rose-400/35 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 hover:text-rose-200',
                )}
                title={tr('signOutTooltip')}
                aria-label={tr('signOut')}
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">{tr('signOut')}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable Tab Content Container: Mobile, Tablet & Desktop responsive padding */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 pt-2 sm:pt-4 pb-6 sm:pb-8 no-scrollbar overscroll-contain">
          {!tasksServiceEnabled && (
            <div className="mb-4 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-300 flex items-center gap-2.5">
              <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
              <span>
                The <strong>{baseProfile.departmentName}</strong> service module is currently disabled for this property. Your task queue is hidden until re-enabled by management.
              </span>
            </div>
          )}
          {activeTab === 'tasks' && tasksServiceEnabled && (
            <FulfillerTasksTab profile={profile} serviceEnabled={tasksServiceEnabled} />
          )}
          {activeTab === 'sla' && slaMonitorEnabled && (
            <SlaMonitorView
              hotelSlug={user?.hotelSlug || currentHotelSlug || 'grand-adp'}
              mode="fulfiller"
              isLight={isLight}
              onNotify={notify}
            />
          )}
          {activeTab === 'notifications' && (
            <FulfillerNotificationsTab
              profile={profile}
              extraNotifications={backendReassignNotifs}
              onNavigateToTasks={() => setActiveTab('tasks')}
            />
          )}
          {activeTab === 'policies' && <FulfillerPoliciesTab />}
          {activeTab === 'profile' && (
            <FulfillerProfileTab
              profile={profile}
              onSignOut={() => setLogoutModalOpen(true)}
            />
          )}
        </div>

        {/* Bottom Navigation Bar: Mobile, Tablet & Desktop responsive centering */}
        <nav
          aria-label="Fulfiller app navigation"
          className={cn(
            'relative shrink-0 z-40 border-t pb-safe transition-colors duration-300 backdrop-blur-2xl',
            isLight
              ? 'border-[#e7e2d7] bg-[#ffffff]/98 text-[#686252] shadow-[0_-4px_18px_rgba(53,50,41,0.04)]'
              : 'border-[rgba(165,130,95,0.24)] bg-[#18181c]/95 text-[#d9cebe]',
          )}
        >
          <div
            className={cn(
              'grid items-center px-2 py-1.5 max-w-md sm:max-w-xl md:max-w-2xl mx-auto',
              tasksServiceEnabled && slaMonitorEnabled
                ? 'grid-cols-4'
                : tasksServiceEnabled || slaMonitorEnabled
                  ? 'grid-cols-3'
                  : 'grid-cols-2',
            )}
          >
            {/* My Tasks */}
            {tasksServiceEnabled && (
            <button
              type="button"
              onClick={() => setActiveTab('tasks')}
              className={cn(
                'relative flex flex-col items-center gap-1 py-1 text-center transition-colors',
                activeTab === 'tasks'
                  ? isLight
                    ? 'text-[#353229] font-bold'
                    : 'text-[#dfc187] font-bold'
                  : isLight
                    ? 'text-[#686252] hover:text-[#353229]'
                    : 'text-[#a69886] hover:text-[#f7f4ed]',
              )}
            >
              <span className="relative">
                <ListChecks className="h-4 w-4" />
                {activeTaskCount > 0 && (
                  <span
                    className={cn(
                      'absolute -top-1 -right-2 flex h-3.5 min-w-[14px] items-center justify-center rounded-full px-0.5 text-[8px] font-bold',
                      isLight ? 'bg-[#353229] text-[#ffffff]' : 'bg-[#c8a96e] text-[#14120e]',
                    )}
                  >
                    {activeTaskCount}
                  </span>
                )}
              </span>
              <span className="text-[9px] leading-tight">{tr('navTasks')}</span>
            </button>
            )}

            {/* SLA Monitor */}
            {slaMonitorEnabled && (
            <button
              type="button"
              onClick={() => setActiveTab('sla')}
              className={cn(
                'relative flex flex-col items-center gap-1 py-1 text-center transition-colors cursor-pointer',
                activeTab === 'sla'
                  ? isLight
                    ? 'text-[#0f4c3a] font-bold'
                    : 'text-[#dfc187] font-bold'
                  : isLight
                    ? 'text-[#686252] hover:text-[#353229]'
                    : 'text-[#a69886] hover:text-[#f7f4ed]',
              )}
            >
              <Gauge className="h-4 w-4" />
              <span className="text-[9px] leading-tight">SLA</span>
            </button>
            )}

            {/* Policies */}
            <button
              type="button"
              onClick={() => setActiveTab('policies')}
              className={cn(
                'relative flex flex-col items-center gap-1 py-1 text-center transition-colors',
                activeTab === 'policies'
                  ? isLight
                    ? 'text-[#353229] font-bold'
                    : 'text-[#dfc187] font-bold'
                  : isLight
                    ? 'text-[#686252] hover:text-[#353229]'
                    : 'text-[#a69886] hover:text-[#f7f4ed]',
              )}
            >
              <ShieldCheck className="h-4 w-4" />
              <span className="text-[9px] leading-tight">{tr('navPolicies')}</span>
            </button>

            {/* Profile */}
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={cn(
                'relative flex flex-col items-center gap-1 py-1 text-center transition-colors',
                activeTab === 'profile'
                  ? isLight
                    ? 'text-[#353229] font-bold'
                    : 'text-[#dfc187] font-bold'
                  : isLight
                    ? 'text-[#686252] hover:text-[#353229]'
                    : 'text-[#a69886] hover:text-[#f7f4ed]',
              )}
            >
              <User className="h-4 w-4" />
              <span className="text-[9px] leading-tight">{tr('navProfile')}</span>
            </button>
          </div>
        </nav>

        {/* Break Request & Supervisor Shift Management Modal */}
        <BreakRequestModal
          isOpen={breakModalOpen}
          onClose={() => setBreakModalOpen(false)}
          profile={profile}
          isLight={isLight}
          currentAvail={currentAvail}
          onSetAvailability={handleSyncAvailability}
          onNotify={notify}
        />

        <MobileHeadsUpBanner notification={headsUpNotif} isLight={isLight} />
        <DesktopFloatingToast notification={headsUpNotif} isLight={isLight} />

        {/* Navbar Logout Confirmation Modal */}
        {logoutModalOpen && (
          <div className="fixed inset-0 z-[130] flex h-screen w-screen items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-150">
            <div
              className={cn(
                'w-full max-w-sm rounded-3xl border p-5 shadow-2xl',
                isLight
                  ? 'border-[#e7e2d7] bg-[#ffffff] text-[#353229]'
                  : 'border-rose-500/30 bg-ink-900 text-white',
              )}
            >
              <div className="flex items-center gap-3 text-rose-500">
                <LogOut className="h-5 w-5" />
                <h3 className={cn('font-bold text-base', isLight ? 'text-[#353229]' : 'text-white')}>
                  {tr('signOutModalTitle')}
                </h3>
              </div>
              <p className={cn('mt-2 text-xs', isLight ? 'text-[#686252]' : 'text-mist-300')}>
                {tr('signOutModalBody', { name: profile.employeeName, dept: activeDeptLabel })}
              </p>
              <div
                className={cn(
                  'mt-4 flex items-center justify-end gap-2 border-t pt-3',
                  isLight ? 'border-[#e7e2d7]' : 'border-white/10',
                )}
              >
                <button
                  type="button"
                  onClick={() => setLogoutModalOpen(false)}
                  className={cn(
                    'rounded-xl border px-3 py-1.5 text-xs cursor-pointer',
                    isLight
                      ? 'border-[#e7e2d7] text-[#686252] hover:bg-[#f6f3ec]'
                      : 'border-white/10 text-mist-300 hover:text-white',
                  )}
                >
                  {tr('cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleLogoutConfirm}
                  className="rounded-xl bg-rose-500 px-4 py-1.5 text-xs font-bold text-white shadow-md shadow-rose-500/30 hover:bg-rose-600 cursor-pointer"
                >
                  {tr('confirmSignOut')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function FulfillerApp() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-stone-900 flex items-center justify-center text-stone-300">Loading Task Fulfiller Portal...</div>}>
      <FulfillerAppContent />
    </Suspense>
  );
}
