'use client';

import { useGmPopup, useGmTab } from '@/components/executive/GmNavigation';

import { RoomServiceCatalogTab } from './RoomServiceCatalogTab';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  BookOpen,
  Building2,
  ChevronLeft,
  ChevronRight,
  Crown,
  FileSpreadsheet,
  Flower2,
  Gauge,
  Lock,
  LogOut,
  Menu,
  MessageSquareWarning,
  ShieldCheck,
  Siren,
  User,
  Users,
  Sparkles, UtensilsCrossed,
  X,
  Layers,
  Wrench,
  Settings,
  Sliders,
} from 'lucide-react';
import { useAuth } from '@/lib/authContext';
import { shouldRunRealtimeWhileHidden, subscribeDesktopNotificationClicks } from '@/lib/desktopNotifications';
import { HotelLogo, isCustomImageLogo } from '@/components/shared/HotelLogo';
import { PortalSettingsModal } from '@/components/shared/PortalSettingsModal';
import { HotelQrCodeModal } from '@/components/executive/HotelQrCodeModal';
import { fetchMyPolicies, type RolePolicyDto } from '@/lib/rolePoliciesApi';
import { PinchZoomPolicyContainer, PolicyHtmlRenderer } from '@/components/shared/RolePolicyViewer';
import { ExecutiveOverviewTab } from '@/components/executive/ExecutiveOverviewTab';
import { fetchTaskEscalations } from '@/lib/taskEscalationsApi';
import { ExecutiveIncidentsTab } from '@/components/executive/ExecutiveIncidentsTab';
import { ExecutiveReportsTab } from '@/components/executive/ExecutiveReportsTab';
import { ExecutiveProfileTab } from '@/components/executive/ExecutiveProfileTab';
import { GeneralManagerVipTab } from '@/components/executive/GeneralManagerVipTab';
import { GeneralManagerRoomsTab } from '@/components/executive/GeneralManagerRoomsTab';
import { StaffRosterTab } from '@/components/executive/StaffRosterTab';
import { AdminDiningTab } from '@/components/executive/AdminDiningTab';
import { AdminSpaTab } from '@/components/executive/AdminSpaTab';
import { ServiceControlTab } from '@/components/executive/ServiceControlTab';
import { SlaMonitorView } from '@/components/shared/SlaMonitorView';
import { PolicyMakerView } from '@/components/shared/PolicyMakerView';
import {
  fetchHotelFrontDeskRequests,
  isFrontDeskRequestDone,
  matchesRealtimeEvent,
  subscribeHotelFrontDeskStream,
} from '@/lib/frontDeskRequestsApi';
import { useServiceVisibility } from '@/lib/useServiceVisibility';
import { useDemo } from '@/lib/store';
import { isStoreNotificationFresh } from '@/lib/notificationExpiry';
import { cn, formatGenderLabel } from '@/lib/utils';
import type { WorkItem, InAppNotification } from '@/types/demo';

export type ExecutiveTabId =
  | 'overview'
  | 'my-hotel-qr'
  | 'rooms'
  | 'vip'
  | 'staff-rbac'
  | 'room-service-catalog'
  | 'services-control'
  | 'role-policies'
  | 'dining-menu'
  | 'spa-pricing'
  | 'sla-monitor'
  | 'front-desk-ops'
  | 'reports'
  | 'settings'
  // Legacy aliases for deep navigation
  | 'complaints'
  | 'escalations'
  | 'profile'
  | 'notifications'
  | 'users'
  | 'dining'
  | 'services'
  | 'spa';

interface NavItem {
  id: ExecutiveTabId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeCount?: number;
  badgeTone?: 'warning' | 'danger' | 'info';
}

export function isSafetyAlertNotification(notif: InAppNotification): boolean {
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
    msg.includes('life safety') ||
    msg.includes('hazard') ||
    msg.includes('evacuat') ||
    msg.includes('security')
  );
}

