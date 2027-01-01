'use client';

import { RoomServiceCatalogTab } from '@/components/executive/RoomServiceCatalogTab';
import { RequestCard, useRoomServiceRequests } from '@/components/shared/RoomServiceRequests';

import { useState, useMemo, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import { HotelLogo, isCustomImageLogo } from '@/components/shared/HotelLogo';
import { PortalSettingsModal } from '@/components/shared/PortalSettingsModal';
import { fetchMyPolicies, type RolePolicyDto } from '@/lib/rolePoliciesApi';
import { PinchZoomPolicyContainer, PolicyHtmlRenderer } from '@/components/shared/RolePolicyViewer';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard,
  Layers,
  ClipboardCheck,
  BedDouble,
  Users,
  Sparkles,
  Clock,
  Repeat,
  ShieldCheck,
  BarChart3,
  History,
  Bell,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  Flame,
  LogOut,
  MessageSquare,
  MessageSquareWarning,
  HeartPulse,
  Settings,
  User,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useDemo } from '@/lib/store';
import { useAuth } from '@/lib/authContext';
import { useServiceVisibility } from '@/lib/useServiceVisibility';
import { fetchHotelEmployees, type EmployeeRecord } from '@/lib/hotelEmployeesApi';
import {
  fetchAllHotelOrders,
  updateHotelOrderStatus,
  type BackendGuestOrderDto,
} from '@/lib/guestOrdersApi';
import { fetchHotelInventory } from '@/lib/hotelRoomsApi';
import { attachRealtimeListeners } from '@/lib/realtimeSync';
import { isStoreNotificationFresh } from '@/lib/notificationExpiry';
import type { RoomTileData } from '@/lib/inventoryRooms';
import {
  fetchHotelMaintenanceIssues,
  assignHotelMaintenanceIssue,
  updateHotelMaintenanceIssueStatus,
  updateHotelMaintenanceIssuePriority,
  mapMaintenanceIssueToWorkItem,
  type BackendMaintenanceIssueDto,
} from '@/lib/maintenanceIssuesApi';
import {
  type RoomServiceRequest,
  type RoomServiceAction,
} from '@/lib/roomServiceApi';
import {
  fetchTaskEscalations,
  decideTaskReassign,
  directEscalateTaskToGm,
  type TaskEscalationDto,
} from '@/lib/taskEscalationsApi';
import {
  fetchTaskReassignments,
  type TaskReassignmentDto,
} from '@/lib/taskReassignmentsApi';
import { seedItems, seedIncidents, seedDutyStatusRequests, seedTaskReassignRequests } from '@/lib/mockData';
import type { SupervisorInspection, RoleId, DispatcherDepartment, WorkItem, StaffAccount } from '@/types/demo';

// Dispatcher Tabs
import { DispatcherSupervisorOverviewTab } from './DispatcherSupervisorOverviewTab';
import { DispatcherQueueTab } from '@/components/dispatcher/DispatcherQueueTab';
import { DispatcherWorkloadTab } from '@/components/dispatcher/DispatcherWorkloadTab';
import { DispatcherRoutingTab } from '@/components/dispatcher/DispatcherRoutingTab';
import { SlaMonitorView } from '@/components/shared/SlaMonitorView';
import { DispatcherReportsTab } from '@/components/dispatcher/DispatcherReportsTab';
import { DispatcherBlockersTab } from '@/components/dispatcher/DispatcherBlockersTab';
import { DispatcherEscalationsTab } from '@/components/dispatcher/DispatcherEscalationsTab';
import { DispatcherMenuOrdersTab } from '@/components/dispatcher/DispatcherMenuOrdersTab';

// Supervisor Tabs
import { SupervisorRoomsTab } from '@/components/supervisor/SupervisorRoomsTab';
import { SupervisorMedicalTherapyTab } from '@/components/supervisor/SupervisorMedicalTherapyTab';
import { SupervisorAuditTab } from '@/components/supervisor/SupervisorAuditTab';
import { SupervisorNotificationsTab } from '@/components/supervisor/SupervisorNotificationsTab';

// Modals
import { ReopenTaskModal } from '@/components/supervisor/ReopenTaskModal';
import { EscalateIssueModal } from '@/components/supervisor/EscalateIssueModal';
import { CreateTaskModal } from '@/components/dispatcher/CreateTaskModal';

export type DispatcherSupervisorTab =
  | 'overview'
  | 'queue'
  | 'room_service_catalog'
  | 'workload'
  | 'blockers'
  | 'rooms'
  | 'medical_therapy'
  | 'menu_orders'
  | 'routing'
  | 'sla'
  | 'reports'
  | 'audit'
  | 'notifications';

interface NavItem {
  id: DispatcherSupervisorTab;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
  badge?: number | string;
  badgeTone?: 'neutral' | 'danger' | 'warning' | 'success';
}