export function ExecutiveConsole({
  mobileSidebarOpen = false,
  onCloseMobileSidebar,
}: {
  mobileSidebarOpen?: boolean;
  onCloseMobileSidebar?: () => void;
} = {}) {
  const router = useRouter();
  const { state, currentHotelSlug, currentHotelName, currentHotelLogo, markNotificationRead, notify } = useDemo();
  const { user, logout } = useAuth();
  const slug = user?.hotelSlug || currentHotelSlug || 'grand-adp';
  const { isServiceEnabled } = useServiceVisibility({
    scope: 'staff',
    hotelSlug: slug,
  });

  // Navigation & Layout State
  const [activeTab, setActiveTab] = useGmTab();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useGmPopup('mobileDrawerOpen', false);
  const [sidebarProfileModalOpen, setSidebarProfileModalOpen] = useState(false);
  const [sidebarPolicyViewerOpen, setSidebarPolicyViewerOpen] = useState(false);
  const [sidebarSettingsOpen, setSidebarSettingsOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [sidebarLogoutModalOpen, setSidebarLogoutModalOpen] = useState(false);
  const [sidebarPolicies, setSidebarPolicies] = useState<RolePolicyDto[]>([]);

  const isDrawerOpen = Boolean(mobileSidebarOpen || mobileDrawerOpen);
  const closeDrawer = () => {
    setMobileDrawerOpen(false);
    onCloseMobileSidebar?.();
  };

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

  // Navigate directly to Escalations when clicking a GM escalation toast or bell notification
  useEffect(() => {
    const openEscalations = () => {
      setActiveTab(isServiceEnabled('FRONT_DESK_REQUEST') ? 'front-desk-ops' : 'overview');
    };
    window.addEventListener('gm-open-escalations', openEscalations);
    const unsubClick = subscribeDesktopNotificationClicks((action) => {
      if (action.kind === 'escalation' || action.tab === 'front-desk-ops' || action.tab === 'escalations') {
        openEscalations();
      }
    });
    return () => {
      window.removeEventListener('gm-open-escalations', openEscalations);
      unsubClick();
    };
  }, [isServiceEnabled, setActiveTab]);

  // Live backend GM escalations count
  const [gmEscalationsCount, setGmEscalationsCount] = useState(0);
  const effectiveSlug = user?.hotelSlug || slug;

  useEffect(() => {
    let active = true;
    const sync = () => {
      Promise.all([
        fetchHotelFrontDeskRequests(effectiveSlug).catch(() => []),
        fetchTaskEscalations(effectiveSlug, { gmOnly: true }).catch(() => []),
      ])
        .then(([reqs, taskEscs]) => {
          if (!active) return;
          const fdCount = reqs.filter(
            (r) => r.status === 'Escalated' && !isFrontDeskRequestDone(r.status),
          ).length;
          const supCount = taskEscs.filter((e) => e.status === 'ESCALATED').length;
          setGmEscalationsCount(fdCount + supCount);
        })
        .catch(() => {});
    };
    sync();
    const onVisible = () => {
      if (document.visibilityState === 'visible' || shouldRunRealtimeWhileHidden()) sync();
    };
    const unsub = subscribeHotelFrontDeskStream(effectiveSlug, (event) => {
      if (matchesRealtimeEvent(event, ['REQUEST_', 'GUEST_MESSAGE', 'TASK_ESCALATION_'])) onVisible();
    });
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      active = false;
      unsub();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, [effectiveSlug]);

  // Notifications State
  const [notifPopoverOpen, setNotifPopoverOpen] = useGmPopup('notifPopoverOpen', false);
  const [notifCategory, setNotifCategory] = useState<'all' | 'safety'>('all');
  const notifPopoverRef = useRef<HTMLDivElement>(null);

  // Selected Item States for Deep Link Navigation
  const [selectedSafetyAlertId, setSelectedSafetyAlertId] = useState<string | null>(null);
  const [selectedCompensationId, setSelectedCompensationId] = useState<string | null>(null);

  const gmNotifications = useMemo(() => {
    const nowMs = Date.now();
    return (state.notifications ?? []).filter(
      (n) =>
        isStoreNotificationFresh(n, nowMs) &&
        (!n.roleId ||
          n.roleId === 'general_manager' ||
          n.roleId === 'executive_viewer'),
    );
  }, [state.notifications]);

  const unreadNotificationsCount = gmNotifications.filter((n) => !n.read).length;

  const safetyNotifications = useMemo(
    () => gmNotifications.filter(isSafetyAlertNotification),
    [gmNotifications],
  );

  const categorizedNotifications = useMemo(
    () => (notifCategory === 'safety' ? safetyNotifications : gmNotifications),
    [notifCategory, safetyNotifications, gmNotifications],
  );

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        notifPopoverRef.current &&
        !notifPopoverRef.current.contains(event.target as Node)
      ) {
        setNotifPopoverOpen(false);
      }
    }

    if (!notifPopoverOpen) return;
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [notifPopoverOpen, setNotifPopoverOpen]);

  // Operational Counts
  const unresolvedComplaintsCount = (
    state.frontDesk?.complaints ?? []
  ).filter((complaint) => !complaint.compApplied).length;

  const escalatedTasksCount = useMemo(() => {
    const roles = [
      'department_dispatcher_supervisor',
      'department_dispatcher',
      'task_fulfiller',
    ] as const;
    const seen = new Set<string>();
    let count = 0;

    roles.forEach((role) => {
      (state.items[role] ?? []).forEach((item) => {
        if (
          item.status === 'Escalated' ||
          item.priority === 'critical' ||
          item.priority === 'vip'
        ) {
          const key = item.ref || item.id;
          if (!seen.has(key)) {
            seen.add(key);
            count += 1;
          }
        }
      });
    });

    return count;
  }, [state.items]);

  const vipCount = (state.frontDesk?.stays ?? []).filter(
    (stay) => stay.vip,
  ).length;

  // Executive Hierarchy Navigation
  const navItems: NavItem[] = [
    {
      id: 'overview',
      label: 'Executive Dashboard',
      shortLabel: 'Dashboard',
      icon: Gauge,
    },
    {
      id: 'rooms',
      label: 'Hotel-Wide Room Matrix',
      shortLabel: 'Room Matrix',
      icon: Building2,
    },
    {
      id: 'vip',
      label: 'VIP Guests',
      shortLabel: 'VIP Guests',
      icon: Crown,
      badgeCount: vipCount,
      badgeTone: 'warning',
    },
    {
      id: 'staff-rbac',
      label: 'Staff & RBAC Accounts',
      shortLabel: 'Staff RBAC',
      icon: Users,
    },
    ...(isServiceEnabled('ROOM_SERVICE') ? [{
      id: 'room-service-catalog' as const,
      label: 'Room Services & Cleaning',
      shortLabel: 'Room Services',
      icon: Sparkles,
    }] : []),
    {
      id: 'services-control',
      label: 'Services & Modules',
      shortLabel: 'Services',
      icon: Sliders,
    },
    {
      id: 'role-policies',
      label: 'Department & Role Policies',
      shortLabel: 'Policies',
      icon: ShieldCheck,
    },
    ...(isServiceEnabled('DINING')
      ? [
          {
            id: 'dining-menu' as ExecutiveTabId,
            label: 'Dining & Kitchen Menu',
            shortLabel: 'Dining Menu',
            icon: UtensilsCrossed,
            badgeCount: (state.diningMenu ?? []).length || undefined,
            badgeTone: 'info' as const,
          },
        ]
      : []),
    {
      id: 'spa-pricing',
      label: 'Spa Services & Pricing',
      shortLabel: 'Spa Pricing',
      icon: Flower2,
    },
    ...(isServiceEnabled('SLA_MONITOR')
      ? [
          {
            id: 'sla-monitor' as ExecutiveTabId,
            label: 'SLA Monitor',
            shortLabel: 'SLA Monitor',
            icon: Gauge,
          },
        ]
      : []),
    ...(isServiceEnabled('FRONT_DESK_REQUEST')
      ? [
          {
            id: 'front-desk-ops' as ExecutiveTabId,
            label: 'Escalations',
            shortLabel: 'Escalations',
            icon: MessageSquareWarning,
            badgeCount: gmEscalationsCount,
            badgeTone: 'warning' as const,
          },
        ]
      : []),
    {
      id: 'reports',
      label: 'Reports & Analytics',
      shortLabel: 'Reports',
      icon: FileSpreadsheet,
    },
  ];

  useEffect(() => {
    if ((activeTab === 'room-service-catalog' && !isServiceEnabled('ROOM_SERVICE')) ||
        (activeTab === 'dining-menu' && !isServiceEnabled('DINING'))) {
      setActiveTab('overview');
    } else if (activeTab === 'front-desk-ops' && !isServiceEnabled('FRONT_DESK_REQUEST')) {
      setActiveTab('overview');
    } else if (activeTab === 'sla-monitor' && !isServiceEnabled('SLA_MONITOR')) {
      setActiveTab('overview');
    }
  }, [activeTab, isServiceEnabled]);

  const handleNavigateTab = (
    tabId: string,
    _filter?: Record<string, string>,
  ) => {
    if (tabId === 'my-hotel-qr') {
      setQrModalOpen(true);
      return;
    }

    if (tabId === 'services' || tabId === 'services-control') {
      setActiveTab('services-control');
      return;
    }

    if (tabId === 'complaints' || tabId === 'escalations') {
      setActiveTab(isServiceEnabled('FRONT_DESK_REQUEST') ? 'front-desk-ops' : 'overview');
      return;
    }

    if (tabId === 'users' || tabId === 'staff-rbac') {
      setActiveTab('staff-rbac');
      return;
    }

    if (tabId === 'dining' || tabId === 'dining-menu') {
      setActiveTab(isServiceEnabled('DINING') ? 'dining-menu' : 'overview');
      return;
    }

    if (tabId === 'spa' || tabId === 'spa-pricing') {
      setActiveTab('spa-pricing');
      return;
    }

    if (tabId === 'sla' || tabId === 'sla-monitor') {
      setActiveTab('sla-monitor');
      return;
    }

    if (tabId === 'profile' || tabId === 'notifications') {
      setActiveTab('settings');
      return;
    }

    if (
      [
        'approvals',
        'approvals-pending',
        'approvals-history',
        'finance',
        'finance-requests',
        'inspections',
        'incidents',
        'property-health',
      ].includes(tabId)
    ) {
      setActiveTab('overview');
      return;
    }

    setActiveTab(tabId as ExecutiveTabId);
  };

  const handleNavigateToNotificationItem = (
    notification: InAppNotification,
  ) => {
    markNotificationRead(notification.id);
    const { itemId } = notification;

    if (!itemId) {
      setActiveTab('overview');
      return;
    }

    const safetyMatch = (state.safetyAlerts ?? []).find(
      (alert) => alert.id === itemId || alert.ref === itemId,
    );

    if (safetyMatch) {
      setActiveTab('front-desk-ops');
      return;
    }

    const taskRoles = [
      'department_dispatcher_supervisor',
      'department_dispatcher',
      'task_fulfiller',
    ] as const;

    const allTasks: WorkItem[] = [];
    taskRoles.forEach((role) => {
      allTasks.push(...(state.items[role] ?? []));
    });

    const taskMatch = allTasks.find(
      (task) => task.id === itemId || task.ref === itemId,
    );

    if (taskMatch) {
      setActiveTab('front-desk-ops');
      return;
    }

    const lowerTitle = (notification.title ?? '').toLowerCase();
    const lowerMessage = (notification.message ?? '').toLowerCase();

    if (lowerTitle.includes('complaint') || lowerMessage.includes('complaint') || lowerTitle.includes('escalat') || lowerMessage.includes('escalat')) {
      setActiveTab('front-desk-ops');
    } else {
      setActiveTab('overview');
    }
  };

  const activeItem = navItems.find((item) => item.id === activeTab);

  return (
    <div className="w-full h-full flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* ============================================================== */}
      {/* MOBILE RESPONSIVE NAVIGATION DRAWER (matches Front Desk)       */}
      {/* ============================================================== */}
      {isDrawerOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 transition-opacity animate-in fade-in lg:hidden"
            onClick={closeDrawer}
          />

          <aside className="fixed top-0 bottom-0 left-0 w-4/5 max-w-[300px] bg-white dark:bg-ink-900 border-r border-slate-200 dark:border-white/10 z-50 flex flex-col shadow-2xl animate-in slide-in-from-left duration-200 lg:hidden">
            {/* Drawer Header */}
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 p-4 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={cn(
                    'grid h-8 w-8 place-items-center shrink-0 overflow-hidden',
                    !isCustomImageLogo(user?.hotelLogo ?? currentHotelLogo) &&
                      'rounded-xl bg-amber-500 text-white font-bold text-xs shadow-sm',
                  )}
                >
                  <HotelLogo
                    logo={user?.hotelLogo ?? currentHotelLogo}
                    alt={currentHotelName || 'Hotel logo'}
                    iconClassName="h-4 w-4"
                  />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">
                    {currentHotelName || 'General Manager'}
                  </h3>
                  <p className="text-[10px] text-slate-500 dark:text-mist-400 truncate">General Manager</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeDrawer}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Navigation List */}
            <div className="flex-1 overflow-y-auto p-3 space-y-1 no-scrollbar">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      closeDrawer();
                    }}
                    className={cn(
                      "flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition cursor-pointer",
                      isActive
                        ? "bg-amber-500 text-white shadow-sm font-bold"
                        : "text-slate-700 dark:text-mist-300 hover:bg-slate-100 dark:hover:bg-white/5"
                    )}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className={cn("h-4 w-4 shrink-0", isActive ? "text-white" : "text-slate-400 dark:text-mist-400")} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badgeCount !== undefined && item.badgeCount > 0 && (
                      <span className={cn(
                        "rounded-full px-2 py-0.5 font-mono text-[10px] font-bold",
                        isActive ? "bg-white/30 text-white" : "bg-amber-500/20 text-amber-500"
                      )}>
                        {item.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Drawer Footer: Profile directly above Sign Out (matches Front Desk) */}
            <div className="p-3 border-t border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.02] shrink-0 space-y-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  closeDrawer();
                  setSidebarPolicyViewerOpen(false);
                  setSidebarProfileModalOpen(true);
                }}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-800 dark:text-mist-200 hover:bg-slate-200 dark:hover:bg-white/10 font-semibold transition cursor-pointer"
              >
                <User className="h-4 w-4 text-amber-500 dark:text-amber-300 shrink-0" />
                <span>Profile</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  closeDrawer();
                  setSidebarLogoutModalOpen(true);
                }}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-300 hover:bg-rose-500/25 font-bold transition cursor-pointer"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </>
      )}

      {sidebarLogoutModalOpen && (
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
                <h3 className="text-base font-bold">Sign out of General Manager session?</h3>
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
        </div>
      )}

      {/* Centered Minimal Profile Modal (opened from mobile sidebar Profile button; no duplicate Sign Out) */}
      {sidebarProfileModalOpen && !sidebarPolicyViewerOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="General Manager Profile"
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
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 grid place-items-center font-bold text-[#ffffff] text-sm shrink-0 shadow-md">
                  {(user?.fullName || 'GM')
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((p) => p[0]?.toUpperCase() || '')
                    .join('') || 'GM'}
                </div>
                <div className="min-w-0">
                  <h2 className={cn('text-sm font-bold truncate', state.theme === 'light' ? 'text-slate-900' : 'text-[#ffffff]')}>
                    {user?.fullName || 'General Manager'}
                  </h2>
                  <p className={cn('text-[11px] font-medium', state.theme === 'light' ? 'text-slate-500' : 'text-slate-400')}>
                    General Manager
                  </p>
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

      {/* Mobile Profile Settings Modal (Light/Dark + Language + Cutoff Time + GM My Hotel QR Code) */}
      <PortalSettingsModal
        isOpen={sidebarSettingsOpen}
        onClose={() => setSidebarSettingsOpen(false)}
        showCutoffTimeSetting
        onOpenQrCode={() => setQrModalOpen(true)}
      />

      {/* Full-Screen Blurred Centered My Hotel QR Code Modal */}
      <HotelQrCodeModal
        isOpen={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
      />

      {/* Centered Policy Viewer Modal (opened from Profile modal "Policy" button) */}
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

      {/* ============================================================== */}
      {/* MAIN DESKTOP CONSOLE LAYOUT: Fixed-Viewport Sticky Sidebar + Scrollable Content */}
      {/* ============================================================== */}
      <div className="flex flex-col flex-1 min-h-0 h-full w-full items-stretch gap-4 lg:gap-6 lg:flex-row overflow-hidden">
        {/* DESKTOP STICKY SIDEBAR */}
        <aside
          aria-label="Executive Menu"
          className={cn(
            "hidden lg:flex flex-col shrink-0 sticky top-20 self-start max-h-[calc(100vh-6rem)] lg:static lg:h-full lg:max-h-full rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white/80 dark:bg-ink-900/90 shadow-2xl backdrop-blur-xl p-3 z-30 transition-all duration-300",
            sidebarCollapsed ? "w-20" : "w-[17rem]"
          )}
        >
          {/* Sidebar Top: Collapse Control & Notifications */}
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/[0.06] px-2 py-1 pb-2.5 text-xs text-slate-400 dark:text-mist-400 shrink-0">
            {!sidebarCollapsed && (
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-mist-500">
                Executive Menu
              </span>
            )}

            <div className="flex items-center gap-1 ml-auto">
              {/* Collapse/Expand Toggle */}
              <button
                type="button"
                onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
                className="p-1 rounded-lg text-slate-400 transition hover:bg-slate-100 dark:hover:bg-white/[0.08] hover:text-slate-900 dark:hover:text-white cursor-pointer"
                title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Reorganised 11-Step Navigation Hierarchy (Requirement 4) */}
          <div className="flex-1 overflow-y-auto space-y-1 pr-0.5 no-scrollbar">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  title={item.label}
                  className={cn(
                    "flex w-full items-center justify-between rounded-2xl px-3 py-2 text-xs font-semibold transition cursor-pointer",
                    isActive
                      ? "bg-amber-500 text-white shadow-md font-bold"
                      : "text-slate-700 dark:text-mist-300 hover:bg-slate-100 dark:hover:bg-white/[0.04] hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        isActive ? "text-white" : "text-slate-400 dark:text-mist-400"
                      )}
                    />
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </span>

                  {!sidebarCollapsed && item.badgeCount !== undefined && item.badgeCount > 0 && (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 font-mono text-[10px] font-bold",
                        isActive
                          ? "bg-white/30 text-white"
                          : item.badgeTone === 'danger'
                            ? "border border-rose-500/30 bg-rose-500/20 text-rose-600 dark:text-rose-300"
                            : item.badgeTone === 'warning'
                              ? "border border-amber-500/30 bg-amber-500/20 text-amber-600 dark:text-amber-300"
                              : "bg-sky-500/20 text-sky-600 dark:text-sky-300"
                      )}
                    >
                      {item.badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* DYNAMIC EXECUTIVE TAB CONTENT AREA */}
        <main
          className={cn(
            'min-w-0 w-full flex-1 min-h-0 h-full overflow-x-clip',
            activeTab === 'rooms' || activeTab === 'vip' || activeTab === 'staff-rbac' || activeTab === 'services-control'
              ? 'flex flex-col overflow-hidden'
              : 'overflow-y-auto pb-6 lg:pb-2 lg:pr-1',
          )}
        >
          {/* 1. EXECUTIVE DASHBOARD */}
          {activeTab === 'overview' && (
            <ExecutiveOverviewTab
              onNavigateTab={handleNavigateTab}
            />
          )}

          {/* 2. HOTEL-WIDE ROOM MATRIX */}
          {activeTab === 'rooms' && <GeneralManagerRoomsTab />}

          {/* 3. VIP GUESTS */}
          {activeTab === 'vip' && <GeneralManagerVipTab onNavigateTab={handleNavigateTab} />}

          {/* STAFF & RBAC ACCOUNTS */}
          {activeTab === 'staff-rbac' && <StaffRosterTab />}

          {/* SERVICES & MODULE CONTROL */}
          {activeTab === 'services-control' && <ServiceControlTab />}

          {/* TIER 2: DEPARTMENT & ROLE POLICIES */}
          {activeTab === 'role-policies' && (
            <PolicyMakerView
              mode="gm"
              hotelSlug={currentHotelSlug || undefined}
              isLight={state.theme === 'light'}
            />
          )}

          {/* DINING & KITCHEN MENU */}
          {activeTab === 'room-service-catalog' && isServiceEnabled('ROOM_SERVICE') && <RoomServiceCatalogTab />}
          {activeTab === 'dining-menu' && isServiceEnabled('DINING') && <AdminDiningTab />}

          {/* SPA SERVICES & PRICING */}
          {activeTab === 'spa-pricing' && <AdminSpaTab />}

          {/* LIVE SLA MONITOR (Backend-calculated Response & Fulfilment SLAs) */}
          {activeTab === 'sla-monitor' && isServiceEnabled('SLA_MONITOR') && (
            <SlaMonitorView
              hotelSlug={slug}
              mode="gm"
              isLight={state.theme === 'light'}
              onNotify={notify}
            />
          )}

          {/* 5. ESCALATIONS (Backed by PostgreSQL Front Desk Escalations) */}
          {activeTab === 'front-desk-ops' && isServiceEnabled('FRONT_DESK_REQUEST') && (
            <ExecutiveIncidentsTab />
          )}

          {/* 6. REPORTS & ANALYTICS */}
          {activeTab === 'reports' && <ExecutiveReportsTab />}

          {/* 7. SETTINGS & ADMINISTRATION */}
          {activeTab === 'settings' && (
            <ExecutiveProfileTab
              initialSubTab="profile"
              onNavigateTab={handleNavigateTab}
              onNavigateToItem={handleNavigateToNotificationItem}
            />
          )}
        </main>
      </div>
    </div>
  );
}