export function DispatcherSupervisorConsole({
  mobileSidebarOpen = false,
  onCloseMobileSidebar,
}: {
  mobileSidebarOpen?: boolean;
  onCloseMobileSidebar?: () => void;
} = {}) {
  const {
    state,
    currentHotelSlug: storeHotelSlug,
    currentHotelName,
    currentHotelLogo,
    setActiveDispatcherDept,
    approveInspection,
    reopenInspection,
    reviewFulfillerReassignment,
    escalateSupervisorIssue,
    submitShiftHandover,
    acknowledgeShiftHandover,
    updateStaffAvailability,
    updateStaffCapacity,
    syncRegisteredStaffAccounts,
    markNotificationRead,
    clearAllNotifications,
  } = useDemo();

  const router = useRouter();
  const { user, logout } = useAuth();
  const currentHotelSlug = user?.hotelSlug || storeHotelSlug;
  const [activeTab, setActiveTab] = useState<DispatcherSupervisorTab>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const [sidebarPolicies, setSidebarPolicies] = useState<RolePolicyDto[]>([]);
  const [sidebarProfileModalOpen, setSidebarProfileModalOpen] = useState(false);
  const [sidebarPolicyViewerOpen, setSidebarPolicyViewerOpen] = useState(false);
  const [sidebarSettingsOpen, setSidebarSettingsOpen] = useState(false);
  const [sidebarLogoutModalOpen, setSidebarLogoutModalOpen] = useState(false);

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

  // Modals state
  const [reopenTargetInspection, setReopenTargetInspection] = useState<SupervisorInspection | null>(null);
  const [isReopenModalOpen, setIsReopenModalOpen] = useState(false);
  const [isEscalateModalOpen, setIsEscalateModalOpen] = useState(false);
  const [isCreateTaskModalOpen, setIsCreateTaskModalOpen] = useState(false);

  // Department state & URL query / DB assignment synchronization (DB assignment always takes priority)
  const dbAssignedDept: DispatcherDepartment | null = (() => {
    const dbDept = (user?.departmentName || '').toLowerCase();
    if (!dbDept) return null;
    if (dbDept.includes('well') || dbDept.includes('spa')) return 'Wellness';
    if (dbDept.includes('maint') || dbDept.includes('eng')) return 'Maintenance & Engineering';
    if (dbDept.includes('food') || dbDept.includes('bev') || dbDept.includes('f&b') || dbDept.includes('dining')) return 'Food & Beverages';
    if (dbDept.includes('house') || dbDept === 'room service') return 'Housekeeping';
    return null;
  })();
  const currentDept: DispatcherDepartment = dbAssignedDept || state.activeDispatcherDept || 'Housekeeping';
  const { isServiceEnabled } = useServiceVisibility({
    scope: 'staff',
    hotelSlug: currentHotelSlug || 'grand-adp',
  });
  const diningServiceOn = isServiceEnabled('DINING');
  const eventsServiceOn = isServiceEnabled('EVENT_CELEBRATION');
  const roomServiceOn = isServiceEnabled('ROOM_SERVICE');
  const maintenanceServiceOn = isServiceEnabled('MAINTENANCE');
  const spaServiceOn = isServiceEnabled('SPA');

  const deptPrimaryServiceOn =
    currentDept === 'Wellness'
      ? spaServiceOn
      : currentDept === 'Maintenance & Engineering'
        ? maintenanceServiceOn
        : currentDept === 'Food & Beverages'
          ? diningServiceOn || eventsServiceOn
          : roomServiceOn;

  useEffect(() => {
    if (dbAssignedDept) {
      if (state.activeDispatcherDept !== dbAssignedDept) {
        setActiveDispatcherDept(dbAssignedDept);
      }
      return;
    }

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const deptParam = params.get('dept')?.toLowerCase();
      if (deptParam === 'wellness' || deptParam === 'spa') {
        setActiveDispatcherDept('Wellness');
      } else if (deptParam === 'maintenance' || deptParam === 'engineering') {
        setActiveDispatcherDept('Maintenance & Engineering');
      } else if (deptParam === 'fnb' || deptParam === 'food' || deptParam === 'beverage' || deptParam === 'dining') {
        setActiveDispatcherDept('Food & Beverages');
      } else if (deptParam === 'housekeeping' || deptParam === 'hk') {
        setActiveDispatcherDept('Housekeeping');
      }
    }
  }, [dbAssignedDept, setActiveDispatcherDept, state.activeDispatcherDept]);

  // Redirect away from department-specific tabs if switched to other departments
  useEffect(() => {
    if ((currentDept === 'Wellness' || currentDept === 'Food & Beverages') && activeTab === 'rooms') {
      setActiveTab('overview');
    }
    if (currentDept !== 'Food & Beverages' && activeTab === 'menu_orders') {
      setActiveTab('overview');
    }
    if (currentDept !== 'Wellness' && activeTab === 'medical_therapy') {
      setActiveTab('overview');
    }
  }, [currentDept, activeTab]);

  // Department-specific task filter
  const isTaskInActiveDept = (t: WorkItem) => {
    const deptStr = (t.department || '').toLowerCase();
    const catStr = (t.category || '').toLowerCase();
    if (currentDept === 'Housekeeping') {
      return (
        deptStr.includes('housekeeping') ||
        ['housekeeping', 'lost_found', 'turnover', 'linen'].includes(catStr)
      );
    }
    if (currentDept === 'Wellness') {
      return (
        deptStr.includes('spa') ||
        deptStr.includes('wellness') ||
        ['spa', 'wellness', 'massage', 'hydrotherapy', 'medical', 'therapy'].includes(catStr)
      );
    }
    if (currentDept === 'Maintenance & Engineering') {
      return (
        deptStr.includes('maintenance') ||
        deptStr.includes('engineering') ||
        ['maintenance', 'hvac', 'plumbing', 'electrical', 'repair'].includes(catStr)
      );
    }
    if (currentDept === 'Food & Beverages') {
      return (
        deptStr.includes('food') ||
        deptStr.includes('beverage') ||
        deptStr.includes('f&b') ||
        ['room_service', 'dining', 'fnb', 'kitchen', 'restaurant', 'bar'].includes(catStr)
      );
    }
    return true;
  };

  // Department-specific staff filter
  const isStaffInActiveDept = (s: StaffAccount) => {
    const d = s.department.toLowerCase();
    if (currentDept === 'Housekeeping') return d === user?.departmentName?.toLowerCase();
    if (currentDept === 'Wellness') return d.includes('spa') || d.includes('wellness');
    if (currentDept === 'Maintenance & Engineering') return d.includes('maint') || d.includes('eng');
    if (currentDept === 'Food & Beverages') return d.includes('food') || d.includes('bev') || d.includes('dining') || d.includes('f&b');
    return true;
  };

  const [dbEmployees, setDbEmployees] = useState<EmployeeRecord[]>([]);
  const [dbOrders, setDbOrders] = useState<BackendGuestOrderDto[]>([]);
  const [dbMaintenanceIssues, setDbMaintenanceIssues] = useState<BackendMaintenanceIssueDto[]>([]);
  const [taskEscalations, setTaskEscalations] = useState<TaskEscalationDto[]>([]);
  const [taskReassignments, setTaskReassignments] = useState<TaskReassignmentDto[]>([]);
  const showRoomService = currentDept === 'Housekeeping' && roomServiceOn && Boolean(currentHotelSlug);
  const canManageServiceCatalogue = showRoomService && user?.role === 'SUPERVISOR' &&
    user.departmentName?.toLowerCase() === 'housekeeping';
  const roomService = useRoomServiceRequests(currentHotelSlug ?? undefined, showRoomService || (currentDept === 'Wellness' && spaServiceOn));
  const dbHousekeepingRequests = useMemo(() => roomService.requests ?? [], [roomService.requests]);
  const escalations = dbHousekeepingRequests.filter(r =>
    r.status === 'ESCALATED' || r.status === 'UNDER_REVIEW',
  );
  const [dbRooms, setDbRooms] = useState<RoomTileData[]>([]);

  useEffect(() => {
    if (!currentHotelSlug) return;
    let active = true;
    const loadSupervisorBackendData = (event?: import('@/lib/frontDeskRequestsApi').RealtimeEvent) => {
      if (!event || event.type?.startsWith('STAFF_DUTY_') || event.type?.startsWith('EMPLOYEE_')) {
        fetchHotelEmployees(currentHotelSlug)
          .then((rows) => {
            if (active) setDbEmployees(rows);
          })
          .catch(() => {
            // Ignore transient fetch errors
          });
      }
      if (diningServiceOn && (!event || event.type?.startsWith('ORDER_'))) {
        fetchAllHotelOrders(currentHotelSlug).then((orders) => {
          if (active) setDbOrders(orders);
        });
      } else if (!diningServiceOn) {
        setDbOrders([]);
      }
      if (currentDept === 'Maintenance & Engineering' && maintenanceServiceOn && (!event || event.type?.startsWith('MAINTENANCE_') || event.type?.startsWith('TASK_REASSIGNMENT_'))) {
        fetchHotelMaintenanceIssues(currentHotelSlug, false).then((issues) => {
          if (active) setDbMaintenanceIssues(issues);
        });
      } else if (currentDept === 'Maintenance & Engineering' && !maintenanceServiceOn) {
        setDbMaintenanceIssues([]);
      }
      if (!event || /^(ROOM_UPDATED|DND_|CLEANING_)/.test(event.type || '')) fetchHotelInventory(currentHotelSlug).then((inv) => {
        if (active && inv?.allRooms) setDbRooms(inv.allRooms);
      });
      if (!event || /^(TASK_ESCALATION_|MAINTENANCE_|ROOM_SERVICE_)/.test(event.type || '')) {
        fetchTaskEscalations(currentHotelSlug, { department: currentDept }).then((rows) => {
          if (active) setTaskEscalations(rows);
        });
      }
      if (!event || /^(TASK_REASSIGNMENT_|MAINTENANCE_|ROOM_SERVICE_)/.test(event.type || '')) {
        fetchTaskReassignments(currentHotelSlug, { department: currentDept }).then((rows) => {
          if (active) setTaskReassignments(rows);
        });
      }
    };
    loadSupervisorBackendData();
    const detach = attachRealtimeListeners({
      scope: 'hotel',
      hotelSlug: currentHotelSlug,
      eventPrefixes: ['ORDER_', 'MAINTENANCE_', 'ROOM_', 'ROOM_SERVICE_', 'CLEANING_', 'DND_', 'TASK_ESCALATION_', 'TASK_REASSIGNMENT_', 'STAFF_DUTY_', 'EMPLOYEE_'],
      onSync: loadSupervisorBackendData,
    });
    return () => {
      active = false;
      detach();
    };
  }, [currentHotelSlug, currentDept, diningServiceOn, maintenanceServiceOn]);

  const seedItemIds = useMemo(
    () =>
      new Set([
        ...(seedItems.task_fulfiller ?? []).map((t) => t.id),
        ...(seedItems.department_dispatcher ?? []).map((t) => t.id),
        ...(seedItems.department_dispatcher_supervisor ?? []).map((t) => t.id),
      ]),
    [],
  );
  const seedIncidentIds = useMemo(() => new Set((seedIncidents ?? []).map((i) => i.id)), []);

  const isRegisteredOnlyDept =
    currentDept === 'Food & Beverages' ||
    currentDept === 'Maintenance & Engineering' ||
    currentDept === 'Housekeeping';

  // Unified department items (Dining & Maintenance exclude dummy frontend seed data and include live DB data)
  const allTasks = useMemo(() => {
    const localTasks = [
      ...(state.items.department_dispatcher_supervisor ?? []),
      ...(state.items.department_dispatcher ?? []),
    ]
      .filter((t, i, arr) => arr.findIndex((x) => x.id === t.id) === i)
      .filter((t) => !(isRegisteredOnlyDept && seedItemIds.has(t.id)))
      .filter(isTaskInActiveDept);

    if (currentDept === 'Maintenance & Engineering') {
      const dbMaintenanceTasks: WorkItem[] = dbMaintenanceIssues.map(mapMaintenanceIssueToWorkItem);
      const dbTitlesAndRooms = new Set(dbMaintenanceIssues.map((r) => `${r.roomNumber}::${r.title}`));
      return [
        ...dbMaintenanceTasks,
        ...localTasks.filter((t) => !dbTitlesAndRooms.has(`${t.room || ''}::${t.title}`)),
      ];
    }

    if (currentDept === 'Housekeeping') {
      const mapHkStatus = (status: RoomServiceRequest['status']): string => {
        switch (status) {
          case 'QUEUED':
            return 'Unassigned';
          case 'ASSIGNED':
            return 'Assigned';
          case 'IN_PROGRESS':
            return 'In progress';
          case 'AWAITING_INSPECTION':
            return 'Awaiting inspection';
          case 'UNDER_REVIEW':
            return 'Supervisor reviewing';
          case 'ESCALATED':
            return 'Escalated';
          case 'COMPLETED':
            return 'Completed';
          case 'CANCELLED':
            return 'Cancelled';
          default:
            return 'Unassigned';
        }
      };
      const dbHkTasks: WorkItem[] = dbHousekeepingRequests.map((req) => {
        const mappedStatus = mapHkStatus(req.status);
        const latestReview = [...(req.history ?? [])]
          .reverse()
          .find((h) => h.status === 'UNDER_REVIEW' && h.note)?.note;
        const latestBlocker = [...(req.history ?? [])]
          .reverse()
          .find((h) => h.status === 'ESCALATED' && h.note)?.note;
        const matchingEsc = taskEscalations.find((e) => e.sourceId === req.id);
        return {
          id: req.id,
          title: req.title,
          meta: `${req.departmentName} · Room ${req.roomNumber} · ${req.requestedFor}${req.quantity > 1 ? ` · Quantity: ${req.quantity}` : ''}`,
          status: mappedStatus,
          chip: mappedStatus,
          tone:
            req.status === 'ESCALATED' || req.status === 'CANCELLED'
              ? 'danger'
              : req.status === 'COMPLETED'
                ? 'success'
                : req.status === 'QUEUED'
                  ? 'warning'
                  : 'info',
          room: req.roomNumber,
          guest: true,
          category: 'housekeeping',
          department: req.departmentName || 'Housekeeping',
          description: [req.guestName, req.requestedFor, req.quantity > 1 && `Quantity: ${req.quantity}`, req.description].filter(Boolean).join(' · '),
          ref: req.reference,
          assignee: req.assignee || undefined,
          assigneeId: req.assigneeId ? String(req.assigneeId) : undefined,
          createdAt: req.createdAt,
          preferredTime: req.requestedFor || undefined,
          review: latestReview || undefined,
          blockerReason: latestBlocker || matchingEsc?.blockerReason || undefined,
          blockerDecision: matchingEsc?.reassignDecision || undefined,
          history: (req.history ?? []).map((h) => ({
            at: h.at,
            status: mapHkStatus(h.status),
            actor: h.actor || undefined,
            note: h.note || undefined,
          })),
        };
      });
      const dbTitlesAndRooms = new Set(dbHousekeepingRequests.map((r) => `${r.roomNumber}::${r.title}`));
      return [
        ...dbHkTasks,
        ...localTasks.filter((t) => !dbTitlesAndRooms.has(`${t.room || ''}::${t.title}`)),
      ];
    }

    if (currentDept !== 'Food & Beverages') {
      return localTasks;
    }

    const dbOrderTasks: WorkItem[] = dbOrders.map((ord) => {
      let parsedLines: { itemId: string; name: string; qty: number; price: number; lineTotal?: number }[] = [];
      if (ord.itemsJson) {
        try {
          const parsed = JSON.parse(ord.itemsJson);
          if (Array.isArray(parsed)) parsedLines = parsed;
        } catch {
          parsedLines = [];
        }
      }
      return {
        id: `db-order-${ord.id}`,
        title: `Dining order ${ord.orderRef}`,
        meta: `Dining · ${ord.itemsSummary} · Room ${ord.roomNumber}${ord.guestName ? ` · ${ord.guestName}` : ''}`,
        status: ord.status || 'Order Placed',
        chip: ord.status || 'Order Placed',
        tone:
          ord.status === 'Rejected' || ord.status === 'Cancelled'
            ? 'danger'
            : ord.status === 'Delivered'
              ? 'success'
              : 'info',
        room: ord.roomNumber,
        guest: true,
        category: 'room_service',
        department: 'Food & Beverages',
        description: ord.notes || ord.itemsSummary || undefined,
        ref: ord.orderRef,
        createdAt: ord.createdAt,
        orderedAt: ord.createdAt,
        amount: Number(ord.finalAmount) || 0,
        orderLines: parsedLines.length > 0 ? parsedLines : undefined,
      };
    });

    const dbRefs = new Set(dbOrders.map((o) => o.orderRef));
    return [...dbOrderTasks, ...localTasks.filter((t) => !(t.ref && dbRefs.has(t.ref)))];
  }, [
    state.items.department_dispatcher_supervisor,
    state.items.department_dispatcher,
    currentDept,
    isRegisteredOnlyDept,
    dbOrders,
    dbMaintenanceIssues,
    dbHousekeepingRequests,
    taskEscalations,
    seedItemIds,
  ]);

  const handleAssignDbMaintenanceTask = async (
    taskId: string,
    staff: StaffAccount,
    note?: string,
  ): Promise<boolean> => {
    if (!currentHotelSlug) return false;
    const numericUserId = Number(String(staff.id).replace(/^emp-/, ''));
    if (!Number.isFinite(numericUserId)) return false;

    if (taskId.startsWith('db-maint-')) {
      const issueId = Number(taskId.replace('db-maint-', ''));
      if (!Number.isFinite(issueId)) return false;
      const updated = await assignHotelMaintenanceIssue(
        currentHotelSlug,
        issueId,
        numericUserId,
        note || `Assigned to ${staff.name}`,
      );
      if (!updated) return false;
      setDbMaintenanceIssues((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      fetchHotelInventory(currentHotelSlug).then((inv) => {
        if (inv?.allRooms) setDbRooms(inv.allRooms);
      });
      return true;
    }

    const hkReq = dbHousekeepingRequests.find((r) => r.id === taskId);
    if (hkReq) {
      await roomService.submit(hkReq, 'ASSIGN', note || `Assigned to ${staff.name}`, numericUserId);
      return true;
    }

    return false;
  };

  const handleUpdateDbMaintenanceStatus = async (
    taskId: string,
    nextStatus: string,
    note?: string,
    photoUrl?: string,
  ): Promise<boolean> => {
    if (!currentHotelSlug) return false;

    if (taskId.startsWith('db-maint-')) {
      const issueId = Number(taskId.replace('db-maint-', ''));
      if (!Number.isFinite(issueId)) return false;
      const updated = await updateHotelMaintenanceIssueStatus(
        currentHotelSlug,
        issueId,
        nextStatus,
        note || `Status updated to ${nextStatus} by Supervisor`,
        photoUrl,
      );
      if (!updated) return false;
      setDbMaintenanceIssues((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      fetchHotelInventory(currentHotelSlug).then((inv) => {
        if (inv?.allRooms) setDbRooms(inv.allRooms);
      });
      return true;
    }

    if (taskId.startsWith('db-order-')) {
      const orderId = Number(taskId.replace('db-order-', ''));
      if (!Number.isFinite(orderId)) return false;
      const norm = nextStatus.toLowerCase();
      const mappedStatus =
        norm === 'in progress'
          ? 'Preparing in Kitchen'
          : norm === 'completed'
            ? 'Delivered'
            : nextStatus;
      const updated = await updateHotelOrderStatus(currentHotelSlug, orderId, mappedStatus);
      if (!updated) return false;
      setDbOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      return true;
    }

    const hkReq = dbHousekeepingRequests.find((r) => r.id === taskId);
    if (hkReq) {
      const norm = nextStatus.toLowerCase();
      let action: RoomServiceAction | null = null;
      if (norm === 'in progress') action = 'START';
      else if (norm === 'completed') action = hkReq.status === 'UNDER_REVIEW' || hkReq.status === 'ESCALATED' ? 'RESOLVE' : 'COMPLETE';
      else if (norm === 'unassigned') action = 'REQUEUE';
      else if (norm === 'awaiting inspection') action = 'ACKNOWLEDGE';
      if (!action || !hkReq.availableActions.includes(action)) return true;
      const actionNote = note || (action === 'REQUEUE' || action === 'RESOLVE' ? `Updated to ${nextStatus} by Supervisor` : '');
      await roomService.submit(hkReq, action, actionNote);
      return true;
    }

    return false;
  };

  const handleBlockerDecision = async (
    task: WorkItem,
    decision: 'ACCEPT' | 'REJECT',
    note?: string,
  ): Promise<boolean> => {
    if (!currentHotelSlug) return false;
    const isMaint = task.id.startsWith('db-maint-');
    const isHk = dbHousekeepingRequests.some((r) => r.id === task.id);
    const sourceType: 'MAINTENANCE' | 'ROOM_SERVICE' | 'GENERAL' = isMaint
      ? 'MAINTENANCE'
      : isHk
        ? 'ROOM_SERVICE'
        : 'GENERAL';
    try {
      await decideTaskReassign(currentHotelSlug, sourceType, task.id, decision, note);
      const refreshedEsc = await fetchTaskEscalations(currentHotelSlug, { department: currentDept });
      setTaskEscalations(refreshedEsc);
      if (isMaint) {
        const refreshedIssues = await fetchHotelMaintenanceIssues(currentHotelSlug, false);
        setDbMaintenanceIssues(refreshedIssues);
      }
      return true;
    } catch {
      if (isMaint) {
        const issueId = Number(task.id.replace('db-maint-', ''));
        if (Number.isFinite(issueId)) {
          await updateHotelMaintenanceIssueStatus(
            currentHotelSlug,
            issueId,
            decision === 'ACCEPT' ? 'Unassigned' : 'Assigned',
            note || (decision === 'ACCEPT' ? 'Blocker accepted for reassignment' : 'Blocker rejected'),
          );
          const refreshedIssues = await fetchHotelMaintenanceIssues(currentHotelSlug, false);
          setDbMaintenanceIssues(refreshedIssues);
          return true;
        }
      }
      if (isHk) {
        const hkReq = dbHousekeepingRequests.find((r) => r.id === task.id);
        if (hkReq && decision === 'ACCEPT') {
          await roomService.submit(hkReq, 'REQUEUE', note || 'Blocker accepted for reassignment');
          return true;
        }
      }
      return false;
    }
  };

  const handleDirectEscalateTask = async (task: WorkItem, reason: string): Promise<boolean> => {
    if (!currentHotelSlug) return false;
    const isMaint = task.id.startsWith('db-maint-');
    const isHk = dbHousekeepingRequests.some((r) => r.id === task.id);
    const sourceType: 'MAINTENANCE' | 'ROOM_SERVICE' | 'GENERAL' = isMaint
      ? 'MAINTENANCE'
      : isHk
        ? 'ROOM_SERVICE'
        : 'GENERAL';
    await directEscalateTaskToGm(currentHotelSlug, {
      sourceType,
      sourceId: task.id,
      taskRef: task.ref || task.id.slice(0, 8),
      department: currentDept,
      roomNumber: task.room,
      title: task.title,
      priority: task.priority || 'normal',
      fulfillerName: task.assignee,
      reason,
      photoUrl: task.photoUrl,
    });
    const refreshedEsc = await fetchTaskEscalations(currentHotelSlug, { department: currentDept });
    setTaskEscalations(refreshedEsc);
    return true;
  };

  const registeredStaffList = useMemo(() => {
    if (!isRegisteredOnlyDept) return null;
    return dbEmployees
      .filter((emp) => emp.active && Boolean(emp.departmentName && emp.departmentName.trim()))
      .filter((emp) =>
        currentDept === 'Maintenance & Engineering' || currentDept === 'Housekeeping'
          ? emp.role === 'FULFILLER'
          : emp.role === 'FULFILLER' || emp.role === 'SUPERVISOR',
      )
      .map((emp): StaffAccount => ({
        id: `emp-${emp.id}`,
        employeeId: emp.employeeCode || `EMP-${emp.id}`,
        name: emp.fullName,
        email: emp.email,
        roleId: emp.role === 'SUPERVISOR' ? 'department_dispatcher_supervisor' : 'task_fulfiller',
        department: emp.departmentName as DispatcherDepartment,
        floorZone:
          currentDept === 'Housekeeping'
            ? 'Floors 1–5 · Rooms'
            : currentDept === 'Maintenance & Engineering'
              ? 'All Floors & Plant Rooms'
              : 'Dining & Kitchen',
        shift: 'Day',
        status: emp.active ? 'active' : 'inactive',
        financialLimit: 0,
        createdAt: emp.createdAt || '',
        availability:
          emp.dutyStatus === 'OFF_DUTY'
            ? 'off_duty'
            : emp.dutyStatus === 'ON_BREAK'
              ? 'break'
              : 'on_duty',
      }))
      .filter(isStaffInActiveDept);
  }, [dbEmployees, currentDept, isRegisteredOnlyDept, user?.departmentName]);

  useEffect(() => {
    if (isRegisteredOnlyDept && registeredStaffList) {
      syncRegisteredStaffAccounts(currentDept, registeredStaffList);
    }
  }, [isRegisteredOnlyDept, currentDept, registeredStaffList, syncRegisteredStaffAccounts]);

  const staffList = useMemo(() => {
    if (isRegisteredOnlyDept) {
      return registeredStaffList ?? [];
    }
    return (state.staffAccounts ?? []).filter(isStaffInActiveDept);
  }, [state.staffAccounts, registeredStaffList, isRegisteredOnlyDept]);

  const incidents = useMemo(
    () =>
      (state.incidents ?? [])
        .filter((inc) => !(currentDept === 'Food & Beverages' && seedIncidentIds.has(inc.id)))
        .filter((inc) => {
          const d = (inc.department || inc.title || '').toLowerCase();
          if (currentDept === 'Housekeeping') return d === user?.departmentName?.toLowerCase();
          if (currentDept === 'Wellness') return d.includes('spa') || d.includes('wellness');
          if (currentDept === 'Maintenance & Engineering') return d.includes('maint') || d.includes('eng') || d.includes('safety');
          if (currentDept === 'Food & Beverages') return d.includes('food') || d.includes('bev') || d.includes('dining');
          return true;
        }),
    [state.incidents, currentDept, seedIncidentIds],
  );

  const departmentRooms = useMemo(() => {
    const sourceRooms =
      dbRooms.length > 0
        ? dbRooms
        : state.customRooms && state.customRooms.length > 0
          ? state.customRooms
          : [];

    if (sourceRooms.length === 0) {
      return state.frontDesk?.rooms ?? [];
    }

    return sourceRooms.map((room) => {
      const normalizedRoomNo = String(room.no || '').trim();
      const roomMaintIssues =
        currentDept === 'Maintenance & Engineering'
          ? dbMaintenanceIssues.filter(
            (issue) =>
              String(issue.roomNumber || '').trim() === normalizedRoomNo &&
              issue.status !== 'Completed' &&
              issue.status !== 'Cancelled',
          )
          : [];

      let effectiveReadiness = room.readiness ?? ('ready' as const);
      if (currentDept === 'Maintenance & Engineering') {
        const hasInProgress = roomMaintIssues.some(
          (issue) => issue.status.toLowerCase() === 'in progress',
        );
        const hasAwaitingInspection = roomMaintIssues.some(
          (issue) => issue.status.toLowerCase() === 'awaiting inspection',
        );
        if (room.maintenanceReadiness === 'need_to_repair') {
          effectiveReadiness = 'dirty' as const;
        } else if (room.maintenanceReadiness === 'repairing') {
          effectiveReadiness = 'cleaning' as const;
        } else if (roomMaintIssues.length > 0) {
          effectiveReadiness = hasInProgress
            ? ('cleaning' as const)
            : hasAwaitingInspection
              ? ('inspection_pending' as const)
              : ('dirty' as const);
        } else if (room.readiness === 'inspection_pending' || room.readiness === 'inspection_failed') {
          effectiveReadiness = room.readiness;
        } else {
          effectiveReadiness = 'ready' as const;
        }
      }

      const activeMaintIssue = roomMaintIssues[0];

      return {
        no: room.no,
        floor: room.floor,
        occupied: Boolean(room.occupied),
        readiness: effectiveReadiness,
        dnd: Boolean(room.dnd),
        note: activeMaintIssue ? `${activeMaintIssue.category}: ${activeMaintIssue.title}` : undefined,
      };
    });
  }, [dbRooms, state.customRooms, state.frontDesk?.rooms, currentDept, dbMaintenanceIssues]);

  const handleApproveMaintenanceRoomInspection = async (roomNumber: string) => {
    if (!currentHotelSlug) return;
    const normalizedRoom = String(roomNumber || '').trim();
    const openIssuesForRoom = dbMaintenanceIssues.filter(
      (issue) =>
        String(issue.roomNumber || '').trim() === normalizedRoom &&
        issue.status !== 'Completed' &&
        issue.status !== 'Cancelled',
    );
    if (openIssuesForRoom.length === 0) {
      setDbRooms((prev) =>
        prev.map((r) =>
          String(r.no || '').trim() === normalizedRoom
            ? { ...r, maintenanceReadiness: 'ready' }
            : r,
        ),
      );
      return;
    }

    const results = await Promise.all(
      openIssuesForRoom.map((issue) =>
        updateHotelMaintenanceIssueStatus(
          currentHotelSlug,
          issue.id,
          'Completed',
          'Inspection approved by Maintenance Supervisor · Room Ready',
        ),
      ),
    );
    const updatedMap = new Map(
      results.filter((r): r is NonNullable<typeof r> => Boolean(r)).map((r) => [r.id, r]),
    );
    if (updatedMap.size > 0) {
      setDbMaintenanceIssues((prev) => prev.map((r) => updatedMap.get(r.id) ?? r));
      setDbRooms((prev) =>
        prev.map((r) =>
          String(r.no || '').trim() === normalizedRoom
            ? {
              ...r,
              maintenanceReadiness: 'ready',
              readiness: 'ready',
              badgeStatus: r.occupied ? 'OCCUPIED' : r.badgeStatus === 'BOOKED' ? 'BOOKED' : 'READY',
            }
            : r,
        ),
      );
      fetchHotelInventory(currentHotelSlug).then((inv) => {
        if (inv?.allRooms) setDbRooms(inv.allRooms);
      });
    }
  };

  const pendingInspections = (roomService.requests ?? []).filter(request => request.status === 'AWAITING_INSPECTION');
  const unassignedCount = allTasks.filter(
    (t) => t.status === 'Unassigned' || t.status === 'Received' || t.status === 'Order Placed',
  ).length;
  const taskBadgeCount = unassignedCount + pendingInspections.length;
  const overdueCount = allTasks.filter(
    (t) =>
      t.ackStatus === 'overdue' ||
      t.chip?.toLowerCase().includes('overdue') ||
      t.slaDue?.toLowerCase().includes('overdue'),
  ).length;

  const blockedCount =
    taskEscalations.filter((e) => e.status === 'PENDING').length +
    escalations.filter((r) => r.status === 'UNDER_REVIEW').length;
  const reassignPendingCount = 0;

  const medicalTherapyCount = useMemo(() => {
    if (currentDept !== 'Wellness') return 0;
    return allTasks.filter((t) => {
      const cat = (t.category || '').toLowerCase();
      const ref = (t.ref || '').toLowerCase();
      const title = (t.title || '').toLowerCase();
      const isMedOrTher =
        cat === 'medical' ||
        cat === 'therapy' ||
        ref.startsWith('med-') ||
        ref.startsWith('ther-') ||
        title.includes('asthma') ||
        title.includes('allergic') ||
        title.includes('therapy') ||
        title.includes('physiotherapy');
      return isMedOrTher && (t.status === 'Unassigned' || t.status === 'Received');
    }).length;
  }, [allTasks, currentDept]);

  const fnbActiveOrdersCount = useMemo(() => {
    if (currentDept !== 'Food & Beverages') return 0;
    return allTasks.filter((t) => {
      const isFnb =
        t.category === 'room_service' ||
        t.department === 'Food & Beverage' ||
        t.department === 'Food & Beverages' ||
        (t.orderLines && t.orderLines.length > 0) ||
        t.ref?.startsWith('DIN') ||
        t.ref?.startsWith('RS') ||
        t.ref?.startsWith('FB');
      return (
        isFnb &&
        t.status !== 'Delivered' &&
        t.status !== 'Completed' &&
        t.status !== 'verified' &&
        t.status !== 'Cancelled'
      );
    }).length;
  }, [allTasks, currentDept]);

  const seedDutyReqIds = useMemo(() => new Set((seedDutyStatusRequests ?? []).map((r) => r.id)), []);
  const seedReassignReqIds = useMemo(() => new Set((seedTaskReassignRequests ?? []).map((r) => r.id)), []);

  const pendingDutyRequestsCount = useMemo(() => {
    const dutyCount = (state.dutyStatusRequests ?? []).filter((r) => {
      if (isRegisteredOnlyDept && seedDutyReqIds.has(r.id)) return false;
      const isPending = r.status === 'pending';
      const d1 = (r.department || '').toLowerCase();
      const d2 = currentDept.toLowerCase();
      const inDept =
        d1 === d2 ||
        (d2.includes('house') && d1.includes('house')) ||
        ((d2.includes('maint') || d2.includes('eng')) && (d1.includes('maint') || d1.includes('eng'))) ||
        ((d2.includes('spa') || d2.includes('wellness')) && (d1.includes('spa') || d1.includes('wellness'))) ||
        ((d2.includes('food') || d2.includes('bev')) && (d1.includes('food') || d1.includes('bev') || d1.includes('dining') || d1.includes('f&b')));
      return isPending && inDept;
    }).length;

    const reassignCount = (state.taskReassignRequests ?? []).filter((r) => {
      if (isRegisteredOnlyDept && seedReassignReqIds.has(r.id)) return false;
      const isPending = r.status === 'pending';
      const d1 = (r.department || '').toLowerCase();
      const d2 = currentDept.toLowerCase();
      const inDept =
        d1 === d2 ||
        (d2.includes('house') && d1.includes('house')) ||
        ((d2.includes('maint') || d2.includes('eng')) && (d1.includes('maint') || d1.includes('eng'))) ||
        ((d2.includes('spa') || d2.includes('wellness')) && (d1.includes('spa') || d1.includes('wellness'))) ||
        ((d2.includes('food') || d2.includes('bev')) && (d1.includes('food') || d1.includes('bev') || d1.includes('dining') || d1.includes('f&b')));
      return isPending && inDept;
    }).length;

    const backendReassignPendingCount = taskReassignments.filter((r) => r.status === 'PENDING').length;

    return dutyCount + reassignCount + backendReassignPendingCount;
  }, [state.dutyStatusRequests, state.taskReassignRequests, taskReassignments, currentDept, seedDutyReqIds, seedReassignReqIds]);

  const navItems: NavItem[] = [
    {
      id: 'overview',
      label: 'Console Overview',
      shortLabel: 'Overview',
      icon: LayoutDashboard,
    },
    ...(deptPrimaryServiceOn
      ? [
        {
          id: 'queue' as DispatcherSupervisorTab,
          label: 'Task',
          shortLabel: 'Task',
          icon: Layers,
          badge: taskBadgeCount || undefined,
          badgeTone: 'warning' as const,
        },
      ]
      : []),
    ...(canManageServiceCatalogue
      ? [{
          id: 'room_service_catalog' as const,
          label: 'Room Services & Cleaning',
          shortLabel: 'Room Services',
          icon: Sparkles,
        }]
      : []),
    {
      id: 'workload',
      label: 'Team',
      shortLabel: 'Team',
      icon: Users,
      badge: pendingDutyRequestsCount > 0 ? pendingDutyRequestsCount : undefined,
      badgeTone: 'warning' as const,
    },
    {
      id: 'blockers',
      label: 'Escalations',
      shortLabel: 'Escalations',
      icon: Flame,
      badge: blockedCount + reassignPendingCount > 0 ? blockedCount + reassignPendingCount : undefined,
      badgeTone: 'danger',
    },
    ...(currentDept !== 'Wellness' && currentDept !== 'Food & Beverages'
      ? [
        {
          id: 'rooms' as DispatcherSupervisorTab,
          label: 'Room Turnover & Readiness',
          shortLabel: 'Rooms',
          icon: BedDouble,
        },
      ]
      : []),
    ...(currentDept === 'Wellness' && spaServiceOn
      ? [
        {
          id: 'medical_therapy' as DispatcherSupervisorTab,
          label: 'Medical & Therapy',
          shortLabel: 'Medical & Therapy',
          icon: HeartPulse,
          badge: medicalTherapyCount > 0 ? `${medicalTherapyCount} Action` : undefined,
          badgeTone: 'danger' as const,
        },
      ]
      : []),
    ...(currentDept === 'Food & Beverages' && diningServiceOn
      ? [
        {
          id: 'menu_orders' as DispatcherSupervisorTab,
          label: 'Menu',
          shortLabel: 'Menu',
          icon: UtensilsCrossed,
        },
      ]
      : []),
    {
      id: 'sla',
      label: 'SLA Monitor',
      shortLabel: 'SLA Monitor',
      icon: Clock,
      badge: overdueCount > 0 ? `${overdueCount} Breach` : undefined,
      badgeTone: 'danger',
    },
    {
      id: 'reports',
      label: 'Operational Analytics',
      shortLabel: 'Analytics',
      icon: BarChart3,
    },


  ];

  useEffect(() => {
    if ((!deptPrimaryServiceOn && activeTab === 'queue') ||
        (!canManageServiceCatalogue && activeTab === 'room_service_catalog')) {
      setActiveTab('overview');
    } else if ((!spaServiceOn || currentDept !== 'Wellness') && activeTab === 'medical_therapy') {
      setActiveTab('overview');
    } else if ((!diningServiceOn || currentDept !== 'Food & Beverages') && activeTab === 'menu_orders') {
      setActiveTab('overview');
    }
  }, [activeTab, deptPrimaryServiceOn, canManageServiceCatalogue, spaServiceOn, diningServiceOn, currentDept]);

  return (
    <div
      className="flex-1 min-h-0 w-full flex flex-col overflow-hidden"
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
        if (mobileSidebarOpen && dx < 0) onCloseMobileSidebar?.();
      }}
      onTouchCancel={() => {
        swipeStart.current = null;
      }}
    >
      {/* Main Layout: Fixed Sidebar + Dynamic View */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row items-stretch gap-5 overflow-hidden">
        {/* Slide-In Mobile Navigation Drawer (< lg) — matches Front Desk mobile sidebar */}
        {mobileSidebarOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            {/* Backdrop Overlay */}
            <div
              className="fixed inset-0 bg-black/70 backdrop-blur-sm transition-opacity animate-fade-in"
              onClick={() => onCloseMobileSidebar?.()}
              aria-hidden
            />

            {/* Compact Slide-In Navigation Drawer */}
            <aside
              className="relative w-[310px] max-w-[85vw] h-full bg-ink-950 border-r border-white/15 z-10 shadow-2xl flex flex-col justify-between overflow-hidden"
              role="dialog"
              aria-label="Supervisor Navigation Sidebar"
            >
              {/* Drawer Header: Hotel Logo, Hotel Name, Console Label, Close */}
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
                      <p className="text-[11px] text-cyan-300 font-medium">Supervisor Console</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onCloseMobileSidebar?.()}
                    className="h-8 w-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-mist-400 hover:text-white transition cursor-pointer"
                    aria-label="Close navigation sidebar"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Drawer Scrollable Navigation Items */}
              <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
                <div className="px-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-mist-400 mb-1 px-1.5">
                    Department
                  </p>
                  <div className="px-2.5 py-1.5 rounded-xl bg-amber-400/10 border border-amber-400/30 text-xs font-semibold text-amber-300 truncate">
                    {user?.departmentName || currentDept}
                  </div>
                </div>

                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-mist-400 mb-1 px-2.5">
                    Navigation
                  </p>
                  <nav className="space-y-1">
                    {navItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-current={isActive ? 'page' : undefined}
                          onClick={() => {
                            setActiveTab(item.id);
                            onCloseMobileSidebar?.();
                          }}
                          className={cn(
                            'w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border text-left transition cursor-pointer',
                            isActive
                              ? 'border-cyan-400/50 bg-cyan-500/15 text-white font-bold'
                              : 'border-transparent text-mist-300 hover:bg-white/5 hover:text-white',
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Icon
                              className={cn(
                                'h-4 w-4 shrink-0',
                                isActive ? 'text-cyan-300' : 'text-mist-400',
                              )}
                            />
                            <span className="truncate">{item.label}</span>
                          </div>
                          {item.badge !== undefined && (
                            <span
                              className={cn(
                                'px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase shrink-0',
                                item.badgeTone === 'danger'
                                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                  : item.badgeTone === 'warning'
                                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30',
                              )}
                            >
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </nav>
                </div>
              </div>

              {/* Drawer Footer: Profile directly above Sign Out (matches Front Desk) */}
              <div className="p-3 border-t border-white/10 bg-white/[0.02] shrink-0 space-y-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    onCloseMobileSidebar?.();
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
                    onCloseMobileSidebar?.();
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

        {/* Desktop Fixed Sidebar Rail (lg+) */}
        <aside
          className={`hidden lg:block shrink-0 h-full transition-all duration-300 ease-in-out z-20 ${sidebarCollapsed ? 'lg:w-20' : 'lg:w-72'}`}
        >
          <div className="rounded-3xl border border-white/10 bg-ink-900/90 p-3 backdrop-blur-xl shadow-2xl space-y-2 max-h-full overflow-y-auto no-scrollbar">
            <div className="flex items-center justify-between px-3 py-2 border-b border-white/[0.06]">
              {!sidebarCollapsed && (
                <span className="text-[10px] font-bold uppercase tracking-wider text-mist-400">
                  Navigation
                </span>
              )}
              <button
                type="button"
                onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                className="hidden lg:flex items-center justify-center p-1 rounded-xl text-mist-400 hover:text-white hover:bg-white/[0.06] transition"
                title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                {sidebarCollapsed ? (
                  <ChevronRight className="h-4 w-4" />
                ) : (
                  <ChevronLeft className="h-4 w-4" />
                )}
              </button>
            </div>

            {/* Locked Department Badge (assigned per account; cannot switch without re-login) */}
            {!sidebarCollapsed && (
              <div className="px-2 pt-1 pb-2 border-b border-white/[0.06]">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-mist-400 mb-1">
                  Department
                </label>
                <div className="px-2.5 py-1.5 rounded-xl bg-amber-400/10 border border-amber-400/30 text-xs font-semibold text-amber-300 truncate">
                  {user?.departmentName || currentDept}
                </div>
              </div>
            )}

            <nav className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => {
                      setActiveTab(item.id);
                      onCloseMobileSidebar?.();
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs font-semibold transition ${isActive
                      ? 'bg-amber-400 text-ink-950 shadow-lg shadow-amber-400/20 font-bold'
                      : 'text-mist-300 hover:text-white hover:bg-white/[0.04]'
                      } ${sidebarCollapsed ? 'justify-center px-0' : 'justify-between'}`}
                    title={sidebarCollapsed ? item.label : undefined}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" />
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </div>

                    {!sidebarCollapsed && item.badge !== undefined && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${item.badgeTone === 'danger'
                          ? isActive
                            ? 'bg-ink-950 text-rose-300'
                            : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                          : item.badgeTone === 'warning'
                            ? isActive
                              ? 'bg-ink-950 text-amber-300'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                            : isActive
                              ? 'bg-ink-950 text-emerald-300'
                              : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </aside>

        {/* Dynamic Tab Content Area */}
        <div
          className={cn(
            'flex-1 min-w-0 min-h-0 w-full',
            (activeTab === 'queue' && deptPrimaryServiceOn && pendingInspections.length === 0) ||
              (activeTab === 'blockers' && deptPrimaryServiceOn)
              ? 'flex flex-col overflow-hidden'
              : 'overflow-y-auto space-y-6 pb-2',
          )}
        >
          {!deptPrimaryServiceOn && (
            <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 flex items-center gap-3 text-xs text-amber-200">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              <span>
                The primary service module for <strong>{currentDept}</strong> is currently disabled for this property by management. Linked queues and guest-facing options remain hidden until re-enabled.
              </span>
            </div>
          )}

          {activeTab === 'overview' && (
            <DispatcherSupervisorOverviewTab
              activeDept={currentDept}
              rooms={departmentRooms}
              staffList={staffList}
              tasks={allTasks}
              incidents={incidents}
              onNavigateTab={(tab) => setActiveTab(tab as DispatcherSupervisorTab)}
              onOpenEscalate={() => setIsEscalateModalOpen(true)}
            />
          )}

          {activeTab === 'room_service_catalog' && canManageServiceCatalogue && <RoomServiceCatalogTab />}
          {activeTab === 'queue' && showRoomService && roomService.error && <p role="alert">{roomService.error}</p>}
          {activeTab === 'queue' && pendingInspections.length > 0 && (
            <section aria-label="Room service inspections" className="space-y-3">
              <h2 className="text-lg font-semibold">Room service inspections</h2>
              {pendingInspections.map(request => (
                <RequestCard key={request.id} request={request} submit={roomService.submit} />
              ))}
            </section>
          )}
          {activeTab === 'queue' && deptPrimaryServiceOn && (
            <DispatcherQueueTab
              tasks={allTasks}
              activeDept={currentDept}
              staffList={staffList}
              rooms={dbRooms}
              maintenanceIssues={dbMaintenanceIssues}
              taskEscalations={taskEscalations}
              onAssignDbTask={handleAssignDbMaintenanceTask}
              onUpdateDbTaskStatus={handleUpdateDbMaintenanceStatus}
              onUpdateDbTaskPriority={async (taskId, priority) => {
                if (!currentHotelSlug || !taskId.startsWith('db-maint-')) return false;
                const issueId = Number(taskId.replace('db-maint-', ''));
                if (!Number.isFinite(issueId)) return false;
                const updated = await updateHotelMaintenanceIssuePriority(currentHotelSlug, issueId, priority);
                if (!updated) return false;
                setDbMaintenanceIssues((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
                return true;
              }}
              onBlockerDecision={handleBlockerDecision}
              onEscalateTask={handleDirectEscalateTask}
              onTaskCreated={() => {
                if (!currentHotelSlug) return;
                if (currentDept === 'Maintenance & Engineering') {
                  fetchHotelMaintenanceIssues(currentHotelSlug, false).then((issues) => {
                    setDbMaintenanceIssues(issues);
                  });
                  fetchHotelInventory(currentHotelSlug).then((inv) => {
                    if (inv?.allRooms) setDbRooms(inv.allRooms);
                  });
                }
              }}
            />
          )}

          {activeTab === 'rooms' && (
            <SupervisorRoomsTab
              rooms={departmentRooms}
              department={currentDept}
              onInspectRoom={
                currentDept === 'Maintenance & Engineering'
                  ? handleApproveMaintenanceRoomInspection
                  : undefined
              }
              onOpenEscalateForRoom={() => {
                setIsEscalateModalOpen(true);
              }}
            />
          )}

          {activeTab === 'medical_therapy' && spaServiceOn && (
            <SupervisorMedicalTherapyTab
              tasks={allTasks}
              staffList={staffList}
              department={currentDept}
            />
          )}

          {activeTab === 'menu_orders' && diningServiceOn && <DispatcherMenuOrdersTab />}

          {activeTab === 'workload' && (
            <DispatcherWorkloadTab
              staffList={staffList}
              department={currentDept}
              tasks={allTasks}
              onTaskTransferred={(updated) => {
                if (updated && currentDept === 'Maintenance & Engineering') {
                  const numId = Number(String(updated.sourceId || '').replace(/^db-maint-/, ''));
                  setDbMaintenanceIssues((prev) =>
                    prev.map((issue) => {
                      const matches =
                        (Number.isFinite(numId) && issue.id === numId) ||
                        (Boolean(updated.taskRef) && issue.issueRef === updated.taskRef) ||
                        (Boolean(updated.roomNumber) &&
                          issue.roomNumber === updated.roomNumber &&
                          issue.title === updated.taskTitle);
                      if (!matches) return issue;
                      return {
                        ...issue,
                        assigneeId: updated.newAssigneeId ?? issue.assigneeId,
                        assigneeEmployeeCode: updated.newAssigneeCode ?? issue.assigneeEmployeeCode,
                        assigneeName: updated.newAssigneeName ?? issue.assigneeName,
                        status:
                          issue.status === 'Blocked' ||
                          issue.status === 'Unassigned' ||
                          issue.status === 'Reassignment requested'
                            ? 'Assigned'
                            : issue.status,
                        blockerDecision: null,
                        blockerReason: null,
                      };
                    }),
                  );
                }
                if (!currentHotelSlug) return;
                if (currentDept === 'Maintenance & Engineering' && maintenanceServiceOn) {
                  fetchHotelMaintenanceIssues(currentHotelSlug, false).then((issues) => {
                    setDbMaintenanceIssues(issues);
                  });
                }
                fetchTaskReassignments(currentHotelSlug, { department: currentDept }).then(setTaskReassignments);
              }}
            />
          )}

          {activeTab === 'blockers' && (
            <DispatcherEscalationsTab
              roomService={showRoomService ? { ...roomService, requests: escalations } : undefined}
              department={currentDept}
              tasks={allTasks}
              taskEscalations={taskEscalations}
              onRefreshEscalations={() => {
                if (!currentHotelSlug) return;
                fetchTaskEscalations(currentHotelSlug, { department: currentDept }).then(setTaskEscalations);
                if (currentDept === 'Maintenance & Engineering') {
                  fetchHotelMaintenanceIssues(currentHotelSlug, false).then(setDbMaintenanceIssues);
                }
              }}
              onOpenEscalateModal={() => setIsEscalateModalOpen(true)}
            />
          )}

          {activeTab === 'routing' && <DispatcherRoutingTab />}

          {activeTab === 'sla' && (
            <SlaMonitorView
              hotelSlug={currentHotelSlug || user?.hotelSlug || ''}
              mode="supervisor"
              isLight={state.theme === 'light'}
            />
          )}

          {activeTab === 'reports' && <DispatcherReportsTab department={currentDept} tasks={allTasks} />}

          {activeTab === 'audit' && <SupervisorAuditTab auditTrail={state.auditTrail ?? []} />}

          {activeTab === 'notifications' && (
            <SupervisorNotificationsTab
              notifications={(state.notifications ?? []).filter((n) =>
                isStoreNotificationFresh(n, Date.now()),
              )}
              onMarkRead={markNotificationRead}
              onClearAll={clearAllNotifications}
              onNavigateTab={(tab) => setActiveTab(tab as DispatcherSupervisorTab)}
            />
          )}
        </div>
      </div>

      {/* Reusable Modals */}
      <ReopenTaskModal
        isOpen={isReopenModalOpen}
        onClose={() => {
          setIsReopenModalOpen(false);
          setReopenTargetInspection(null);
        }}
        inspection={reopenTargetInspection}
        staffList={staffList}
        onSubmit={reopenInspection}
        onReopen={reopenInspection}
      />

      <EscalateIssueModal
        isOpen={isEscalateModalOpen}
        onClose={() => setIsEscalateModalOpen(false)}
        onSubmit={escalateSupervisorIssue}
        onEscalate={escalateSupervisorIssue}
      />

      <CreateTaskModal
        isOpen={isCreateTaskModalOpen}
        onClose={() => setIsCreateTaskModalOpen(false)}
        lockedDepartment={currentDept}
        staffList={staffList}
        rooms={dbRooms}
        maintenanceIssues={dbMaintenanceIssues}
        onTaskCreated={() => {
          if (!currentHotelSlug) return;
          if (currentDept === 'Maintenance & Engineering') {
            fetchHotelMaintenanceIssues(currentHotelSlug, false).then((issues) => {
              setDbMaintenanceIssues(issues);
            });
            fetchHotelInventory(currentHotelSlug).then((inv) => {
              if (inv?.allRooms) setDbRooms(inv.allRooms);
            });
          }
        }}
      />

      {/* Sign Out Confirmation Modal (opened from mobile sidebar Sign Out button) */}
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
                <h3 className="text-base font-bold">Sign out of Supervisor session?</h3>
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

      {/* Centered Minimal Profile Modal (opened from mobile sidebar Profile button; matches Front Desk) */}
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
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 grid place-items-center font-bold text-[#ffffff] text-sm shrink-0 shadow-md">
                  {(user?.fullName || 'SV')
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((p) => p[0]?.toUpperCase() || '')
                    .join('') || 'SV'}
                </div>
                <div className="min-w-0">
                  <h2 className={cn('text-sm font-bold truncate', state.theme === 'light' ? 'text-slate-900' : 'text-[#ffffff]')}>{user?.fullName || 'Supervisor'}</h2>
                  <p className={cn('text-[11px] font-medium', state.theme === 'light' ? 'text-slate-500' : 'text-slate-400')}>Supervisor</p>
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
    </div>
  );
}
