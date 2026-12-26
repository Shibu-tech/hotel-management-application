'use client';

import { snapshotOrderLines, diningFeedbackPatch, patchDiningMirrors } from './department-insights';
import { departmentId } from '@/lib/departments';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { CircleCheck } from 'lucide-react';
import { usePathname } from 'next/navigation';
import {
  fetchHotelInventory,
  addHotelRoomWithResult,
  deleteHotelRoom,
  addHotelFloor,
  deleteHotelFloor,
} from '@/lib/hotelRoomsApi';
import { fetchHotelReservations, type RoomReservationDto } from '@/lib/hotelStaysApi';
import {
  fetchHotelDishes,
  createHotelDish,
  updateHotelDish,
  toggleHotelDishAvailability,
  deleteHotelDish,
} from '@/lib/hotelDishesApi';
import { fetchHotelVipGuests } from '@/lib/vipGuestsApi';
import { isScheduledForToday } from '@/lib/inventoryRooms';
import { subscribeHotelFrontDeskStream, matchesRealtimeEvent } from '@/lib/frontDeskRequestsApi';
import { placeGuestDiningOrderWithResult, placeHotelRoomOrderWithResult } from '@/lib/guestOrdersApi';
import { checkoutGuestPortalSession, recordGuestServiceFolioCharge } from '@/lib/guestAuthApi';
import {
  fetchMyGuestReminders,
  createMyGuestReminder,
  updateMyGuestReminderStatus,
  deleteMyGuestReminder,
  fetchHotelReminders,
  createHotelReminder,
  updateHotelReminder,
  updateHotelReminderStatus,
  deleteHotelReminder,
} from '@/lib/guestRemindersApi';
import {
  fetchMyGuestLostFound,
  claimMyGuestFoundItem,
  createMyGuestLostReport,
  fetchHotelLostFound,
  createHotelFoundItem,
  updateHotelFoundItemStatus,
  deleteHotelFoundItem,
  releaseHotelLostFoundClaim,
  updateHotelGuestLostReport,
  deleteHotelGuestLostReport,
} from '@/lib/lostFoundApi';
import { INITIAL_DINING_CATEGORIES } from '@/components/guest/diningData';
import { seedEventsConfig } from '@/components/guest/eventsData';
import type { EventsCelebrationsConfig } from '@/types/demo';
import type { DiningMenuItem, DietaryType, AllergenType, PortionOption, MenuItemAddon } from '@/types/demo';
import {
  folioSeed,
  frontDeskSeed,
  integrationList,
  lostFoundSeed,
  seedAuditTrail,
  seedFeed,
  seedIncidents,
  seedIntegrations,
  seedItems,
  seedNotifications,
  seedResourceRequests,
  seedRoutingRules,
  seedShiftHandovers,
  seedStaffAccounts,
  seedWorkflowConfig,
  seedInvoices,
  seedTransactions,
  seedRefundRequests,
  seedInspections,
  seedHotelServices,
  seedGuestPreferences,
  seedCompensationRequests,
  seedShiftSchedules,
  seedDepartmentPolicies,
  seedGuestReminders,
  seedSafetyAlerts,
  seedCustomDiningRequests,
  seedCompensationRefundRequests,
  seedGuestIncidents,
  seedSupervisorEscalations,
  seedDutyStatusRequests,
  seedGuestComplaints,
  seedTaskReassignRequests,
  MANAGER_COMPENSATION_THRESHOLD,
} from '@/lib/mockData';
import { afterAdvance, markCheckedOut, type FdResult } from '@/lib/frontDesk';
import {
  CHECKED_OUT_STAY_TTL_MS,
  parseActivityTimestamp,
  pruneExpiredCheckedOutStays,
  pruneFeedEntries,
} from '@/lib/activityRetention';
import { inferStayNights } from '@/lib/bookings';
import { seedFrontDeskClaims } from '@/lib/financialClaims';
import { roleById } from '@/lib/roles';
import type {
  AuditEvent,
  DemoState,
  FolioLine,
  Readiness,
  GuestHistoryEntry,
  InAppNotification,
  IncidentRecord,
  InspectionCheckItem,
  SupervisorInspection,
  WorkItem,
  IntegrationState,
  LostFoundItem,
  LostFoundClaim,
  LostItemLifecycleStatus,
  LostItemStatus,
  OrderLine,
  ResourceRequest,
  RoleId,
  RoutingRule,
  ShiftHandover,
  StaffAccount,
  SupervisorEscalationRecord,
  DutyStatusRequest,
  TaskReassignRequest,
  ThemeMode,
  GuestThemeOption,
  Transition,
  WorkflowConfig,
  FinanceInvoice,
  FinanceTransaction,
  FinanceRefundRequest,
  PaymentMethod,
  TransactionStatus,
  InvoiceStatus,
  RefundStatus,
  GuestPreferences,
  HotelServiceItem,
  CompensationRequest,
  ShiftScheduleRecord,
  DepartmentServicePolicy,
  CompensationStatus,
  GuestReminder,
  SafetyAlertRecord,
  SafetyAlertStatus,
  Tone,
  GuestMessageRecord,
  DndHistoryRecord,
  GuestFrontDeskMessage,
  GuestComplaintRecord,
  GuestLostItemRecord,
  GuestNotification,
  HotelAlert,
  GuestFrontDeskReply,
  ComplaintCase,  ComplaintCategory,
  DispatcherDepartment,
  CustomDiningRequest,
  CustomDiningStatus,
  CompensationRefundCategory,
  CompensationRefundStatus,
  CompensationRefundRequest,
  CompensationRefundAttachment,
  GuestIncidentCategory,
  GuestIncidentStatus,
  GuestIncidentRecord,
  GuestIncidentAttachment,
  CustomFloorInfo,
  CustomRoomSpec,
  FrontDeskState,
  RoomRecord,
  StayRecord,
} from '@/types/demo';

import { migrateOperationalReferences, nextOperationalReference, taskReferenceInitial } from './operational-references';

function reviewManagerEscalation(state: DemoState, itemId: string, decision: 'approve' | 'reject' | 'info_requested', note: string, uid: string): DemoState {
  if (!['general_manager', 'executive_viewer'].includes(state.persona || '')) throw Error('General Manager authority is required.');
  const s = structuredClone(state);
  const item = s.items.general_manager.find((i: WorkItem) => i.id === itemId);
  if (!item || item.status !== 'Needs approval') throw Error('Pending escalation unavailable.');
  if (!note.trim()) throw Error('Record the decision context.');
  const now = new Date().toISOString();
  const status = decision === 'approve' ? 'GM Approved' : decision === 'reject' ? 'GM Rejected' : 'Info Requested';
  item.status = decision === 'approve' ? 'Approved' : decision === 'reject' ? 'Rejected' : 'Info Requested';
  item.history = [...(item.history ?? []), { at: now, status: item.status, note }];
  for (const queue of ['department_dispatcher', 'department_dispatcher_supervisor', 'task_fulfiller'] as const) {
    s.items[queue] = (s.items[queue] ?? []).map((t: WorkItem) => (t.ref || t.id) === item.linkedRef ? {
      ...t,
      status,
      ...(t.managerEscalation ? {
        managerEscalation: {
          ...t.managerEscalation,
          status: status as NonNullable<WorkItem['managerEscalation']>['status'],
          history: [...t.managerEscalation.history, { at: now, status, note, actor: 'General Manager' }],
        },
      } : {}),
      history: [...(t.history ?? []), { at: now, status, note: `General Manager: ${note}` }],
    } : t);
  }
  s.notifications = [{ id: uid, department: item.department, roleId: 'general_manager', title: `${status}: ${item.title}`, message: note, itemId: item.linkedRef, timestamp: now, read: false, type: 'alert' }, ...(s.notifications ?? [])];
  s.auditTrail = [{ id: uid, timestamp: now, actor: 'General Manager', actorRole: 'General Manager', action: status, category: 'Workflow', resource: item.department || '', outcome: 'success' }, ...s.auditTrail];
  return s;
}

function reviewDepartmentInspection(state: DemoState, id: string, decision: 'passed' | 'reopened', notes: string, checks?: InspectionCheckItem[]): DemoState {
  const s = structuredClone(state);
  const inspection = s.inspections?.find((i: SupervisorInspection) => i.id === id);
  if (!inspection) return state;
  const now = new Date().toISOString();
  Object.assign(inspection, {
    status: decision,
    inspectedBy: inspection.assignedSupervisorName,
    inspectedAt: now,
    notes,
    score: decision === 'passed' ? 100 : undefined,
    items: decision === 'passed' ? checks : inspection.items,
    completedAt: decision === 'passed' ? now : '',
    reopenReason: decision === 'reopened' ? notes : undefined,
  });
  if (departmentId(inspection.department) === 'housekeeping') {
    for (const room of s.frontDesk?.rooms ?? []) {
      if (room.no === inspection.roomNumber && room.readiness !== 'out_of_order') {
        room.readiness = decision === 'passed' ? 'ready' : 'inspection_failed';
      }
    }
  }
  s.auditTrail.unshift({ id: `review-${id}-${now}`, timestamp: now, actor: inspection.assignedSupervisorName || 'Department supervisor', actorRole: 'Department Supervisor', action: `Inspection ${decision}`, category: 'Workflow', resource: id, outcome: 'success' });
  return s;
}

const STORAGE_KEY = 'grand-azure-demo-v1';

function seedState(normalize = true): DemoState {
  const seed = structuredClone({
    persona: null,
    items: seedItems,
    feed: seedFeed,
    integrations: seedIntegrations,
    revokedRooms: [] as string[],
    folios: {},
    lostFound: lostFoundSeed,
    theme: 'dark',
    guestThemeOption: 'classic',
    frontDesk: frontDeskSeed,
    bookings: [],
    staffAccounts: seedStaffAccounts,
    auditTrail: seedAuditTrail,
    workflowConfig: seedWorkflowConfig,
    eventsConfig: seedEventsConfig,
    soundEnabled: true,
    fulfillerAvailability: 'on_duty',
    notifications: seedNotifications,
    shiftChangeRequest: null,
    routingRules: seedRoutingRules,
    resourceRequests: seedResourceRequests,
    shiftHandovers: seedShiftHandovers,
    incidents: seedIncidents,
    invoices: seedInvoices,
    transactions: seedTransactions,
    refundRequests: seedRefundRequests,
    inspections: seedInspections,
    hotelServices: seedHotelServices,
    guestPreferences: seedGuestPreferences,
    guestMessages: [],
    compensationRequests: seedCompensationRequests,
    shiftSchedules: seedShiftSchedules,
    departmentPolicies: seedDepartmentPolicies,
    guestReminders: seedGuestReminders,
    safetyAlerts: seedSafetyAlerts,
    diningMenu: [],
    diningCategories: INITIAL_DINING_CATEGORIES,
    activeDispatcherDept: 'Housekeeping' as DispatcherDepartment,
    customDiningRequests: seedCustomDiningRequests,
    guestCompensationRefundRequests: [...seedFrontDeskClaims, ...seedCompensationRefundRequests],
    guestIncidents: seedGuestIncidents,
    supervisorEscalations: seedSupervisorEscalations,
    dutyStatusRequests: seedDutyStatusRequests,
    guestComplaints: seedGuestComplaints,
    taskReassignRequests: seedTaskReassignRequests,
  }) as DemoState;
  return normalize ? migrateOperationalReferences(seed) : seed;
}

export function getTenantStorageKey(slug?: string): string {
  if (!slug || slug === 'grand-adp') {
    return STORAGE_KEY;
  }
  return `hotel_tenant_${slug}_v1`;
}

export function seedFreshTenantState(slug: string, name?: string): DemoState {
  const base = seedState(false);
  return {
    ...base,
    persona: null,
    items: {
      task_fulfiller: [],
      department_dispatcher_supervisor: [],
      department_dispatcher: [],
      department_supervisor: [],
      front_desk_coordinator: [],
      general_manager: [],
      executive_viewer: [],
    },
    feed: [],
    integrations: {},
    revokedRooms: [],
    notifications: [],
    staffAccounts: [],
    auditTrail: [],
    bookings: [],
    folios: {},
    lostFound: [],
    incidents: [],
    invoices: [],
    transactions: [],
    refundRequests: [],
    inspections: [],
    hotelServices: [],
    guestPreferences: {},
    guestMessages: [],
    compensationRequests: [],
    shiftSchedules: [],
    departmentPolicies: [],
    guestReminders: [],
    safetyAlerts: [],
    diningMenu: [],
    diningCategories: [],
    customDiningRequests: [],
    guestCompensationRefundRequests: [],
    guestIncidents: [],
    supervisorEscalations: [],
    dutyStatusRequests: [],
    guestComplaints: [],
    taskReassignRequests: [],
    routingRules: [],
    resourceRequests: [],
    shiftHandovers: [],
    customRooms: [],
    customFloors: [],
    removedRoomNos: [],
    removedFloors: [],
    vipGuests: [],
    frontDesk: {
      rooms: [],
      stays: [],
      sync: [],
      complaints: [],
    },
  };
}

export interface Toast {
  id: number;
  text: string;
}

export interface LifecycleStep {
  status: string;
  delayMs: number;
  chip?: string;
  tone?: WorkItem['tone'];
}

export interface GuestRequestInput {
  room: string;
  title: string;
  meta: string;
  category: NonNullable<WorkItem['category']>;
  description?: string;
  priority?: WorkItem['priority'];
  dnd?: boolean;
  photoAttached?: boolean;
  photoUrl?: string;
  chip?: string;
  tone?: WorkItem['tone'];
  amount?: number;
  /** optional immediate charge posted to the room folio (e.g. an immediate purchase) */
  folioCharge?: { label: string; amount: number };
  /** deferred folio charge posted only after the service task is marked Completed by the fulfiller */
  pendingFolioCharge?: { label: string; amount: number };
  /** override the default simulated status timeline */
  lifecycle?: LifecycleStep[];
}

interface DemoApi {
  toasts: Toast[];
  state: DemoState;
  hydrated: boolean;
  currentHotelSlug: string;
  currentHotelName: string;
  setCurrentHotelSlug: (slug: string, name?: string) => void;
  resetTenantToFreshState: (slug: string) => void;
  addFloor: (floor: number, name?: string, wing?: string) => void;
  removeFloor: (floor: number) => void;
  addRoom: (room: CustomRoomSpec) => Promise<{ ok: boolean; error?: string }>;
  removeRoom: (roomNo: string) => Promise<void>;
  setPersona: (id: RoleId) => void;
  advance: (roleId: RoleId, itemId: string, t: Transition, reason?: string) => void;
  cycleIntegration: (id: string) => void;
  reset: () => void;
  notify: (text: string) => void;
  setTheme: (theme: ThemeMode) => void;
  guestThemeOption: GuestThemeOption;
  setGuestThemeOption: (option: GuestThemeOption) => void;
  setActiveDispatcherDept: (dept: DispatcherDepartment) => void;
  submitGuestRequest: (input: GuestRequestInput) => string;
  placeRoomServiceOrder: (room: string, lines: OrderLine[], note?: string, requestedServiceAt?: string, taxAmount?: number) => string;
  placeDiningOrder: (room: string, lines: OrderLine[], note?: string, requestedServiceAt?: string, taxAmount?: number) => string;
  addDiningMenuItem: (item: Omit<DiningMenuItem, 'id'>) => string;
  updateDiningMenuItem: (id: string, updates: Partial<DiningMenuItem>) => void;
  deleteDiningMenuItem: (id: string) => void;
  toggleDiningMenuItemAvailability: (id: string) => void;
  refreshDiningMenu: () => Promise<void>;
  updateOrderStatus: (orderId: string, status: string, tone?: 'info' | 'warning' | 'success' | 'danger') => void;
  acknowledgeSupervisorTask: (taskId: string) => void;
  rejectFulfillerTask: (taskId: string, reason: string) => void;
  createSupervisorEscalation: (escalation: Omit<SupervisorEscalationRecord, 'id' | 'escalatedAt'> & { escalatedAt?: string }) => void;
  updateSupervisorEscalationStatus: (id: string, status: SupervisorEscalationRecord['status'], review?: string) => void;
  approveDutyStatusRequest: (requestId: string) => void;
  rejectDutyStatusRequest: (requestId: string, reason: string) => void;
  approveTaskReassignRequest: (requestId: string, newAssigneeId: string, notes?: string) => void;
  rejectTaskReassignRequest: (requestId: string, reason: string) => void;
  updateDispatcherTaskStatus: (taskId: string, status: string) => void;
  updateDispatcherTaskPriority: (taskId: string, priority: string) => void;
  addDiningCategory: (category: string) => void;
  removeDiningCategory: (category: string) => void;
  cancelGuestItem: (roleId: RoleId, itemId: string) => void;
  submitGuestFeedback: (
    roleId: RoleId,
    itemId: string,
    rating: number,
    comment?: string,
    dishesOrTags?: Record<string, { rating: number; comment?: string }> | string[],
    tagsOrDishes?: string[] | Record<string, { rating: number; comment?: string }>,
  ) => void;
  disputeFolioCharge: (room: string, lineId: string, reason: string) => void;
  claimLostItem: (room: string, itemId: string) => void;
  addLostFoundItem: (item: Omit<LostFoundItem, 'id' | 'claimed' | 'claimedRoom' | 'loggedBy'>) => void;
  submitCustomDiningRequest: (input: {
    room: string;
    guestName: string;
    dishName?: string;
    description: string;
    cuisine: string;
    specialPreferences?: string;
    spiceLevel: 'None' | 'Mild' | 'Medium' | 'Spicy' | 'Extra Spicy';
    dietaryPreference: 'Vegetarian' | 'Vegan' | 'Non-Vegetarian' | 'Other';
    allergiesToAvoid?: string;
    servings: number;
    deliveryTimePreference: string;
    additionalInstructions?: string;
    imageUrl?: string;
  }) => string;
  reviewCustomDishRequest: (
    id: string,
    action: 'quote' | 'reject' | 'clarify',
    payload: { price?: number; prepTime?: string; kitchenNote: string; internalNote?: string }
  ) => void;
  guestApproveCustomDiningQuote: (id: string, approved: boolean) => void;
  guestReplyCustomDiningClarification: (id: string, reply: string) => void;
  updateCustomDiningStatus: (id: string, status: CustomDiningStatus) => void;
  submitCompensationRefundRequest: (input: {
    room: string;
    guestName: string;
    bookingRef?: string;
    category: CompensationRefundCategory;
    relatedServiceOrTransaction?: string;
    amountRequested?: number;
    reason: string;
    explanation: string;
    incidentDate?: string;
    preferredResolution?: string;
    attachments?: CompensationRefundAttachment[];
    additionalInstructions?: string;
    source?: string;
  }) => string;
  reviewCompensationRefundRequest: (
    id: string,
    action: 'approve' | 'partially_approve' | 'reject' | 'request_info' | 'process' | 'resolve',
    payload: { approvedAmount?: number; guestResponse: string; internalNote?: string; resolutionDetails?: string }
  ) => void;
  guestProvideAdditionalRefundInfo: (id: string, additionalInfo: string) => void;
  expressCheckout: (room: string, guestName: string) => void;
  /** Runs a pure Front Desk reducer (src/lib/frontDesk.ts) against the shared state. Returns an error message or null. */
  fdAction: (fn: (s: DemoState) => FdResult) => string | null;
  /** Admin User & Role Management (ER_DIAGRAMS Domain 1 / Admin and IT workflow) */
  toggleStaffStatus: (id: string) => void;
  updateStaffRole: (id: string, roleId: RoleId, department: string, floorZone: string, shift: StaffAccount['shift']) => void;
  addStaffAccount: (account: Omit<StaffAccount, 'id' | 'createdAt'>) => void;
  /** Admin Workflow & SLA Configuration (Admin and IT workflow) */
  updateWorkflowConfig: (partial: Partial<WorkflowConfig>) => void;
  updateEventsConfig: (partial: Partial<EventsCelebrationsConfig>) => void;
  /** Admin QR lifecycle management (SECURITY.md / ER_DIAGRAMS Domain 2) */
  revokeRoomSession: (room: string) => void;
  restoreRoomSession: (room: string) => void;
  /** Admin Integration & Diagnostic Ping (Admin and IT workflow) */
  setIntegrationState: (id: string, next: IntegrationState) => void;
  testConnector: (connectorId: string) => void;
  simulateTestTask: (department: string, priority?: WorkItem['priority']) => void;
  recordAuditEvent: (event: Omit<AuditEvent, 'id' | 'timestamp'>) => void;
  /** Fulfiller & Mobile Workflow APIs */
  setSoundEnabled: (enabled: boolean) => void;
  setFulfillerAvailability: (status: 'on_duty' | 'break' | 'off_duty') => void;
  requestTaskReassignment: (itemId: string, reason: string) => void;
  resolveReassignment: (supervisorItemId: string, fulfillerItemId: string, approved: boolean) => void;
  requestEmergencyShiftChange: (reason: string, details?: string) => void;
  /** Fulfiller → Department Supervisor message (shows in the supervisor's Alerts & Notifications). */
  notifyDepartmentSupervisor: (input: {
    department: string;
    title: string;
    message: string;
    tone?: 'urgent' | 'warning' | 'info';
  }) => void;
  attachTaskPhoto: (roleId: RoleId, itemId: string, dataUrl: string) => void;
  markNotificationRead: (id: string) => void;
  clearAllNotifications: (roleId?: RoleId) => void;
  /** Department Dispatcher & Workload Orchestration APIs */
  assignDispatcherTask: (taskId: string, staffId: string) => void;
  autoAssignTask: (taskId: string) => { success: boolean; staffName?: string; reason?: string };
  autoAssignAllPending: () => { assignedCount: number; unassignedCount: number };
  reassignDispatcherTask: (taskId: string, newStaffId: string, reason?: string) => void;
  linkDuplicateTask: (taskId: string, parentRef: string) => void;
  escalateTaskToManager: (taskId: string, reason: string) => void;
  redistributeUnstartedTasks: (department?: string) => { movedCount: number; message: string };
  toggleRoutingRule: (ruleId: string) => void;
  updateStaffAvailability: (staffId: string, availability: 'on_duty' | 'break' | 'off_duty') => void;
  updateStaffCapacity: (staffId: string, maxWorkload: number) => void;
  syncRegisteredStaffAccounts: (department: DispatcherDepartment, staff: StaffAccount[]) => void;
  /** Department Manager & Duty Manager Operations APIs */
  reviewResourceRequest: (requestId: string, action: 'approve' | 'reject', reviewNotes?: string) => void;
  createResourceRequest: (request: Omit<ResourceRequest, 'id' | 'requestedAt' | 'status'>) => void;
  submitShiftHandover: (handover: Omit<ShiftHandover, 'id' | 'timestamp' | 'status'>) => void;
  acknowledgeShiftHandover: (handoverId: string) => void;
  resolveComplaintCase: (complaintId: string, resolutionNotes: string, approvedComp?: number) => void;
  addManagerNote: (taskId: string, noteText: string) => void;
  updateIncidentStatus: (incidentId: string, status: IncidentRecord['status'], noteText?: string) => void;
  /** Executive Viewer / Approver Operations APIs */
  reviewExecutiveItem: (itemId: string, action: 'approve' | 'reject' | 'info_requested' | 'reopen', reason?: string, comments?: string) => void;
  addExecutiveComment: (itemId: string, comment: string) => void;
  requestExecutiveDirective: (targetId: string, type: 'incident' | 'complaint' | 'department', directiveText: string) => void;
  /** Department Supervisor Operations APIs */
  approveInspection: (inspectionId: string, notes?: string, checks?: import('@/types/demo').InspectionCheckItem[]) => void;
  reopenInspection: (inspectionId: string, reason: string, correctiveAction: string, reassignToStaffId?: string) => void;
  reviewFulfillerReassignment: (taskId: string, action: 'reassign' | 'reject', newAssigneeId?: string, notes?: string) => void;
  escalateSupervisorIssue: (issue: { title: string; department?: string; room?: string; priority: 'urgent' | 'critical'; reason: string; notes?: string }) => void;
  /** Phase 2: Combined Dispatcher / Supervisor & Fulfiller Workflow Operations */
  createDispatcherTask: (task: {
    title: string;
    department: string;
    category: string;
    room?: string;
    floor?: number;
    priority: 'low' | 'standard' | 'urgent' | 'vip';
    slaDue?: string;
    description: string;
    assigneeId?: string;
    assigneeName?: string;
  }) => void;
  simulateGuestMessage: (input: {
    taskId?: string;
    room: string;
    guestName?: string;
    templateType: string;
    messageText: string;
  }) => void;
  resolveFulfillerBlocker: (taskId: string, resolution: string, resumeStatus?: 'In progress' | 'Assigned') => void;
  /** Shared Workflows & Phase 1 Foundation */
  claimTask: (taskId: string, fulfillerId: string, fulfillerName: string) => void;
  updateGuestPreferences: (room: string, preferences: Partial<GuestPreferences>) => void;
  createHotelService: (service: Omit<HotelServiceItem, 'id'>) => void;
  initiateInspectionDirective: (input: {
    department?: string;
    roomNumber: string;
    roomType?: string;
    floor?: number;
    type: SupervisorInspection['type'];
    priority?: 'normal' | 'vip' | 'urgent';
    scheduledTime?: string;
    instructions: string;
    initiatedBy: string;
    initiatedRole: RoleId;
    scope?: 'single_room' | 'floor' | 'all_rooms';
    scopeLabel?: string;
    affectedRooms?: string[];
  }) => void;
  /** Phase 3: Compensation & Multi-Tier Escalations */
  createCompensationRequest: (request: Omit<CompensationRequest, 'id' | 'ref' | 'status' | 'tier' | 'history' | 'requestedAt'>) => void;
  reviewDeptManagerCompensation: (requestId: string, action: 'approve' | 'escalate_gm' | 'reject', comments: string) => void;
  reviewGmCompensation: (requestId: string, action: 'forward_to_finance' | 'reject', comments: string) => void;
  acceptSupervisorEscalatedTask: (taskId: string, managerNotes: string, actionType: 'resolve' | 'reject' | 'escalate_gm') => void;
  /** Phase 3: Staff & Shift Scheduling */
  updateStaffShiftSchedule: (
    scheduleId: string,
    shiftTypeOrUpdates: 'Morning' | 'Evening' | 'Night' | Partial<ShiftScheduleRecord>,
    floorZone?: string,
    status?: ShiftScheduleRecord['status'],
    notes?: string
  ) => void;
  createStaffShiftSchedule: (schedule: Omit<ShiftScheduleRecord, 'id'>) => void;
  /** Phase 3: Department Service Policies */
  saveDepartmentServicePolicy: (policy: DepartmentServicePolicy) => void;
  /** Phase 4: Guest Reminders (Front Desk & GM VIP) */
  remindersBackendConnected: boolean;
  syncGuestReminders: (mode: 'guest' | 'staff', slugOverride?: string) => Promise<void>;
  createGuestReminder: (reminder: Omit<GuestReminder, 'id' | 'createdAt'>) => void;
  updateGuestReminderStatus: (id: string, status: GuestReminder['status']) => void;
  updateGuestReminderTime: (id: string, dueTime: string, dueDateTime?: string) => void;
  updateGuestReminder: (id: string, patch: Partial<GuestReminder>) => void;
  deleteGuestReminder: (id: string) => void;
  /** Lost & Found (Guest Portal & Front Desk synced inventory, claims & reports) */
  lostFoundBackendConnected: boolean;
  syncLostFound: (mode: 'guest' | 'staff', slugOverride?: string) => Promise<void>;
  updateLostFoundItemStatus: (itemId: string, lifecycleStatus: LostItemLifecycleStatus) => void;
  releaseLostFoundClaim: (claimId: string) => void;
  deleteLostFoundItem: (itemId: string) => void;
  updateGuestLostReportStatus: (reportId: string, status: LostItemStatus, staffNotes?: string) => void;
  deleteGuestLostReport: (reportId: string) => Promise<void>;
  /** Phase 4: Safety Alert Broadcast Engine */
  submitSecuritySafetyAlert: (alert: {
    title: string;
    priority: SafetyAlertRecord['priority'];
    location: string;
    affectedFloors?: string[];
    incidentType: SafetyAlertRecord['incidentType'];
    description: string;
    broadcastScope: SafetyAlertRecord['broadcastScope'];
    photoUrl?: string;
    incidentId?: string;
  }) => void;
  validateSafetyAlertByFrontDesk: (alertId: string, notes?: string) => void;
  approveSafetyAlertByManager: (alertId: string, approved: boolean, notes?: string) => void;
  broadcastSafetyAlert: (alertId: string) => void;
  resolveSafetyAlert: (alertId: string, notes?: string) => void;
  acknowledgeSafetyAlert: (alertId: string, roleOrUser: string) => void;
  updateDndStatus: (room: string, active: boolean, duration?: string, instructions?: string) => void;
  submitGuestMessageToFrontDesk: (room: string, subject: string, message: string, instructions?: string) => string;
  replyGuestMessage: (messageId: string, replyText: string, sender: 'guest' | 'front_desk') => void;
  submitGuestFrontDeskRequest: (input: {
    room: string;
    guestName: string;
    category: string;
    title: string;
    description: string;
    preferredDateTime?: string;
    additionalInstructions?: string;
    attachments?: Array<{ name: string; size?: string; type?: string; url?: string }>;
  }) => string;
  submitGuestComplaint: (input: {
    room: string;
    guestName: string;
    title: string;
    category: ComplaintCategory;
    description: string;
    photoUrl?: string;
    department?: string;
    preferredResolution?: string;
    additionalInstructions?: string;
    attachments?: Array<{ name: string; size?: string; type?: string; url?: string }>;
  }) => string;
  submitGuestIncident: (input: {
    room: string;
    guestName: string;
    category: GuestIncidentCategory;
    title: string;
    description: string;
    incidentDateTime: string;
    location: string;
    peopleInvolved?: string;
    immediateAssistanceRequired: boolean;
    attachments?: Array<{ name: string; size?: string; type?: string; url?: string }>;
    additionalInfo?: string;
  }) => string;
  submitGuestLostItemReport: (input: {
    room: string;
    guestName: string;
    itemName: string;
    category: string;
    description: string;
    dateLost?: string;
    timeLost?: string;
    lastLocation?: string;
    photoUrl?: string;
    additionalInfo?: string;
  }) => string;
  submitGuestFoundItemClaim: (input: {
    room: string;
    guestName: string;
    itemId: string;
    itemName: string;
    message: string;
  }) => string;
  markGuestNotificationRead: (id: string) => void;
  markAllGuestNotificationsRead: (room: string) => void;
  updateGuestProfile: (room: string, profile: { name?: string; email?: string; phone?: string; preferences?: Partial<GuestPreferences> }) => void;
  gestureGuideOpen: boolean;
  setGestureGuideOpen: (open: boolean) => void;
  resetActionableExamples: () => void;
}

export function matchesFloorZone(floorZone: string | undefined, taskFloor: number | undefined): boolean {
  if (!taskFloor || !floorZone) return true;
  const fz = floorZone.toLowerCase();
  if (fz.includes('all') || fz.includes('property')) return true;
  const rangeMatch = fz.match(/(\d+)\s*[–\-]\s*(\d+)/);
  if (rangeMatch) {
    const min = parseInt(rangeMatch[1], 10);
    const max = parseInt(rangeMatch[2], 10);
    return taskFloor >= min && taskFloor <= max;
  }
  const singleMatch = fz.match(/(\d+)/);
  if (singleMatch) {
    return parseInt(singleMatch[1], 10) === taskFloor;
  }
  return true;
}

const DemoContext = createContext<DemoApi | null>(null);

const nowLabel = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
let uidCounter = 0;
const uid = () => `${Date.now()}-${uidCounter++}`;

const NEXT_INTEGRATION: Record<IntegrationState, IntegrationState> = {
  healthy: 'degraded',
  degraded: 'down',
  down: 'healthy',
};

const GUEST_REQUEST_LIFECYCLE: LifecycleStep[] = [
  { status: 'Acknowledged', delayMs: 6000, chip: 'Being reviewed', tone: 'info' },
  { status: 'In progress', delayMs: 16000, chip: 'Team on the way', tone: 'info' },
  { status: 'Completed', delayMs: 32000, chip: 'Completed', tone: 'success' },
];

const ORDER_LIFECYCLE: LifecycleStep[] = [
  { status: 'Accepted', delayMs: 4000, chip: 'Kitchen accepted', tone: 'info' },
  { status: 'Preparing', delayMs: 12000, chip: 'Chef preparing', tone: 'info' },
  { status: 'Ready', delayMs: 22000, chip: 'Plated & packaged', tone: 'info' },
  { status: 'Out for Delivery', delayMs: 32000, chip: 'Runner dispatched', tone: 'warning' },
  { status: 'Delivered', delayMs: 46000, chip: 'Delivered to room', tone: 'success' },
];

export function DemoProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '';
  const skipTenantBackendSync =
    pathname.startsWith('/admin') ||
    pathname === '/login' ||
    !(pathname.startsWith('/hotel') || pathname.startsWith('/guest') || pathname.startsWith('/staff'));
  const [currentHotelSlug, setCurrentHotelSlugState] = useState<string>('grand-adp');
  const [currentHotelName, setCurrentHotelNameState] = useState<string>('The Grand ADP');
  const [remindersBackendMode, setRemindersBackendMode] = useState<'none' | 'guest' | 'staff'>('none');
  const remindersBackendModeRef = useRef<'none' | 'guest' | 'staff'>('none');
  const [lostFoundBackendMode, setLostFoundBackendMode] = useState<'none' | 'guest' | 'staff'>('none');
  const lostFoundBackendModeRef = useRef<'none' | 'guest' | 'staff'>('none');
  const currentHotelSlugRef = useRef<string>('grand-adp');
  currentHotelSlugRef.current = currentHotelSlug;
  const [state, setStoredState] = useState<DemoState>(() => seedState());
  const setState = useCallback((update: DemoState | ((previous: DemoState) => DemoState)) => {
    setStoredState(previous => (typeof update === 'function' ? update(previous) : update));
  }, []);
  const [hydrated, setHydrated] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [gestureGuideOpen, setGestureGuideOpen] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const pendingReferences = useRef(new Set<string>());
  useEffect(() => { pendingReferences.current.clear(); }, [state]);
  const nextRef = useCallback((initial: string, room = '') => {
    const reference = nextOperationalReference(stateRef.current, initial, room, undefined, pendingReferences.current);
    pendingReferences.current.add(reference);
    return reference;
  }, []);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Load persisted demo state once, after mount (avoids hydration mismatches).
  useEffect(() => {
    try {
      let initialSlug = 'grand-adp';
      if (typeof window !== 'undefined') {
        // Pathname inspection for direct deep link
        const pathMatch = window.location.pathname.match(/\/hotel\/([^/]+)/);
        if (pathMatch && pathMatch[1]) {
          initialSlug = pathMatch[1];
        }
      }
      setCurrentHotelSlugState(initialSlug);
      const initialName = initialSlug === 'grand-adp' ? 'The Grand ADP' : initialSlug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      setCurrentHotelNameState(initialName);

      const tenantKey = getTenantStorageKey(initialSlug);
      const raw = window.localStorage.getItem(tenantKey);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<DemoState>;
        const base = initialSlug !== 'grand-adp' ? seedFreshTenantState(initialSlug, initialName) : seedState(false);
        const mergedState: DemoState = {
          persona: saved.persona ?? null,
          items: {
            ...base.items,
            ...saved.items,
            department_dispatcher_supervisor: [
              ...(saved.items?.department_dispatcher_supervisor ?? []).map((s) => {
                const b = (base.items.department_dispatcher_supervisor ?? []).find((x) => x.id === s.id);
                return b ? { ...b, ...s, feedback: s.feedback ?? b.feedback, department: s.department || b.department } : s;
              }),
              ...(base.items.department_dispatcher_supervisor ?? []).filter(
                (b) => !(saved.items?.department_dispatcher_supervisor ?? []).some((s) => s.id === b.id)
              ),
            ],
            department_dispatcher: [
              ...(saved.items?.department_dispatcher ?? []).map((s) => {
                const b = (base.items.department_dispatcher ?? []).find((x) => x.id === s.id);
                return b ? { ...b, ...s, feedback: s.feedback ?? b.feedback, department: s.department || b.department } : s;
              }),
              ...(base.items.department_dispatcher ?? []).filter(
                (b) => !(saved.items?.department_dispatcher ?? []).some((s) => s.id === b.id)
              ),
            ],
            general_manager: saved.items?.general_manager ?? base.items.general_manager,
            front_desk_coordinator: [
              ...((saved.items?.front_desk_coordinator ?? []).map((si) => {
                const baseItem = (base.items.front_desk_coordinator ?? []).find((b) => b.id === si.id);
                return baseItem ? { ...baseItem, ...si } : si;
              })),
              ...((base.items.front_desk_coordinator ?? []).filter(
                (bi) => !(saved.items?.front_desk_coordinator ?? []).some((si) => si.id === bi.id),
              )),
            ],
          },
          frontDesk: saved.frontDesk
            ? {
                ...base.frontDesk,
                ...saved.frontDesk,
                stays: pruneExpiredCheckedOutStays(saved.frontDesk.stays ?? base.frontDesk.stays),
                complaints: [
                  ...(saved.frontDesk.complaints ?? []),
                  ...(base.frontDesk?.complaints ?? []).filter(
                    (b) => !(saved.frontDesk?.complaints ?? []).some((s) => s.id === b.id || s.ref === b.ref)
                  ),
                ],
              }
            : base.frontDesk,
          feed: pruneFeedEntries(saved.feed ?? base.feed),
          integrations: { ...base.integrations, ...saved.integrations },
          revokedRooms: saved.revokedRooms ?? [],
          folios: { ...base.folios, ...saved.folios },
          lostFound: saved.lostFound ?? base.lostFound,
          bookings: saved.bookings ?? [],
          staffAccounts: saved.staffAccounts ?? base.staffAccounts,
          auditTrail: saved.auditTrail ?? base.auditTrail,
          workflowConfig: saved.workflowConfig ?? base.workflowConfig,
          theme: saved.theme ?? (saved as unknown as { guestTheme?: ThemeMode }).guestTheme ?? base.theme,
          guestThemeOption: (typeof window !== 'undefined' ? (localStorage.getItem('grand_adp_guest_theme_option') as GuestThemeOption | null) : null) ?? saved.guestThemeOption ?? 'classic',
          soundEnabled: saved.soundEnabled ?? base.soundEnabled,
          fulfillerAvailability: saved.fulfillerAvailability ?? base.fulfillerAvailability,
          notifications: (() => {
            const savedNotifs = saved.notifications ?? [];
            const baseNotifs = base.notifications ?? [];
            const map = new Map<string, InAppNotification>();
            baseNotifs.forEach((n) => map.set(n.id, n));
            savedNotifs.forEach((n) => map.set(n.id, n));
            return Array.from(map.values());
          })(),
          shiftChangeRequest: saved.shiftChangeRequest ?? base.shiftChangeRequest,
          routingRules: saved.routingRules ?? base.routingRules,
          resourceRequests: saved.resourceRequests ?? base.resourceRequests,
          shiftHandovers: saved.shiftHandovers ?? base.shiftHandovers,
          incidents: saved.incidents ?? base.incidents,
          invoices: saved.invoices ?? base.invoices,
          transactions: saved.transactions ?? base.transactions,
          refundRequests: [
            ...((saved.refundRequests ?? []).map((sr) => {
              const baseRef = (base.refundRequests ?? []).find((b) => b.id === sr.id);
              return baseRef ? { ...baseRef, ...sr } : sr;
            })),
            ...((base.refundRequests ?? []).filter(
              (br) => !(saved.refundRequests ?? []).some((sr) => sr.id === br.id || (br.sourceCaseRef && sr.sourceCaseRef === br.sourceCaseRef)),
            )),
          ],
          inspections: saved.inspections ?? base.inspections,
          hotelServices: saved.hotelServices ?? base.hotelServices,
          guestPreferences: saved.guestPreferences ?? base.guestPreferences,
          guestMessages: saved.guestMessages ?? [],
          compensationRequests: [
            ...((saved.compensationRequests ?? []).map((sc) => {
              const baseComp = (base.compensationRequests ?? []).find((b) => b.id === sc.id);
              return baseComp ? { ...baseComp, ...sc } : sc;
            })),
            ...((base.compensationRequests ?? []).filter(
              (bc) => !(saved.compensationRequests ?? []).some((sc) => sc.id === bc.id),
            )),
          ],
          shiftSchedules: saved.shiftSchedules ?? base.shiftSchedules,
          departmentPolicies: saved.departmentPolicies ?? base.departmentPolicies,
          guestReminders: [
            ...((saved.guestReminders ?? []).map((sr) => {
              const baseRem = (base.guestReminders ?? []).find((b) => b.id === sr.id);
              return baseRem ? { ...baseRem, ...sr } : sr;
            })),
            ...((base.guestReminders ?? []).filter(
              (br) => !(saved.guestReminders ?? []).some((sr) => sr.id === br.id),
            )),
          ],
          safetyAlerts: saved.safetyAlerts ?? base.safetyAlerts,
          diningMenu: [],
          diningCategories: saved.diningCategories ?? base.diningCategories,
          activeDispatcherDept: saved.activeDispatcherDept ?? base.activeDispatcherDept ?? 'Housekeeping',
          customDiningRequests: saved.customDiningRequests ?? base.customDiningRequests,
          guestCompensationRefundRequests: [
            ...((saved.guestCompensationRefundRequests ?? []).map((sc) => {
              const baseClaim = (base.guestCompensationRefundRequests ?? []).find(
                (b) => b.id === sc.id || (b.ref && b.ref === sc.ref),
              );
              return baseClaim
                ? {
                    ...baseClaim,
                    ...sc,
                    attachments: (sc.attachments && sc.attachments.length > 0) ? sc.attachments : baseClaim.attachments,
                    linkedCompId: sc.linkedCompId ?? baseClaim.linkedCompId,
                    linkedRefundId: sc.linkedRefundId ?? baseClaim.linkedRefundId,
                  }
                : sc;
            })),
            ...((base.guestCompensationRefundRequests ?? []).filter(
              (bc) => !(saved.guestCompensationRefundRequests ?? []).some(
                (sc) => sc.id === bc.id || (sc.ref && sc.ref === bc.ref),
              ),
            )),
          ],
          guestIncidents: saved.guestIncidents ?? base.guestIncidents,
          supervisorEscalations: saved.supervisorEscalations ?? base.supervisorEscalations,
          dutyStatusRequests: saved.dutyStatusRequests ?? base.dutyStatusRequests,
          guestComplaints: saved.guestComplaints ?? base.guestComplaints,
          taskReassignRequests: saved.taskReassignRequests ?? base.taskReassignRequests,
        };
        const migratedState = migrateOperationalReferences(mergedState);
        setStoredState(migratedState);
      } else if (initialSlug !== 'grand-adp') {
        setStoredState(seedFreshTenantState(initialSlug, initialName));
      }
    } catch {
      /* corrupted or unavailable storage: fall back to seed data */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      const key = getTenantStorageKey(currentHotelSlug);
      window.localStorage.setItem(key, JSON.stringify(state));
    } catch {
      /* storage full or blocked: demo still works in memory */
    }
  }, [state, hydrated, currentHotelSlug]);

  // Synchronize rooms and floors from Neon PostgreSQL backend for current hotel tenant
  useEffect(() => {
    if (!hydrated || !currentHotelSlug || skipTenantBackendSync) return;
    let active = true;
    const syncInventory = () => {
      Promise.all([
        fetchHotelInventory(currentHotelSlug),
        fetchHotelReservations(currentHotelSlug).catch((): RoomReservationDto[] => []),
      ]).then(([inv, backendReservations]) => {
        if (!active || !inv) return;
        setState((prev) => {
        const backendRooms: CustomRoomSpec[] = (inv.allRooms || []).map((r) => {
          const rawCategory = (r as { cleaningCategory?: string }).cleaningCategory;
          const normalizedCategory =
            rawCategory === 'post_departure'
              ? 'checkout'
              : (rawCategory as CustomRoomSpec['cleaningCategory']);
          return {
            no: r.no,
            floor: r.floor,
            typeTag: r.typeTag,
            typeFull: r.typeFull,
            readiness: r.readiness as Readiness,
            maintenanceReadiness: (r as { maintenanceReadiness?: CustomRoomSpec['maintenanceReadiness'] }).maintenanceReadiness,
            occupied: r.occupied,
            dnd: r.dnd,
            dndDuration: (r as { dndDuration?: string }).dndDuration,
            dndInstructions: (r as { dndInstructions?: string }).dndInstructions,
            badgeStatus: r.badgeStatus,
            guestName: r.guestName,
            guestPhone: r.guestPhone,
            guestEmail: r.guestEmail,
            bookingRef: r.bookingRef,
            checkInDate: r.checkInDate,
            checkOutDate: r.checkOutDate,
            duration: r.duration,
            guestsCount: r.guestsCount,
            vipTier: r.vipTier,
            folioBalance: r.folioBalance,
            preferences: r.preferences,
            cleanerAssigned: r.cleanerAssigned,
            cleaningCategory: normalizedCategory,
            vip: r.vip,
            pin: r.pin,
            idDocType: r.idDocType,
            idDocNumber: r.idDocNumber,
            idVerified: r.idVerified,
            earlyCheckIn: r.earlyCheckIn,
            earlyCheckInFee: r.earlyCheckInFee,
          };
        });

        const backendFloors: CustomFloorInfo[] = Object.values(inv.floorInfo || {}).map((f) => ({
          floor: f.floor,
          name: f.name,
          wing: f.wing,
        }));

        const reconcileFrontDesk = (
          existingFd: FrontDeskState | undefined,
          isDefaultTenant: boolean,
        ): FrontDeskState => {
          const seedStayIds = new Set(frontDeskSeed.stays.map((s) => s.id));
          const backendRoomNos = new Set(backendRooms.map((br) => br.no));
          const baseRooms: RoomRecord[] = isDefaultTenant
            ? [...(existingFd?.rooms ?? frontDeskSeed.rooms)]
            : [...(existingFd?.rooms ?? [])];

          const roomMap = new Map<string, RoomRecord>();
          for (const r of baseRooms) {
            if (isDefaultTenant || backendRoomNos.has(r.no)) {
              roomMap.set(r.no, r);
            }
          }
          for (const br of backendRooms) {
            const prevRoom = roomMap.get(br.no);
            roomMap.set(br.no, {
              no: br.no,
              floor: br.floor,
              occupied: Boolean(br.occupied),
              readiness: (br.readiness as Readiness) || prevRoom?.readiness || 'ready',
              dnd: Boolean(br.dnd),
              note: prevRoom?.note,
            });
          }

          const baseStays: StayRecord[] = isDefaultTenant
            ? [...(existingFd?.stays ?? frontDeskSeed.stays)]
            : (existingFd?.stays ?? []).filter((s) => !seedStayIds.has(s.id));

          const staysCopy = [...baseStays];
          const reservationRefs = new Set((backendReservations || []).map((r) => r.bookingRef));
          const inlineBookingRefsByRoom = new Map<string, string>();
          for (const br of backendRooms) {
            if (br.bookingRef) inlineBookingRefsByRoom.set(br.no, br.bookingRef);
          }

          for (const br of backendRooms) {
            const badge = String(br.badgeStatus || '');
            const hasActiveBackendStay =
              Boolean(br.occupied) ||
              ((badge === 'EXPECTED' || badge === 'BOOKED') && Boolean(br.guestName));
            const activeIdx = staysCopy.findIndex(
              (s) =>
                s.room === br.no &&
                s.status !== 'checked_out' &&
                (!s.bookingRef || !reservationRefs.has(s.bookingRef)),
            );

            if (hasActiveBackendStay) {
              const parsedNights = inferStayNights(br.duration, br.checkInDate, br.checkOutDate, 1);
              const nextStatus = br.occupied ? ('in_house' as const) : ('expected' as const);
              const departsToday = isScheduledForToday(br.checkOutDate);
              if (activeIdx >= 0) {
                const existing = staysCopy[activeIdx];
                staysCopy[activeIdx] = {
                  ...existing,
                  guest: br.guestName?.trim() || existing.guest,
                  guestPhone: (br.guestPhone && br.guestPhone.trim()) || existing.guestPhone,
                  guestEmail: (br.guestEmail && br.guestEmail.trim()) || existing.guestEmail,
                  bookingRef: br.bookingRef ?? existing.bookingRef,
                  roomType: br.typeFull || br.typeTag || existing.roomType,
                  arrival: br.checkInDate || existing.arrival,
                  departure: br.checkOutDate || existing.departure,
                  departsToday,
                  nights: parsedNights,
                  vip: br.vip ?? existing.vip,
                  vipTier: br.vipTier ?? existing.vipTier,
                  accessPin: br.pin ?? existing.accessPin,
                  idDocType: br.idDocType ?? existing.idDocType,
                  idDocNumber: br.idDocNumber ?? existing.idDocNumber,
                  earlyCheckIn: br.earlyCheckIn
                    ? { fee: br.earlyCheckInFee || 1500, status: 'approved' }
                    : existing.earlyCheckIn,
                  status: nextStatus,
                  preCheckIn: br.idVerified || br.occupied ? 'verified' : existing.preCheckIn,
                  idChecked: Boolean(br.idVerified || br.occupied || existing.idChecked),
                };
              } else {
                staysCopy.unshift({
                  id: `be-stay-${br.no}`,
                  room: br.no,
                  guest: br.guestName?.trim() || `Guest · Room ${br.no}`,
                  guestPhone: br.guestPhone || undefined,
                  guestEmail: br.guestEmail || undefined,
                  bookingRef: br.bookingRef || undefined,
                  roomType: br.typeFull || br.typeTag || 'Deluxe King',
                  arrival: br.checkInDate || 'Today',
                  departure: br.checkOutDate || 'Tomorrow',
                  departsToday,
                  nights: parsedNights,
                  status: nextStatus,
                  vip: Boolean(br.vip),
                  vipTier: br.vipTier,
                  guests: br.guestsCount ?? 1,
                  preCheckIn: br.idVerified || br.occupied ? 'verified' : 'none',
                  idChecked: Boolean(br.idVerified || br.occupied),
                  idDocType: br.idDocType,
                  idDocNumber: br.idDocNumber,
                  earlyCheckIn: br.earlyCheckIn
                    ? { fee: br.earlyCheckInFee || 1500, status: 'approved' }
                    : undefined,
                  paid: 0,
                  cardMask: '****',
                  accessPin: br.pin,
                });
              }
            } else if (!br.guestName && !br.guestPhone && !br.guestEmail && activeIdx >= 0) {
              // Backend room is vacant and contact cleared -> mark stale local active stay checked out
              const prevStay = staysCopy[activeIdx];
              const existingFolio = prev.folios?.[br.no] ?? [];
              staysCopy[activeIdx] = {
                ...prevStay,
                status: 'checked_out',
                checkedOutAtMs: prevStay.checkedOutAtMs ?? Date.now(),
                guestEmail: undefined,
                guestPhone: undefined,
                accessPin: undefined,
                ...(existingFolio.length > 0 && !prevStay.folioHistory
                  ? { folioHistory: existingFolio.map((l) => ({ ...l, paid: true })) }
                  : {}),
              };
            }
          }

          // Merge non-overlapping future EXPECTED reservations from room_reservations
          for (const res of backendReservations || []) {
            if (res.status !== 'EXPECTED') continue;
            if (inlineBookingRefsByRoom.get(res.roomNumber) === res.bookingRef) continue;
            const resIdx = staysCopy.findIndex(
              (s) => s.bookingRef && s.bookingRef === res.bookingRef,
            );
            const mappedStay: StayRecord = {
              id: `be-res-${res.bookingRef}`,
              room: res.roomNumber,
              guest: res.guestName,
              guestPhone: res.guestPhone || undefined,
              guestEmail: res.guestEmail || undefined,
              bookingRef: res.bookingRef,
              roomType: res.typeFull || res.typeTag || 'Deluxe King',
              arrival: res.checkInDate,
              departure: res.checkOutDate,
              arrivalDate: undefined,
              departureDate: undefined,
              departsToday: isScheduledForToday(res.checkOutDate),
              nights: res.nights || inferStayNights(res.duration ?? undefined, res.checkInDate, res.checkOutDate, 1),
              status: 'expected',
              vip: Boolean(res.vip),
              vipTier: res.vipTier || undefined,
              guests: 1,
              preCheckIn: res.idVerified ? 'verified' : 'none',
              idChecked: Boolean(res.idVerified),
              idDocType: res.idDocType || undefined,
              idDocNumber: res.idDocNumber || undefined,
              paid: 0,
              cardMask: '****',
            };
            if (resIdx >= 0) {
              staysCopy[resIdx] = { ...staysCopy[resIdx], ...mappedStay, id: staysCopy[resIdx].id };
            } else {
              staysCopy.unshift(mappedStay);
            }
          }

          return {
            stays: staysCopy,
            rooms: Array.from(roomMap.values()),
            sync: existingFd?.sync ?? (isDefaultTenant ? frontDeskSeed.sync : []),
            complaints: existingFd?.complaints ?? (isDefaultTenant ? frontDeskSeed.complaints : []),
          };
        };

        const occupiedBackendRooms = new Set(
          backendRooms.filter((br) => Boolean(br.occupied)).map((br) => br.no),
        );
        const nextRevoked = (prev.revokedRooms ?? []).filter((rNo) => !occupiedBackendRooms.has(rNo));

        const nextFolios: Record<string, FolioLine[]> = {};
        for (const br of backendRooms) {
          const badge = String(br.badgeStatus || '');
          const hasActiveBackendStay =
            Boolean(br.occupied) ||
            ((badge === 'EXPECTED' || badge === 'BOOKED') && Boolean(br.guestName));
          if (!hasActiveBackendStay) continue;
          const existingLines = prev.folios?.[br.no] ?? [];
          const numericBalance = parseFloat(String(br.folioBalance || '').replace(/[^0-9.]/g, ''));
          const existingUnpaidSum =
            Math.round(
              existingLines
                .filter((l) => !l.paid)
                .reduce((sum, l) => sum + (Number.isFinite(l.amount) ? l.amount : 0), 0) * 100,
            ) / 100;
          const keepPartialPaid =
            existingLines.some((l) => l.paid) &&
            Number.isFinite(numericBalance) &&
            (Math.abs(existingUnpaidSum - numericBalance) <= 0.01 || numericBalance === 0);

          if (keepPartialPaid) {
            nextFolios[br.no] = existingLines;
            continue;
          }

          if (Number.isFinite(numericBalance) && numericBalance > 0) {
            const stayNights = inferStayNights(br.duration, br.checkInDate, br.checkOutDate, 1);
            const earlyFee = br.earlyCheckIn ? Number(br.earlyCheckInFee || 1500) : 0;
            const roomCharge = Math.max(0, Math.round((numericBalance - earlyFee) * 100) / 100);
            const items: FolioLine[] = [];
            if (roomCharge > 0) {
              items.push({
                id: `be-folio-${br.no}`,
                label: `${br.typeFull || br.typeTag || 'Room'} (${stayNights} night${stayNights === 1 ? '' : 's'}) · Room Tariff`,
                amount: roomCharge,
                date: br.checkInDate || 'Check-In',
              });
            }
            if (earlyFee > 0) {
              items.push({
                id: `be-early-${br.no}`,
                label: 'Early Check-In Fee',
                amount: earlyFee,
                date: br.checkInDate || 'Check-In',
              });
            }
            nextFolios[br.no] = items;
          }
        }

        const nextGuestPreferences = { ...(prev.guestPreferences ?? {}) };
        for (const br of backendRooms) {
          const prevPref = nextGuestPreferences[br.no] ?? {
            allergies: [],
            dietaryRestrictions: [],
            personalInstructions: '',
            specialRequests: [],
            dnd: false,
          };
          nextGuestPreferences[br.no] = {
            ...prevPref,
            dnd: Boolean(br.dnd),
            personalInstructions:
              br.dndInstructions !== undefined ? br.dndInstructions : prevPref.personalInstructions,
          };
        }

        if (currentHotelSlug !== 'grand-adp') {
          return {
            ...prev,
            revokedRooms: nextRevoked,
            folios: nextFolios,
            guestPreferences: nextGuestPreferences,
            customRooms: backendRooms,
            customFloors: backendFloors,
            frontDesk: reconcileFrontDesk(prev.frontDesk, false),
          };
        }

        return {
          ...prev,
          revokedRooms: nextRevoked,
          folios: nextFolios,
          guestPreferences: nextGuestPreferences,
          customRooms: backendRooms.length > 0 ? backendRooms : prev.customRooms,
          customFloors: backendFloors.length > 0 ? backendFloors : prev.customFloors,
          frontDesk: backendRooms.length > 0 ? reconcileFrontDesk(prev.frontDesk, true) : prev.frontDesk,
        };
        });
      });
    };
    syncInventory();
    const onRoomsSync = () => syncInventory();
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncInventory();
    };
    window.addEventListener('fd-rooms-sync', onRoomsSync);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    const unsubStream = subscribeHotelFrontDeskStream(currentHotelSlug, (ev) => {
      if (
        matchesRealtimeEvent(ev, [
          'ROOM_UPDATED',
          'STAY_',
          'DND_',
        ])
      ) {
        syncInventory();
      }
    });
    return () => {
      active = false;
      window.removeEventListener('fd-rooms-sync', onRoomsSync);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
      unsubStream();
    };
  }, [hydrated, currentHotelSlug, skipTenantBackendSync, setState]);

  // Synchronize dining dishes from PostgreSQL backend for current hotel tenant
  useEffect(() => {
    if (!hydrated || !currentHotelSlug || skipTenantBackendSync) return;
    let isMounted = true;
    const syncDishes = () => fetchHotelDishes(currentHotelSlug).then((dishes) => {
      if (!isMounted || !dishes) return;
      setState((prev) => ({
        ...prev,
        diningMenu: dishes,
      }));
    });
    void syncDishes();
    const unsubscribe = subscribeHotelFrontDeskStream(currentHotelSlug, (event) => {
      if (matchesRealtimeEvent(event, ['DISH_'])) void syncDishes();
    });
    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [hydrated, currentHotelSlug, skipTenantBackendSync, setState]);

  // Synchronize VIP guest registry & preferences from PostgreSQL backend
  useEffect(() => {
    if (!hydrated || !currentHotelSlug || skipTenantBackendSync) return;
    let isMounted = true;
    fetchHotelVipGuests(currentHotelSlug)
      .then((vips) => {
        if (!isMounted || !Array.isArray(vips)) return;
        setState((prev) => {
          const stays = [...(prev.frontDesk?.stays ?? [])];
          for (const v of vips) {
            const matchIdx = stays.findIndex(
              (st) =>
                (v.stayRef && st.bookingRef === v.stayRef) ||
                (v.roomNumber && st.room === v.roomNumber && st.status !== 'checked_out'),
            );
            if (matchIdx >= 0) {
              const cur = stays[matchIdx];
              stays[matchIdx] = {
                ...cur,
                vip: true,
                vipTier: v.vipTag || 'VIP',
                memberCode: v.memberCode || cur.memberCode,
                preferencesSummary: v.roomPreferences || cur.preferencesSummary,
                dietarySummary: v.foodPreferences || cur.dietarySummary,
                milestone: v.notes || cur.milestone,
                gmStatus: v.gmProtocol || cur.gmStatus,
                verifiedBy: v.verifiedBy || cur.verifiedBy,
              };
            } else if (v.status === 'CHECKED_OUT' && v.roomNumber) {
              const rawCheckoutStamp =
                parseActivityTimestamp(v.updatedAt) ||
                parseActivityTimestamp(v.createdAt) ||
                parseActivityTimestamp(v.checkOutDate);
              if (rawCheckoutStamp > 0 && Date.now() - rawCheckoutStamp > CHECKED_OUT_STAY_TTL_MS) {
                continue;
              }
              const alreadyHistory = stays.some(
                (st) =>
                  st.status === 'checked_out' &&
                  ((v.stayRef && st.bookingRef === v.stayRef) ||
                    (st.room === v.roomNumber && st.guest.toLowerCase() === v.guestName.toLowerCase())),
              );
              if (!alreadyHistory) {
                const parsedNights = inferStayNights(v.duration, v.checkInDate, v.checkOutDate, 1);
                const amt = parseFloat(String(v.folioBalance || '').replace(/[^0-9.]/g, ''));
                stays.push({
                  id: `be-vip-out-${v.id ?? v.memberCode}`,
                  room: v.roomNumber,
                  guest: v.guestName,
                  guestPhone: v.guestPhone,
                  guestEmail: v.guestEmail,
                  bookingRef: v.stayRef || v.memberCode,
                  roomType: v.typeFull || v.typeTag || 'Room',
                  arrival: v.checkInDate || 'Check-In',
                  departure: v.checkOutDate || 'Checked Out',
                  nights: parsedNights,
                  status: 'checked_out',
                  ...(rawCheckoutStamp > 0 ? { checkedOutAtMs: rawCheckoutStamp } : {}),
                  vip: true,
                  vipTier: v.vipTag || 'VIP',
                  memberCode: v.memberCode,
                  preferencesSummary: v.roomPreferences,
                  dietarySummary: v.foodPreferences,
                  milestone: v.notes,
                  verifiedBy: v.verifiedBy,
                  preCheckIn: 'verified',
                  idChecked: true,
                  paid: Number.isFinite(amt) ? amt : 0,
                  cardMask: '••••',
                  ...(Number.isFinite(amt) && amt > 0
                    ? {
                        folioHistory: [
                          {
                            id: `be-vip-fo-${v.id ?? v.memberCode}`,
                            label: `${v.typeFull || 'VIP Stay'} (${parsedNights} night${parsedNights === 1 ? '' : 's'}) · Settled`,
                            amount: amt,
                            date: v.checkOutDate || 'Checked Out',
                            paid: true,
                            paidAt: v.checkOutDate || 'Checked Out',
                          },
                        ],
                      }
                    : {}),
                });
              }
            }
          }
          return {
            ...prev,
            vipGuests: vips,
            frontDesk: {
              ...prev.frontDesk,
              stays: pruneExpiredCheckedOutStays(stays),
            },
          };
        });
      })
      .catch(() => {
        // Offline / unauthenticated state skips VIP sync cleanly
      });
    return () => {
      isMounted = false;
    };
  }, [hydrated, currentHotelSlug, skipTenantBackendSync, setState]);

  // Keep the whole site on one theme: mirror it onto <html data-theme> and class.
  useEffect(() => {
    if (hydrated) {
      document.documentElement.dataset.theme = state.theme;
      if (state.theme === 'light') {
        document.documentElement.classList.remove('dark');
        document.documentElement.classList.add('light');
      } else {
        document.documentElement.classList.remove('light');
        document.documentElement.classList.add('dark');
      }
    }
  }, [state.theme, hydrated]);

  // Mirror guest experience theme onto documentElement dataset for instant styling
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const opt = state.guestThemeOption || 'classic';
      document.documentElement.dataset.guestTheme = opt;
      try {
        localStorage.setItem('grand_adp_guest_theme_option', opt);
      } catch {}
    }
  }, [state.guestThemeOption]);

  // Clear any pending simulated-lifecycle timers on unmount.
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const notify = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600);
  }, []);

  const recordAuditEvent = useCallback<DemoApi['recordAuditEvent']>((event) => {
    const newEntry: AuditEvent = {
      ...event,
      id: `aud-${Date.now()}-${uidCounter++}`,
      timestamp: nowLabel(),
    };
    setState((prev) => ({
      ...prev,
      auditTrail: [newEntry, ...(prev.auditTrail ?? [])].slice(0, 80),
    }));
  }, []);

  const setPersona = useCallback((id: RoleId) => {
    setState((prev) => (prev.persona === id ? prev : { ...prev, persona: id }));
  }, []);

  const setTheme = useCallback((theme: ThemeMode) => {
    setState((prev) => (prev.theme === theme ? prev : { ...prev, theme }));
  }, []);

  const setGuestThemeOption = useCallback((option: GuestThemeOption) => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('grand_adp_guest_theme_option', option);
        document.documentElement.dataset.guestTheme = option;
      } catch {}
    }
    setState((prev) => (prev.guestThemeOption === option ? prev : { ...prev, guestThemeOption: option }));
  }, []);

  const setActiveDispatcherDept = useCallback((dept: DispatcherDepartment) => {
    setState((prev) => (prev.activeDispatcherDept === dept ? prev : { ...prev, activeDispatcherDept: dept }));
  }, []);

  const advance = useCallback<DemoApi['advance']>(
    (roleId, itemId, t, reason) => {
      let item = stateRef.current.items[roleId]?.find((i) => i.id === itemId);
      let actualRoleId = roleId;
      if (!item) {
        for (const [r, list] of Object.entries(stateRef.current.items)) {
          const found = list.find((i) => i.id === itemId);
          if (found) {
            item = found;
            actualRoleId = r as RoleId;
            break;
          }
        }
      }
      if (!item) return;
      const text = `${t.message}: ${item.title}${reason ? ` · ${reason}` : ''}`;
      const revokes = Boolean(t.revokesQr && item.room);
      const historyEntry: GuestHistoryEntry = { at: nowLabel(), status: t.next, note: reason };

      setState((prev) => {
        const nextItems = { ...prev.items };
        let nextFolios = prev.folios;
        const shouldPostDeferred =
          (t.next === 'Completed' || t.next === 'Closed') &&
          Boolean(item!.pendingFolioCharge) &&
          !item!.pendingFolioChargeApplied &&
          Boolean(item!.room);

        if (shouldPostDeferred && item!.room && item!.pendingFolioCharge) {
          const roomNo = item!.room;
          nextFolios = {
            ...prev.folios,
            [roomNo]: [
              ...(prev.folios[roomNo] ?? []),
              {
                id: `fo-done-${item!.id}`,
                label: item!.pendingFolioCharge.label,
                amount: item!.pendingFolioCharge.amount,
                date: new Date().toISOString(),
              },
            ],
          };
        }

        // Update matching items across all role queues
        (Object.keys(nextItems) as RoleId[]).forEach((otherRoleId) => {
          nextItems[otherRoleId] = nextItems[otherRoleId].map((other) => {
            if (other.id === itemId || (item!.ref && other.ref === item!.ref)) {
              const targetStatus =
                (otherRoleId === 'task_fulfiller' && (t.next === 'Closed' || t.next === 'Completed'))
                  ? 'Completed'
                  : t.next;
              return {
                ...other,
                status: targetStatus,
                selfRequested: t.marksSelf ? true : other.selfRequested,
                pendingFolioChargeApplied: shouldPostDeferred ? true : other.pendingFolioChargeApplied,
                blockerReason:
                  targetStatus === 'Blocked'
                    ? (reason ?? other.blockerReason)
                    : targetStatus === 'In progress' || targetStatus === 'Accepted' || targetStatus === 'Completed'
                      ? undefined
                      : other.blockerReason,
                history: [...(other.history ?? []), historyEntry],
              };
            }
            return other;
          });
        });

        // Ensure item exists in task_fulfiller queue when action is performed by fulfiller
        if (roleId === 'task_fulfiller') {
          const currentFulfiller = nextItems.task_fulfiller ?? [];
          const exists = currentFulfiller.some((i) => i.id === itemId || (item!.ref && i.ref === item!.ref));
          if (!exists) {
            nextItems.task_fulfiller = [
              {
                ...item!,
                status: t.next,
                pendingFolioChargeApplied: shouldPostDeferred ? true : item!.pendingFolioChargeApplied,
                blockerReason: t.next === 'Blocked' ? (reason ?? item!.blockerReason) : undefined,
                history: [...(item!.history ?? []), historyEntry],
              },
              ...currentFulfiller,
            ];
          }
        }

        const fulfillerNotifs =
          roleId === 'task_fulfiller' && item
            ? [
                {
                  id: uid(),
                  roleId: 'task_fulfiller' as RoleId,
                  department: item.department,
                  title: t.label || `Task Status: ${t.next}`,
                  message: `${item.title} → ${t.next} (${nowLabel()})`,
                  timestamp: nowLabel(),
                  read: false,
                  type: (t.next === 'Awaiting inspection' ? 'alert' : 'task') as 'task' | 'alert',
                  itemId: item.id,
                },
                ...(prev.notifications ?? []),
              ]
            : (roleId === 'department_supervisor' || roleId === 'department_dispatcher_supervisor') &&
                (t.next === 'Closed' || t.next === 'Completed') &&
                item
              ? [
                  {
                    id: uid(),
                    roleId: 'task_fulfiller' as RoleId,
                    department: item.department,
                    title: 'Task Approved by Supervisor',
                    message: `${item.title} verified & approved. Task Completed.`,
                    timestamp: nowLabel(),
                    read: false,
                    type: 'task' as const,
                    itemId: item.id,
                  },
                  ...(prev.notifications ?? []),
                ]
              : (prev.notifications ?? []);

        return {
          ...prev,
          items: nextItems,
          folios: nextFolios,
          notifications: fulfillerNotifs,
          feed: [{ id: uid(), at: nowLabel(), role: roleById[roleId]?.short ?? 'Staff', text }, ...prev.feed].slice(0, 30),
          revokedRooms:
            revokes && item!.room && !prev.revokedRooms.includes(item!.room)
              ? [...prev.revokedRooms, item!.room]
              : prev.revokedRooms,
        };
      });
      setState((prev) => afterAdvance(prev, actualRoleId, t.next, item!.room));
      notify(revokes ? `${text} · Room ${item!.room} guest session revoked` : text);
    },
    [notify],
  );

  const cycleIntegration = useCallback(
    (id: string) => {
      const current = stateRef.current.integrations[id] ?? 'healthy';
      const next = NEXT_INTEGRATION[current];
      const name = integrationList.find((i) => i.id === id)?.name ?? id;
      const text = `${name} set to ${next} (simulated)`;
      setState((prev) => ({
        ...prev,
        integrations: { ...prev.integrations, [id]: next },
        feed: [{ id: uid(), at: nowLabel(), role: 'Admin', text }, ...prev.feed].slice(0, 30),
      }));
      notify(text);
    },
    [notify],
  );

  /** Patches one work item in place and records a status-history entry + feed line. */
  const patchGuestItem = useCallback(
    (roleId: RoleId, itemId: string, patch: Partial<WorkItem>, feedText?: string, feedRole?: string) => {
      setState((prev) => {
        const current = prev.items[roleId]?.find((i) => i.id === itemId);
        if (!current) return prev;
        const historyEntry: GuestHistoryEntry | null = patch.status ? { at: nowLabel(), status: patch.status } : null;
        return {
          ...prev,
          items: patchDiningMirrors(prev.items, roleId, itemId, patch, historyEntry || undefined),
          feed: feedText
            ? [{ id: uid(), at: nowLabel(), role: feedRole ?? roleById[roleId].short, text: feedText }, ...prev.feed].slice(0, 30)
            : prev.feed,
        };
      });
    },
    [],
  );

  /** Schedules a chain of simulated status updates + notifications for a guest-originated item. */
  const scheduleLifecycle = useCallback(
    (roleId: RoleId, itemId: string, ref: string, title: string, steps: LifecycleStep[]) => {
      steps.forEach((step) => {
        const timer = setTimeout(() => {
          const current = stateRef.current.items[roleId]?.find((i) => i.id === itemId);
          if (!current || current.status === 'Cancelled') return;
          patchGuestItem(roleId, itemId, { status: step.status, chip: step.chip, tone: step.tone }, `${ref} → ${step.status}`, 'Guest Portal');
          notify(`${title}: ${step.status}`);
        }, step.delayMs);
        timers.current.push(timer);
      });
    },
    [notify, patchGuestItem],
  );

  const submitGuestRequest = useCallback<DemoApi['submitGuestRequest']>(
    (input) => {
      const ref = nextRef(taskReferenceInitial(input.category), input.room);
      // Untagged or concierge requests enter the Front Desk queue; documented department requests reach Department Dispatcher / Supervisor
      const isConcierge = input.category === 'concierge' || !input.category;
      const targetRole: RoleId = isConcierge ? 'front_desk_coordinator' : 'department_dispatcher_supervisor';
      const id = uid();
      const createdAt = new Date().toISOString();
      const taskFloor = input.room ? parseInt(input.room[0], 10) || 1 : undefined;

      const newItem: WorkItem = {
        id,
        title: input.title,
        meta: input.meta,
        status: isConcierge ? 'Received' : 'Unassigned',
        chip: input.chip ?? (isConcierge ? 'Awaiting Front Desk routing' : 'Open pool · Unassigned'),
        tone: input.tone ?? 'warning',
        room: input.room,
        floor: taskFloor,
        location: input.room ? `Room ${input.room}, Level ${taskFloor}` : undefined,
        guest: true,
        category: input.category,
        description: input.description,
        priority: input.priority ?? 'normal',
        amount: input.amount,
        pendingFolioCharge: input.pendingFolioCharge,
        ref,
        createdAt,
        dnd: input.dnd,
        photoAttached: input.photoAttached,
        photoUrl: input.photoUrl,
        owner: isConcierge ? 'Front Desk' : undefined,
        history: [{ at: createdAt, status: isConcierge ? 'Received' : 'Unassigned', note: isConcierge ? 'Awaiting Front Desk routing' : 'Placed in department queue (open pool)' }],
      };

      setState((prev) => {
        let next: DemoState = {
          ...prev,
          items: {
            ...prev.items,
            [targetRole]: [newItem, ...(prev.items[targetRole] ?? [])],
            // Also maintain legacy department_dispatcher array for compatibility
            ...(targetRole === 'department_dispatcher_supervisor'
              ? { department_dispatcher: [newItem, ...(prev.items.department_dispatcher ?? [])] }
              : {}),
          },
          feed: [
            { id: uid(), at: createdAt, role: 'Guest Portal', text: `${ref} submitted · ${input.title} · Room ${input.room}` },
            ...prev.feed,
          ].slice(0, 30),
        };

        if (input.folioCharge) {
          next = {
            ...next,
            folios: {
              ...next.folios,
              [input.room]: [
                ...(next.folios[input.room] ?? []),
                { id: `fo-${id}`, label: input.folioCharge.label, amount: input.folioCharge.amount, date: createdAt },
              ],
            },
          };
        }

        if (input.category === 'maintenance' && input.priority === 'safety') {
          const alertItem: WorkItem = {
            id: uid(),
            title: `Safety alert · ${input.title}`,
            meta: `Escalated from Guest Portal · Room ${input.room}`,
            status: 'Escalated',
            chip: 'Safety / security',
            tone: 'danger',
            room: input.room,
            guest: true,
            priority: 'safety',
          };
          next = { ...next, items: { ...next.items, general_manager: [alertItem, ...(next.items.general_manager ?? [])] } };
        }

        // Shared Workflow 3.A: Every eligible Task Fulfiller is notified that an unassigned task is in open pool
        if (!isConcierge) {
          const openPoolNotif: InAppNotification = {
            id: `notif-${id}`,
            roleId: 'task_fulfiller',
            title: `New Task in Open Pool: ${input.title}`,
            message: `Room ${input.room} · ${ref} available for self-claiming`,
            timestamp: createdAt,
            read: false,
            type: 'task',
            itemId: id,
          };
          next = {
            ...next,
            notifications: [openPoolNotif, ...(next.notifications ?? [])],
          };
        }

        return next;
      });

      if (input.folioCharge && input.folioCharge.amount > 0 && typeof window !== 'undefined') {
        void recordGuestServiceFolioCharge({
          reference: ref,
          label: input.folioCharge.label,
          amount: input.folioCharge.amount,
        }).then((saved) => {
          if (saved?.updatedRoomFolioBalance) {
            setState((prev) => ({
              ...prev,
              customRooms: (prev.customRooms ?? []).map((cr) =>
                cr.no === input.room
                  ? { ...cr, folioBalance: saved.updatedRoomFolioBalance ?? cr.folioBalance }
                  : cr,
              ),
            }));
          }
          window.dispatchEvent(new CustomEvent('guest-folio-updated'));
        });
      } else if (typeof window !== 'undefined' && input.folioCharge) {
        window.dispatchEvent(new CustomEvent('guest-folio-updated'));
      }

      notify(`Request sent · Reference ${ref}`);
      return ref;
    },
    [notify],
  );

  /* ---- Fulfiller & Mobile App Specific Store Actions ---- */

  const setSoundEnabled = useCallback((enabled: boolean) => {
    setState((prev) => ({ ...prev, soundEnabled: enabled }));
  }, []);

  const setFulfillerAvailability = useCallback((avail: 'on_duty' | 'break' | 'off_duty') => {
    setState((prev) => {
      const label = avail === 'on_duty' ? 'On Duty' : avail === 'break' ? 'On Break' : 'Off Duty';
      const text = `Vikram Singh status set to ${label}`;
      return {
        ...prev,
        fulfillerAvailability: avail,
        feed: [{ id: uid(), at: nowLabel(), role: 'Housekeeping', text }, ...prev.feed].slice(0, 30),
      };
    });
    notify(`Availability changed: ${avail === 'on_duty' ? 'On Duty' : avail === 'break' ? 'On Break' : 'Off Duty'}`);
  }, [notify]);

  const attachTaskPhoto = useCallback((roleId: RoleId, itemId: string, dataUrl: string) => {
    setState((prev) => {
      let item = prev.items[roleId]?.find((i) => i.id === itemId);
      if (!item) {
        for (const list of Object.values(prev.items)) {
          const found = list.find((i) => i.id === itemId);
          if (found) {
            item = found;
            break;
          }
        }
      }
      if (!item) return prev;
      const historyEntry: GuestHistoryEntry = { at: nowLabel(), status: item.status, note: 'Photo evidence attached' };
      const nextItems = { ...prev.items };
      (Object.keys(nextItems) as RoleId[]).forEach((r) => {
        nextItems[r] = nextItems[r].map((i) =>
          i.id === itemId || (item!.ref && i.ref === item!.ref)
            ? { ...i, photoUrl: dataUrl, photoAttached: true, history: [...(i.history ?? []), historyEntry] }
            : i,
        );
      });
      return {
        ...prev,
        items: nextItems,
        feed: [{ id: uid(), at: nowLabel(), role: roleById[roleId]?.short ?? 'Staff', text: `Photo attached for ${item.title}` }, ...prev.feed].slice(0, 30),
      };
    });
    notify('Photo attached successfully');
  }, [notify]);

  const requestTaskReassignment = useCallback((itemId: string, reason: string) => {
    setState((prev) => {
      const item =
        prev.items.task_fulfiller?.find((i) => i.id === itemId) ||
        prev.items.department_dispatcher_supervisor?.find((i) => i.id === itemId);
      if (!item) return prev;
      const historyEntry: GuestHistoryEntry = {
        at: nowLabel(),
        status: 'Reassignment requested',
        note: `Reason: ${reason}`,
        actor: 'Vikram Singh',
        role: 'Task Fulfiller',
      };
      const supervisorItem: WorkItem = {
        id: uid(),
        title: `Reassign request · ${item.title}`,
        meta: `Requested by Vikram Singh · Housekeeping · Floor ${item.room?.[0] ?? '4'}`,
        status: 'Awaiting inspection',
        chip: 'Reassignment request',
        tone: 'warning',
        priority: 'urgent',
        room: item.room,
        linkedRef: item.ref,
        description: `Fulfiller requested reassignment. Reason: ${reason}`,
        createdAt: nowLabel(),
        history: [historyEntry],
      };
      const supervisorNotif: InAppNotification = {
        id: uid(),
        roleId: 'department_dispatcher_supervisor',
        title: 'Task Reassignment Request',
        message: `Vikram Singh requested reassignment for ${item.title} (${reason})`,
        timestamp: nowLabel(),
        read: false,
        type: 'reassign',
        itemId: item.id,
      };

      const updateTask = (t: WorkItem) =>
        t.id === itemId || (item.ref && t.ref === item.ref)
          ? {
            ...t,
            status: 'Reassignment requested',
            chip: 'Pending supervisor review',
            tone: 'warning' as const,
            reassignPending: true,
            reassignReason: reason,
            history: [...(t.history ?? []), historyEntry],
          }
          : t;

      return {
        ...prev,
        items: {
          ...prev.items,
          task_fulfiller: (prev.items.task_fulfiller ?? []).map(updateTask),
          department_dispatcher_supervisor: (prev.items.department_dispatcher_supervisor ?? []).map(updateTask),
          department_dispatcher: (prev.items.department_dispatcher ?? []).map(updateTask),
          department_supervisor: [supervisorItem, ...(prev.items.department_supervisor ?? [])],
        },
        notifications: [supervisorNotif, ...(prev.notifications ?? [])],
        feed: [
          { id: uid(), at: nowLabel(), role: 'Housekeeping', text: `Reassignment requested for ${item.title}: ${reason}` },
          ...prev.feed,
        ].slice(0, 30),
      };
    });
    notify(`Reassignment request submitted to supervisor: ${reason}`);
  }, [notify]);

  const resolveReassignment = useCallback((supervisorItemId: string, fulfillerItemId: string, approved: boolean) => {
    setState((prev) => {
      const fulfillerItem = prev.items.task_fulfiller?.find((i) => i.id === fulfillerItemId);
      const note = approved ? 'Reassigned to alternate attendant' : 'Reassignment declined by Supervisor';
      const historyEntry: GuestHistoryEntry = { at: nowLabel(), status: approved ? 'Reassigned' : 'Assigned', note };
      const notif: InAppNotification = {
        id: uid(),
        roleId: 'task_fulfiller',
        title: approved ? 'Reassignment Approved' : 'Reassignment Declined',
        message: approved
          ? `Your reassignment request for ${fulfillerItem?.title ?? 'task'} was approved.`
          : `Reassignment declined by Meera Nambiar. Please proceed with task.`,
        timestamp: nowLabel(),
        read: false,
        type: 'reassign',
        itemId: fulfillerItemId,
      };

      return {
        ...prev,
        items: {
          ...prev.items,
          task_fulfiller: prev.items.task_fulfiller.map((i) =>
            i.id === fulfillerItemId
              ? {
                ...i,
                status: approved ? 'Completed' : 'Assigned',
                chip: approved ? 'Reassigned' : 'Reassignment declined',
                reassignPending: false,
                history: [...(i.history ?? []), historyEntry],
              }
              : i,
          ),
          department_supervisor: prev.items.department_supervisor.map((i) =>
            i.id === supervisorItemId ? { ...i, status: 'Closed' } : i,
          ),
        },
        notifications: [notif, ...(prev.notifications ?? [])],
        feed: [
          { id: uid(), at: nowLabel(), role: 'Supervisor', text: `Reassignment ${approved ? 'approved' : 'declined'} for ${fulfillerItem?.title ?? 'task'}` },
          ...prev.feed,
        ].slice(0, 30),
      };
    });
    notify(approved ? 'Reassignment approved' : 'Reassignment declined');
  }, [notify]);

  const requestEmergencyShiftChange = useCallback((reason: string, details?: string) => {
    const timestamp = nowLabel();
    setState((prev) => {
      const alert: WorkItem = {
        id: uid(),
        title: `Emergency shift relief · Vikram Singh`,
        meta: `Housekeeping · Floor Zone 1–5 · Reason: ${reason}`,
        status: 'Escalated',
        chip: 'Shift Relief Needed',
        tone: 'danger',
        priority: 'urgent',
        description: details ?? reason,
        createdAt: timestamp,
      };
      const dutyNotif: InAppNotification = {
        id: uid(),
        roleId: 'general_manager',
        title: 'Emergency Shift Relief Request',
        message: `Vikram Singh (Housekeeping): ${reason}`,
        timestamp,
        read: false,
        type: 'alert',
      };
      return {
        ...prev,
        shiftChangeRequest: { requestedAt: timestamp, reason, status: 'pending', details },
        items: { ...prev.items, general_manager: [alert, ...(prev.items.general_manager ?? [])] },
        notifications: [dutyNotif, ...(prev.notifications ?? [])],
        feed: [
          { id: uid(), at: timestamp, role: 'Housekeeping', text: `Emergency shift relief requested by Vikram Singh: ${reason}` },
          ...prev.feed,
        ].slice(0, 30),
      };
    });
    notify('Emergency shift handover request logged with General Manager');
  }, [notify]);

  const notifyDepartmentSupervisor = useCallback<DemoApi['notifyDepartmentSupervisor']>(
    ({ department, title, message, tone }) => {
      const timestamp = nowLabel();
      setState((prev) => {
        const supervisorNotif: InAppNotification = {
          id: uid(),
          roleId: 'department_dispatcher_supervisor',
          targetRole: 'department_dispatcher_supervisor',
          category: 'Operations',
          department,
          title,
          message,
          summary: message,
          timestamp,
          read: false,
          type: 'alert',
          tone: tone ?? 'info',
        };
        return {
          ...prev,
          notifications: [supervisorNotif, ...(prev.notifications ?? [])],
          feed: [{ id: uid(), at: timestamp, role: department, text: title }, ...prev.feed].slice(0, 30),
        };
      });
    },
    [],
  );

  const markNotificationRead = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      notifications: (prev.notifications ?? []).map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  }, []);

  const clearAllNotifications = useCallback((roleId?: RoleId) => {
    setState((prev) => ({
      ...prev,
      notifications: roleId
        ? (prev.notifications ?? []).filter((n) => n.roleId !== roleId)
        : [],
    }));
  }, []);

  const assignDispatcherTask = useCallback<DemoApi['assignDispatcherTask']>(
    (taskId, staffId) => {
      const timestamp = nowLabel();
      setState((prev) => {
        const ddsItems = prev.items.department_dispatcher_supervisor ?? [];
        const ddItems = prev.items.department_dispatcher ?? [];
        const fulItems = prev.items.task_fulfiller ?? [];
        const task = ddsItems.find((i) => i.id === taskId) || ddItems.find((i) => i.id === taskId) || fulItems.find((i) => i.id === taskId);
        const staff = (prev.staffAccounts ?? []).find((s) => s.id === staffId || s.employeeId === staffId);
        if (!task || !staff) return prev;

        const historyEntry: GuestHistoryEntry = {
          at: timestamp,
          status: 'Assigned',
          note: `Assigned to ${staff.name} (${staff.employeeId}) by Dispatcher Arjun Mehta`,
        };

        const updatedTask: WorkItem = {
          ...task,
          status: 'Assigned',
          assignee: staff.name,
          assigneeId: staff.employeeId,
          assignedAt: timestamp,
          chip: `Assigned: ${staff.name.split(' ')[0]}`,
          tone: 'info',
          autoAssigned: false,
          assignmentFailureReason: undefined,
          history: [...(task.history ?? []), historyEntry],
        };

        let nextFulfillerItems = prev.items.task_fulfiller ?? [];
        if (staff.roleId === 'task_fulfiller') {
          const existingIdx = nextFulfillerItems.findIndex(
            (f) => f.id === task.id || (task.ref && f.ref === task.ref)
          );
          const fulfillerTask: WorkItem = {
            ...updatedTask,
            location: updatedTask.location || (task.room ? `Room ${task.room}, Level ${task.floor || task.room[0]}` : undefined),
            evidenceRequired: task.category === 'maintenance' || task.category === 'housekeeping',
          };
          if (existingIdx >= 0) {
            nextFulfillerItems = nextFulfillerItems.map((f, i) => (i === existingIdx ? fulfillerTask : f));
          } else {
            nextFulfillerItems = [fulfillerTask, ...nextFulfillerItems];
          }
        }

        const notif: InAppNotification = {
          id: uid(),
          roleId: staff.roleId,
          title: 'New Dispatch Assignment',
          message: `${task.title} assigned to you · Location: Room ${task.room || 'General'}`,
          timestamp,
          read: false,
          type: 'task',
          itemId: task.id,
        };

        return {
          ...prev,
          items: {
            ...prev.items,
            department_dispatcher_supervisor: (prev.items.department_dispatcher_supervisor ?? []).map((i) =>
              i.id === taskId ? updatedTask : i
            ),
            department_dispatcher: (prev.items.department_dispatcher ?? []).map((i) =>
              i.id === taskId ? updatedTask : i
            ),
            task_fulfiller: nextFulfillerItems,
          },
          notifications: [notif, ...(prev.notifications ?? [])],
          feed: [
            { id: uid(), at: timestamp, role: 'Dispatcher', text: `Assigned ${task.ref || task.title} to ${staff.name}` },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      recordAuditEvent({
        actor: 'Arjun Mehta',
        actorRole: 'Department Dispatcher',
        action: 'Task manually dispatched to staff',
        category: 'Workflow',
        resource: `Task ${taskId}`,
        outcome: 'success',
        details: `Assignee: ${staffId}`,
      });
      notify(`Assigned task to ${staffId}`);
    },
    [notify, recordAuditEvent],
  );

  const autoAssignTask = useCallback<DemoApi['autoAssignTask']>(
    (taskId) => {
      const timestamp = nowLabel();
      const currentState = stateRef.current;
      const task = currentState.items.department_dispatcher?.find((i) => i.id === taskId);
      if (!task) return { success: false, reason: 'Task not found' };

      const taskDept = task.department?.toLowerCase() ||
        (task.category === 'housekeeping' ? 'housekeeping' :
          task.category === 'maintenance' ? 'maintenance' :
            task.category === 'room_service' ? 'food & beverage' : 'operations');

      const taskFloor = task.floor || (task.room ? parseInt(task.room[0], 10) : undefined);

      const eligibleStaff = (currentState.staffAccounts ?? []).filter((s) => {
        if (s.roleId !== 'task_fulfiller' || s.status !== 'active') return false;
        if (s.availability && s.availability !== 'on_duty') return false;
        const staffDept = s.department.toLowerCase();
        return staffDept.includes(taskDept) || taskDept.includes(staffDept);
      });

      if (eligibleStaff.length === 0) {
        setState((prev) => ({
          ...prev,
          items: {
            ...prev.items,
            department_dispatcher: prev.items.department_dispatcher.map((i) =>
              i.id === taskId
                ? { ...i, assignmentFailureReason: `No on-duty ${taskDept} staff available` }
                : i
            ),
          },
        }));
        notify(`Auto-assign failed: No on-duty ${task.department || 'field'} staff available`);
        return { success: false, reason: 'No on-duty staff available in department' };
      }

      // 1. Calculate active tasks and capacity for each eligible staff member
      const staffWithLoads = eligibleStaff.map((staff) => {
        const activeCount = (currentState.items.task_fulfiller ?? []).filter(
          (f) => f.assigneeId === staff.employeeId && f.status !== 'Completed' && f.status !== 'Cancelled'
        ).length;
        const maxLoad = staff.maxWorkload || 5;
        const isOverloaded = activeCount >= maxLoad;
        const floorMatch = matchesFloorZone(staff.floorZone, taskFloor);

        return {
          staff,
          activeCount,
          maxLoad,
          isOverloaded,
          floorMatch,
        };
      });

      // 2. Exclude employees who have reached configured capacity
      const withCapacity = staffWithLoads.filter((s) => !s.isOverloaded);
      if (withCapacity.length === 0) {
        setState((prev) => ({
          ...prev,
          items: {
            ...prev.items,
            department_dispatcher: prev.items.department_dispatcher.map((i) =>
              i.id === taskId
                ? { ...i, assignmentFailureReason: `All ${eligibleStaff.length} eligible ${taskDept} employees are at maximum task capacity` }
                : i
            ),
          },
        }));
        notify(`Auto-assign failed: All ${taskDept} staff are at maximum capacity`);
        return { success: false, reason: 'All eligible staff are at maximum capacity' };
      }

      // 3. Match floor/zone when applicable
      const floorMatched = withCapacity.filter((s) => s.floorMatch);
      const candidatePool = floorMatched.length > 0 ? floorMatched : withCapacity;

      // 4. Select eligible employee with lowest active workload; deterministic tie-breaker by employeeId
      candidatePool.sort((a, b) => a.activeCount - b.activeCount || a.staff.employeeId.localeCompare(b.staff.employeeId));
      const chosen = candidatePool[0];

      const assignedStaff = chosen.staff;
      const matchNote = chosen.floorMatch && floorMatched.length > 0
        ? `Floor-matched (${assignedStaff.floorZone}) with lowest active workload (${chosen.activeCount}/${chosen.maxLoad})`
        : `Lowest active workload (${chosen.activeCount}/${chosen.maxLoad})`;

      const historyEntry: GuestHistoryEntry = {
        at: timestamp,
        status: 'Assigned',
        note: `Auto-dispatched: ${matchNote} to ${assignedStaff.name} (${assignedStaff.employeeId}) via Deterministic Engine`,
      };

      const updatedTask: WorkItem = {
        ...task,
        status: 'Assigned',
        assignee: assignedStaff.name,
        assigneeId: assignedStaff.employeeId,
        assignedAt: timestamp,
        chip: `Auto: ${assignedStaff.name.split(' ')[0]}`,
        tone: 'info',
        autoAssigned: true,
        assignmentFailureReason: undefined,
        history: [...(task.history ?? []), historyEntry],
      };

      let nextFulfillerItems = currentState.items.task_fulfiller ?? [];
      const existingIdx = nextFulfillerItems.findIndex(
        (f) => f.id === task.id || (task.ref && f.ref === task.ref)
      );
      const fulfillerTask: WorkItem = {
        ...updatedTask,
        location: updatedTask.location || (task.room ? `Room ${task.room}, Level ${task.floor || task.room[0]}` : undefined),
        evidenceRequired: task.category === 'maintenance' || task.category === 'housekeeping',
      };
      if (existingIdx >= 0) {
        nextFulfillerItems = nextFulfillerItems.map((f, i) => (i === existingIdx ? fulfillerTask : f));
      } else {
        nextFulfillerItems = [fulfillerTask, ...nextFulfillerItems];
      }

      const notif: InAppNotification = {
        id: uid(),
        roleId: 'task_fulfiller',
        title: 'Auto-Routed Task Assigned',
        message: `${task.title} auto-routed to your queue · SLA ${task.slaDue || '25m'}`,
        timestamp,
        read: false,
        type: 'task',
        itemId: task.id,
      };

      setState((prev) => ({
        ...prev,
        items: {
          ...prev.items,
          department_dispatcher: prev.items.department_dispatcher.map((i) => (i.id === taskId ? updatedTask : i)),
          task_fulfiller: nextFulfillerItems,
        },
        notifications: [notif, ...(prev.notifications ?? [])],
        feed: [
          { id: uid(), at: timestamp, role: 'Auto-Router', text: `Deterministic engine assigned ${task.ref || task.title} to ${assignedStaff.name}` },
          ...prev.feed,
        ].slice(0, 30),
      }));

      recordAuditEvent({
        actor: 'Auto-Routing Engine',
        actorRole: 'Department Dispatcher',
        action: 'Deterministic auto-assignment executed',
        category: 'Workflow',
        resource: `Task ${task.ref || task.id}`,
        outcome: 'success',
        details: `Matched to ${assignedStaff.name} (${assignedStaff.employeeId}) with current load ${chosen.activeCount}/${chosen.maxLoad}`,
      });

      notify(`Auto-assigned to ${assignedStaff.name} (${assignedStaff.department})`);
      return { success: true, staffName: assignedStaff.name };
    },
    [notify, recordAuditEvent],
  );

  const reassignDispatcherTask = useCallback<DemoApi['reassignDispatcherTask']>(
    (taskId, newStaffId, reason) => {
      const timestamp = nowLabel();
      setState((prev) => {
        const task =
          prev.items.department_dispatcher?.find((i) => i.id === taskId) ||
          prev.items.department_dispatcher_supervisor?.find((i) => i.id === taskId) ||
          prev.items.task_fulfiller?.find((i) => i.id === taskId);
        const newStaff = (prev.staffAccounts ?? []).find((s) => s.id === newStaffId || s.employeeId === newStaffId);
        if (!task || !newStaff) return prev;

        const historyEntry: GuestHistoryEntry = {
          at: timestamp,
          status: 'Reassigned',
          note: `Reassigned to ${newStaff.name} (${newStaff.employeeId}) by Dispatcher.${reason ? ` Reason: ${reason}` : ''}`,
        };

        const updatedTask: WorkItem = {
          ...task,
          status: 'Assigned',
          assignee: newStaff.name,
          assigneeId: newStaff.employeeId,
          assignedAt: timestamp,
          chip: `Reassigned: ${newStaff.name.split(' ')[0]}`,
          reassignPending: false,
          reassignReason: undefined,
          history: [...(task.history ?? []), historyEntry],
        };

        let nextFulfillerItems = (prev.items.task_fulfiller ?? []).map((f) => {
          if (f.id === task.id || (task.ref && f.ref === task.ref)) {
            return {
              ...f,
              assignee: newStaff.name,
              assigneeId: newStaff.employeeId,
              status: 'Assigned',
              reassignPending: false,
              history: [...(f.history ?? []), historyEntry],
            };
          }
          return f;
        });

        const existsInFulfiller = nextFulfillerItems.some((f) => f.id === task.id || (task.ref && f.ref === task.ref));
        if (!existsInFulfiller && newStaff.roleId === 'task_fulfiller') {
          nextFulfillerItems = [
            {
              ...updatedTask,
              location: updatedTask.location || (task.room ? `Room ${task.room}, Level ${task.floor || task.room[0]}` : undefined),
              evidenceRequired: task.category === 'maintenance' || task.category === 'housekeeping',
            },
            ...nextFulfillerItems,
          ];
        }

        let nextDds = prev.items.department_dispatcher_supervisor ?? [];
        if (nextDds.some((i) => i.id === taskId)) {
          nextDds = nextDds.map((i) => (i.id === taskId ? updatedTask : i));
        } else {
          nextDds = [updatedTask, ...nextDds];
        }

        const notif: InAppNotification = {
          id: uid(),
          roleId: newStaff.roleId,
          title: 'Task Reassigned To You',
          message: `${task.title} reassigned to your queue.${reason ? ` Reason: ${reason}` : ''}`,
          timestamp,
          read: false,
          type: 'reassign',
          itemId: task.id,
        };

        return {
          ...prev,
          items: {
            ...prev.items,
            department_dispatcher: prev.items.department_dispatcher.map((i) => (i.id === taskId ? updatedTask : i)),
            department_dispatcher_supervisor: nextDds,
            task_fulfiller: nextFulfillerItems,
          },
          notifications: [notif, ...(prev.notifications ?? [])],
          feed: [
            { id: uid(), at: timestamp, role: 'Dispatcher', text: `Reassigned ${task.ref || task.title} to ${newStaff.name}` },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      recordAuditEvent({
        actor: 'Arjun Mehta',
        actorRole: 'Department Dispatcher',
        action: 'Task reassigned to new employee',
        category: 'Workflow',
        resource: `Task ${taskId}`,
        outcome: 'success',
        details: `New Assignee: ${newStaffId}${reason ? ` · Justification: ${reason}` : ''}`,
      });
      notify(`Reassigned task to ${newStaffId}`);
    },
    [notify, recordAuditEvent],
  );

  const autoAssignAllPending = useCallback<DemoApi['autoAssignAllPending']>(() => {
    const unassigned = (stateRef.current.items.department_dispatcher ?? []).filter(
      (i) => i.status === 'Unassigned' || i.status === 'Received'
    );
    let assignedCount = 0;
    unassigned.forEach((task) => {
      const res = autoAssignTask(task.id);
      if (res.success) assignedCount++;
    });
    const unassignedCount = unassigned.length - assignedCount;
    notify(`Auto-dispatch complete: ${assignedCount} assigned, ${unassignedCount} remaining unassigned`);
    return { assignedCount, unassignedCount };
  }, [autoAssignTask, notify]);

  const linkDuplicateTask = useCallback<DemoApi['linkDuplicateTask']>(
    (taskId, parentRef) => {
      const timestamp = nowLabel();
      setState((prev) => {
        const task =
          prev.items.department_dispatcher?.find((i) => i.id === taskId) ||
          prev.items.department_dispatcher_supervisor?.find((i) => i.id === taskId) ||
          prev.items.task_fulfiller?.find((i) => i.id === taskId);
        if (!task) return prev;

        const historyEntry: GuestHistoryEntry = {
          at: timestamp,
          status: 'Duplicate Linked',
          note: `Linked as duplicate of primary task ${parentRef} by Dispatcher Arjun Mehta`,
        };

        const updatedTask: WorkItem = {
          ...task,
          status: 'Duplicate Linked',
          isLinkedDuplicate: true,
          linkedToRef: parentRef,
          chip: `Duplicate of ${parentRef}`,
          tone: 'neutral',
          history: [...(task.history ?? []), historyEntry],
        };

        return {
          ...prev,
          items: {
            ...prev.items,
            department_dispatcher: prev.items.department_dispatcher.map((i) => (i.id === taskId ? updatedTask : i)),
          },
          feed: [
            { id: uid(), at: timestamp, role: 'Dispatcher', text: `Task ${task.ref || task.title} linked as duplicate of ${parentRef}` },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      recordAuditEvent({
        actor: 'Arjun Mehta',
        actorRole: 'Department Dispatcher',
        action: 'Task deduplicated and linked to primary reference',
        category: 'Workflow',
        resource: `Task ${taskId}`,
        outcome: 'success',
        details: `Primary Reference: ${parentRef}`,
      });
      notify(`Task linked as duplicate of ${parentRef}`);
    },
    [notify, recordAuditEvent],
  );

  const escalateTaskToManager = useCallback<DemoApi['escalateTaskToManager']>(
    (taskId, reason) => {
      const timestamp = new Date().toISOString();
      setState((prev) => {
        const task =
          prev.items.department_dispatcher?.find((i) => i.id === taskId) ||
          prev.items.department_dispatcher_supervisor?.find((i) => i.id === taskId) ||
          prev.items.task_fulfiller?.find((i) => i.id === taskId);
        if (!task) return prev;

        const historyEntry: GuestHistoryEntry = {
          at: timestamp,
          status: 'Escalated',
          note: `Escalated to Duty Manager Marcus Vance: ${reason}`,
        };

        const updatedTask: WorkItem = {
          ...task,
          status: 'Escalated',
          escalatedTo: 'Duty Manager Marcus Vance',
          escalatedAt: timestamp,
          escalationReason: reason,
          chip: 'Escalated to Duty Mgr',
          tone: 'danger',
          history: [...(task.history ?? []), historyEntry],
        };

        const managerItem: WorkItem = {
          id: uid(),
          department: task.department,
          ref: nextOperationalReference(prev, 'ESC', task.room || task.location, timestamp),
          title: `DISPATCH ESCALATION: ${task.title}`,
          meta: `${task.department || 'Operations'} · Room ${task.room || 'General'} · Escalated by Dispatcher`,
          status: 'Escalated',
          chip: 'Dispatcher Escalation',
          tone: 'danger',
          priority: 'critical',
          room: task.room,
          linkedRef: task.ref,
          description: `Operational SLA escalation. Justification: ${reason}`,
          createdAt: timestamp,
          history: [{ at: timestamp, status: 'Escalated', note: `Escalated by Arjun Mehta: ${reason}` }],
        };

        const managerNotif: InAppNotification = {
          id: uid(),
          roleId: 'general_manager',
          title: 'Urgent Dispatch Escalation',
          message: `${task.title} escalated by Dispatcher: ${reason}`,
          timestamp,
          read: false,
          type: 'alert',
          itemId: task.id,
        };

        return {
          ...prev,
          items: {
            ...prev.items,
            department_dispatcher: prev.items.department_dispatcher.map((i) => (i.id === taskId ? updatedTask : i)),
            general_manager: [managerItem, ...(prev.items.general_manager ?? [])],
          },
          notifications: [managerNotif, ...(prev.notifications ?? [])],
          feed: [
            { id: uid(), at: timestamp, role: 'Dispatcher', text: `ESCALATION: ${task.ref || task.title} escalated to General Manager (${reason})` },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      recordAuditEvent({
        actor: 'Arjun Mehta',
        actorRole: 'Department Dispatcher',
        action: 'Task escalated to General Manager',
        category: 'Workflow',
        resource: `Task ${taskId}`,
        outcome: 'warning',
        details: `Justification: ${reason}`,
      });
      notify(`Escalated to Duty Manager Marcus Vance`);
    },
    [notify, recordAuditEvent],
  );

  const redistributeUnstartedTasks = useCallback<DemoApi['redistributeUnstartedTasks']>(
    (department) => {
      const currentState = stateRef.current;
      const fulfillers = (currentState.staffAccounts ?? []).filter(
        (s) => s.roleId === 'task_fulfiller' && s.status === 'active' && s.availability === 'on_duty' &&
          (!department || s.department.toLowerCase().includes(department.toLowerCase()))
      );

      if (fulfillers.length < 2) {
        notify('Workload rebalance requires at least 2 active on-duty staff members in the department');
        return { movedCount: 0, message: 'Insufficient on-duty staff to rebalance' };
      }

      const loadMap = new Map<string, number>();
      const allItems = [
        ...(currentState.items.task_fulfiller ?? []),
        ...(currentState.items.department_dispatcher_supervisor ?? []),
        ...(currentState.items.department_dispatcher ?? []),
      ];
      const uniqueItems = allItems.filter((t, i, arr) => arr.findIndex((x) => x.id === t.id) === i);

      fulfillers.forEach((f) => {
        const count = uniqueItems.filter(
          (t) =>
            (t.assigneeId === f.employeeId || (t.assignee && t.assignee.toLowerCase().includes(f.name.toLowerCase()))) &&
            t.status !== 'Completed' &&
            t.status !== 'Cancelled'
        ).length;
        loadMap.set(f.employeeId, count);
      });

      const overloaded = fulfillers.filter((f) => (loadMap.get(f.employeeId) ?? 0) >= 3);
      const underloaded = fulfillers.filter((f) => (loadMap.get(f.employeeId) ?? 0) < 3);

      if (overloaded.length === 0 || underloaded.length === 0) {
        notify('Workload is already balanced across available on-duty staff');
        return { movedCount: 0, message: 'Workload already balanced' };
      }

      let movedCount = 0;
      overloaded.forEach((heavyStaff) => {
        const unstartedTasks = uniqueItems.filter(
          (t) =>
            (t.assigneeId === heavyStaff.employeeId || (t.assignee && t.assignee.toLowerCase().includes(heavyStaff.name.toLowerCase()))) &&
            (t.status === 'Assigned' || t.status === 'Open' || t.status === 'Accepted')
        );
        if (unstartedTasks.length > 0 && underloaded.length > 0) {
          const taskToMove = unstartedTasks[0];
          const targetStaff = underloaded[0];
          reassignDispatcherTask(taskToMove.id, targetStaff.employeeId, 'Automated workload rebalancing');
          movedCount++;
        }
      });

      const msg = `Rebalanced ${movedCount} task${movedCount === 1 ? '' : 's'} across field attendants`;
      notify(msg);
      return { movedCount, message: msg };
    },
    [reassignDispatcherTask, notify],
  );

  const toggleRoutingRule = useCallback<DemoApi['toggleRoutingRule']>(
    (ruleId) => {
      setState((prev) => {
        const rules = prev.routingRules ?? seedRoutingRules;
        const target = rules.find((r) => r.id === ruleId);
        if (!target) return prev;
        const nextActive = !target.active;
        return {
          ...prev,
          routingRules: rules.map((r) => (r.id === ruleId ? { ...r, active: nextActive } : r)),
          feed: [
            { id: uid(), at: nowLabel(), role: 'Dispatcher', text: `Routing rule "${target.category}" set to ${nextActive ? 'Active' : 'Disabled'}` },
            ...prev.feed,
          ].slice(0, 30),
        };
      });
      notify(`Routing rule updated`);
    },
    [notify],
  );

  const updateStaffAvailability = useCallback<DemoApi['updateStaffAvailability']>(
    (staffId, availability) => {
      setState((prev) => {
        const staffList = prev.staffAccounts ?? [];
        const staff = staffList.find((s) => s.id === staffId || s.employeeId === staffId);
        if (!staff) return prev;

        const isVikram = staff.employeeId === 'EMP-0103';

        return {
          ...prev,
          staffAccounts: staffList.map((s) => (s.id === staff.id ? { ...s, availability } : s)),
          fulfillerAvailability: isVikram ? availability : prev.fulfillerAvailability,
          feed: [
            { id: uid(), at: nowLabel(), role: 'Dispatcher', text: `${staff.name} availability updated: ${availability.replace('_', ' ')}` },
            ...prev.feed,
          ].slice(0, 30),
        };
      });
      notify(`Status updated to ${availability.replace('_', ' ')}`);
    },
    [notify],
  );

  const placeRoomServiceOrder = useCallback<DemoApi['placeRoomServiceOrder']>(
    (room, lines, note, requestedServiceAt, taxAmount = 0) => {
      const normalizedTax = Math.round(Math.max(0, taxAmount) * 100) / 100;
      const total = Math.round((lines.reduce((sum, l) => sum + l.price * l.qty, 0) + normalizedTax) * 100) / 100;
      const ref = nextRef('FB', room);
      const id = uid();
      const createdAt = new Date().toISOString();
      const summary = lines.map((l) => `${l.qty}× ${l.name}`).join(', ');
      const newItem: WorkItem = {
        id,
        title: `Dining order ${ref}`,
        meta: `Dining · ${summary} · Room ${room}`,
        status: 'Order Placed',
        chip: 'Order Placed',
        tone: 'info',
        room,
        guest: true,
        category: 'room_service',
        description: note,
        ref,
        createdAt,
        orderLines: snapshotOrderLines(lines, state.diningMenu || []),
        orderedAt: new Date().toISOString(),
        requestedServiceAt: requestedServiceAt && Number.isFinite(Date.parse(requestedServiceAt)) ? requestedServiceAt : undefined,
        amount: total,
        history: [{ at: createdAt, status: 'Order Placed' }],
      };

      setState((prev) => ({
        ...prev,
        items: {
          ...prev.items,
          department_dispatcher: [newItem, ...prev.items.department_dispatcher],
          department_dispatcher_supervisor: [newItem, ...(prev.items.department_dispatcher_supervisor ?? [])],
        },
        folios: {
          ...prev.folios,
          [room]: [...(prev.folios[room] ?? []), { id: `fo-${id}`, label: `Dining · ${summary}`, amount: total, date: createdAt }],
        },
        feed: [
          { id: uid(), at: createdAt, role: 'Guest Portal', text: `${ref} placed · ${summary} · Room ${room}` },
          ...prev.feed,
        ].slice(0, 30),
      }));

      notify(`Dining order placed · Reference ${ref}`);

      // Persist order to PostgreSQL guest_orders and add finalAmount to room folio_balance
      const orderPayload = {
        roomNumber: room,
        orderRef: ref,
        items: lines.map((l) => ({
          dishId: l.itemId,
          name: l.name,
          qty: l.qty,
          price: l.price,
        })),
        taxAmount: normalizedTax,
        notes: note,
        requestedServiceAt,
      };
      placeGuestDiningOrderWithResult(orderPayload)
        .then(async (guestResult) => {
          if (guestResult.order) return guestResult;
          if (currentHotelSlug) {
            const staffResult = await placeHotelRoomOrderWithResult(currentHotelSlug, orderPayload);
            if (staffResult.order) return staffResult;
            return guestResult.status && guestResult.status !== 401 ? guestResult : staffResult;
          }
          return guestResult;
        })
        .then((result) => {
          const savedOrder = result.order;
          if (!savedOrder) {
            const detail = result.error
              ? `${result.status ? `HTTP ${result.status}: ` : ''}${result.error}`
              : 'backend /orders endpoint unreachable or unauthenticated';
            console.error('[placeRoomServiceOrder] Failed to persist order to DB:', detail, orderPayload);
            notify(`Order ${ref} kept locally — failed to save to database (${detail}).`);
            return;
          }
          if (savedOrder.updatedRoomFolioBalance) {
            setState((prev) => ({
              ...prev,
              customRooms: (prev.customRooms ?? []).map((cr) =>
                cr.no === room
                  ? { ...cr, folioBalance: savedOrder.updatedRoomFolioBalance ?? cr.folioBalance }
                  : cr,
              ),
            }));
          }
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('guest-folio-updated'));
          }
        });

      return ref;
    },
    [currentHotelSlug, notify, state.diningMenu],
  );

  const placeDiningOrder = placeRoomServiceOrder;

  const addDiningMenuItem = useCallback<DemoApi['addDiningMenuItem']>(
    (item) => {
      const tempId = `din-${Date.now().toString().slice(-6)}`;
      const newItem: DiningMenuItem = { ...item, id: tempId };
      setState((prev) => ({
        ...prev,
        diningMenu: [newItem, ...(prev.diningMenu ?? [])],
        feed: [
          {
            id: uid(),
            at: nowLabel(),
            role: 'F&B Manager',
            text: `Added dish: "${newItem.name}" (${newItem.category} · ₹${newItem.price})`,
          },
          ...prev.feed,
        ].slice(0, 30),
      }));

      createHotelDish(currentHotelSlug, item).then((saved) => {
        if (saved) {
          setState((prev) => ({
            ...prev,
            diningMenu: (prev.diningMenu ?? []).map((d) => (d.id === tempId ? saved : d)),
          }));
          notify(`Dish "${saved.name}" saved to database`);
        } else {
          setState((prev) => ({
            ...prev,
            diningMenu: (prev.diningMenu ?? []).filter((d) => d.id !== tempId),
          }));
          notify(`Failed to save "${item.name}" to database`);
        }
      });

      return tempId;
    },
    [currentHotelSlug, notify],
  );

  const updateDiningMenuItem = useCallback<DemoApi['updateDiningMenuItem']>(
    (id, updates) => {
      setState((prev) => ({
        ...prev,
        diningMenu: (prev.diningMenu ?? []).map((item) =>
          item.id === id ? { ...item, ...updates } : item,
        ),
      }));
      updateHotelDish(currentHotelSlug, id, updates).then((saved) => {
        if (saved) {
          setState((prev) => ({
            ...prev,
            diningMenu: (prev.diningMenu ?? []).map((d) => (d.id === id ? saved : d)),
          }));
          notify('Dish details updated in database');
        } else {
          notify('Failed to update dish in database');
        }
      });
    },
    [currentHotelSlug, notify],
  );

  const deleteDiningMenuItem = useCallback<DemoApi['deleteDiningMenuItem']>(
    (id) => {
      setState((prev) => ({
        ...prev,
        diningMenu: (prev.diningMenu ?? []).filter((item) => item.id !== id),
      }));
      deleteHotelDish(currentHotelSlug, id).then((ok) => {
        if (ok) {
          notify('Dish removed from database');
        } else {
          fetchHotelDishes(currentHotelSlug).then((dishes) => {
            if (dishes) {
              setState((prev) => ({ ...prev, diningMenu: dishes }));
            }
          });
          notify('Failed to remove dish from database');
        }
      });
    },
    [currentHotelSlug, notify],
  );

  const toggleDiningMenuItemAvailability = useCallback<DemoApi['toggleDiningMenuItemAvailability']>(
    (id) => {
      setState((prev) => ({
        ...prev,
        diningMenu: (prev.diningMenu ?? []).map((item) =>
          item.id === id ? { ...item, isAvailable: !item.isAvailable } : item,
        ),
      }));
      toggleHotelDishAvailability(currentHotelSlug, id).then((saved) => {
        if (saved) {
          setState((prev) => ({
            ...prev,
            diningMenu: (prev.diningMenu ?? []).map((d) => (d.id === id ? saved : d)),
          }));
        }
      });
    },
    [currentHotelSlug],
  );

  const refreshDiningMenu = useCallback(async () => {
    if (!currentHotelSlug) return;
    const dishes = await fetchHotelDishes(currentHotelSlug);
    if (dishes) {
      setState((prev) => ({
        ...prev,
        diningMenu: dishes,
      }));
    }
  }, [currentHotelSlug]);

  const updateOrderStatus = useCallback<DemoApi['updateOrderStatus']>(
    (orderId, status, tone) => {
      setState((prev) => {
        const nextItems = { ...prev.items };
        (Object.keys(nextItems) as RoleId[]).forEach((role) => {
          if (!nextItems[role]) return;
          nextItems[role] = nextItems[role].map((item) => {
            if (item.id === orderId || (item.ref && item.ref === orderId)) {
              return {
                ...item,
                status,
                chip: status,
                tone:
                  tone ??
                  (status === 'Delivered'
                    ? 'success'
                    : status === 'Preparing in Kitchen' || status === 'Preparing'
                      ? 'warning'
                      : status === 'Out for Delivery'
                        ? 'info'
                        : status === 'Cancelled'
                          ? 'danger'
                          : 'info'),
                history: [...(item.history ?? []), { at: nowLabel(), status }],
              };
            }
            return item;
          });
        });
        return {
          ...prev,
          items: nextItems,
          feed: [
            { id: uid(), at: nowLabel(), role: 'F&B Supervisor', text: `Order ${orderId} updated to "${status}"` },
            ...prev.feed,
          ].slice(0, 30),
        };
      });
      notify(`Order status updated to "${status}"`);
    },
    [notify],
  );

  const acknowledgeSupervisorTask = useCallback<DemoApi['acknowledgeSupervisorTask']>(
    (taskId) => {
      const at = nowLabel();
      setState((prev) => {
        const nextItems = { ...prev.items };
        (Object.keys(nextItems) as RoleId[]).forEach((role) => {
          if (!nextItems[role]) return;
          nextItems[role] = nextItems[role].map((item) => {
            if (item.id === taskId || (item.ref && item.ref === taskId)) {
              return {
                ...item,
                supervisorAcknowledged: true,
                acknowledgedBySupervisorAt: at,
                history: [
                  ...(item.history ?? []),
                  { at, status: 'Supervisor Acknowledged', note: 'Escalation acknowledged by supervisor' },
                ],
              };
            }
            return item;
          });
        });
        return {
          ...prev,
          items: nextItems,
          feed: [
            { id: uid(), at, role: 'Supervisor', text: `Escalation acknowledged for ${taskId}` },
            ...prev.feed,
          ].slice(0, 30),
        };
      });
      notify('Escalation acknowledged');
    },
    [notify],
  );

  const rejectFulfillerTask = useCallback<DemoApi['rejectFulfillerTask']>(
    (taskId, reason) => {
      const at = nowLabel();
      setState((prev) => {
        const nextItems = { ...prev.items };
        (Object.keys(nextItems) as RoleId[]).forEach((role) => {
          if (!nextItems[role]) return;
          nextItems[role] = nextItems[role].map((item) => {
            if (item.id === taskId || (item.ref && item.ref === taskId)) {
              return {
                ...item,
                status: 'Rejected',
                chip: 'Rejected',
                tone: 'danger',
                blockerReason: reason,
                review: reason,
                history: [
                  ...(item.history ?? []),
                  { at, status: 'Rejected by Supervisor', note: reason },
                ],
              };
            }
            return item;
          });
        });
        return {
          ...prev,
          items: nextItems,
          feed: [
            { id: uid(), at, role: 'Supervisor', text: `Task ${taskId} rejected: ${reason}` },
            ...prev.feed,
          ].slice(0, 30),
        };
      });
      notify('Task rejected with feedback provided to fulfiller');
    },
    [notify],
  );

  const createSupervisorEscalation = useCallback<DemoApi['createSupervisorEscalation']>(
    (escalation) => {
      const id = `esc-${Date.now().toString().slice(-6)}`;
      const newEscalation: SupervisorEscalationRecord = {
        ...escalation,
        id,
        escalatedAt: escalation.escalatedAt ?? 'Just now',
        status: escalation.status ?? 'Not Viewed',
      };
      setState((prev) => ({
        ...prev,
        supervisorEscalations: [newEscalation, ...(prev.supervisorEscalations ?? [])],
        feed: [
          {
            id: uid(),
            at: nowLabel(),
            role: 'Supervisor',
            text: `Escalated ${newEscalation.taskRef} to ${newEscalation.department} Manager: ${newEscalation.reason}`,
          },
          ...prev.feed,
        ].slice(0, 30),
      }));
      notify(`Escalated to ${escalation.department} Manager`);
    },
    [notify],
  );

  const updateSupervisorEscalationStatus = useCallback<DemoApi['updateSupervisorEscalationStatus']>(
    (id, status, review) => {
      setState((prev) => ({
        ...prev,
        supervisorEscalations: (prev.supervisorEscalations ?? []).map((esc) =>
          esc.id === id ? { ...esc, status, ...(review ? { notes: review } : {}) } : esc,
        ),
      }));
      notify(`Escalation status updated to "${status}"`);
    },
    [notify],
  );

  const approveDutyStatusRequest = useCallback<DemoApi['approveDutyStatusRequest']>(
    (requestId) => {
      let targetStaffId = '';
      let targetStatus: 'on_duty' | 'break' | 'off_duty' = 'on_duty';
      let empName = '';

      setState((prev) => {
        const list = prev.dutyStatusRequests ?? [];
        const req = list.find((r) => r.id === requestId);
        if (!req) return prev;
        targetStaffId = req.staffId;
        targetStatus = req.requestedStatus;
        empName = req.employeeName;

        const updatedRequests = list.map((r) =>
          r.id === requestId
            ? {
                ...r,
                status: 'approved' as const,
                reviewedAt: 'Just now',
                reviewedBy: 'Supervisor',
              }
            : r,
        );

        // Also update staff availability in staffAccounts
        const updatedStaff = (prev.staffAccounts ?? []).map((s) =>
          s.id === targetStaffId || s.employeeId === req.employeeId
            ? { ...s, availability: targetStatus }
            : s,
        );

        return {
          ...prev,
          dutyStatusRequests: updatedRequests,
          staffAccounts: updatedStaff,
          fulfillerAvailability:
            req.employeeId === 'EMP-0103' ? targetStatus : prev.fulfillerAvailability,
          feed: [
            {
              id: uid(),
              at: nowLabel(),
              role: 'Supervisor',
              text: `Approved duty status change for ${empName}: now ${targetStatus.replace('_', ' ')}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      notify(`Approved ${empName}'s duty request: status changed to ${targetStatus.replace('_', ' ')}`);
    },
    [notify],
  );

  const rejectDutyStatusRequest = useCallback<DemoApi['rejectDutyStatusRequest']>(
    (requestId, reason) => {
      let empName = '';
      setState((prev) => {
        const list = prev.dutyStatusRequests ?? [];
        const req = list.find((r) => r.id === requestId);
        if (!req) return prev;
        empName = req.employeeName;

        const updatedRequests = list.map((r) =>
          r.id === requestId
            ? {
                ...r,
                status: 'rejected' as const,
                supervisorReviewNotes: reason.trim(),
                reviewedAt: 'Just now',
                reviewedBy: 'Supervisor',
              }
            : r,
        );

        return {
          ...prev,
          dutyStatusRequests: updatedRequests,
          feed: [
            {
              id: uid(),
              at: nowLabel(),
              role: 'Supervisor',
              text: `Rejected duty status request for ${empName}: ${reason.trim()}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      notify(`Duty request for ${empName} rejected with feedback provided`);
    },
    [notify],
  );

  const approveTaskReassignRequest = useCallback<DemoApi['approveTaskReassignRequest']>(
    (requestId, newAssigneeId, notes) => {
      let targetStaffName = '';
      let reqTitle = '';
      let prevAssignee = '';

      setState((prev) => {
        const list = prev.taskReassignRequests ?? [];
        const req = list.find((r) => r.id === requestId);
        if (!req) return prev;

        reqTitle = req.taskTitle;
        prevAssignee = req.requesterName;

        const newStaff = (prev.staffAccounts ?? []).find(
          (s) => s.id === newAssigneeId || s.employeeId === newAssigneeId,
        );
        targetStaffName = newStaff ? newStaff.name : 'Colleague';

        const updatedRequests = list.map((r) =>
          r.id === requestId
            ? {
                ...r,
                status: 'reassigned' as const,
                reassignedToStaffId: newAssigneeId,
                reassignedToName: targetStaffName,
                supervisorNotes: notes || `Reassigned to ${targetStaffName} by Supervisor.`,
                reviewedAt: 'Just now',
                reviewedBy: 'Supervisor',
              }
            : r,
        );

        // Update the task across items
        const historyEntry: GuestHistoryEntry = {
          at: nowLabel(),
          status: 'Reassigned',
          note: `Supervisor approved reassignment from ${req.requesterName} to ${targetStaffName}. Note: ${notes || 'Workload balanced'}`,
          actor: 'Supervisor',
          role: 'Supervisor',
        };

        const updatedItems = { ...prev.items };
        Object.keys(updatedItems).forEach((roleKey) => {
          const role = roleKey as RoleId;
          updatedItems[role] = (updatedItems[role] ?? []).map((item) => {
            if (item.id === req.taskId || (req.taskRef && item.ref === req.taskRef)) {
              return {
                ...item,
                assignee: targetStaffName,
                assigneeId: newAssigneeId,
                reassignPending: false,
                reassignReason: undefined,
                status: 'Assigned',
                chip: `Assigned: ${targetStaffName.split(' ')[0]}`,
                history: [...(item.history ?? []), historyEntry],
                notes: `${item.notes || ''} [Supervisor Reassigned to ${targetStaffName}: ${notes || 'Approved'}]`.trim(),
              };
            }
            return item;
          });
        });

        return {
          ...prev,
          taskReassignRequests: updatedRequests,
          items: updatedItems,
          feed: [
            {
              id: uid(),
              at: nowLabel(),
              role: 'Supervisor',
              text: `Reassigned "${reqTitle}" from ${prevAssignee} to ${targetStaffName}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      notify(`Task reassigned to ${targetStaffName}`);
    },
    [notify],
  );

  const rejectTaskReassignRequest = useCallback<DemoApi['rejectTaskReassignRequest']>(
    (requestId, reason) => {
      let requester = '';
      let reqTitle = '';

      setState((prev) => {
        const list = prev.taskReassignRequests ?? [];
        const req = list.find((r) => r.id === requestId);
        if (!req) return prev;
        requester = req.requesterName;
        reqTitle = req.taskTitle;

        const updatedRequests = list.map((r) =>
          r.id === requestId
            ? {
                ...r,
                status: 'rejected' as const,
                supervisorNotes: reason.trim(),
                reviewedAt: 'Just now',
                reviewedBy: 'Supervisor',
              }
            : r,
        );

        const historyEntry: GuestHistoryEntry = {
          at: nowLabel(),
          status: 'Assigned',
          note: `Supervisor declined reassignment request from ${req.requesterName}. Note: ${reason.trim()}. Attendant retained.`,
          actor: 'Supervisor',
          role: 'Supervisor',
        };

        const updatedItems = { ...prev.items };
        Object.keys(updatedItems).forEach((roleKey) => {
          const role = roleKey as RoleId;
          updatedItems[role] = (updatedItems[role] ?? []).map((item) => {
            if (item.id === req.taskId || (req.taskRef && item.ref === req.taskRef)) {
              return {
                ...item,
                reassignPending: false,
                history: [...(item.history ?? []), historyEntry],
                notes: `${item.notes || ''} [Supervisor Declined Reassignment: ${reason.trim()}]`.trim(),
              };
            }
            return item;
          });
        });

        return {
          ...prev,
          taskReassignRequests: updatedRequests,
          items: updatedItems,
          feed: [
            {
              id: uid(),
              at: nowLabel(),
              role: 'Supervisor',
              text: `Declined reassignment request for "${reqTitle}" by ${requester}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      notify(`Reassignment request declined for ${requester}`);
    },
    [notify],
  );

  const updateDispatcherTaskStatus = useCallback<DemoApi['updateDispatcherTaskStatus']>(
    (taskId, status) => {
      setState((prev) => {
        const updatedItems = { ...prev.items };
        Object.keys(updatedItems).forEach((roleKey) => {
          const role = roleKey as RoleId;
          updatedItems[role] = (updatedItems[role] ?? []).map((item) => {
            if (item.id === taskId) {
              return {
                ...item,
                status,
                history: [
                  ...(item.history ?? []),
                  {
                    at: nowLabel(),
                    status,
                    note: `Status updated to ${status} by Supervisor`,
                    actor: 'Supervisor',
                    role: 'Supervisor',
                  },
                ],
              };
            }
            return item;
          });
        });
        return { ...prev, items: updatedItems };
      });
      notify(`Task status updated to ${status}`);
    },
    [notify],
  );

  const updateDispatcherTaskPriority = useCallback<DemoApi['updateDispatcherTaskPriority']>(
    (taskId, priority) => {
      setState((prev) => {
        const updatedItems = { ...prev.items };
        Object.keys(updatedItems).forEach((roleKey) => {
          const role = roleKey as RoleId;
          updatedItems[role] = (updatedItems[role] ?? []).map((item) => {
            if (item.id === taskId) {
              return {
                ...item,
                priority: priority as any,
                history: [
                  ...(item.history ?? []),
                  {
                    at: nowLabel(),
                    status: item.status,
                    note: `Priority changed to ${priority.toUpperCase()} by Supervisor`,
                    actor: 'Supervisor',
                    role: 'Supervisor',
                  },
                ],
              };
            }
            return item;
          });
        });
        return { ...prev, items: updatedItems };
      });
      notify(`Task priority updated to ${priority.toUpperCase()}`);
    },
    [notify],
  );

  const addDiningCategory = useCallback<DemoApi['addDiningCategory']>(
    (category) => {
      const clean = category.trim();
      if (!clean) return;
      setState((prev) => {
        const existing = prev.diningCategories ?? [];
        if (existing.includes(clean)) return prev;
        return {
          ...prev,
          diningCategories: [...existing, clean],
        };
      });
      notify(`Category "${clean}" added`);
    },
    [notify],
  );

  const removeDiningCategory = useCallback<DemoApi['removeDiningCategory']>(
    (category) => {
      setState((prev) => ({
        ...prev,
        diningCategories: (prev.diningCategories ?? []).filter((c) => c !== category),
      }));
      notify(`Category "${category}" removed`);
    },
    [notify],
  );

  const cancelGuestItem = useCallback<DemoApi['cancelGuestItem']>(
    (roleId, itemId) => {
      patchGuestItem(roleId, itemId, { status: 'Cancelled', chip: 'Cancelled by guest', tone: 'neutral' });
      notify('Request cancelled');
    },
    [notify, patchGuestItem],
  );

  const submitGuestFeedback = useCallback<DemoApi['submitGuestFeedback']>(
    (roleId, itemId, rating, comment, dishesOrTags, extraTags) => {
      const submittedAt = nowLabel();
      let dishes: Record<string, { rating: number; comment?: string }> = {};
      let tags: string[] | undefined = undefined;

      if (Array.isArray(dishesOrTags)) {
        tags = dishesOrTags;
        if (extraTags && typeof extraTags === 'object' && !Array.isArray(extraTags)) {
          dishes = extraTags as Record<string, { rating: number; comment?: string }>;
        }
      } else if (dishesOrTags && typeof dishesOrTags === 'object') {
        dishes = dishesOrTags;
        tags = Array.isArray(extraTags) ? extraTags : undefined;
      } else if (Array.isArray(extraTags)) {
        tags = extraTags;
      }

      const item = (stateRef.current?.items || state.items)[roleId]?.find((i) => i.id === itemId || i.ref === itemId);
      let feedbackPatch: Partial<WorkItem> = { feedback: { rating, comment, tags, submittedAt } };

      if (item?.orderLines?.length) {
        try {
          const diningPatch = diningFeedbackPatch(item, rating, comment, dishes, new Date().toISOString());
          feedbackPatch = {
            ...diningPatch,
            feedback: { rating, comment, ...diningPatch.feedback, tags, submittedAt },
          };
        } catch (error) {
          notify(error instanceof Error ? error.message : 'Unable to save feedback');
          return;
        }
      }

      setState((prev) => {
        const nextItems = patchDiningMirrors(prev.items, roleId, itemId, feedbackPatch);
        for (const r of Object.keys(nextItems) as RoleId[]) {
          if (nextItems[r]) {
            nextItems[r] = nextItems[r].map((i) =>
              i.id === itemId || i.ref === itemId
                ? { ...i, ...feedbackPatch }
                : i
            );
          }
        }
        const nextCustom = (prev.customDiningRequests ?? []).map((c) =>
          c.id === itemId || c.ref === itemId
            ? { ...c, feedback: { rating, comment, tags, submittedAt } }
            : c
        );
        const nextComp = (prev.guestCompensationRefundRequests ?? []).map((cr) =>
          cr.id === itemId || cr.ref === itemId
            ? { ...cr, feedback: { rating, comment, tags, submittedAt } }
            : cr
        );
        const nextComplaints = (prev.guestComplaints ?? []).map((cp) =>
          cp.id === itemId || cp.complaintId === itemId
            ? { ...cp, feedback: { rating, comment, tags, submittedAt } as any }
            : cp
        );
        const nextLost = (prev.guestLostReports ?? []).map((lr) =>
          lr.id === itemId || lr.ref === itemId
            ? { ...lr, feedback: { rating, comment, tags, submittedAt } as any }
            : lr
        );
        const nextIncidents = (prev.guestIncidents ?? []).map((inc) =>
          inc.id === itemId || inc.ref === itemId
            ? { ...inc, feedback: { rating, comment, tags, submittedAt } as any }
            : inc
        );
        const nextMsgs = (prev.frontDeskMessages ?? []).map((msg) =>
          msg.id === itemId || (msg as any).ref === itemId
            ? { ...msg, feedback: { rating, comment, tags, submittedAt } as any }
            : msg
        );
        return {
          ...prev,
          items: nextItems,
          customDiningRequests: nextCustom,
          guestCompensationRefundRequests: nextComp,
          guestComplaints: nextComplaints,
          guestLostReports: nextLost,
          guestIncidents: nextIncidents,
          frontDeskMessages: nextMsgs,
        };
      });
      notify('Thank you for rating our service!');
    },
    [notify, state.items],
  );

  const submitCustomDiningRequest = useCallback<DemoApi['submitCustomDiningRequest']>(
    (input) => {
      const ref = nextRef('FB', input.room);
      const id = uid();
      const createdAt = new Date().toISOString();
      const newCustomItem: CustomDiningRequest = {
        id,
        ref,
        room: input.room,
        guestName: input.guestName,
        dishName: input.dishName,
        description: input.description,
        cuisine: input.cuisine,
        specialPreferences: input.specialPreferences,
        spiceLevel: input.spiceLevel,
        dietaryPreference: input.dietaryPreference,
        allergiesToAvoid: input.allergiesToAvoid,
        servings: input.servings,
        deliveryTimePreference: input.deliveryTimePreference,
        additionalInstructions: input.additionalInstructions,
        imageUrl: input.imageUrl,
        status: 'Submitted',
        createdAt,
        history: [{ at: createdAt, status: 'Submitted', note: 'Custom food request submitted by guest', staff: 'Guest' }],
      };

      const taskFloor = input.room ? parseInt(input.room[0], 10) || 1 : undefined;
      const workItem: WorkItem = {
        id,
        title: `Custom Dish: ${input.dishName || input.cuisine + ' dish'}`,
        meta: `Custom Dining · ${input.cuisine} (${input.dietaryPreference}) · Room ${input.room}`,
        status: 'Submitted',
        chip: 'Kitchen Review Needed',
        tone: 'warning',
        room: input.room,
        floor: taskFloor,
        location: `Room ${input.room}`,
        guest: true,
        category: 'room_service',
        description: `Custom Food Request (${ref}):\n${input.description}\nCuisine: ${input.cuisine} | Spice: ${input.spiceLevel} | Servings: ${input.servings}\nDietary: ${input.dietaryPreference}${input.allergiesToAvoid ? ` | Avoid: ${input.allergiesToAvoid}` : ''}\nDelivery: ${input.deliveryTimePreference}${input.additionalInstructions ? `\nInstructions: ${input.additionalInstructions}` : ''}`,
        priority: 'normal',
        ref,
        createdAt,
        customDiningId: id,
        history: [{ at: createdAt, status: 'Submitted', note: 'Awaiting Kitchen / F&B review & pricing' }],
      };

      setState((prev) => ({
        ...prev,
        customDiningRequests: [newCustomItem, ...(prev.customDiningRequests ?? [])],
        items: {
          ...prev.items,
          department_dispatcher_supervisor: [workItem, ...(prev.items.department_dispatcher_supervisor ?? [])],
          department_dispatcher: [workItem, ...(prev.items.department_dispatcher ?? [])],
          task_fulfiller: [workItem, ...(prev.items.task_fulfiller ?? [])],
        },
        feed: [
          { id: uid(), at: createdAt, role: 'Kitchen Expediter', text: `New Custom Dish Request ${ref} submitted by Room ${input.room} (${input.guestName})` },
          ...prev.feed,
        ].slice(0, 30),
      }));

      notify(`Custom food request ${ref} submitted to Chef & Kitchen team.`);
      return ref;
    },
    [notify],
  );

  const reviewCustomDishRequest = useCallback<DemoApi['reviewCustomDishRequest']>(
    (id, action, payload) => {
      const at = nowLabel();
      let nextStatus: CustomDiningStatus = 'Under Kitchen Review';
      let statusNote = '';

      if (action === 'quote') {
        nextStatus = 'Price Quoted';
        statusNote = `Price quoted: ₹${payload.price} · Est. Prep: ${payload.prepTime || '30-40 mins'}`;
      } else if (action === 'reject') {
        nextStatus = 'Rejected';
        statusNote = `Kitchen unavailable: ${payload.kitchenNote}`;
      } else if (action === 'clarify') {
        nextStatus = 'Clarification Requested';
        statusNote = `Kitchen question: ${payload.kitchenNote}`;
      }

      setState((prev) => {
        const nextCustom = (prev.customDiningRequests ?? []).map((item) => {
          if (item.id === id || item.ref === id) {
            return {
              ...item,
              status: nextStatus,
              quotedPrice: payload.price !== undefined ? payload.price : item.quotedPrice,
              quotedPrepTime: payload.prepTime || item.quotedPrepTime,
              kitchenNote: payload.kitchenNote,
              internalKitchenNote: payload.internalNote || item.internalKitchenNote,
              history: [...(item.history ?? []), { at, status: nextStatus, note: statusNote, staff: 'Executive Chef Anand' }],
            };
          }
          return item;
        });

        // Sync with WorkItems
        const nextItems = { ...prev.items };
        for (const role of Object.keys(nextItems) as RoleId[]) {
          if (nextItems[role]) {
            nextItems[role] = nextItems[role].map((wi) => {
              if (wi.id === id || wi.ref === id || wi.customDiningId === id) {
                return {
                  ...wi,
                  status: nextStatus,
                  chip: nextStatus === 'Price Quoted' ? `Quoted ₹${payload.price}` : nextStatus,
                  tone: nextStatus === 'Rejected' ? 'danger' : nextStatus === 'Price Quoted' ? 'warning' : 'info',
                  amount: payload.price !== undefined ? payload.price : wi.amount,
                  notes: payload.kitchenNote ? `Kitchen: ${payload.kitchenNote}` : wi.notes,
                  history: [...(wi.history ?? []), { at, status: nextStatus, note: statusNote }],
                };
              }
              return wi;
            });
          }
        }

        return {
          ...prev,
          customDiningRequests: nextCustom,
          items: nextItems,
          feed: [
            { id: uid(), at, role: 'Kitchen Expediter', text: `Custom Request ${id}: ${statusNote}` },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      if (action === 'quote') {
        notify(`Quote of ₹${payload.price} sent to guest for custom dish.`);
      } else if (action === 'reject') {
        notify(`Custom food request declined with reason provided.`);
      } else {
        notify(`Clarification question sent to guest.`);
      }
    },
    [notify],
  );

  const guestApproveCustomDiningQuote = useCallback<DemoApi['guestApproveCustomDiningQuote']>(
    (id, approved) => {
      const at = nowLabel();
      const nextStatus: CustomDiningStatus = approved ? 'In Preparation' : 'Cancelled';
      const note = approved ? 'Guest approved quoted price. Sent to kitchen for preparation.' : 'Guest declined quoted price.';

      setState((prev) => {
        let matchingReq: CustomDiningRequest | undefined;
        const nextCustom = (prev.customDiningRequests ?? []).map((item) => {
          if (item.id === id || item.ref === id) {
            matchingReq = item;
            return {
              ...item,
              status: nextStatus,
              history: [...(item.history ?? []), { at, status: nextStatus, note, staff: 'Guest' }],
            };
          }
          return item;
        });

        const nextItems = { ...prev.items };
        for (const role of Object.keys(nextItems) as RoleId[]) {
          if (nextItems[role]) {
            nextItems[role] = nextItems[role].map((wi) => {
              if (wi.id === id || wi.ref === id || wi.customDiningId === id) {
                return {
                  ...wi,
                  status: nextStatus === 'In Preparation' ? 'In Progress' : 'Cancelled',
                  chip: nextStatus === 'In Preparation' ? 'Cooking in Kitchen' : 'Cancelled by Guest',
                  tone: nextStatus === 'In Preparation' ? 'info' : 'danger',
                  history: [...(wi.history ?? []), { at, status: nextStatus, note }],
                };
              }
              return wi;
            });
          }
        }

        // If approved, post to folio
        let nextFolios = prev.folios;
        if (approved && matchingReq && matchingReq.quotedPrice) {
          const room = matchingReq.room;
          const price = matchingReq.quotedPrice;
          const dishName = matchingReq.dishName || `${matchingReq.cuisine} Custom Dish`;
          nextFolios = {
            ...prev.folios,
            [room]: [
              ...(prev.folios[room] ?? []),
              { id: `fo-custom-${matchingReq.id}`, label: `Custom Dining · ${dishName} (${matchingReq.ref})`, amount: price, date: at },
            ],
          };
        }

        return {
          ...prev,
          customDiningRequests: nextCustom,
          items: nextItems,
          folios: nextFolios,
          feed: [
            { id: uid(), at, role: 'Guest Portal', text: `Custom dish ${matchingReq?.ref ?? id}: ${note}` },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      if (approved) {
        notify('Order confirmed! The kitchen has begun preparing your custom dish.');
      } else {
        notify('Custom dish request cancelled.');
      }
    },
    [notify],
  );

  const guestReplyCustomDiningClarification = useCallback<DemoApi['guestReplyCustomDiningClarification']>(
    (id, reply) => {
      const at = nowLabel();
      setState((prev) => {
        const nextCustom = (prev.customDiningRequests ?? []).map((item) => {
          if (item.id === id || item.ref === id) {
            return {
              ...item,
              guestClarificationReply: reply,
              status: 'Under Kitchen Review' as CustomDiningStatus,
              history: [...(item.history ?? []), { at, status: 'Under Kitchen Review' as CustomDiningStatus, note: `Guest reply: "${reply}"`, staff: 'Guest' }],
            };
          }
          return item;
        });

        const nextItems = { ...prev.items };
        for (const role of Object.keys(nextItems) as RoleId[]) {
          if (nextItems[role]) {
            nextItems[role] = nextItems[role].map((wi) => {
              if (wi.id === id || wi.ref === id || wi.customDiningId === id) {
                return {
                  ...wi,
                  status: 'Under Kitchen Review',
                  chip: 'Guest Replied',
                  tone: 'info',
                  notes: `${wi.notes || ''}\nGuest clarification: "${reply}"`,
                  history: [...(wi.history ?? []), { at, status: 'Under Kitchen Review', note: `Guest clarified: "${reply}"` }],
                };
              }
              return wi;
            });
          }
        }

        return {
          ...prev,
          customDiningRequests: nextCustom,
          items: nextItems,
          feed: [
            { id: uid(), at, role: 'Guest Portal', text: `Guest clarified requirements for custom dish ${id}` },
            ...prev.feed,
          ].slice(0, 30),
        };
      });
      notify('Clarification sent to kitchen.');
    },
    [notify],
  );

  const updateCustomDiningStatus = useCallback<DemoApi['updateCustomDiningStatus']>(
    (id, nextStatus) => {
      const at = nowLabel();
      const completedAt = ['Delivered', 'Completed'].includes(nextStatus) ? at : undefined;

      setState((prev) => {
        const nextCustom = (prev.customDiningRequests ?? []).map((item) => {
          if (item.id === id || item.ref === id) {
            return {
              ...item,
              status: nextStatus,
              completedAt: completedAt || item.completedAt,
              history: [...(item.history ?? []), { at, status: nextStatus, staff: 'F&B Team' }],
            };
          }
          return item;
        });

        const workStatus = ['Delivered', 'Completed'].includes(nextStatus) ? 'Completed' : nextStatus === 'In Preparation' ? 'In Progress' : nextStatus;
        const nextItems = { ...prev.items };
        for (const role of Object.keys(nextItems) as RoleId[]) {
          if (nextItems[role]) {
            nextItems[role] = nextItems[role].map((wi) => {
              if (wi.id === id || wi.ref === id || wi.customDiningId === id) {
                return {
                  ...wi,
                  status: workStatus,
                  chip: nextStatus,
                  tone: ['Delivered', 'Completed'].includes(nextStatus) ? 'success' : 'info',
                  history: [...(wi.history ?? []), { at, status: workStatus }],
                };
              }
              return wi;
            });
          }
        }

        return {
          ...prev,
          customDiningRequests: nextCustom,
          items: nextItems,
          feed: [
            { id: uid(), at, role: 'F&B Dispatcher', text: `Custom dish ${id} status: ${nextStatus}` },
            ...prev.feed,
          ].slice(0, 30),
        };
      });
      notify(`Custom dish status updated to ${nextStatus}.`);
    },
    [notify],
  );

  const submitCompensationRefundRequest = useCallback<DemoApi['submitCompensationRefundRequest']>(
    (input) => {
      const ref = nextRef('REF', input.room);
      const id = uid();
      const createdAt = new Date().toISOString();
      const newRequest: CompensationRefundRequest = {
        id,
        ref,
        room: input.room,
        guestName: input.guestName,
        bookingRef: input.bookingRef || `BK-${input.room}-01`,
        category: input.category,
        relatedServiceOrTransaction: input.relatedServiceOrTransaction,
        amountRequested: input.amountRequested,
        reason: input.reason,
        explanation: input.explanation,
        incidentDate: input.incidentDate,
        preferredResolution: input.preferredResolution,
        attachments: input.attachments,
        additionalInstructions: input.additionalInstructions,
        status: 'Submitted',
        createdAt,
        history: [{
          at: createdAt,
          status: 'Submitted',
          note: input.source
            ? `Logged in-person at Front Desk counter: ${input.category}`
            : `Compensation/refund request submitted: ${input.category}`,
          staff: input.source ? 'Front Desk · Sunita Patel' : 'Guest',
        }],
      };

      const taskFloor = input.room ? parseInt(input.room[0], 10) || 1 : undefined;
      const workItem: WorkItem = {
        id,
        title: `${input.category} (${ref})`,
        meta: `Front Desk · ${input.category} · Room ${input.room} · ${input.amountRequested ? `₹${input.amountRequested}` : 'Amount TBD'}`,
        status: 'Submitted',
        chip: 'Under Review',
        tone: 'warning',
        room: input.room,
        floor: taskFloor,
        location: `Room ${input.room}`,
        guest: true,
        category: 'front_desk',
        description: `Compensation/Refund Request (${ref}):\nCategory: ${input.category}\nReason: ${input.reason}\nExplanation: ${input.explanation}\nAmount Requested: ${input.amountRequested ? `₹${input.amountRequested}` : 'Not specified'}\nPreferred Resolution: ${input.preferredResolution || 'Not specified'}${input.relatedServiceOrTransaction ? `\nRelated Transaction: ${input.relatedServiceOrTransaction}` : ''}`,
        priority: 'normal',
        ref,
        createdAt,
        compensationRefundId: id,
        amount: input.amountRequested,
        history: [{ at: createdAt, status: 'Submitted', note: input.source ? 'Logged in-person by Front Desk' : 'Submitted to Front Desk Duty Team' }],
      };

      setState((prev) => ({
        ...prev,
        guestCompensationRefundRequests: [newRequest, ...(prev.guestCompensationRefundRequests ?? [])],
        items: {
          ...prev.items,
          front_desk_coordinator: [workItem, ...(prev.items.front_desk_coordinator ?? [])],
        },
        feed: [
          {
            id: uid(),
            at: createdAt,
            role: 'Front Desk',
            text: input.source
              ? `In-person financial claim ${ref} logged for Room ${input.room} (${input.guestName})`
              : `New ${input.category} ${ref} logged for Room ${input.room} (${input.guestName})`,
          },
          ...prev.feed,
        ].slice(0, 30),
      }));

      notify(input.source ? `In-person claim ${ref} logged for Room ${input.room}.` : `Compensation & refund request ${ref} submitted to Front Desk team.`);
      return ref;
    },
    [notify],
  );

  const reviewCompensationRefundRequest = useCallback<DemoApi['reviewCompensationRefundRequest']>(
    (id, action, payload) => {
      const at = nowLabel();
      let nextStatus: CompensationRefundStatus = 'Under Review';
      let statusNote = '';

      if (action === 'approve') {
        nextStatus = 'Approved';
        statusNote = `Approved for ₹${payload.approvedAmount || 0}. ${payload.guestResponse}`;
      } else if (action === 'partially_approve') {
        nextStatus = 'Partially Approved';
        statusNote = `Partially approved for ₹${payload.approvedAmount || 0}. ${payload.guestResponse}`;
      } else if (action === 'reject') {
        nextStatus = 'Rejected';
        statusNote = `Request rejected: ${payload.guestResponse}`;
      } else if (action === 'request_info') {
        nextStatus = 'Additional Information Required';
        statusNote = `Information requested: ${payload.guestResponse}`;
      } else if (action === 'process') {
        nextStatus = 'Processing';
        statusNote = `Payment/settlement processing. ${payload.guestResponse}`;
      } else if (action === 'resolve') {
        nextStatus = 'Resolved';
        statusNote = `Resolved & completed. Resolution details: ${payload.resolutionDetails || payload.guestResponse}`;
      }

      setState((prev) => {
        const nextRequests = (prev.guestCompensationRefundRequests ?? []).map((item) => {
          if (item.id === id || item.ref === id) {
            return {
              ...item,
              status: nextStatus,
              approvedAmount: payload.approvedAmount !== undefined ? payload.approvedAmount : item.approvedAmount,
              staffResponse: payload.guestResponse,
              internalStaffNote: payload.internalNote || item.internalStaffNote,
              resolutionDetails: payload.resolutionDetails || item.resolutionDetails,
              resolvedAt: nextStatus === 'Resolved' ? at : item.resolvedAt,
              resolvedBy: nextStatus === 'Resolved' ? 'Front Desk Coordinator' : item.resolvedBy,
              updatedAt: at,
              history: [...(item.history ?? []), { at, status: nextStatus, note: statusNote, staff: 'Front Desk Coordinator' }],
            };
          }
          return item;
        });

        // Sync with WorkItems
        const workStatus = nextStatus === 'Resolved' ? 'Completed' : nextStatus;
        const nextItems = { ...prev.items };
        for (const role of Object.keys(nextItems) as RoleId[]) {
          if (nextItems[role]) {
            nextItems[role] = nextItems[role].map((wi) => {
              if (wi.id === id || wi.ref === id || wi.compensationRefundId === id) {
                return {
                  ...wi,
                  status: workStatus,
                  chip: nextStatus,
                  tone: nextStatus === 'Resolved' ? 'success' : nextStatus === 'Rejected' ? 'danger' : nextStatus === 'Approved' || nextStatus === 'Partially Approved' ? 'info' : 'warning',
                  amount: payload.approvedAmount !== undefined ? payload.approvedAmount : wi.amount,
                  notes: payload.guestResponse ? `Staff response: ${payload.guestResponse}` : wi.notes,
                  history: [...(wi.history ?? []), { at, status: workStatus, note: statusNote }],
                };
              }
              return wi;
            });
          }
        }

        return {
          ...prev,
          guestCompensationRefundRequests: nextRequests,
          items: nextItems,
          feed: [
            { id: uid(), at, role: 'Front Desk', text: `Compensation request ${id} updated: ${nextStatus}` },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      notify(`Compensation & refund request updated to "${nextStatus}".`);
    },
    [notify],
  );

  const guestProvideAdditionalRefundInfo = useCallback<DemoApi['guestProvideAdditionalRefundInfo']>(
    (id, additionalInfo) => {
      const at = nowLabel();
      setState((prev) => {
        const nextRequests = (prev.guestCompensationRefundRequests ?? []).map((item) => {
          if (item.id === id || item.ref === id) {
            return {
              ...item,
              additionalInfoProvided: additionalInfo,
              status: 'Under Review' as CompensationRefundStatus,
              updatedAt: at,
              history: [...(item.history ?? []), { at, status: 'Under Review' as CompensationRefundStatus, note: `Guest provided additional information: "${additionalInfo}"`, staff: 'Guest' }],
            };
          }
          return item;
        });

        const nextItems = { ...prev.items };
        for (const role of Object.keys(nextItems) as RoleId[]) {
          if (nextItems[role]) {
            nextItems[role] = nextItems[role].map((wi) => {
              if (wi.id === id || wi.ref === id || wi.compensationRefundId === id) {
                return {
                  ...wi,
                  status: 'Under Review',
                  chip: 'Info Provided',
                  tone: 'info',
                  notes: `${wi.notes || ''}\nGuest added info: "${additionalInfo}"`,
                  history: [...(wi.history ?? []), { at, status: 'Under Review', note: `Guest submitted additional information` }],
                };
              }
              return wi;
            });
          }
        }

        return {
          ...prev,
          guestCompensationRefundRequests: nextRequests,
          items: nextItems,
          feed: [
            { id: uid(), at, role: 'Guest Portal', text: `Guest submitted additional details for refund request ${id}` },
            ...prev.feed,
          ].slice(0, 30),
        };
      });
      notify('Additional information submitted to Front Desk.');
    },
    [notify],
  );

  const disputeFolioCharge = useCallback<DemoApi['disputeFolioCharge']>(
    (room, lineId, reason) => {
      setState((prev) => {
        const line = (prev.folios[room] ?? []).find((l) => l.id === lineId);
        if (!line) return prev;
        const ref = nextRef('TSK', room);
        const disputeItem: WorkItem = {
          id: uid(),
          title: `Folio dispute · ${line.label}`,
          meta: `Requested by guest · Room ${room} · Card •••• 4242`,
          status: 'Pending approval',
          chip: 'Awaiting review',
          tone: 'warning',
          amount: line.amount,
          room,
          guest: true,
          category: 'folio',
          description: reason,
          ref,
          createdAt: nowLabel(),
          history: [{ at: nowLabel(), status: 'Pending approval', note: reason }],
        };
        return {
          ...prev,
          folios: {
            ...prev.folios,
            [room]: prev.folios[room].map((l) => (l.id === lineId ? { ...l, disputed: true, disputeReason: reason } : l)),
          },
          feed: [
            { id: uid(), at: nowLabel(), role: 'Guest Portal', text: `Dispute opened · ${line.label} · Room ${room}` },
            ...prev.feed,
          ].slice(0, 30),
        };
      });
      notify('Dispute sent to Front Desk');
    },
    [notify],
  );

  const claimLostItem = useCallback<DemoApi['claimLostItem']>(
    (room, itemId) => {
      const mode = lostFoundBackendModeRef.current;
      if (mode === 'guest') {
        void claimMyGuestFoundItem(itemId)
          .then(() => fetchMyGuestLostFound())
          .then((overview) => {
            if (overview) {
              setState((prev) => ({
                ...prev,
                lostFound: overview.foundItems,
                lostFoundRestrictedCount: overview.restrictedCount,
              }));
            }
            notify('Claim sent to Front Desk for verification');
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error && err.message ? err.message : 'Unable to submit claim.';
            notify(msg);
          });
        return;
      }

      setState((prev) => {
        const found = (prev.lostFound ?? []).find((l) => l.id === itemId);
        if (!found || found.sensitive || found.claimed) return prev;
        const caseItem: WorkItem = {
          id: uid(),
          title: `Lost & found claim · ${found.name}`,
          meta: `Found ${found.foundLocation} · ${found.foundDate} · Owner: Front Desk`,
          status: 'Open',
          chip: 'Claim submitted',
          tone: 'warning',
          room,
          guest: true,
          category: 'lost_found',
          ref: nextRef('LF', room),
          createdAt: nowLabel(),
          history: [{ at: nowLabel(), status: 'Open' }],
        };
        return {
          ...prev,
          lostFound: prev.lostFound.map((l) => (l.id === itemId ? { ...l, claimed: true, claimedRoom: room } : l)),
          items: { ...prev.items, front_desk_coordinator: [caseItem, ...prev.items.front_desk_coordinator] },
          feed: [
            { id: uid(), at: nowLabel(), role: 'Guest Portal', text: `Lost & found claim · ${found.name} · Room ${room}` },
            ...prev.feed,
          ].slice(0, 30),
        };
      });
      notify('Claim sent to Front Desk for verification');
    },
    [notify, nextRef],
  );

  const addLostFoundItem = useCallback<DemoApi['addLostFoundItem']>(
    (item) => {
      const mode = lostFoundBackendModeRef.current;
      if (mode === 'staff') {
        void createHotelFoundItem(currentHotelSlugRef.current, {
          name: item.name,
          category: item.category,
          foundLocation: item.foundLocation,
          foundDate: item.foundDate,
          sensitive: item.sensitive,
          photo: item.sensitive ? undefined : item.photo,
          loggedBy: 'Front Desk',
        })
          .then((saved) => {
            setState((prev) => ({
              ...prev,
              lostFound: [saved, ...(prev.lostFound ?? []).filter((l) => l.id !== saved.id)],
              feed: [
                {
                  id: uid(),
                  at: nowLabel(),
                  role: 'Front Desk',
                  text: saved.sensitive
                    ? `Restricted item logged · ${saved.name} · hidden from guests`
                    : `Found item logged · ${saved.name} · now visible in Guest Lost & Found`,
                },
                ...prev.feed,
              ].slice(0, 30),
            }));
            notify(
              saved.sensitive
                ? 'Logged as restricted · guests are told to ask Front Desk'
                : 'Item published to Guest Lost & Found',
            );
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error && err.message ? err.message : 'Unable to save found item.';
            notify(msg);
          });
        return;
      }

      const entry: LostFoundItem = {
        ...item,
        id: `lf-${uid()}`,
        // sensitive items never carry a guest-visible photo
        photo: item.sensitive ? undefined : item.photo,
        loggedBy: 'Front Desk',
      };
      setState((prev) => ({
        ...prev,
        lostFound: [entry, ...prev.lostFound],
        feed: [
          {
            id: uid(),
            at: nowLabel(),
            role: 'Front Desk',
            text: item.sensitive
              ? `Restricted item logged · ${item.name} · hidden from guests`
              : `Found item logged · ${item.name} · now visible in Guest Lost & Found`,
          },
          ...prev.feed,
        ].slice(0, 30),
      }));
      notify(item.sensitive ? 'Logged as restricted · guests are told to ask Front Desk' : 'Item published to Guest Lost & Found');
    },
    [notify],
  );

  const syncLostFound = useCallback<DemoApi['syncLostFound']>(
    async (mode, slugOverride) => {
      const targetSlug = (slugOverride || currentHotelSlugRef.current || '').trim();
      const overview =
        mode === 'guest'
          ? await fetchMyGuestLostFound()
          : targetSlug
            ? await fetchHotelLostFound(targetSlug)
            : null;
      if (overview === null) {
        return;
      }
      lostFoundBackendModeRef.current = mode;
      setLostFoundBackendMode(mode);
      setState((prev) => ({
        ...prev,
        lostFound: overview.foundItems ?? [],
        lostFoundClaims: overview.claims ?? [],
        guestLostReports: overview.lostReports ?? [],
        lostFoundRestrictedCount: overview.restrictedCount ?? 0,
      }));
    },
    [],
  );

  const updateLostFoundItemStatus = useCallback<DemoApi['updateLostFoundItemStatus']>(
    (itemId, lifecycleStatus) => {
      const mode = lostFoundBackendModeRef.current;
      if (mode === 'staff') {
        setState((prev) => ({
          ...prev,
          lostFound: (prev.lostFound ?? []).map((i) =>
            i.id === itemId
              ? {
                  ...i,
                  lifecycleStatus,
                  ...(lifecycleStatus === 'Unclaimed' || lifecycleStatus === 'Logged / Published'
                    ? { claimed: false, claimedRoom: undefined, claimedByName: undefined }
                    : lifecycleStatus === 'Claimed' || lifecycleStatus === 'Verified & Returned to Guest'
                      ? { claimed: true }
                      : {}),
                }
              : i,
          ),
        }));
        void updateHotelFoundItemStatus(currentHotelSlugRef.current, itemId, lifecycleStatus)
          .then(() => fetchHotelLostFound(currentHotelSlugRef.current))
          .then((overview) => {
            if (overview) {
              setState((prev) => ({
                ...prev,
                lostFound: overview.foundItems ?? [],
                lostFoundClaims: overview.claims ?? [],
                guestLostReports: overview.lostReports ?? [],
                lostFoundRestrictedCount: overview.restrictedCount ?? 0,
              }));
            }
            notify(`Item status updated to ${lifecycleStatus}`);
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error && err.message ? err.message : 'Unable to update item status.';
            notify(msg);
          });
        return;
      }

      setState((prev) => ({
        ...prev,
        lostFound: (prev.lostFound ?? lostFoundSeed).map((i) =>
          i.id === itemId
            ? {
                ...i,
                lifecycleStatus,
                ...(lifecycleStatus === 'Unclaimed' || lifecycleStatus === 'Logged / Published'
                  ? { claimed: false, claimedRoom: undefined, claimedByName: undefined }
                  : lifecycleStatus === 'Claimed' || lifecycleStatus === 'Verified & Returned to Guest'
                    ? { claimed: true }
                    : {}),
              }
            : i,
        ),
      }));
      notify(`Item status updated to ${lifecycleStatus}`);
    },
    [notify],
  );

  const releaseLostFoundClaim = useCallback<DemoApi['releaseLostFoundClaim']>(
    (claimId) => {
      const mode = lostFoundBackendModeRef.current;
      if (mode === 'staff') {
        setState((prev) => {
          const targetClaim = (prev.lostFoundClaims ?? []).find((c) => c.id === claimId);
          return {
            ...prev,
            lostFoundClaims: (prev.lostFoundClaims ?? []).map((c) =>
              c.id === claimId ? { ...c, status: 'released' as const } : c,
            ),
            lostFound: targetClaim
              ? (prev.lostFound ?? []).map((item) =>
                  item.id === targetClaim.itemId
                    ? { ...item, claimed: true, lifecycleStatus: 'Claimed' as const }
                    : item,
                )
              : prev.lostFound,
          };
        });
        void releaseHotelLostFoundClaim(currentHotelSlugRef.current, claimId)
          .then(() => fetchHotelLostFound(currentHotelSlugRef.current))
          .then((overview) => {
            if (overview) {
              setState((prev) => ({
                ...prev,
                lostFound: overview.foundItems ?? [],
                lostFoundClaims: overview.claims ?? [],
                guestLostReports: overview.lostReports ?? [],
                lostFoundRestrictedCount: overview.restrictedCount ?? 0,
              }));
            }
            notify('Claim approved');
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error && err.message ? err.message : 'Unable to approve claim.';
            notify(msg);
          });
        return;
      }

      setState((prev) => {
        const targetClaim = (prev.lostFoundClaims ?? []).find((c) => c.id === claimId);
        return {
          ...prev,
          lostFoundClaims: (prev.lostFoundClaims ?? []).map((c) =>
            c.id === claimId ? { ...c, status: 'released' as const } : c,
          ),
          lostFound: targetClaim
            ? (prev.lostFound ?? []).map((item) =>
                item.id === targetClaim.itemId
                  ? { ...item, claimed: true, lifecycleStatus: 'Claimed' as const }
                  : item,
              )
            : prev.lostFound,
        };
      });
      notify('Claim approved');
    },
    [notify],
  );

  const deleteLostFoundItem = useCallback<DemoApi['deleteLostFoundItem']>(
    (itemId) => {
      const mode = lostFoundBackendModeRef.current;
      if (mode === 'staff') {
        void deleteHotelFoundItem(currentHotelSlugRef.current, itemId)
          .then(() => {
            setState((prev) => ({
              ...prev,
              lostFound: (prev.lostFound ?? []).filter((i) => i.id !== itemId),
              lostFoundClaims: (prev.lostFoundClaims ?? []).filter((c) => c.itemId !== itemId),
            }));
            notify('Lost & found item removed');
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error && err.message ? err.message : 'Unable to remove item.';
            notify(msg);
          });
        return;
      }

      setState((prev) => ({
        ...prev,
        lostFound: (prev.lostFound ?? lostFoundSeed).filter((i) => i.id !== itemId),
      }));
      notify('Lost & found item removed');
    },
    [notify],
  );

  const updateGuestLostReportStatus = useCallback<DemoApi['updateGuestLostReportStatus']>(
    (reportId, status, staffNotes) => {
      const mode = lostFoundBackendModeRef.current;
      const timestamp = nowLabel();
      const timelineStatus =
        status === 'Item Found' || status === 'Verification Pending' || status === 'Returned to Guest'
          ? 'Item Found'
          : status === 'Not Found' || status === 'Closed'
            ? 'Not Found'
            : status === 'Under Investigation'
              ? 'Searching'
              : 'Reported';
      if (mode === 'staff') {
        setState((prev) => ({
          ...prev,
          guestLostReports: (prev.guestLostReports ?? []).map((r) =>
            r.id === reportId
              ? {
                  ...r,
                  status,
                  staffNotes: staffNotes !== undefined ? staffNotes : r.staffNotes,
                  history: [...(r.history ?? []), { at: timestamp, status: timelineStatus, note: staffNotes || 'Status updated by Front Desk' }],
                }
              : r,
          ),
        }));
        void updateHotelGuestLostReport(currentHotelSlugRef.current, reportId, { status, staffNotes })
          .then((updated) => {
            setState((prev) => ({
              ...prev,
              guestLostReports: (prev.guestLostReports ?? []).map((r) =>
                r.id === reportId ? updated : r,
              ),
            }));
            notify(`Missing report ${updated.ref} updated to ${updated.status}`);
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error && err.message ? err.message : 'Unable to update report.';
            notify(msg);
          });
        return;
      }

      setState((prev) => ({
        ...prev,
        guestLostReports: (prev.guestLostReports ?? []).map((r) =>
          r.id === reportId
              ? {
                  ...r,
                  status,
                  staffNotes: staffNotes ?? r.staffNotes,
                  history: [...r.history, { at: timestamp, status: timelineStatus, note: staffNotes || 'Updated by Front Desk' }],
                }
            : r,
        ),
      }));
      notify(`Missing report updated to ${status}`);
    },
    [notify],
  );

  const deleteGuestLostReport = useCallback<DemoApi['deleteGuestLostReport']>(
    async (reportId) => {
      const mode = lostFoundBackendModeRef.current;
      if (mode === 'staff') {
        try {
          await deleteHotelGuestLostReport(currentHotelSlugRef.current, reportId);
          setState((prev) => ({
            ...prev,
            guestLostReports: (prev.guestLostReports ?? []).filter((r) => r.id !== reportId),
          }));
          notify('Missing report permanently deleted');
        } catch (err: unknown) {
          const msg = err instanceof Error && err.message ? err.message : 'Unable to delete missing report.';
          notify(msg);
          throw err;
        }
        return;
      }

      setState((prev) => ({
        ...prev,
        guestLostReports: (prev.guestLostReports ?? []).filter((r) => r.id !== reportId),
      }));
      notify('Missing report deleted');
    },
    [notify],
  );

  const expressCheckout = useCallback<DemoApi['expressCheckout']>(
    (room, guestName) => {
      const turnoverItem: WorkItem = {
        id: uid(),
        title: `Checkout turnover · Room ${room}`,
        meta: `Housekeeping · Floor ${room[0]} · Checkout turnover`,
        status: 'Assigned',
        chip: 'Due in 30m',
        tone: 'warning',
        room,
      };
      void checkoutGuestPortalSession().catch(() => {});
      setState((prev) => ({
        ...prev,
        revokedRooms: prev.revokedRooms.includes(room) ? prev.revokedRooms : [...prev.revokedRooms, room],
        frontDesk: markCheckedOut(prev.frontDesk, room),
        customRooms: (prev.customRooms ?? []).map((r) =>
          r.no === room
            ? {
                ...r,
                occupied: false,
                readiness: 'dirty',
                badgeStatus: 'READY',
                guestName: undefined,
                guestPhone: undefined,
                guestEmail: undefined,
                bookingRef: undefined,
              }
            : r,
        ),
        items: { ...prev.items, task_fulfiller: [turnoverItem, ...prev.items.task_fulfiller] },
        feed: [
          { id: uid(), at: nowLabel(), role: 'Front Desk', text: `Express checkout · ${guestName} · Room ${room} · QR session revoked` },
          ...prev.feed,
        ].slice(0, 30),
      }));
      notify(`Checked out · Room ${room} session revoked`);
    },
    [notify],
  );

  const fdAction = useCallback<DemoApi['fdAction']>(
    (fn) => {
      const result = fn(stateRef.current);
      if ('error' in result) {
        notify(result.error);
        return result.error;
      }
      setState(result.next);
      notify(result.message);
      return null;
    },
    [notify],
  );

  const toggleStaffStatus = useCallback<DemoApi['toggleStaffStatus']>(
    (id) => {
      const staff = stateRef.current.staffAccounts?.find((s) => s.id === id);
      if (!staff) return;
      const nextStatus = staff.status === 'active' ? 'inactive' : 'active';
      setState((prev) => ({
        ...prev,
        staffAccounts: (prev.staffAccounts ?? []).map((s) => (s.id === id ? { ...s, status: nextStatus } : s)),
      }));
      recordAuditEvent({
        actor: 'Rajesh Sharma',
        actorRole: 'Platform Administrator',
        action: `Staff account status changed to ${nextStatus}`,
        category: 'Access',
        resource: `${staff.employeeId} · ${staff.name}`,
        outcome: 'success',
        details: `Role: ${roleById[staff.roleId]?.name} · Department: ${staff.department}`,
      });
      notify(`${staff.name} is now ${nextStatus}`);
    },
    [notify, recordAuditEvent],
  );

  const updateStaffRole = useCallback<DemoApi['updateStaffRole']>(
    (id, roleId, department, floorZone, shift) => {
      const staff = stateRef.current.staffAccounts?.find((s) => s.id === id);
      if (!staff) return;
      setState((prev) => ({
        ...prev,
        staffAccounts: (prev.staffAccounts ?? []).map((s) =>
          s.id === id ? { ...s, roleId, department, floorZone, shift } : s,
        ),
      }));
      recordAuditEvent({
        actor: 'Rajesh Sharma',
        actorRole: 'Platform Administrator',
        action: `Staff role & scopes updated`,
        category: 'Access',
        resource: `${staff.employeeId} · ${staff.name}`,
        outcome: 'success',
        details: `New Role: ${roleById[roleId]?.name} · Dept: ${department} · Scope: ${floorZone} · Shift: ${shift}`,
      });
      notify(`Permissions updated for ${staff.name}`);
    },
    [notify, recordAuditEvent],
  );

  const addStaffAccount = useCallback<DemoApi['addStaffAccount']>(
    (account) => {
      const newStaff: StaffAccount = {
        ...account,
        id: `usr-${Date.now()}`,
        createdAt: new Date().toISOString().slice(0, 10),
        lastActive: 'Just added',
      };
      setState((prev) => ({
        ...prev,
        staffAccounts: [newStaff, ...(prev.staffAccounts ?? [])],
      }));
      recordAuditEvent({
        actor: 'Rajesh Sharma',
        actorRole: 'Platform Administrator',
        action: `New staff account provisioned`,
        category: 'Access',
        resource: `${newStaff.employeeId} · ${newStaff.name}`,
        outcome: 'success',
        details: `Role: ${roleById[newStaff.roleId]?.name} · Department: ${newStaff.department}`,
      });
      notify(`Added employee account for ${newStaff.name}`);
    },
    [notify, recordAuditEvent],
  );

  const updateWorkflowConfig = useCallback<DemoApi['updateWorkflowConfig']>(
    (partial) => {
      setState((prev) => ({
        ...prev,
        workflowConfig: { ...prev.workflowConfig, ...partial },
      }));
      recordAuditEvent({
        actor: 'Rajesh Sharma',
        actorRole: 'Platform Administrator',
        action: `Workflow & SLA configuration modified`,
        category: 'Workflow',
        resource: 'Property SLA Engine',
        outcome: 'success',
        details: `Parameters updated: ${Object.keys(partial).join(', ')}`,
      });
      notify('Workflow configuration saved');
    },
    [notify, recordAuditEvent],
  );

  const updateEventsConfig = useCallback<DemoApi['updateEventsConfig']>(
    (partial) => {
      setState((prev) => ({
        ...prev,
        eventsConfig: {
          ...(prev.eventsConfig ?? seedEventsConfig),
          ...partial,
        },
      }));
      recordAuditEvent({
        actor: 'Rajesh Sharma',
        actorRole: 'Platform Administrator',
        action: `Events & Celebrations configuration modified`,
        category: 'Workflow',
        resource: 'Events & Celebrations Service',
        outcome: 'success',
        details: `Parameters updated: ${Object.keys(partial).join(', ')}`,
      });
      notify('Events & Celebrations settings saved');
    },
    [notify, recordAuditEvent],
  );

  const revokeRoomSession = useCallback<DemoApi['revokeRoomSession']>(
    (room) => {
      setState((prev) => ({
        ...prev,
        revokedRooms: prev.revokedRooms.includes(room) ? prev.revokedRooms : [...prev.revokedRooms, room],
      }));
      recordAuditEvent({
        actor: 'Rajesh Sharma',
        actorRole: 'Platform Administrator',
        action: `Emergency QR session revoked`,
        category: 'Security',
        resource: `Room ${room} QR token`,
        outcome: 'warning',
        details: 'Instant access token invalidation applied',
      });
      notify(`Room ${room} guest QR session revoked`);
    },
    [notify, recordAuditEvent],
  );

  const restoreRoomSession = useCallback<DemoApi['restoreRoomSession']>(
    (room) => {
      setState((prev) => ({
        ...prev,
        revokedRooms: prev.revokedRooms.filter((r) => r !== room),
      }));
      recordAuditEvent({
        actor: 'Rajesh Sharma',
        actorRole: 'Platform Administrator',
        action: `QR session re-authorized`,
        category: 'Access',
        resource: `Room ${room} QR token`,
        outcome: 'success',
        details: 'Session token digest restored to active status',
      });
      notify(`Room ${room} session restored`);
    },
    [notify, recordAuditEvent],
  );

  const setIntegrationState = useCallback<DemoApi['setIntegrationState']>(
    (id, next) => {
      const name = integrationList.find((i) => i.id === id)?.name ?? id.toUpperCase();
      setState((prev) => ({
        ...prev,
        integrations: { ...prev.integrations, [id]: next },
        feed: [{ id: uid(), at: nowLabel(), role: 'Admin', text: `${name} state set to ${next}` }, ...prev.feed].slice(0, 30),
      }));
      recordAuditEvent({
        actor: 'Rajesh Sharma',
        actorRole: 'Platform Administrator',
        action: `Integration state transitioned to ${next}`,
        category: 'Integration',
        resource: `${name} Connector`,
        outcome: next === 'down' ? 'warning' : 'success',
        details: next === 'down' ? 'Fallback simulation activated' : 'Connector operational',
      });
      notify(`${name} is now ${next}`);
    },
    [notify, recordAuditEvent],
  );

  const testConnector = useCallback<DemoApi['testConnector']>(
    (id) => {
      const name = integrationList.find((i) => i.id === id)?.name ?? id.toUpperCase();
      const currentState = stateRef.current.integrations[id] ?? 'healthy';
      const latency = currentState === 'healthy' ? Math.floor(25 + Math.random() * 30) : Math.floor(180 + Math.random() * 120);
      recordAuditEvent({
        actor: 'Rajesh Sharma',
        actorRole: 'Platform Administrator',
        action: `Diagnostic ping executed: ${currentState === 'down' ? 'FAILED' : 'SUCCESS'}`,
        category: 'Integration',
        resource: `${name} Endpoint`,
        outcome: currentState === 'down' ? 'denied' : 'success',
        details: currentState === 'down' ? 'Connection refused (simulated outage)' : `Roundtrip latency: ${latency}ms`,
      });
      notify(currentState === 'down' ? `Ping failed: ${name} is DOWN` : `Ping OK: ${name} responded in ${latency}ms`);
    },
    [notify, recordAuditEvent],
  );

  const simulateTestTask = useCallback<DemoApi['simulateTestTask']>(
    (department, priority = 'normal') => {
      const testId = uid();
      const testRef = `TEST-${Math.floor(1000 + Math.random() * 9000)}`;
      const createdAt = new Date().toISOString();
      const testItem: WorkItem = {
        id: testId,
        title: `Workflow test: ${department} dispatch`,
        meta: `${department} · Triggered by Platform Admin · Ref ${testRef}`,
        status: 'Unassigned',
        chip: 'Admin test event',
        tone: 'accent',
        priority,
        createdAt,
        description: 'Simulated request to verify dual SLA timer countdown and auto-routing rules.',
        history: [{ at: createdAt, status: 'Unassigned', note: 'Injected by Platform Admin test' }],
      };
      setState((prev) => ({
        ...prev,
        items: { ...prev.items, department_dispatcher: [testItem, ...prev.items.department_dispatcher] },
        feed: [{ id: uid(), at: createdAt, role: 'Admin', text: `Test request dispatched to ${department} queue (${testRef})` }, ...prev.feed].slice(0, 30),
      }));
      recordAuditEvent({
        actor: 'Rajesh Sharma',
        actorRole: 'Platform Administrator',
        action: `Simulated workflow test request dispatched`,
        category: 'Workflow',
        resource: `${department} Dispatcher Queue`,
        outcome: 'success',
        details: `Reference: ${testRef} · Priority: ${priority}`,
      });
      notify(`Test task injected into ${department} queue (${testRef})`);
    },
    [notify, recordAuditEvent],
  );

  const syncRegisteredStaffAccounts = useCallback<DemoApi['syncRegisteredStaffAccounts']>(
    (department, staff) => {
      setState((prev) => {
        const matchesDept = (deptStr: string) => {
          const d = (deptStr || '').toLowerCase();
          if (department === 'Food & Beverages') {
            return d.includes('food') || d.includes('bev') || d.includes('dining') || d.includes('f&b');
          }
          if (department === 'Housekeeping') return d.includes('house');
          if (department === 'Wellness') return d.includes('spa') || d.includes('wellness');
          if (department === 'Maintenance & Engineering') return d.includes('maint') || d.includes('eng');
          return false;
        };
        const others = (prev.staffAccounts ?? []).filter((s) => !matchesDept(s.department));
        return {
          ...prev,
          staffAccounts: [...others, ...staff],
        };
      });
    },
    [],
  );

  const updateStaffCapacity = useCallback<DemoApi['updateStaffCapacity']>(
    (staffId, maxWorkload) => {
      const validLoad = Math.max(1, Math.min(20, Math.round(maxWorkload)));
      const staff = stateRef.current.staffAccounts?.find((s) => s.id === staffId || s.employeeId === staffId);
      if (!staff) return;

      setState((prev) => ({
        ...prev,
        staffAccounts: (prev.staffAccounts ?? []).map((s) =>
          s.id === staff.id ? { ...s, maxWorkload: validLoad } : s,
        ),
      }));

      recordAuditEvent({
        actor: 'Arjun Mehta',
        actorRole: 'Department Dispatcher',
        action: 'Employee task capacity configured',
        category: 'Workflow',
        resource: `${staff.employeeId} · ${staff.name}`,
        outcome: 'success',
        details: `Max concurrent active tasks updated: ${validLoad} (prev: ${staff.maxWorkload || 5})`,
      });

      notify(`Updated max task capacity for ${staff.name} to ${validLoad}`);
    },
    [notify, recordAuditEvent],
  );

  const reviewResourceRequest = useCallback<DemoApi['reviewResourceRequest']>(
    (requestId, action, reviewNotes) => {
      const timestamp = nowLabel();
      setState((prev) => {
        const req = (prev.resourceRequests ?? []).find((r) => r.id === requestId);
        if (!req) return prev;

        const updatedRequests = (prev.resourceRequests ?? []).map((r) =>
          r.id === requestId
            ? {
              ...r,
              status: action === 'approve' ? ('approved' as const) : ('rejected' as const),
              reviewedBy: 'Marcus Vance (Duty Manager)',
              reviewedAt: timestamp,
              reviewNotes: reviewNotes || (action === 'approve' ? 'Approved by Duty Operations' : 'Declined by Duty Operations'),
            }
            : r,
        );

        return {
          ...prev,
          resourceRequests: updatedRequests,
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'Duty Manager',
              text: `Resource request "${req.title}" was ${action === 'approve' ? 'approved' : 'rejected'}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      recordAuditEvent({
        actor: 'Marcus Vance',
        actorRole: 'Duty Manager',
        action: `Resource request ${action === 'approve' ? 'approved' : 'rejected'}`,
        category: 'Hotel',
        resource: `Request ${requestId}`,
        outcome: 'success',
        details: reviewNotes || `Decision: ${action}`,
      });

      notify(`Resource request ${action === 'approve' ? 'approved' : 'rejected'}`);
    },
    [notify, recordAuditEvent],
  );

  const createResourceRequest = useCallback<DemoApi['createResourceRequest']>(
    (request) => {
      const timestamp = nowLabel();
      const newReq: ResourceRequest = {
        ...request,
        id: `res-${Date.now()}`,
        requestedAt: `Today ${timestamp}`,
        status: 'pending',
      };

      setState((prev) => ({
        ...prev,
        resourceRequests: [newReq, ...(prev.resourceRequests ?? [])],
        feed: [
          {
            id: uid(),
            at: timestamp,
            role: 'Operations',
            text: `New ${request.category} request logged: ${request.title}`,
          },
          ...prev.feed,
        ].slice(0, 30),
      }));

      recordAuditEvent({
        actor: request.requestedBy || 'Department Manager',
        actorRole: 'Operations',
        action: 'Resource request submitted',
        category: 'Hotel',
        resource: newReq.id,
        outcome: 'success',
        details: `Category: ${request.category} · Urgency: ${request.urgency}`,
      });

      notify(`Resource request submitted for ${request.department}`);
    },
    [notify, recordAuditEvent],
  );

  const submitShiftHandover = useCallback<DemoApi['submitShiftHandover']>(
    (handover) => {
      const timestamp = nowLabel();
      const newHandover: ShiftHandover = {
        ...handover,
        id: `sho-${Date.now()}`,
        timestamp: `Today ${timestamp}`,
        status: 'submitted',
      };

      setState((prev) => ({
        ...prev,
        shiftHandovers: [newHandover, ...(prev.shiftHandovers ?? [])],
        feed: [
          {
            id: uid(),
            at: timestamp,
            role: 'Duty Manager',
            text: `Shift handover submitted by ${handover.outgoingManager} (${handover.shift} Shift)`,
          },
          ...prev.feed,
        ].slice(0, 30),
      }));

      recordAuditEvent({
        actor: handover.outgoingManager,
        actorRole: 'Duty Manager',
        action: 'Shift handover briefing submitted',
        category: 'Workflow',
        resource: newHandover.id,
        outcome: 'success',
        details: `${handover.shift} Shift · Outstanding Tasks: ${handover.outstandingTasksCount} · Unresolved: ${handover.unresolvedComplaintsCount}`,
      });

      notify(`Shift handover recorded for ${handover.incomingManager}`);
    },
    [notify, recordAuditEvent],
  );

  const acknowledgeShiftHandover = useCallback<DemoApi['acknowledgeShiftHandover']>(
    (handoverId) => {
      setState((prev) => ({
        ...prev,
        shiftHandovers: (prev.shiftHandovers ?? []).map((h) =>
          h.id === handoverId ? { ...h, status: 'acknowledged' as const } : h,
        ),
      }));

      recordAuditEvent({
        actor: 'Marcus Vance',
        actorRole: 'Duty Manager',
        action: 'Shift handover briefing acknowledged',
        category: 'Workflow',
        resource: handoverId,
        outcome: 'success',
        details: 'Incoming manager confirmed handover notes and priority actions',
      });

      notify('Shift handover acknowledged and closed');
    },
    [notify, recordAuditEvent],
  );

  const resolveComplaintCase = useCallback<DemoApi['resolveComplaintCase']>(
    (complaintId, resolutionNotes, approvedComp) => {
      const timestamp = nowLabel();
      setState((prev) => {
        const c = (prev.frontDesk?.complaints ?? []).find((x) => x.id === complaintId);
        if (!c) return prev;

        const compAmount = approvedComp !== undefined ? approvedComp : c.comp;
        const maxDutyLimit = prev.workflowConfig?.dutyManagerCompLimit || 16000;
        const withinLimit = compAmount <= maxDutyLimit;

        // Update frontDesk complaint
        const updatedComplaints = prev.frontDesk.complaints.map((item) =>
          item.id === c.id
            ? {
              ...item,
              comp: compAmount,
              compApplied: withinLimit && compAmount > 0 ? true : item.compApplied,
              managerNotes: resolutionNotes,
            }
            : item,
        );

        // Update manager alert item in items.general_manager
        const updatedMgrItems = (prev.items.general_manager ?? []).map((item) => {
          if (item.id === c.managerItemId || item.room === c.room) {
            return {
              ...item,
              status: 'Resolved' as const,
              chip: 'Resolved by GM',
              tone: 'success' as const,
              history: [
                ...(item.history ?? []),
                {
                  at: timestamp,
                  status: 'Resolved',
                  note: `Resolved: ${resolutionNotes}${compAmount > 0 ? ` · ₹${compAmount.toLocaleString('en-IN')} credit authorized` : ''}`,
                },
              ],
            };
          }
          return item;
        });

        // Add folio credit if applicable
        const updatedFolios =
          withinLimit && compAmount > 0
            ? {
              ...prev.folios,
              [c.room]: [
                ...(prev.folios[c.room] ?? []),
                {
                  id: uid(),
                  date: timestamp,
                  label: `Service recovery credit (Approved by General Manager)`,
                  amount: -compAmount,
                },
              ],
            }
            : prev.folios;

        return {
          ...prev,
          folios: updatedFolios,
          items: {
            ...prev.items,
            general_manager: updatedMgrItems,
          },
          frontDesk: {
            ...prev.frontDesk,
            complaints: updatedComplaints,
          },
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'General Manager',
              text: `Complaint ${c.ref} (Room ${c.room}) resolved · ${resolutionNotes}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      recordAuditEvent({
        actor: 'Marcus Vance',
        actorRole: 'Duty Manager',
        action: 'Guest complaint case resolved',
        category: 'Hotel',
        resource: `Complaint ${complaintId}`,
        outcome: 'success',
        details: `Notes: ${resolutionNotes} · Comp: ₹${approvedComp ?? 0}`,
      });

      notify(`Complaint case resolved and documented`);
    },
    [notify, recordAuditEvent],
  );

  const addManagerNote = useCallback<DemoApi['addManagerNote']>(
    (taskId, noteText) => {
      const timestamp = nowLabel();
      setState((prev) => {
        let found = false;
        const nextItems = { ...prev.items };

        (Object.keys(nextItems) as RoleId[]).forEach((r) => {
          nextItems[r] = nextItems[r].map((item) => {
            if (item.id === taskId || item.ref === taskId) {
              found = true;
              return {
                ...item,
                notes: item.notes ? `${item.notes}\n[${timestamp} Marcus Vance]: ${noteText}` : `[${timestamp} Marcus Vance]: ${noteText}`,
                history: [
                  ...(item.history ?? []),
                  {
                    at: timestamp,
                    status: item.status,
                    note: `Managerial note: ${noteText}`,
                  },
                ],
              };
            }
            return item;
          });
        });

        if (!found) return prev;

        return {
          ...prev,
          items: nextItems,
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'Duty Manager',
              text: `Managerial note appended to task ${taskId}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      notify('Manager note saved to task record');
    },
    [notify],
  );

  const updateIncidentStatus = useCallback<DemoApi['updateIncidentStatus']>(
    (incidentId, status, noteText) => {
      const timestamp = nowLabel();
      setState((prev) => {
        const inc = (prev.incidents ?? []).find((i) => i.id === incidentId || i.ref === incidentId);
        if (!inc) return prev;

        const timelineEntry = {
          at: timestamp,
          text: noteText || `Status transitioned to ${status} by Marcus Vance`,
        };

        const updatedIncidents = (prev.incidents ?? []).map((i) =>
          i.id === inc.id
            ? {
              ...i,
              status,
              timeline: [...i.timeline, timelineEntry],
            }
            : i,
        );

        return {
          ...prev,
          incidents: updatedIncidents,
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'Duty Manager',
              text: `Incident ${inc.ref} marked ${status}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      recordAuditEvent({
        actor: 'Marcus Vance',
        actorRole: 'Duty Manager',
        action: `Incident operational status updated`,
        category: 'Security',
        resource: incidentId,
        outcome: 'success',
        details: `New status: ${status}${noteText ? ` · ${noteText}` : ''}`,
      });

      notify(`Incident updated to ${status}`);
    },
    [notify, recordAuditEvent],
  );

  const reviewExecutiveItem = useCallback<DemoApi['reviewExecutiveItem']>(
    (itemId, action, reason, comments) => {
      if (itemId.startsWith('gm-department-')) {
        if (action === 'reopen') {
          notify('Department escalation cannot be reopened once decided.');
          return;
        }
        try {
          const next = reviewManagerEscalation(stateRef.current, itemId, action, reason || comments || 'General Manager decision recorded.', crypto.randomUUID());
          stateRef.current = next;
          setState(next);
          notify('Decision sent to the department manager.');
        } catch (error) { notify(error instanceof Error ? error.message : 'Could not save decision.'); }
        return;
      }
      const timestamp = nowLabel();
      setState((prev) => {
        const execList = prev.items.executive_viewer ?? [];
        const gmList = prev.items.general_manager ?? [];
        const item = execList.find((i) => i.id === itemId) || gmList.find((i) => i.id === itemId);
        if (!item) return prev;

        const nextStatus =
          action === 'approve'
            ? 'Approved'
            : action === 'reject'
              ? 'Rejected'
              : action === 'reopen'
                ? 'Needs approval'
                : 'Info Requested';

        const nextChip =
          action === 'approve'
            ? 'GM Approved'
            : action === 'reject'
              ? 'Declined by GM'
              : action === 'reopen'
                ? 'Pending Review'
                : 'Pending Clarification';

        const nextTone =
          action === 'approve'
            ? ('success' as const)
            : action === 'reject'
              ? ('danger' as const)
              : action === 'reopen'
                ? ('warning' as const)
                : ('info' as const);

        const historyEntry = {
          at: timestamp,
          status: nextStatus,
          note:
            reason ||
            comments ||
            (action === 'approve'
              ? 'Authorized by Executive General Manager Priya Nair'
              : action === 'reject'
                ? 'Declined by Executive General Manager'
                : action === 'reopen'
                  ? 'Returned to pending review by Executive General Manager Priya Nair'
                  : 'Clarification requested on budget impact'),
        };

        const updateList = (list: WorkItem[] = []) =>
          list.map((i) =>
            i.id === itemId
              ? {
                  ...i,
                  status: nextStatus,
                  chip: nextChip,
                  tone: nextTone,
                  history: [...(i.history ?? []), historyEntry],
                }
              : i,
          );

        const updatedExecList = updateList(execList);
        const updatedGmList = updateList(gmList);

        // Cross-role updates:
        let updatedComplaints = prev.frontDesk.complaints;
        let updatedFolios = prev.folios;
        if (action === 'approve' && item.room) {
          updatedComplaints = (prev.frontDesk.complaints ?? []).map((c) =>
            c.room === item.room ? { ...c, compApplied: true } : c,
          );
          if (item.amount && item.amount > 0) {
            const currentFolio = prev.folios[item.room] ?? [];
            const folioLine = {
              id: uid(),
              label: `Executive Goodwill Adjustment · Approved by GM`,
              amount: -item.amount,
              date: timestamp,
            };
            updatedFolios = {
              ...prev.folios,
              [item.room]: [folioLine, ...currentFolio],
            };
          }
        }

        const updatedResourceRequests = (prev.resourceRequests ?? []).map((r) => {
          if (
            (item.id === 'exe-3' && r.id === 'res-2') ||
            (item.id === 'exe-5' && r.id === 'res-3') ||
            r.title.toLowerCase().includes(item.title.toLowerCase().slice(0, 15))
          ) {
            return {
              ...r,
              status: action === 'approve' ? ('approved' as const) : action === 'reject' ? ('rejected' as const) : action === 'reopen' ? ('pending' as const) : r.status,
              reviewedBy: 'Priya Nair (General Manager)',
              reviewedAt: timestamp,
              reviewNotes: reason || comments || `Executive decision: ${action}`,
            };
          }
          return r;
        });

        const newNotification: InAppNotification = {
          id: uid(),
          title: `Executive Decision: ${item.title.split('·')[0].trim()}`,
          message: `Priya Nair (GM) has marked "${item.title}" as ${nextStatus}.${reason ? ` Reason: ${reason}` : ''}`,
          timestamp,
          roleId: 'department_dispatcher_supervisor',
          read: false,
          type: 'alert',
          itemId,
        };

        return {
          ...prev,
          items: {
            ...prev.items,
            executive_viewer: updatedExecList,
            general_manager: updatedGmList,
          },
          frontDesk: {
            ...prev.frontDesk,
            complaints: updatedComplaints,
          },
          folios: updatedFolios,
          resourceRequests: updatedResourceRequests,
          notifications: [newNotification, ...(prev.notifications ?? [])].slice(0, 50),
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'Executive Office',
              text: `Priya Nair marked "${item.title}" as ${nextStatus}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      recordAuditEvent({
        actor: 'Priya Nair',
        actorRole: 'Executive Director / GM',
        action: `Executive Approval: ${action.toUpperCase()}`,
        category: 'Workflow',
        resource: `Executive Item ${itemId}`,
        outcome: action === 'reject' ? 'denied' : 'success',
        details: reason ? `Reason: ${reason}` : comments || `Status transitioned to ${action} by Priya Nair`,
      });

      notify(`Executive decision recorded: ${action.replace('_', ' ')}`);
    },
    [notify, recordAuditEvent],
  );

  const addExecutiveComment = useCallback<DemoApi['addExecutiveComment']>(
    (itemId, comment) => {
      const timestamp = nowLabel();
      setState((prev) => {
        const item =
          (prev.items.executive_viewer ?? []).find((i) => i.id === itemId) ||
          (prev.items.general_manager ?? []).find((i) => i.id === itemId);
        if (!item) return prev;

        const updateList = (list: WorkItem[] = []) =>
          list.map((i) =>
            i.id === itemId
              ? {
                  ...i,
                  history: [
                    ...(i.history ?? []),
                    { at: timestamp, status: 'Executive Note', note: `[Priya Nair - GM] ${comment}` },
                  ],
                }
              : i,
          );

        return {
          ...prev,
          items: {
            ...prev.items,
            executive_viewer: updateList(prev.items.executive_viewer),
            general_manager: updateList(prev.items.general_manager),
          },
        };
      });

      recordAuditEvent({
        actor: 'Priya Nair',
        actorRole: 'Executive Director / GM',
        action: 'Executive Comment Added',
        category: 'Workflow',
        resource: `Executive Item ${itemId}`,
        outcome: 'success',
        details: comment,
      });

      notify('Executive note appended to case history');
    },
    [notify, recordAuditEvent],
  );

  const requestExecutiveDirective = useCallback<DemoApi['requestExecutiveDirective']>(
    (targetId, type, directiveText) => {
      const timestamp = nowLabel();
      setState((prev) => {
        let updatedIncidents = prev.incidents ?? [];
        if (type === 'incident') {
          updatedIncidents = updatedIncidents.map((i) =>
            i.id === targetId || i.ref === targetId
              ? {
                ...i,
                timeline: [
                  ...i.timeline,
                  { at: timestamp, text: `[Executive Directive - Priya Nair] ${directiveText}` },
                ],
              }
              : i,
          );
        }

        const newNotification: InAppNotification = {
          id: uid(),
          title: 'Executive Directive Issued',
          message: `GM Priya Nair dispatched directive on ${targetId}: "${directiveText}"`,
          timestamp,
          roleId: 'department_dispatcher_supervisor',
          read: false,
          type: 'alert',
        };

        return {
          ...prev,
          incidents: updatedIncidents,
          notifications: [newNotification, ...(prev.notifications ?? [])].slice(0, 50),
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'Executive Office',
              text: `Directive dispatched on ${targetId}: ${directiveText}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      recordAuditEvent({
        actor: 'Priya Nair',
        actorRole: 'Executive Director / GM',
        action: 'Executive Operational Directive Issued',
        category: type === 'incident' ? 'Security' : 'Workflow',
        resource: targetId,
        outcome: 'success',
        details: directiveText,
      });

      notify('Executive directive dispatched to operational teams');
    },
    [notify, recordAuditEvent],
  );


  const approveInspection = useCallback<DemoApi['approveInspection']>(
    (inspectionId, notes, checks) => {
      const managed = stateRef.current.inspections?.find(i => i.id === inspectionId && i.initiatedRole === 'general_manager');
      if (managed) {
        try { setState(reviewDepartmentInspection(stateRef.current, inspectionId, 'passed', notes || '', checks)); notify('Department inspection passed. Manager notified.'); }
        catch (error) { notify(error instanceof Error ? error.message : 'Unable to approve inspection.'); }
        return;
      }
      const timestamp = nowLabel();
      let targetRoom = '';
      let targetTaskId: string | undefined;

      setState((prev) => {
        let currentTargetInsp: SupervisorInspection | undefined;
        const inspections = (prev.inspections ?? seedInspections).map((insp) => {
          if (insp.id === inspectionId) {
            currentTargetInsp = insp;
            targetRoom = insp.roomNumber;
            targetTaskId = insp.taskId;
            return {
              ...insp,
              status: 'passed' as const,
              inspectedAt: timestamp,
              inspectedBy: 'Meera Nambiar (EMP-0105)',
              score: 100,
              notes: notes || insp.notes || 'Passed checklist. Room released to Front Desk inventory.',
            };
          }
          return insp;
        });

        // Update front desk room status to clean & ready (supports single room, entire floor, and all rooms)
        const affected = currentTargetInsp?.affectedRooms;
        const rooms = prev.frontDesk.rooms.map((rm) => {
          const isTargetRoom = rm.no === targetRoom;
          const isAffected = affected && affected.includes(rm.no);
          if (isTargetRoom || isAffected) {
            return {
              ...rm,
              readiness: 'ready' as const,
              note: `Inspected & Passed by Meera Nambiar at ${timestamp}`,
            };
          }
          return rm;
        });

        // Update task item if associated
        const updatedItems = { ...prev.items };
        if (targetTaskId) {
          Object.keys(updatedItems).forEach((roleKey) => {
            const role = roleKey as RoleId;
            updatedItems[role] = updatedItems[role].map((item) => {
              if (item.id === targetTaskId) {
                return {
                  ...item,
                  status: 'Completed',
                  notes: `${item.notes || ''} [Supervisor: Inspected & approved at ${timestamp}]`.trim(),
                };
              }
              return item;
            });
          });
        }

        const newNotification: InAppNotification = {
          id: `notif-${uid()}`,
          title: `Room ${targetRoom} Turnover Passed`,
          summary: `Supervisor Meera Nambiar certified Room ${targetRoom}. Inventory updated to Ready.`,
          timestamp,
          read: false,
          tone: 'info',
          targetRole: 'front_desk_coordinator',
          category: 'Operations',
        };

        return {
          ...prev,
          inspections,
          frontDesk: {
            ...prev.frontDesk,
            rooms,
          },
          items: updatedItems,
          notifications: [newNotification, ...(prev.notifications ?? [])].slice(0, 50),
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'Housekeeping Supervisor',
              text: `Room ${targetRoom} turnover approved by Meera Nambiar. Marked Ready for check-in.`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      recordAuditEvent({
        actor: 'Meera Nambiar',
        actorRole: 'Housekeeping Supervisor',
        action: 'Room Inspection Approved',
        category: 'Workflow',
        resource: targetRoom ? `Room ${targetRoom}` : inspectionId,
        outcome: 'success',
        details: `Passed quality checklist with score 100%. Room inventory marked ready. Notes: ${notes || 'Clean & verified'}`,
      });

      notify(`Room ${targetRoom || 'inspection'} approved & marked READY for check-in!`);
    },
    [notify, recordAuditEvent],
  );

  const reopenInspection = useCallback<DemoApi['reopenInspection']>(
    (inspectionId, reason, correctiveAction, reassignToStaffId) => {
      const managed = stateRef.current.inspections?.find(i => i.id === inspectionId && i.initiatedRole === 'general_manager');
      if (managed) {
        try { setState(reviewDepartmentInspection(stateRef.current, inspectionId, 'reopened', reason + (correctiveAction ? '\n' + correctiveAction : ''))); notify('Inspection findings returned to the department manager.'); }
        catch (error) { notify(error instanceof Error ? error.message : 'Unable to reopen inspection.'); }
        return;
      }
      const timestamp = nowLabel();
      let targetRoom = '';
      let targetTaskId: string | undefined;
      let newAssigneeName: string | undefined;

      setState((prev) => {
        if (reassignToStaffId) {
          const staff = (prev.staffAccounts ?? []).find(
            (s) => s.id === reassignToStaffId || s.employeeId === reassignToStaffId,
          );
          if (staff) newAssigneeName = staff.name;
        }

        const inspections = (prev.inspections ?? seedInspections).map((insp) => {
          if (insp.id === inspectionId) {
            targetRoom = insp.roomNumber;
            targetTaskId = insp.taskId;
            return {
              ...insp,
              status: 'reopened' as const,
              inspectedAt: timestamp,
              inspectedBy: 'Meera Nambiar (EMP-0105)',
              score: 65,
              reopenReason: reason,
              correctiveAction: correctiveAction,
              attendantName: newAssigneeName || insp.attendantName,
              notes: `Failed inspection: ${reason}. Corrective action: ${correctiveAction}`,
            };
          }
          return insp;
        });

        // Set room status back to cleaning
        const rooms = prev.frontDesk.rooms.map((rm) => {
          if (rm.no === targetRoom) {
            return {
              ...rm,
              readiness: 'cleaning' as const,
              note: `Failed inspection: ${reason}. Corrective touch-up in progress.`,
            };
          }
          return rm;
        });

        // Update task item status back to In progress
        const updatedItems = { ...prev.items };
        if (targetTaskId) {
          Object.keys(updatedItems).forEach((roleKey) => {
            const role = roleKey as RoleId;
            updatedItems[role] = updatedItems[role].map((item) => {
              if (item.id === targetTaskId) {
                return {
                  ...item,
                  status: 'In progress',
                  assignee: newAssigneeName || item.assignee,
                  notes: `${item.notes || ''} [Supervisor Reopened: ${reason} - ${correctiveAction}]`.trim(),
                };
              }
              return item;
            });
          });
        }

        const newNotification: InAppNotification = {
          id: `notif-${uid()}`,
          title: `Room ${targetRoom} Corrective Touch-up Required`,
          summary: `Supervisor flagged: ${reason}. Action: ${correctiveAction}`,
          timestamp,
          read: false,
          tone: 'urgent',
          targetRole: 'room_attendant_fulfiller',
          category: 'Operations',
        };

        return {
          ...prev,
          inspections,
          frontDesk: {
            ...prev.frontDesk,
            rooms,
          },
          items: updatedItems,
          notifications: [newNotification, ...(prev.notifications ?? [])].slice(0, 50),
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'Housekeeping Supervisor',
              text: `Room ${targetRoom} inspection reopened by Meera Nambiar (${reason}). Returned for touch-up.`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      recordAuditEvent({
        actor: 'Meera Nambiar',
        actorRole: 'Housekeeping Supervisor',
        action: 'Room Inspection Reopened',
        category: 'Workflow',
        resource: targetRoom ? `Room ${targetRoom}` : inspectionId,
        outcome: 'warning',
        details: `Checklist failed. Reason: ${reason}. Required action: ${correctiveAction}. Assigned to: ${newAssigneeName || 'Original attendant'}`,
      });

      notify(`Inspection for Room ${targetRoom} returned for corrective cleaning.`);
    },
    [notify, recordAuditEvent],
  );

  const reviewFulfillerReassignment = useCallback<DemoApi['reviewFulfillerReassignment']>(
    (taskId, action, newAssigneeId, notes) => {
      const timestamp = nowLabel();
      let updatedTaskRef = '';
      let updatedTaskTitle = '';
      let targetAssigneeName = '';

      setState((prev) => {
        if (newAssigneeId) {
          const staff = (prev.staffAccounts ?? []).find(
            (s) => s.id === newAssigneeId || s.employeeId === newAssigneeId,
          );
          if (staff) targetAssigneeName = staff.name;
        }

        const historyEntry: GuestHistoryEntry = {
          at: timestamp,
          status: action === 'reassign' ? 'Reassigned' : 'Assigned',
          note:
            action === 'reassign'
              ? `Reassigned to ${targetAssigneeName || 'colleague'} by Supervisor Meera Nambiar. Reason: ${notes || 'Approved'}`
              : `Reassignment declined by Supervisor Meera Nambiar. Note: ${notes || 'Attendant retained on task'}. Please proceed.`,
          actor: 'Meera Nambiar',
          role: 'Department Supervisor',
        };

        const updatedItems = { ...prev.items };
        Object.keys(updatedItems).forEach((roleKey) => {
          const role = roleKey as RoleId;
          updatedItems[role] = (updatedItems[role] ?? []).map((item) => {
            if (item.id === taskId || (updatedTaskRef && item.ref === updatedTaskRef)) {
              updatedTaskRef = item.ref || updatedTaskRef;
              updatedTaskTitle = item.title || updatedTaskTitle;
              if (action === 'reassign') {
                const isVikramStillAssignee = newAssigneeId === 'EMP-0103' || targetAssigneeName === 'Vikram Singh';
                return {
                  ...item,
                  reassignPending: false,
                  reassignReason: undefined,
                  assignee: targetAssigneeName || item.assignee,
                  assigneeId: newAssigneeId || item.assigneeId,
                  status: role === 'task_fulfiller' && !isVikramStillAssignee ? 'Reassigned' : 'Assigned',
                  chip: `Assigned: ${(targetAssigneeName || item.assignee || '').split(' ')[0]}`,
                  tone: 'info' as const,
                  history: [...(item.history ?? []), historyEntry],
                  notes: `${item.notes || ''} [Supervisor Reassigned to ${targetAssigneeName || 'colleague'}: ${notes || 'Approved'}]`.trim(),
                };
              } else {
                return {
                  ...item,
                  reassignPending: false,
                  status: 'Assigned',
                  chip: 'Reassignment declined',
                  tone: 'info' as const,
                  history: [...(item.history ?? []), historyEntry],
                  notes: `${item.notes || ''} [Supervisor Declined Reassignment: ${notes || 'Retain task'}]`.trim(),
                };
              }
            }
            return item;
          });
        });

        const fulfillerNotif: InAppNotification = {
          id: uid(),
          roleId: 'task_fulfiller',
          title: action === 'reassign' ? 'Reassignment Approved' : 'Reassignment Declined',
          message:
            action === 'reassign'
              ? `Supervisor Meera Nambiar approved reassignment of "${updatedTaskTitle || 'Task'}" to ${targetAssigneeName}.`
              : `Supervisor Meera Nambiar declined reassignment of "${updatedTaskTitle || 'Task'}". Note: ${notes || 'Please proceed with your assigned task.'}`,
          timestamp,
          read: false,
          type: 'reassign',
          itemId: taskId,
        };

        return {
          ...prev,
          items: updatedItems,
          notifications: [fulfillerNotif, ...(prev.notifications ?? [])],
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'Housekeeping Supervisor',
              text:
                action === 'reassign'
                  ? `Task ${updatedTaskRef || taskId} reassigned to ${targetAssigneeName} by Meera Nambiar.`
                  : `Task ${updatedTaskRef || taskId} reassignment request declined by Meera Nambiar.`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      recordAuditEvent({
        actor: 'Meera Nambiar',
        actorRole: 'Housekeeping Supervisor',
        action: action === 'reassign' ? 'Task Reassigned by Supervisor' : 'Reassignment Request Denied',
        category: 'Workflow',
        resource: updatedTaskRef || taskId,
        outcome: action === 'reassign' ? 'success' : 'warning',
        details:
          action === 'reassign'
            ? `Reassigned to ${targetAssigneeName}. Note: ${notes || 'Operational balance'}`
            : `Declined reassignment request. Note: ${notes || 'Attendant retained'}`,
      });

      notify(
        action === 'reassign'
          ? `Task reassigned to ${targetAssigneeName || 'attendant'}.`
          : 'Reassignment declined. Attendant retained on task.',
      );
    },
    [notify, recordAuditEvent],
  );

  const escalateSupervisorIssue = useCallback<DemoApi['escalateSupervisorIssue']>(
    (issue) => {
      const timestamp = new Date().toISOString();
      const escId = 'incident-' + uid();
      const escRef = nextRef('ESC', issue.room);

      const newIncident: IncidentRecord = {
        id: escId,
        ref: escRef,
        title: issue.title,
        severity: issue.priority === 'critical' ? 'critical' : 'major',
        affectedArea: issue.room ? `Room ${issue.room}` : 'Housekeeping Dept',
        department: issue.department || 'Housekeeping',
        coordinator: 'Department Manager Marcus Vance',
        reportedAt: timestamp,
        status: 'investigating',
        timeline: [
          { at: timestamp, text: `Escalated by Supervisor Meera Nambiar: ${issue.reason}` },
          ...(issue.notes ? [{ at: timestamp, text: `Supervisor Notes: ${issue.notes}` }] : []),
        ],
      };

      const newNotification: InAppNotification = {
        id: `notif-${uid()}`,
        roleId: 'general_manager',
        department: issue.department || 'Housekeeping',
        itemId: escId,
        message: issue.reason,
        title: `Supervisor Escalation: ${issue.title}`,
        summary: `${issue.room ? 'Room ' + issue.room + ' · ' : ''}${issue.reason}`,
        timestamp,
        read: false,
        tone: 'urgent',
        targetRole: 'general_manager',
        category: 'Incident',
      };

      setState((prev) => ({
        ...prev,
        incidents: [newIncident, ...(prev.incidents ?? seedIncidents)],
        items: { ...prev.items, general_manager: [{ id: escId, ref: escRef, title: issue.title, room: issue.room, department: issue.department || 'Housekeeping', status: 'Escalated', priority: issue.priority, meta: 'Department supervisor · ' + issue.reason, description: issue.notes || issue.reason, escalationReason: issue.reason, createdAt: new Date().toISOString() }, ...(prev.items.general_manager ?? [])] },
        notifications: [newNotification, ...(prev.notifications ?? [])].slice(0, 50),
        feed: [
          {
            id: uid(),
            at: timestamp,
            role: 'Housekeeping Supervisor',
            text: `Meera Nambiar escalated ${issue.title} to General Manager Priya Nair.`,
          },
          ...prev.feed,
        ].slice(0, 30),
      }));

      recordAuditEvent({
        actor: 'Meera Nambiar',
        actorRole: 'Housekeeping Supervisor',
        action: 'Issue Escalated to Department Manager',
        category: 'Security',
        resource: escRef,
        outcome: 'warning',
        details: `Priority: ${issue.priority}. Reason: ${issue.reason}. Room: ${issue.room || 'N/A'}. Details: ${issue.notes || 'None'}`,
      });

      notify(`Issue escalated to Department Manager Marcus Vance (${escRef})`);
    },
    [notify, recordAuditEvent],
  );

  const createDispatcherTask = useCallback<DemoApi['createDispatcherTask']>(
    (input) => {
      const timestamp = nowLabel();
      const id = 'task-' + uid();
      const refPrefix = input.department.toLowerCase().includes('house')
        ? 'HK'
        : input.department.toLowerCase().includes('maint')
          ? 'REP'
          : /food|dining|beverage/i.test(input.department) ? 'FB' : 'TSK';
      const ref = nextRef(refPrefix, input.room);
      const floor = input.floor || (input.room ? parseInt(input.room[0], 10) || 1 : 1);
      const isAssigned = !!(input.assigneeId && input.assigneeName);

      const historyEntry: GuestHistoryEntry = {
        at: timestamp,
        status: isAssigned ? 'Assigned' : 'Unassigned',
        note: isAssigned
          ? `Created manually and assigned to ${input.assigneeName} by Supervisor Meera Nambiar`
          : 'Created manually by Supervisor Meera Nambiar (Open for claim)',
        actor: 'Meera Nambiar',
        role: 'Supervisor',
      };

      const newTask: WorkItem = {
        id,
        ref,
        title: input.title,
        room: input.room,
        floor,
        department: input.department,
        category: (input.category as WorkItem['category']) || 'maintenance',
        priority: (input.priority === 'low' ? 'normal' : input.priority === 'standard' ? 'normal' : input.priority) as WorkItem['priority'],

        slaDue: input.slaDue || '30 mins',
        status: isAssigned ? 'Assigned' : 'Unassigned',
        assignee: isAssigned ? input.assigneeName : undefined,
        assigneeId: isAssigned ? input.assigneeId : undefined,
        owner: isAssigned ? input.assigneeName : undefined,
        assignedAt: isAssigned ? timestamp : undefined,
        chip: isAssigned ? `Assigned: ${input.assigneeName!.split(' ')[0]}` : 'Open for claim',
        tone: input.priority === 'vip' ? 'warning' : input.priority === 'urgent' ? 'danger' : 'info',
        meta: `${input.room ? `Room ${input.room}` : `Floor ${floor}`} · ${input.department} · Created by Meera Nambiar`,
        description: input.description,
        createdAt: timestamp,
        history: [historyEntry],
        evidenceRequired: input.department.toLowerCase().includes('house') || input.department.toLowerCase().includes('maint'),
        location: input.room ? `Room ${input.room}, Level ${floor}` : `Floor ${floor}`,
      };

      setState((prev) => {
        let fulfillerItems = prev.items.task_fulfiller ?? [];
        if (isAssigned && (input.assigneeId === 'EMP-0103' || input.assigneeName === 'Vikram Singh')) {
          fulfillerItems = [newTask, ...fulfillerItems];
        }

        const fulfillerNotif: InAppNotification | null =
          isAssigned && (input.assigneeId === 'EMP-0103' || input.assigneeName === 'Vikram Singh')
            ? {
              id: uid(),
              roleId: 'task_fulfiller',
              title: 'New Task Assigned',
              message: `Supervisor assigned you ${newTask.title} (${newTask.room ? 'Room ' + newTask.room : 'Floor ' + floor})`,
              timestamp,
              read: false,
              type: 'task',
              itemId: newTask.id,
            }
            : null;

        return {
          ...prev,
          items: {
            ...prev.items,
            department_dispatcher_supervisor: [newTask, ...(prev.items.department_dispatcher_supervisor ?? [])],
            department_dispatcher: [newTask, ...(prev.items.department_dispatcher ?? [])],
            task_fulfiller: fulfillerItems,
          },
          notifications: fulfillerNotif ? [fulfillerNotif, ...(prev.notifications ?? [])] : prev.notifications,
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'Supervisor',
              text: `Meera Nambiar created task: "${newTask.title}" (${newTask.room ? 'Room ' + newTask.room : 'General'}) · ${isAssigned ? 'Assigned to ' + input.assigneeName : 'Unassigned'}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      recordAuditEvent({
        actor: 'Meera Nambiar',
        actorRole: 'Department Dispatcher / Supervisor',
        action: 'Task Created Manually',
        category: 'Workflow',
        resource: ref,
        outcome: 'success',
        details: `Created task "${input.title}". Department: ${input.department}. Room: ${input.room || 'General'}. Assignee: ${input.assigneeName || 'Unassigned'}`,
      });

      notify(`Task "${input.title}" created successfully.`);
    },
    [notify, recordAuditEvent],
  );

  const simulateGuestMessage = useCallback<DemoApi['simulateGuestMessage']>(
    (input) => {
      const timestamp = nowLabel();
      const msgId = `MSG-${Date.now().toString().slice(-4)}`;

      const messageRecord: GuestMessageRecord = {
        id: msgId,
        taskId: input.taskId,
        room: input.room,
        guestName: input.guestName || 'Valued Guest',
        templateType: input.templateType,
        messageText: input.messageText,
        sentAt: timestamp,
        sender: 'Meera Nambiar (Dispatcher / Supervisor)',
        channel: 'In-App Notification',
        status: 'Delivered (Simulated)',
      };

      const historyEntry: GuestHistoryEntry = {
        at: timestamp,
        status: 'Guest message simulated',
        note: `[Guest Alert Simulated] ${input.templateType}: "${input.messageText}"`,
        actor: 'Meera Nambiar',
        role: 'Supervisor',
      };

      setState((prev) => {
        const updateList = (list: WorkItem[] | undefined) =>
          (list ?? []).map((item) =>
            item.id === input.taskId || (item.room === input.room && item.status !== 'Completed')
              ? { ...item, history: [...(item.history ?? []), historyEntry] }
              : item,
          );

        const guestNotif: InAppNotification = {
          id: uid(),
          roleId: 'front_desk_coordinator',
          title: `Simulated Guest Alert: Room ${input.room}`,
          message: input.messageText,
          timestamp,
          read: false,
          type: 'alert',
          itemId: input.taskId,
        };

        return {
          ...prev,
          guestMessages: [messageRecord, ...(prev.guestMessages ?? [])],
          notifications: [guestNotif, ...(prev.notifications ?? [])],
          items: {
            ...prev.items,
            department_dispatcher_supervisor: updateList(prev.items.department_dispatcher_supervisor),
            department_dispatcher: updateList(prev.items.department_dispatcher),
            task_fulfiller: updateList(prev.items.task_fulfiller),
          },
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'Guest Communication',
              text: `Simulated message sent to Room ${input.room}: "${input.templateType}"`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      recordAuditEvent({
        actor: 'Meera Nambiar',
        actorRole: 'Department Dispatcher / Supervisor',
        action: 'Simulated Guest Message Sent',
        category: 'Workflow',
        resource: `Room ${input.room}`,
        outcome: 'success',
        details: `Template: ${input.templateType}. Message: ${input.messageText}`,
      });

      notify(`Simulated message sent to Room ${input.room}`);
    },
    [notify, recordAuditEvent],
  );

  const resolveFulfillerBlocker = useCallback<DemoApi['resolveFulfillerBlocker']>(
    (taskId, resolution, resumeStatus) => {
      const timestamp = nowLabel();
      const nextStatus = resumeStatus || 'In progress';
      let targetTitle = '';

      setState((prev) => {
        const historyEntry: GuestHistoryEntry = {
          at: timestamp,
          status: nextStatus,
          note: `Blocker cleared by Supervisor Meera Nambiar: ${resolution}`,
          actor: 'Meera Nambiar',
          role: 'Supervisor',
        };

        const updateList = (list: WorkItem[] | undefined) =>
          (list ?? []).map((item) => {
            if (item.id === taskId) {
              targetTitle = item.title;
              return {
                ...item,
                status: nextStatus,
                chip: 'Work resumed',
                tone: 'info' as const,
                blockerReason: undefined,
                history: [...(item.history ?? []), historyEntry],
              };
            }
            return item;
          });

        const fulfillerNotif: InAppNotification = {
          id: uid(),
          roleId: 'task_fulfiller',
          title: 'Blocker Cleared by Supervisor',
          message: `Supervisor Meera Nambiar cleared blocker on "${targetTitle || 'Task'}": ${resolution}. Please resume work.`,
          timestamp,
          read: false,
          type: 'task',
          itemId: taskId,
        };

        return {
          ...prev,
          items: {
            ...prev.items,
            department_dispatcher_supervisor: updateList(prev.items.department_dispatcher_supervisor),
            department_dispatcher: updateList(prev.items.department_dispatcher),
            task_fulfiller: updateList(prev.items.task_fulfiller),
          },
          notifications: [fulfillerNotif, ...(prev.notifications ?? [])],
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'Supervisor',
              text: `Meera Nambiar resolved blocker on ${targetTitle || 'task'}: ${resolution}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      recordAuditEvent({
        actor: 'Meera Nambiar',
        actorRole: 'Department Dispatcher / Supervisor',
        action: 'Blocker Resolved',
        category: 'Workflow',
        resource: taskId,
        outcome: 'success',
        details: `Resolution: ${resolution}. Status reset to ${nextStatus}`,
      });

      notify('Blocker resolved. Task resumed.');
    },
    [notify, recordAuditEvent],
  );

  const claimTask = useCallback<DemoApi['claimTask']>(
    (taskId, fulfillerId, fulfillerName) => {
      const currentAvail = stateRef.current.fulfillerAvailability ?? 'on_duty';
      if (currentAvail === 'break') {
        notify('Cannot self-assign tasks while on break. Switch to On Duty status to claim tasks.');
        return;
      }
      if (currentAvail === 'off_duty') {
        notify('Cannot self-assign tasks while off duty. Switch to On Duty status to claim tasks.');
        return;
      }

      const timestamp = nowLabel();
      let conflictError = false;

      setState((prev) => {
        const ddsItems = prev.items.department_dispatcher_supervisor ?? [];
        const ddItems = prev.items.department_dispatcher ?? [];
        const task = ddsItems.find((i) => i.id === taskId) || ddItems.find((i) => i.id === taskId);
        if (!task) return prev;

        // Conflicting claims validation: prevent conflicting claims using frontend state validation
        if (
          (task.status !== 'Unassigned' && task.status !== 'Received') ||
          (task.assignee && task.assignee !== fulfillerName)
        ) {
          conflictError = true;
          return prev;
        }

        const historyEntry: GuestHistoryEntry = {
          at: timestamp,
          status: 'Assigned',
          note: `Self-claimed from unassigned pool by ${fulfillerName} (${fulfillerId})`,
          actor: fulfillerName,
          role: 'Task Fulfiller',
        };

        const updatedTask: WorkItem = {
          ...task,
          status: 'Assigned',
          assignee: fulfillerName,
          assigneeId: fulfillerId,
          owner: fulfillerName,
          assignedAt: timestamp,
          chip: `Claimed: ${fulfillerName.split(' ')[0]}`,
          tone: 'info',
          autoAssigned: false,
          assignmentFailureReason: undefined,
          history: [...(task.history ?? []), historyEntry],
        };

        const fulfillerTask: WorkItem = {
          ...updatedTask,
          location: updatedTask.location || (task.room ? `Room ${task.room}, Level ${task.floor || task.room[0]}` : undefined),
          evidenceRequired: task.category === 'maintenance' || task.category === 'housekeeping',
        };

        let nextFulfillerItems = prev.items.task_fulfiller ?? [];
        const existingIdx = nextFulfillerItems.findIndex((f) => f.id === task.id || (task.ref && f.ref === task.ref));
        if (existingIdx >= 0) {
          nextFulfillerItems = nextFulfillerItems.map((f, i) => (i === existingIdx ? fulfillerTask : f));
        } else {
          nextFulfillerItems = [fulfillerTask, ...nextFulfillerItems];
        }

        const notif: InAppNotification = {
          id: uid(),
          roleId: 'department_dispatcher_supervisor',
          department: task.department,
          title: 'Task Self-Claimed',
          message: `${fulfillerName} self-claimed ${task.title} (Room ${task.room || 'General'})`,
          timestamp,
          read: false,
          type: 'task',
          itemId: task.id,
        };

        const fulfillerNotif: InAppNotification = {
          id: uid(),
          roleId: 'task_fulfiller',
          department: task.department,
          title: 'Task Claimed',
          message: `You claimed "${task.title}" (Room ${task.room || 'General'}) into your active queue.`,
          timestamp,
          read: false,
          type: 'task',
          itemId: task.id,
        };

        return {
          ...prev,
          items: {
            ...prev.items,
            department_dispatcher_supervisor: (prev.items.department_dispatcher_supervisor ?? []).map((i) =>
              i.id === taskId ? updatedTask : i,
            ),
            department_dispatcher: (prev.items.department_dispatcher ?? []).map((i) =>
              i.id === taskId ? updatedTask : i,
            ),
            task_fulfiller: nextFulfillerItems,
          },
          notifications: [fulfillerNotif, notif, ...(prev.notifications ?? [])],
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'Fulfiller',
              text: `${fulfillerName} claimed ${task.ref || task.title} from open queue`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      if (conflictError) {
        notify('Cannot claim: Task has already been claimed or assigned by another staff member.');
        return;
      }

      recordAuditEvent({
        actor: fulfillerName,
        actorRole: 'Task Fulfiller',
        action: 'Task self-claimed by fulfiller',
        category: 'Workflow',
        resource: `Task ${taskId}`,
        outcome: 'success',
        details: `Claimed by ${fulfillerName} (${fulfillerId})`,
      });

      notify(`Task claimed: Assigned to ${fulfillerName}`);
    },
    [notify, recordAuditEvent],
  );

  const updateGuestPreferences = useCallback<DemoApi['updateGuestPreferences']>(
    (room, preferences) => {
      setState((prev) => {
        const currentPrefs = prev.guestPreferences?.[room] ?? {
          allergies: [],
          dietaryRestrictions: [],
          dnd: false,
          personalInstructions: '',
          specialRequests: [],
        };
        const updatedPrefs: GuestPreferences = {
          ...currentPrefs,
          ...preferences,
        };

        const updatedStays = (prev.frontDesk.stays ?? []).map((s) =>
          s.room === room ? { ...s, preferences: updatedPrefs } : s,
        );

        return {
          ...prev,
          guestPreferences: {
            ...(prev.guestPreferences ?? {}),
            [room]: updatedPrefs,
          },
          frontDesk: {
            ...prev.frontDesk,
            stays: updatedStays,
          },
          feed: [
            {
              id: uid(),
              at: nowLabel(),
              role: 'Guest Portal',
              text: `Guest preferences updated for Room ${room}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      notify(`Preferences updated for Room ${room}`);
    },
    [notify],
  );

  const createHotelService = useCallback<DemoApi['createHotelService']>(
    (service) => {
      const id = `srv-${Date.now().toString().slice(-4)}`;
      const newService: HotelServiceItem = {
        ...service,
        id,
      };

      setState((prev) => ({
        ...prev,
        hotelServices: [newService, ...(prev.hotelServices ?? [])],
        feed: [
          {
            id: uid(),
            at: nowLabel(),
            role: 'General Manager',
            text: `New service added: "${newService.name}" (${newService.department} · ₹${newService.price})`,
          },
          ...prev.feed,
        ].slice(0, 30),
      }));

      recordAuditEvent({
        actor: 'Marcus Vance',
        actorRole: 'Department Manager',
        action: 'Service catalog item created',
        category: 'Workflow',
        resource: `Service ${newService.name}`,
        outcome: 'success',
        details: `Dept: ${newService.department}, Price: ₹${newService.price}, Guest-facing: ${newService.availableForGuest ? 'Yes' : 'No'}`,
      });

      notify(`Service created: "${newService.name}" mapped to ${newService.department}`);
    },
    [notify, recordAuditEvent],
  );

  const initiateInspectionDirective = useCallback<DemoApi['initiateInspectionDirective']>(
    (input) => {
      const timestamp = nowLabel();
      const id = `insp-${Date.now().toString().slice(-4)}`;
      const inspectionRef = `INSP-${input.roomNumber}-${Date.now().toString().slice(-3)}`;

      const newInspection: SupervisorInspection = {
        id,
        department: input.department || 'Housekeeping',
        roomNumber: input.roomNumber,
        floor: input.floor || parseInt(input.roomNumber[0], 10) || 1,
        roomType: input.roomType || 'Deluxe Room',
        attendantId: 'EMP-0103',
        attendantName: 'Vikram Singh',
        type: input.type,
        status: 'pending',
        priority: input.priority || 'normal',
        score: 0,
        completedChecklistCount: 0,
        totalChecklistCount: 15,
        scheduledTime: input.scheduledTime || timestamp,
        completedAt: '',
        createdAt: timestamp,
        instructions: input.instructions,
        initiatedBy: input.initiatedBy,
        initiatedRole: input.initiatedRole,
        assignedSupervisorId: input.department ? undefined : 'EMP-0105',
        assignedSupervisorName: input.department ? undefined : 'Meera Nambiar',
        scope: input.scope || 'single_room',
        scopeLabel: input.scopeLabel,
        affectedRooms: input.affectedRooms,
        items: input.department ? [{ id: 'department-standard', category: 'Safety & Keycard', label: input.instructions, passed: false }] : [
          { id: 'chk-1', category: 'bedding', label: 'Linens crisp, taut, and stain-free', passed: true },
          { id: 'chk-2', category: 'bathroom', label: 'Shower glass & chrome polished', passed: false },
          { id: 'chk-3', category: 'amenities', label: 'Bathroom toiletries replenished to standard', passed: false },
          { id: 'chk-4', category: 'electronics', label: 'Smart TV & remote operational', passed: true },
          { id: 'chk-5', category: 'cleanliness', label: 'Dust-free surfaces, baseboards & vents', passed: false },
        ],
      };

      const supervisorNotif: InAppNotification = {
        id: uid(),
        department: input.department || 'Housekeeping',
        roleId: 'department_dispatcher_supervisor',
        title: `Inspection Directive: Room ${input.roomNumber}`,
        message: `${input.initiatedBy} requested ${input.type} inspection. Instructions: ${input.instructions}`,
        timestamp,
        read: false,
        type: 'alert',
        itemId: id,
      };

      setState((prev) => ({
        ...prev,
        inspections: [newInspection, ...(prev.inspections ?? [])],
        notifications: [supervisorNotif, ...(prev.notifications ?? [])],
        feed: [
          {
            id: uid(),
            at: timestamp,
            role: input.initiatedRole === 'general_manager' ? 'General Manager' : 'Department Manager',
            text: `${input.initiatedBy} issued inspection directive for Room ${input.roomNumber} (${input.type})`,
          },
          ...prev.feed,
        ].slice(0, 30),
      }));

      recordAuditEvent({
        actor: input.initiatedBy,
        actorRole: input.initiatedRole === 'general_manager' ? 'General Manager' : 'Department Manager',
        action: 'Quality Inspection Directive Initiated',
        category: 'Workflow',
        resource: inspectionRef,
        outcome: 'success',
        details: `Room: ${input.roomNumber}, Type: ${input.type}, Instructions: ${input.instructions}`,
      });

      notify(`Inspection directive issued for Room ${input.roomNumber} to Supervisor`);
    },
    [notify, recordAuditEvent],
  );

  /* ---- Phase 3: Compensation & Multi-Tier Escalation APIs ---- */

  const createCompensationRequest = useCallback<DemoApi['createCompensationRequest']>(
    (input) => {
      const timestamp = nowLabel();
      const id = `comp-${Date.now().toString().slice(-5)}`;
      const deptCode = (input.department || 'OPS').slice(0, 2).toUpperCase();
      const ref = `COMP-${deptCode}-${input.room || 'GEN'}-${Date.now().toString().slice(-3)}`;
      const tier = input.amount > MANAGER_COMPENSATION_THRESHOLD ? 'high_value' : 'standard';

      const newRequest: CompensationRequest = {
        ...input,
        id,
        ref,
        status: 'pending_dept_manager',
        tier,
        requestedAt: timestamp,
        history: [
          {
            at: timestamp,
            role: 'Department Manager',
            actor: input.requestedBy || 'Marcus Vance',
            action: 'Compensation Request Initiated',
            note: `Initiated ₹${input.amount.toLocaleString('en-IN')} claim for Room ${input.room}: ${input.reason}`,
          },
        ],
      };

      setState((prev) => ({
        ...prev,
        compensationRequests: [newRequest, ...(prev.compensationRequests ?? seedCompensationRequests)],
        feed: [
          {
            id: uid(),
            at: timestamp,
            role: 'Duty Manager',
            text: `Compensation claim logged for Room ${input.room}: ₹${input.amount.toLocaleString('en-IN')} (${input.reason})`,
          },
          ...prev.feed,
        ].slice(0, 30),
      }));

      notify(`Compensation request ${ref} created (₹${input.amount.toLocaleString('en-IN')})`);
    },
    [notify],
  );

  const reviewDeptManagerCompensation = useCallback<DemoApi['reviewDeptManagerCompensation']>(
    (requestId, action, comments) => {
      const timestamp = nowLabel();
      setState((prev) => {
        const requests = prev.compensationRequests ?? seedCompensationRequests;
        const target = requests.find((r) => r.id === requestId);
        if (!target) return prev;

        let nextStatus: CompensationStatus = target.status;
        let actionLabel = '';

        if (action === 'approve') {
          nextStatus = 'approved';
          actionLabel = 'Approved by Dept Manager';
        } else if (action === 'escalate_gm') {
          nextStatus = 'pending_gm';
          actionLabel = 'Escalated to General Manager (Exceeds ₹10,000 threshold)';
        } else {
          nextStatus = 'rejected';
          actionLabel = 'Rejected by Department Manager';
        }

        const historyEntry = {
          at: timestamp,
          role: 'Department Manager',
          actor: 'Marcus Vance',
          action: actionLabel,
          note: comments,
        };

        const updatedRequest: CompensationRequest = {
          ...target,
          status: nextStatus,
          deptManagerDecision: {
            action: action === 'approve' ? 'approved' : action === 'escalate_gm' ? 'escalated_to_gm' : 'rejected',
            decidedBy: 'Marcus Vance (Department Manager)',
            decidedAt: timestamp,
            comments,
          },
          history: [...(target.history ?? []), historyEntry],
        };

        const notifs = [...(prev.notifications ?? [])];
        if (nextStatus === 'approved') {
          notifs.unshift({
            id: uid(),
            roleId: 'front_desk_coordinator',
            title: 'Compensation Review Approved',
            message: `Marcus Vance approved ₹${target.amount.toLocaleString('en-IN')} credit for Room ${target.room} (${target.reason})`,
            timestamp,
            read: false,
            type: 'alert',
            itemId: target.id,
          });
        } else if (nextStatus === 'pending_gm') {
          notifs.unshift({
            id: uid(),
            roleId: 'general_manager',
            title: 'High-Value Compensation Escalation',
            message: `Marcus Vance escalated ₹${target.amount.toLocaleString('en-IN')} claim for Room ${target.room} to Executive Office`,
            timestamp,
            read: false,
            type: 'alert',
            itemId: target.id,
          });
        }

        return {
          ...prev,
          compensationRequests: requests.map((r) => (r.id === requestId ? updatedRequest : r)),
          notifications: notifs.slice(0, 50),
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'Department Manager',
              text: `Marcus Vance ${action === 'approve' ? 'approved' : action === 'escalate_gm' ? 'escalated to GM' : 'rejected'} ₹${target.amount.toLocaleString('en-IN')} claim for Room ${target.room}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      notify(
        action === 'approve'
          ? 'Standard compensation approved'
          : action === 'escalate_gm'
            ? 'High-value claim escalated to General Manager'
            : 'Compensation claim rejected',
      );
    },
    [notify],
  );

  const reviewGmCompensation = useCallback<DemoApi['reviewGmCompensation']>(
    (requestId, action, comments) => {
      const timestamp = nowLabel();
      setState((prev) => {
        const requests = prev.compensationRequests ?? seedCompensationRequests;
        const target = requests.find((r) => r.id === requestId);
        if (!target) return prev;

        const nextStatus: CompensationStatus = action === 'forward_to_finance' ? 'approved' : 'rejected';
        const actionLabel = action === 'forward_to_finance' ? 'GM Concurrence Granted → Approved' : 'Rejected by General Manager';

        const historyEntry = {
          at: timestamp,
          role: 'General Manager',
          actor: 'Priya Nair',
          action: actionLabel,
          note: comments,
        };

        const updatedRequest: CompensationRequest = {
          ...target,
          status: nextStatus,
          gmDecision: {
            action: action === 'forward_to_finance' ? 'forwarded_to_finance' : 'rejected',
            decidedBy: 'Priya Nair (General Manager)',
            decidedAt: timestamp,
            comments,
          },
          history: [...(target.history ?? []), historyEntry],
        };

        const notifs = [...(prev.notifications ?? [])];
        if (nextStatus === 'approved') {
          notifs.unshift({
            id: uid(),
            roleId: 'front_desk_coordinator',
            title: 'High-Value Compensation Approved',
            message: `GM Priya Nair approved ₹${target.amount.toLocaleString('en-IN')} claim for Room ${target.room}`,
            timestamp,
            read: false,
            type: 'alert',
            itemId: target.id,
          });
        } else if (action === 'reject') {
          notifs.unshift({
            id: uid(),
            roleId: 'front_desk_coordinator',
            title: 'Claim Rejected by General Manager',
            message: `GM Priya Nair declined the claim for Room ${target.room} (${target.ref}): ${comments}`,
            timestamp,
            read: false,
            type: 'alert',
            itemId: target.id,
          });
        }

        let updatedRefunds = prev.refundRequests;
        if (action === 'forward_to_finance' && target.category === 'Guest refund') {
          const refundId = `RFD-${target.ref}`;
          if (!updatedRefunds?.some((r) => r.id === refundId)) {
            const invoice = prev.invoices?.find((i) => i.roomNumber === target.room);
            const newRefund: FinanceRefundRequest = {
              id: refundId,
              invoiceId: invoice?.id ?? `FOL-${target.room}`,
              guestName: target.guestName,
              roomNumber: target.room,
              amount: target.amount,
              reason: target.reason,
              requestedAt: `Today, ${timestamp}`,
              requestedBy: 'Priya Nair (General Manager via Front Desk)',
              status: 'Pending Review',
              sourceCaseRef: target.ref.replace(/-GM$/, ''),
              cardMask: '•••• 4242',
            };
            updatedRefunds = [newRefund, ...(updatedRefunds ?? [])];
          }
        }

        let updatedGuestNotifs = prev.guestNotifications;
        if (target.room) {
          const guestNote = {
            id: uid(),
            room: target.room,
            category: 'Payment/Billing Updates' as const,
            title: action === 'forward_to_finance' ? 'Your financial claim was approved by GM' : 'Update on your financial claim',
            message:
              action === 'forward_to_finance'
                ? `General Manager Priya Nair approved your ₹${target.amount.toLocaleString('en-IN')} ${target.category?.toLowerCase() || 'claim'}.`
                : `General Manager Priya Nair reviewed your claim: ${comments}`,
            date: 'Today',
            time: timestamp,
            read: false,
            targetTab: 'services' as const,
            targetSubtab: 'compensation',
          };
          updatedGuestNotifs = [guestNote, ...(prev.guestNotifications ?? [])];
        }

        return {
          ...prev,
          compensationRequests: requests.map((r) => (r.id === requestId ? updatedRequest : r)),
          refundRequests: updatedRefunds,
          notifications: notifs.slice(0, 50),
          guestNotifications: updatedGuestNotifs,
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'General Manager',
              text: `Priya Nair ${action === 'forward_to_finance' ? 'approved' : 'rejected'} ₹${target.amount.toLocaleString('en-IN')} claim for Room ${target.room}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      notify(action === 'forward_to_finance' ? 'High-value request approved by General Manager' : 'Request rejected by General Manager');
    },
    [notify],
  );

  const acceptSupervisorEscalatedTask = useCallback<DemoApi['acceptSupervisorEscalatedTask']>(
    (taskId, managerNotes, actionType) => {
      const timestamp = nowLabel();
      setState((prev) => {
        const updateItem = (item: WorkItem): WorkItem => {
          if (item.id !== taskId && (!item.ref || item.ref !== taskId)) return item;
          const newStatus = actionType === 'resolve' ? 'Resolved' : actionType === 'reject' ? 'In progress' : 'Escalated';
          const newChip = actionType === 'resolve' ? 'Resolved by Manager' : actionType === 'reject' ? 'Returned to Supervisor' : 'Escalated to GM';
          const newTone = actionType === 'resolve' ? ('success' as const) : actionType === 'reject' ? ('info' as const) : ('danger' as const);

          return {
            ...item,
            status: newStatus,
            chip: newChip,
            tone: newTone,
            history: [
              ...(item.history ?? []),
              {
                at: timestamp,
                status: newStatus,
                actor: 'Marcus Vance',
                role: 'Department Manager',
                note: `Manager ${actionType === 'resolve' ? 'Resolution' : actionType === 'reject' ? 'Directive' : 'Escalation to GM'}: ${managerNotes}`,
              },
            ],
          };
        };

        const notifToSupervisor: InAppNotification = {
          id: uid(),
          roleId: 'department_dispatcher_supervisor',
          title: actionType === 'resolve' ? 'Supervisor Escalation Resolved' : actionType === 'reject' ? 'Escalation Returned with Instructions' : 'Escalated to General Manager',
          message: `Duty Manager Marcus Vance: ${managerNotes}`,
          timestamp,
          read: false,
          type: 'alert',
          itemId: taskId,
        };

        return {
          ...prev,
          items: {
            ...prev.items,
            general_manager: (prev.items.general_manager ?? []).map(updateItem),
            department_dispatcher_supervisor: (prev.items.department_dispatcher_supervisor ?? []).map(updateItem),
            department_dispatcher: (prev.items.department_dispatcher ?? []).map(updateItem),
            task_fulfiller: (prev.items.task_fulfiller ?? []).map(updateItem),
          },
          notifications: [notifToSupervisor, ...(prev.notifications ?? [])].slice(0, 50),
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'Department Manager',
              text: `General Manager acted on escalated task: ${managerNotes}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      notify(`Escalated task updated: ${actionType === 'resolve' ? 'Resolved' : actionType === 'reject' ? 'Returned to Supervisor' : 'Escalated to GM'}`);
    },
    [notify],
  );

  const updateStaffShiftSchedule = useCallback<DemoApi['updateStaffShiftSchedule']>(
    (scheduleId, shiftTypeOrUpdates, floorZoneArg, statusArg, notesArg) => {
      setState((prev) => {
        const schedules = prev.shiftSchedules ?? seedShiftSchedules;
        const target = schedules.find((s) => s.id === scheduleId);
        if (!target) return prev;

        let shiftType = target.shiftType;
        let floorZone = target.floorZone;
        let status = target.status;
        let notes = target.notes;
        let conflictReason = target.conflictReason;

        if (typeof shiftTypeOrUpdates === 'object' && shiftTypeOrUpdates !== null) {
          const up = shiftTypeOrUpdates as Partial<ShiftScheduleRecord>;
          if (up.shiftType) shiftType = up.shiftType;
          if (up.floorZone !== undefined) floorZone = up.floorZone;
          if (up.status !== undefined) status = up.status;
          if (up.notes !== undefined) notes = up.notes;
          if ('conflictReason' in up) conflictReason = up.conflictReason;
        } else if (typeof shiftTypeOrUpdates === 'string') {
          shiftType = shiftTypeOrUpdates;
          if (floorZoneArg !== undefined) floorZone = floorZoneArg;
          if (statusArg !== undefined) status = statusArg;
          if (notesArg !== undefined) notes = notesArg;
        }

        const startTime = typeof shiftTypeOrUpdates === 'object' && shiftTypeOrUpdates.startTime !== undefined ? shiftTypeOrUpdates.startTime : shiftType === target.shiftType ? target.startTime : shiftType === 'Morning' ? '07:00' : shiftType === 'Day' ? '08:00' : shiftType === 'Evening' ? '15:00' : '23:00';
        const endTime = typeof shiftTypeOrUpdates === 'object' && shiftTypeOrUpdates.endTime !== undefined ? shiftTypeOrUpdates.endTime : shiftType === target.shiftType ? target.endTime : shiftType === 'Morning' ? '15:30' : shiftType === 'Day' ? '16:00' : shiftType === 'Evening' ? '23:30' : '07:30';
        const shiftHours = `${startTime} – ${endTime}`;

        const updated: ShiftScheduleRecord = {
          ...target,
          shiftType,
          startTime,
          endTime,
          shiftHours,
          floorZone,
          status: status ?? target.status,
          conflictReason,
          notes: notes ?? target.notes,
        };

        const updatedStaff = (prev.staffAccounts ?? []).map((s) =>
          s.employeeId === target.employeeId
            ? {
              ...s,
              shift: shiftType === 'Morning' || shiftType === 'Day' ? ('Day' as const) : shiftType === 'Evening' ? ('Evening' as const) : ('Night' as const),
              floorZone,
            }
            : s,
        );

        return {
          ...prev,
          shiftSchedules: schedules.map((s) => (s.id === scheduleId ? updated : s)),
          staffAccounts: updatedStaff,
        };
      });

      notify('Shift schedule updated and synchronized with department roster');
    },
    [notify],
  );

  const createStaffShiftSchedule = useCallback<DemoApi['createStaffShiftSchedule']>(
    (schedule) => {
      const id = `shift-${Date.now().toString().slice(-4)}`;
      setState((prev) => {
        const schedules = prev.shiftSchedules ?? seedShiftSchedules;
        return {
          ...prev,
          shiftSchedules: [{ ...schedule, id }, ...schedules],
        };
      });
      notify(`Shift scheduled for ${schedule.employeeName} (${schedule.shiftType} shift)`);
    },
    [notify],
  );

  const saveDepartmentServicePolicy = useCallback<DemoApi['saveDepartmentServicePolicy']>(
    (policy) => {
      setState((prev) => {
        const existing = prev.departmentPolicies ?? seedDepartmentPolicies;
        const idx = existing.findIndex((p) => p.id === policy.id);
        let nextPolicies = [...existing];
        if (idx >= 0) {
          nextPolicies[idx] = policy;
        } else {
          nextPolicies = [policy, ...nextPolicies];
        }
        return {
          ...prev,
          departmentPolicies: nextPolicies,
        };
      });
      notify(`Service Policy "${policy.title}" saved and published to department view`);
    },
    [notify],
  );

  const syncGuestReminders = useCallback<DemoApi['syncGuestReminders']>(
    async (mode, slugOverride) => {
      const targetSlug = (slugOverride || currentHotelSlugRef.current || '').trim();
      const fetched =
        mode === 'guest'
          ? await fetchMyGuestReminders()
          : targetSlug
            ? await fetchHotelReminders(targetSlug)
            : null;
      if (fetched === null) {
        return;
      }
      remindersBackendModeRef.current = mode;
      setRemindersBackendMode(mode);
      setState((prev) => ({
        ...prev,
        guestReminders: fetched,
      }));
    },
    [],
  );

  const createGuestReminder = useCallback<DemoApi['createGuestReminder']>(
    (input) => {
      const mode = remindersBackendModeRef.current;
      if (mode === 'guest' || mode === 'staff') {
        const payload = {
          room: input.room,
          guestName: input.guestName,
          title: input.title?.trim() || 'Guest Reminder',
          text: input.text,
          notes: input.notes,
          specialInstructions: input.specialInstructions,
          dueDateTime: input.dueDateTime,
          dueDate: input.dueDate,
          dueTime: input.dueTime,
          priority: input.priority,
          category: input.category,
          assignedTo: input.assignedTo,
          leadMinutes: input.leadMinutes,
          requestedAtMs: input.requestedAtMs,
          alertAtMs: input.alertAtMs,
          caseRef: input.caseRef,
        };
        const req =
          mode === 'guest'
            ? createMyGuestReminder(payload)
            : createHotelReminder(currentHotelSlugRef.current, payload);

        void req
          .then((saved) => {
            setState((prev) => ({
              ...prev,
              guestReminders: [
                saved,
                ...(prev.guestReminders ?? []).filter((r) => r.id !== saved.id),
              ],
              feed: [
                {
                  id: uid(),
                  at: nowLabel(),
                  role: mode === 'guest' ? 'Guest Portal' : 'Front Desk',
                  text: `Guest reminder logged for ${saved.guestName} (Room ${saved.room})`,
                },
                ...prev.feed,
              ],
            }));
            notify(`Reminder saved for ${saved.guestName} (${saved.dueDateTime || saved.dueTime || 'Scheduled'})`);
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error && err.message ? err.message : 'Unable to save reminder to server.';
            notify(msg);
          });
        return;
      }

      const id = `rem-${Date.now().toString().slice(-4)}`;
      const createdAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const newReminder: GuestReminder = { ...input, id, createdAt };
      setState((prev) => ({
        ...prev,
        guestReminders: [newReminder, ...(prev.guestReminders ?? seedGuestReminders)],
        feed: [
          {
            id: uid(),
            at: nowLabel(),
            role: 'Front Desk',
            text: `Guest reminder logged for ${input.guestName} (Room ${input.room})`,
          },
          ...prev.feed,
        ],
      }));
      notify(`Reminder saved for ${input.guestName} (${input.dueDateTime})`);
    },
    [notify],
  );

  const updateGuestReminderStatus = useCallback<DemoApi['updateGuestReminderStatus']>(
    (id, status) => {
      const mode = remindersBackendModeRef.current;
      const nextStatus = status || 'pending';

      if (mode === 'guest' || mode === 'staff') {
        const req =
          mode === 'guest'
            ? updateMyGuestReminderStatus(id, nextStatus)
            : updateHotelReminderStatus(currentHotelSlugRef.current, id, nextStatus);
        void req
          .then((updated) => {
            setState((prev) => ({
              ...prev,
              guestReminders: (prev.guestReminders ?? []).map((r) =>
                r.id === id ? updated : r,
              ),
            }));
            notify(`Reminder status updated to ${updated.status || nextStatus}`);
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error && err.message ? err.message : 'Unable to update reminder status.';
            notify(msg);
          });
        return;
      }

      setState((prev) => ({
        ...prev,
        guestReminders: (prev.guestReminders ?? seedGuestReminders).map((r) =>
          r.id === id ? { ...r, status } : r,
        ),
      }));
      notify(`Reminder status updated to ${status}`);
    },
    [notify],
  );

  const updateGuestReminderTime = useCallback<DemoApi['updateGuestReminderTime']>(
    (id, dueTime, dueDateTime) => {
      const mode = remindersBackendModeRef.current;
      if (mode === 'staff') {
        void updateHotelReminder(currentHotelSlugRef.current, id, { dueTime, dueDateTime })
          .then((updated) => {
            setState((prev) => ({
              ...prev,
              guestReminders: (prev.guestReminders ?? []).map((r) =>
                r.id === id ? updated : r,
              ),
            }));
            notify(`Reminder time updated to ${dueTime}`);
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error && err.message ? err.message : 'Unable to update reminder time.';
            notify(msg);
          });
        return;
      }

      setState((prev) => ({
        ...prev,
        guestReminders: (prev.guestReminders ?? seedGuestReminders).map((r) =>
          r.id === id
            ? {
                ...r,
                dueTime,
                dueDateTime: dueDateTime || `${r.dueDate || 'Today'}, ${dueTime}`,
              }
            : r,
        ),
      }));
      notify(`Reminder time updated to ${dueTime}`);
    },
    [notify],
  );

  const updateGuestReminder = useCallback<DemoApi['updateGuestReminder']>(
    (id, patch) => {
      const mode = remindersBackendModeRef.current;
      if (mode === 'staff') {
        setState((prev) => ({
          ...prev,
          guestReminders: (prev.guestReminders ?? []).map((r) =>
            r.id === id ? { ...r, ...patch } : r,
          ),
        }));
        void updateHotelReminder(currentHotelSlugRef.current, id, {
          title: patch.title,
          text: patch.text,
          room: patch.room,
          guestName: patch.guestName,
          assignedTo: patch.assignedTo,
          dueTime: patch.dueTime,
          dueDate: patch.dueDate,
          dueDateTime: patch.dueDateTime,
          priority: patch.priority,
          status: patch.status,
          leadMinutes: patch.leadMinutes,
          requestedAtMs: patch.requestedAtMs,
          alertAtMs: patch.alertAtMs,
          specialInstructions: patch.specialInstructions,
          alarmState: patch.alarm?.state,
          alarmFiredAtMs: patch.alarm?.firedAtMs,
          snoozeCount: patch.alarm?.snoozeCount,
        })
          .then((updated) => {
            setState((prev) => ({
              ...prev,
              guestReminders: (prev.guestReminders ?? []).map((r) =>
                r.id === id ? updated : r,
              ),
            }));
            notify(`Reminder updated for Room ${updated.room ?? patch.room ?? ''}`);
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error && err.message ? err.message : 'Unable to update reminder.';
            notify(msg);
          });
        return;
      }

      setState((prev) => {
        const current = prev.guestReminders && prev.guestReminders.length > 0
          ? prev.guestReminders
          : seedGuestReminders;
        const exists = current.some((r) => r.id === id);
        const nextList: GuestReminder[] = exists
          ? current.map((r) => (r.id === id ? { ...r, ...patch } : r))
          : [
              {
                id,
                guestName: patch.guestName || 'Guest',
                room: patch.room || 'General',
                title: patch.title || 'Guest Reminder',
                text: patch.text || '',
                dueDateTime: patch.dueDateTime || `${patch.dueDate || 'Today'}, ${patch.dueTime || ''}`,
                status: patch.status || 'pending',
                priority: patch.priority || 'normal',
                createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                ...patch,
              },
              ...current,
            ];
        return {
          ...prev,
          guestReminders: nextList,
        };
      });
      notify(`Reminder updated for Room ${patch.room ?? ''}`);
    },
    [notify],
  );

  const deleteGuestReminder = useCallback<DemoApi['deleteGuestReminder']>(
    (id) => {
      const mode = remindersBackendModeRef.current;
      const previous = (state.guestReminders ?? seedGuestReminders).find((r) => r.id === id);
      setState((prev) => ({
        ...prev,
        guestReminders: (prev.guestReminders ?? seedGuestReminders).filter((r) => r.id !== id),
      }));
      if (mode === 'guest' || mode === 'staff') {
        const req =
          mode === 'guest'
            ? deleteMyGuestReminder(id)
            : deleteHotelReminder(currentHotelSlugRef.current, id);
        void req
          .then(() => {
            notify('Guest reminder deleted');
          })
          .catch((err: unknown) => {
            if (previous) {
              setState((prev) => ({
                ...prev,
                guestReminders: (prev.guestReminders ?? []).some((r) => r.id === id)
                  ? prev.guestReminders
                  : [previous, ...(prev.guestReminders ?? [])],
              }));
            }
            const msg = err instanceof Error && err.message ? err.message : 'Unable to delete reminder.';
            notify(msg);
          });
        return;
      }

      notify('Guest reminder deleted');
    },
    [notify, state.guestReminders],
  );

  const submitSecuritySafetyAlert = useCallback<DemoApi['submitSecuritySafetyAlert']>(
    (input) => {
      const alertId = `alert-${Date.now().toString().slice(-4)}`;
      const ref = nextRef('INC', input.location);
      const now = nowLabel();
      const newAlert: SafetyAlertRecord = {
        ...input,
        id: alertId,
        ref,
        status: 'draft_pending_validation',
        reportedBy: 'Inspector Roy (EMP-0108)',
        reportedAt: `Today, ${now}`,
        auditHistory: [
          {
            at: now,
            actor: 'Inspector Roy',
            role: 'security_responder',
            action: 'Drafted safety broadcast alert and submitted for Front Desk validation',
          },
        ],
        acknowledgedBy: ['security_responder'],
      };

      const newNotif: InAppNotification = {
        id: uid(),
        roleId: 'front_desk_coordinator',
        title: `🚨 Urgent: New Safety Alert ${ref} Requires Front Desk Validation`,
        message: `${input.title} (${input.location}). Review operational impact and escalate to Manager for broadcast.`,
        timestamp: now,
        read: false,
        priority: 'urgent',
        link: '/staff/front-desk',
      };

      setState((prev) => ({
        ...prev,
        safetyAlerts: [newAlert, ...(prev.safetyAlerts ?? seedSafetyAlerts)],
        notifications: [newNotif, ...(prev.notifications ?? [])],
        feed: [
          {
            id: uid(),
            at: now,
            role: 'Security',
            text: `Draft safety alert ${ref} submitted to Front Desk for validation: ${input.title}`,
          },
          ...prev.feed,
        ],
      }));

      notify(`Safety Alert ${ref} submitted for Front Desk validation`);
    },
    [notify],
  );

  const validateSafetyAlertByFrontDesk = useCallback<DemoApi['validateSafetyAlertByFrontDesk']>(
    (alertId, notes) => {
      const now = nowLabel();
      let alertRef = '';
      setState((prev) => {
        const list = prev.safetyAlerts ?? seedSafetyAlerts;
        const target = list.find((a) => a.id === alertId);
        if (!target) return prev;
        alertRef = target.ref;

        const updated: SafetyAlertRecord = {
          ...target,
          status: 'validated_pending_approval',
          validatedBy: 'Maya Lin (Front Desk Lead)',
          validatedAt: `Today, ${now}`,
          auditHistory: [
            ...target.auditHistory,
            {
              at: now,
              actor: 'Maya Lin',
              role: 'front_desk_coordinator',
              action: 'Validated operational impact and forwarded to Manager for broadcast authorization',
              notes,
            },
          ],
        };

        const gmNotif: InAppNotification = {
          id: uid(),
          roleId: 'general_manager',
          title: `Broadcast Sign-Off Required: Safety Alert ${target.ref}`,
          message: `${target.title} validated by Front Desk. Executive broadcast approval required before property-wide activation.`,
          timestamp: now,
          read: false,
          priority: 'urgent',
          link: '/staff/general-manager',
        };

        const dmNotif: InAppNotification = {
          id: uid(),
          roleId: 'department_dispatcher_supervisor',
          title: `Broadcast Sign-Off Required: Safety Alert ${target.ref}`,
          message: `${target.title} validated by Front Desk. Manager review requested.`,
          timestamp: now,
          read: false,
          priority: 'urgent',
          link: '/staff/department-manager',
        };

        return {
          ...prev,
          safetyAlerts: list.map((a) => (a.id === alertId ? updated : a)),
          notifications: [gmNotif, dmNotif, ...(prev.notifications ?? [])],
          feed: [
            {
              id: uid(),
              at: now,
              role: 'Front Desk',
              text: `Front Desk validated safety alert ${target.ref}; escalated to General Manager for broadcast approval`,
            },
            ...prev.feed,
          ],
        };
      });

      notify(`Safety Alert ${alertRef} validated and escalated to General Manager for broadcast sign-off`);
    },
    [notify],
  );

  const approveSafetyAlertByManager = useCallback<DemoApi['approveSafetyAlertByManager']>(
    (alertId, approved, notes) => {
      const now = nowLabel();
      let alertRef = '';
      setState((prev) => {
        const list = prev.safetyAlerts ?? seedSafetyAlerts;
        const target = list.find((a) => a.id === alertId);
        if (!target) return prev;
        alertRef = target.ref;

        const nextStatus: SafetyAlertStatus = approved ? 'approved_ready_broadcast' : 'rejected';
        const updated: SafetyAlertRecord = {
          ...target,
          status: nextStatus,
          approvedBy: approved ? 'Priya Nair (General Manager)' : undefined,
          approvedAt: approved ? `Today, ${now}` : undefined,
          auditHistory: [
            ...target.auditHistory,
            {
              at: now,
              actor: 'Priya Nair',
              role: 'general_manager',
              action: approved
                ? 'Approved safety alert broadcast across hotel property'
                : 'Rejected broadcast of safety alert; returned for standard local handling',
              notes,
            },
          ],
        };

        const fdNotif: InAppNotification = {
          id: uid(),
          roleId: 'front_desk_coordinator',
          title: approved ? `✅ Safety Alert ${target.ref} APPROVED for Broadcast` : `❌ Safety Alert ${target.ref} REJECTED by Manager`,
          message: approved
            ? `General Manager approved broadcast of "${target.title}". Execute property broadcast now.`
            : `General Manager rejected broadcast: ${notes ?? 'Handle as local department issue'}.`,
          timestamp: now,
          read: false,
          priority: approved ? 'urgent' : 'warning',
          link: '/staff/front-desk',
        };

        return {
          ...prev,
          safetyAlerts: list.map((a) => (a.id === alertId ? updated : a)),
          notifications: [fdNotif, ...(prev.notifications ?? [])],
          feed: [
            {
              id: uid(),
              at: now,
              role: 'General Manager',
              text: approved
                ? `General Manager APPROVED safety broadcast for ${target.ref}: ${target.title}`
                : `General Manager REJECTED safety broadcast for ${target.ref}`,
            },
            ...prev.feed,
          ],
        };
      });

      notify(
        approved
          ? `Safety Alert ${alertRef} APPROVED for broadcast by General Manager`
          : `Safety Alert ${alertRef} rejected by Manager`,
      );
    },
    [notify],
  );

  const broadcastSafetyAlert = useCallback<DemoApi['broadcastSafetyAlert']>(
    (alertId) => {
      const now = nowLabel();
      const approved = stateRef.current.safetyAlerts?.find(alert => alert.id === alertId);
      if (approved?.status !== 'approved_ready_broadcast') return;
      setState((prev) => {
        const list = prev.safetyAlerts ?? seedSafetyAlerts;
        const target = list.find((a) => a.id === alertId);
        if (target?.status !== 'approved_ready_broadcast') return prev;

        const updated: SafetyAlertRecord = {
          ...target,
          status: 'broadcast_active',
          broadcastAt: `Today, ${now}`,
          auditHistory: [
            ...target.auditHistory,
            {
              at: now,
              actor: 'Front Desk Broadcast Engine',
              role: 'front_desk_coordinator',
              action: `Safety alert broadcast to ${target.broadcastScope.replaceAll('_', ' ')}`,
            },
          ],
        };

        const recipients: RoleId[] = [
          'task_fulfiller',
          'department_dispatcher_supervisor',
          'front_desk_coordinator',
          'general_manager',
        ];

        const broadcastNotifs: InAppNotification[] = recipients.map((rId) => ({
          id: uid(),
          roleId: rId,
          title: `🚨 SAFETY ALERT BROADCAST: ${target.title}`,
          message: `${target.description} (Location: ${target.location}). Exercise operational precautions.`,
          timestamp: now,
          read: false,
          itemId: target.id,
          priority: target.priority,
          link: rId === 'general_manager' ? '/staff/general-manager' : '/staff/front-desk',
        }));

        return {
          ...prev,
          safetyAlerts: [updated, ...list.filter(alert => alert.id !== alertId)],
          notifications: [...broadcastNotifs, ...(prev.notifications ?? [])],
          feed: [
            {
              id: uid(),
              at: now,
              role: 'Front Desk',
              text: `Safety alert ${target.ref} published for ${target.broadcastScope.replaceAll('_', ' ')}`,
            },
            ...prev.feed,
          ],
        };
      });

      notify(`Safety alert ${approved.ref} published`);
    },
    [notify],
  );

  const resolveSafetyAlert = useCallback<DemoApi['resolveSafetyAlert']>(
    (alertId, notes) => {
      const now = nowLabel();
      setState((prev) => {
        const list = prev.safetyAlerts ?? seedSafetyAlerts;
        return {
          ...prev,
          safetyAlerts: list.map((a) =>
            a.id === alertId
              ? {
                ...a,
                status: 'resolved' as const,
                resolvedAt: `Today, ${now}`,
                auditHistory: [
                  ...a.auditHistory,
                  {
                    at: now,
                    actor: 'Security & Operations Command',
                    role: 'security_responder',
                    action: 'Safety alert resolved and stand-down order broadcasted',
                    notes,
                  },
                ],
              }
              : a,
          ),
          feed: [
            {
              id: uid(),
              at: now,
              role: 'Security',
              text: `Safety Alert stood down and marked resolved. All operational perimeters normal.`,
            },
            ...prev.feed,
          ],
        };
      });
      notify('Safety Alert marked resolved and stood down');
    },
    [notify],
  );

  const acknowledgeSafetyAlert = useCallback<DemoApi['acknowledgeSafetyAlert']>(
    (alertId, roleOrUser) => {
      setState((prev) => {
        const list = prev.safetyAlerts ?? seedSafetyAlerts;
        return {
          ...prev,
          safetyAlerts: list.map((a) => {
            if (a.id !== alertId) return a;
            const existing = a.acknowledgedBy ?? [];
            if (existing.includes(roleOrUser)) return a;
            return {
              ...a,
              acknowledgedBy: [...existing, roleOrUser],
            };
          }),
        };
      });
    },
    [],
  );

  const setCurrentHotelSlug = useCallback((slug: string, name?: string) => {
    if (!slug) return;
    if (slug !== currentHotelSlugRef.current) {
      remindersBackendModeRef.current = 'none';
      setRemindersBackendMode('none');
      lostFoundBackendModeRef.current = 'none';
      setLostFoundBackendMode('none');
    }
    setCurrentHotelSlugState(slug);
    const label = name || (slug === 'grand-adp' ? 'The Grand ADP' : slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));
    setCurrentHotelNameState(label);

    try {
      const key = getTenantStorageKey(slug);
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DemoState>;
        if (slug !== 'grand-adp') {
          const freshBase = seedFreshTenantState(slug, label);
          setStoredState({ ...freshBase, ...parsed });
        } else {
          setStoredState(parsed as DemoState);
        }
      } else if (slug !== 'grand-adp') {
        const fresh = seedFreshTenantState(slug, label);
        setStoredState(fresh);
        window.localStorage.setItem(key, JSON.stringify(fresh));
      } else {
        setStoredState(seedState(false));
      }
    } catch {
      /* ignore storage read error */
    }
  }, []);

  const resetTenantToFreshState = useCallback((slug: string) => {
    const key = getTenantStorageKey(slug);
    try {
      window.localStorage.removeItem(key);
    } catch {}
    const fresh = seedFreshTenantState(slug);
    setStoredState(fresh);
    try {
      window.localStorage.setItem(key, JSON.stringify(fresh));
    } catch {}
    notify(`Hotel tenant '${slug}' reset to clean operational state`);
  }, [notify]);

  const reset = useCallback(() => {
    const key = getTenantStorageKey(currentHotelSlug);
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (currentHotelSlug !== 'grand-adp') {
      const fresh = seedFreshTenantState(currentHotelSlug, currentHotelName);
      setStoredState({ ...fresh, theme: stateRef.current.theme });
      notify(`Hotel ${currentHotelName} reset to clean state`);
    } else {
      setStoredState({ ...seedState(), theme: stateRef.current.theme });
      notify('Demo data reset to its initial state');
    }
  }, [notify, currentHotelSlug, currentHotelName]);

  const addFloor = useCallback((floor: number, name?: string, wing?: string) => {
    const floorName = name || `FLOOR ${floor}`;
    const wingName = wing || `Floor ${floor} Wing`;
    addHotelFloor(currentHotelSlug, { floor, name: floorName, wing: wingName });
    setState((prev) => {
      const existingFloors = prev.customFloors ?? [];
      const updatedFloors = existingFloors.some((f) => f.floor === floor)
        ? existingFloors.map((f) => (f.floor === floor ? { floor, name: floorName, wing: wingName } : f))
        : [...existingFloors, { floor, name: floorName, wing: wingName }];

      const updatedRemoved = (prev.removedFloors ?? []).filter((f) => f !== floor);
      return {
        ...prev,
        customFloors: updatedFloors,
        removedFloors: updatedRemoved,
      };
    });
    notify(`Floor ${floor} added to inventory`);
  }, [notify, setState, currentHotelSlug]);

  const removeFloor = useCallback((floor: number) => {
    deleteHotelFloor(currentHotelSlug, floor);
    setState((prev) => {
      const updatedRemoved = Array.from(new Set([...(prev.removedFloors ?? []), floor]));
      const updatedCustom = (prev.customFloors ?? []).filter((f) => f.floor !== floor);
      return {
        ...prev,
        removedFloors: updatedRemoved,
        customFloors: updatedCustom,
      };
    });
    notify(`Floor ${floor} removed from inventory`);
  }, [notify, setState, currentHotelSlug]);

  const addRoom = useCallback(async (room: CustomRoomSpec): Promise<{ ok: boolean; error?: string }> => {
    if (currentHotelSlug) {
      const res = await addHotelRoomWithResult(currentHotelSlug, {
        roomNumber: room.no,
        floor: room.floor,
        typeTag: room.typeTag,
        typeFull: room.typeFull,
        readiness: room.readiness,
        occupied: room.occupied,
        guestName: room.guestName,
        guestPhone: room.guestPhone,
        guestEmail: room.guestEmail,
        pin: room.pin,
      });
      if (!res.ok) {
        return res;
      }
    }
    setState((prev) => {
      const existingCustom = prev.customRooms ?? [];
      const updatedCustom = existingCustom.some((r) => r.no === room.no)
        ? existingCustom.map((r) => (r.no === room.no ? room : r))
        : [...existingCustom, room];

      const updatedRemoved = (prev.removedRoomNos ?? []).filter((no) => no !== room.no);

      const existingFdRooms = prev.frontDesk?.rooms ?? [];
      const updatedFdRooms = existingFdRooms.some((r) => r.no === room.no)
        ? existingFdRooms.map((r) =>
            r.no === room.no
              ? {
                  ...r,
                  floor: room.floor,
                  readiness: room.readiness ?? r.readiness,
                  occupied: room.occupied ?? r.occupied,
                }
              : r,
          )
        : [
            ...existingFdRooms,
            {
              no: room.no,
              floor: room.floor,
              readiness: room.readiness ?? 'ready',
              occupied: room.occupied ?? false,
              dnd: room.dnd ?? false,
            },
          ];

      return {
        ...prev,
        customRooms: updatedCustom,
        removedRoomNos: updatedRemoved,
        frontDesk: {
          ...prev.frontDesk,
          rooms: updatedFdRooms,
        },
      };
    });
    notify(`Room ${room.no} (${room.typeFull}) added on Floor ${room.floor}`);
    return { ok: true };
  }, [notify, setState, currentHotelSlug]);

  const removeRoom = useCallback(async (roomNo: string): Promise<void> => {
    if (currentHotelSlug) {
      await deleteHotelRoom(currentHotelSlug, roomNo);
    }
    setState((prev) => {
      const updatedRemoved = Array.from(new Set([...(prev.removedRoomNos ?? []), roomNo]));
      const updatedCustom = (prev.customRooms ?? []).filter((r) => r.no !== roomNo);
      const updatedFdRooms = (prev.frontDesk?.rooms ?? []).filter((r) => r.no !== roomNo);
      return {
        ...prev,
        removedRoomNos: updatedRemoved,
        customRooms: updatedCustom,
        frontDesk: {
          ...prev.frontDesk,
          rooms: updatedFdRooms,
        },
      };
    });
    notify(`Room ${roomNo} removed from inventory`);
  }, [notify, setState, currentHotelSlug]);


  const updateDndStatus = useCallback<DemoApi['updateDndStatus']>(
    (room, active, duration, instructions) => {
      const timestamp = nowLabel();
      const newDndEntry: DndHistoryRecord = {
        id: `dnd-${uid()}`,
        room,
        action: active ? 'activated' : 'deactivated',
        duration: duration || (active ? 'Until further notice' : 'Manual release'),
        instructions: instructions || (active ? 'Do not disturb requested' : 'DND deactivated by guest'),
        timestamp,
        updatedBy: 'Guest (Mobile Portal)',
      };

      setState((prev) => {
        const nextRooms = (prev.frontDesk?.rooms ?? []).map((r) =>
          r.no === room ? { ...r, dnd: active } : r
        );
        const prevPrefs = prev.guestPreferences?.[room] ?? {
          allergies: [],
          dietaryRestrictions: [],
          dnd: false,
          personalInstructions: '',
          specialRequests: [],
        };
        const nextPrefs = {
          ...prev.guestPreferences,
          [room]: { ...prevPrefs, dnd: active, personalInstructions: instructions || prevPrefs.personalInstructions },
        };
        const nextHistory = [newDndEntry, ...(prev.dndHistory ?? [])];

        const guestNotif: GuestNotification = {
          id: `gnotif-${uid()}`,
          room,
          category: 'Service Request Updates',
          title: active ? 'Do Not Disturb Active' : 'Do Not Disturb Deactivated',
          message: active
            ? `DND is set for Room ${room} (${newDndEntry.duration}). Housekeeping and callers will hold service.`
            : 'DND has been cleared. Normal hotel service has resumed.',
          date: 'Today',
          time: timestamp,
          read: false,
          targetTab: 'services',
        };

        const staffNotif: InAppNotification = {
          id: uid(),
          roleId: 'front_desk_coordinator',
          title: active ? `Room ${room} Activated DND` : `Room ${room} Cleared DND`,
          message: active
            ? `Guest in Room ${room} set DND (${newDndEntry.duration}). Note: ${newDndEntry.instructions}`
            : `Guest in Room ${room} cleared DND status.`,
          timestamp,
          read: false,
          type: 'alert',
        };

        return {
          ...prev,
          dndHistory: nextHistory,
          guestPreferences: nextPrefs,
          frontDesk: {
            ...prev.frontDesk,
            rooms: nextRooms,
          },
          guestNotifications: [guestNotif, ...(prev.guestNotifications ?? [])],
          notifications: [staffNotif, ...(prev.notifications ?? [])],
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'Guest Portal',
              text: `Room ${room} ${active ? 'enabled' : 'disabled'} Do Not Disturb · ${newDndEntry.duration}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });
      notify(active ? `Do Not Disturb activated for Room ${room}` : 'Do Not Disturb turned off');
    },
    [notify],
  );

  const submitGuestMessageToFrontDesk = useCallback<DemoApi['submitGuestMessageToFrontDesk']>(
    (room, subject, message, instructions) => {
      const timestamp = nowLabel();
      const id = `msg-${uid()}`;
      const stay = (stateRef.current.frontDesk?.stays ?? []).find((s) => s.room === room && s.status === 'in_house');
      const guestName = stay?.guest ?? 'Guest of Room ' + room;

      const newMsg: GuestFrontDeskMessage = {
        id,
        room,
        guestName,
        subject,
        message,
        instructions,
        status: 'Received',
        createdAt: `Today, ${timestamp}`,
        replies: [],
        bookingRef: stay?.bookingRef ?? 'BK-7740',
      };

      const fdTask: WorkItem = {
        id: `fd-msg-${id}`,
        title: `Guest Message · ${subject}`,
        meta: `Direct Portal Message · Room ${room} · ${guestName}`,
        status: 'Open',
        chip: 'Guest message',
        tone: 'info',
        room,
        guest: true,
        category: 'front_desk',
        description: `${message}${instructions ? ` (Notes: ${instructions})` : ''}`,
        createdAt: timestamp,
        owner: 'Front Desk',
        ref: `MSG-${room}-${String(Date.now()).slice(-4)}`,
        history: [{ at: timestamp, status: 'Received', note: 'Received directly from Guest Portal' }],
      };

      const guestNotif: GuestNotification = {
        id: `gnotif-${uid()}`,
        room,
        category: 'Front Desk Messages',
        title: 'Message Delivered to Front Desk',
        message: `Your message "${subject}" has been received by our Front Desk team. We will respond promptly.`,
        date: 'Today',
        time: timestamp,
        read: false,
        targetTab: 'services',
        targetSubtab: 'front_desk',
        targetId: id,
      };

      setState((prev) => ({
        ...prev,
        frontDeskMessages: [newMsg, ...(prev.frontDeskMessages ?? [])],
        guestNotifications: [guestNotif, ...(prev.guestNotifications ?? [])],
        items: {
          ...prev.items,
          front_desk_coordinator: [fdTask, ...(prev.items.front_desk_coordinator ?? [])],
        },
        feed: [
          {
            id: uid(),
            at: timestamp,
            role: 'Guest Portal',
            text: `Guest message received from Room ${room}: "${subject}"`,
          },
          ...prev.feed,
        ].slice(0, 30),
      }));

      notify('Message sent to Front Desk');
      return id;
    },
    [notify],
  );

  const replyGuestMessage = useCallback<DemoApi['replyGuestMessage']>(
    (messageId, replyText, sender) => {
      const timestamp = nowLabel();
      const replyEntry: GuestFrontDeskReply = {
        id: `rep-${uid()}`,
        sender,
        senderName: sender === 'guest' ? 'You (Guest)' : 'Maya Lin (Front Desk Lead)',
        text: replyText.trim(),
        at: `Today, ${timestamp}`,
      };

      setState((prev) => {
        const msgs = (prev.frontDeskMessages ?? []).map((m) => {
          if (m.id === messageId) {
            return {
              ...m,
              status: (sender === 'guest' ? 'Sent' : 'Responded') as GuestFrontDeskMessage['status'],
              replies: [...m.replies, replyEntry],
            };
          }
          return m;
        });

        const target = (prev.frontDeskMessages ?? []).find((m) => m.id === messageId);
        const room = target?.room ?? '402';

        let guestNotifs = prev.guestNotifications ?? [];
        if (sender === 'front_desk') {
          guestNotifs = [
            {
              id: `gnotif-${uid()}`,
              room,
              category: 'Front Desk Messages',
              title: `Front Desk Replied: ${target?.subject || 'Inquiry'}`,
              message: replyText.slice(0, 120),
              date: 'Today',
              time: timestamp,
              read: false,
              targetTab: 'services',
              targetSubtab: 'front_desk',
              targetId: messageId,
            },
            ...guestNotifs,
          ];
        }

        return {
          ...prev,
          frontDeskMessages: msgs,
          guestNotifications: guestNotifs,
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: sender === 'guest' ? 'Guest Portal' : 'Front Desk',
              text: sender === 'guest' ? `Guest reply on #${messageId}` : `Front Desk responded to Room ${room}`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      notify(sender === 'guest' ? 'Reply sent to Front Desk' : 'Response dispatched to guest');
    },
    [notify],
  );

  const submitGuestComplaint = useCallback<DemoApi['submitGuestComplaint']>(
    (input) => {
      const timestamp = nowLabel();
      const complaintId = nextRef('GC', input.room);
      const id = `cmp-${uid()}`;
      const stay = (stateRef.current.frontDesk?.stays ?? []).find((s) => s.room === input.room && s.status === 'in_house');

      const newRecord: GuestComplaintRecord = {
        id,
        complaintId,
        room: input.room,
        guestName: input.guestName,
        bookingRef: stay?.bookingRef,
        category: input.category,
        department: input.department,
        title: input.title,
        description: input.description,
        photoUrl: input.photoUrl || input.attachments?.find((a) => a.type?.startsWith('image/'))?.url,
        preferredResolution: input.preferredResolution,
        additionalInstructions: input.additionalInstructions,
        attachments: input.attachments,
        submittedAt: `Today, ${timestamp}`,
        status: 'Submitted',
        assignedTo: 'Front Desk & Duty Operations',
        history: [
          { at: timestamp, status: 'Submitted', note: 'Registered via Guest Portal' },
          { at: timestamp, status: 'Under Review', note: 'Routing to Duty Manager & Department Head' },
        ],
      };

      const complaintCase: ComplaintCase = {
        id: `cc-${id}`,
        ref: complaintId,
        room: input.room,
        guest: input.guestName,
        summary: `[${input.category}] ${input.title}: ${input.description.slice(0, 80)}`,
        severity: input.category === 'Staff Behaviour' || input.category === 'Billing' ? 'critical' : 'normal',
        comp: 0,
        compApplied: false,
        createdAt: timestamp,
        category: input.category,
        status: 'Submitted',
        photoUrl: input.photoUrl,
      };

      const managerTask: WorkItem = {
        id: `mgr-cmp-${id}`,
        title: `Guest Complaint · ${input.category}: ${input.title}`,
        meta: `Room ${input.room} · ${input.guestName} · Portal submission`,
        status: 'Open',
        chip: 'Guest Complaint',
        tone: 'danger',
        room: input.room,
        guest: true,
        priority: 'urgent',
        ref: complaintId,
        createdAt: timestamp,
        description: input.description,
        history: [{ at: timestamp, status: 'Submitted', note: 'Logged by guest' }],
      };

      const guestNotif: GuestNotification = {
        id: `gnotif-${uid()}`,
        room: input.room,
        category: 'Complaint Updates',
        title: `Complaint Registered · ${complaintId}`,
        message: `Your complaint regarding "${input.title}" is under active review by hotel management. Ticket: ${complaintId}`,
        date: 'Today',
        time: timestamp,
        read: false,
        targetTab: 'complaints',
        targetId: complaintId,
      };

      setState((prev) => ({
        ...prev,
        guestComplaints: [newRecord, ...(prev.guestComplaints ?? [])],
        guestNotifications: [guestNotif, ...(prev.guestNotifications ?? [])],
        frontDesk: {
          ...prev.frontDesk,
          complaints: [complaintCase, ...(prev.frontDesk?.complaints ?? [])],
        },
        items: {
          ...prev.items,
          general_manager: [managerTask, ...(prev.items.general_manager ?? [])],
          front_desk_coordinator: [managerTask, ...(prev.items.front_desk_coordinator ?? [])],
        },
        feed: [
          {
            id: uid(),
            at: timestamp,
            role: 'Guest Portal',
            text: `Complaint ${complaintId} registered for Room ${input.room} (${input.category})`,
          },
          ...prev.feed,
        ].slice(0, 30),
      }));

      notify(`Complaint registered (ID: ${complaintId})`);
      return complaintId;
    },
    [notify],
  );

  const submitGuestFrontDeskRequest = useCallback<DemoApi['submitGuestFrontDeskRequest']>(
    (input) => {
      const timestamp = nowLabel();
      const id = `req-${uid()}`;
      const ref = nextRef('TSK', input.room);
      const stay = (stateRef.current.frontDesk?.stays ?? []).find((s) => s.room === input.room && s.status === 'in_house');

      const newMsg: GuestFrontDeskMessage = {
        id,
        room: input.room,
        guestName: input.guestName,
        subject: input.title,
        message: input.description,
        instructions: input.additionalInstructions,
        category: input.category,
        preferredDateTime: input.preferredDateTime,
        attachments: input.attachments,
        status: 'Submitted',
        createdAt: `Today, ${timestamp}`,
        replies: [],
        bookingRef: stay?.bookingRef ?? 'BK-402-992',
      };

      const fdTask: WorkItem = {
        id: `fd-req-${id}`,
        title: `Guest Request · [${input.category}] ${input.title}`,
        meta: `Front Desk Service · Room ${input.room} · ${input.guestName}`,
        status: 'Submitted',
        chip: input.category,
        tone: 'info',
        room: input.room,
        guest: true,
        category: 'front_desk',
        description: `${input.description}${input.preferredDateTime ? `\nPreferred Time: ${input.preferredDateTime}` : ''}${input.additionalInstructions ? `\nInstructions: ${input.additionalInstructions}` : ''}`,
        createdAt: `Today, ${timestamp}`,
        owner: 'Front Desk',
        ref,
        history: [{ at: timestamp, status: 'Submitted', note: `Request logged by guest via Front Desk Portal` }],
      };

      setState((prev) => ({
        ...prev,
        frontDeskMessages: [newMsg, ...(prev.frontDeskMessages ?? [])],
        items: {
          ...prev.items,
          front_desk_coordinator: [fdTask, ...(prev.items.front_desk_coordinator ?? [])],
        },
        feed: [
          {
            id: uid(),
            at: timestamp,
            role: 'Guest Portal',
            text: `Guest request ${ref} (${input.category}) submitted from Room ${input.room}: "${input.title}"`,
          },
          ...prev.feed,
        ].slice(0, 30),
      }));

      notify(`Request ${ref} submitted to Front Desk coordinator`);
      return ref;
    },
    [notify],
  );

  const submitGuestIncident = useCallback<DemoApi['submitGuestIncident']>(
    (input) => {
      const timestamp = nowLabel();
      const ref = nextRef('INC', input.room);
      const id = `inc-${uid()}`;
      const stay = (stateRef.current.frontDesk?.stays ?? []).find((s) => s.room === input.room && s.status === 'in_house');

      const newRecord: GuestIncidentRecord = {
        id,
        ref,
        room: input.room,
        guestName: input.guestName,
        bookingRef: stay?.bookingRef ?? 'BK-402-992',
        category: input.category,
        title: input.title,
        description: input.description,
        incidentDateTime: input.incidentDateTime,
        location: input.location,
        peopleInvolved: input.peopleInvolved,
        immediateAssistanceRequired: input.immediateAssistanceRequired,
        attachments: input.attachments,
        additionalInfo: input.additionalInfo,
        status: 'Submitted',
        submittedAt: `Today, ${timestamp}`,
        history: [
          { at: timestamp, status: 'Submitted', note: 'Incident report logged via Guest Portal', staff: 'Guest' },
          { at: timestamp, status: 'Received', note: input.immediateAssistanceRequired ? 'URGENT: Dispatched to Duty Manager & Security Responder' : 'Received by Front Desk & Security team', staff: 'System' },
        ],
      };

      const taskPriority = input.immediateAssistanceRequired ? 'critical' : 'normal';
      const taskTone = input.immediateAssistanceRequired ? 'danger' : 'warning';
      const taskChip = input.immediateAssistanceRequired ? 'URGENT INCIDENT' : 'Incident Report';

      const workItem: WorkItem = {
        id: `wi-${id}`,
        title: `Incident: [${input.category}] ${input.title}`,
        meta: `Guest Incident Report · Room ${input.room} · ${input.guestName}`,
        status: 'Submitted',
        chip: taskChip,
        tone: taskTone,
        priority: taskPriority,
        room: input.room,
        guest: true,
        category: 'safety',
        location: input.location,
        ref,
        createdAt: `Today, ${timestamp}`,
        description: `Incident Report (${ref}):\nCategory: ${input.category}\nLocation: ${input.location}\nTime: ${input.incidentDateTime}\nImmediate Assistance: ${input.immediateAssistanceRequired ? 'YES - URGENT' : 'No'}\n\nDescription:\n${input.description}${input.peopleInvolved ? `\nPeople Involved: ${input.peopleInvolved}` : ''}${input.additionalInfo ? `\nAdditional Info: ${input.additionalInfo}` : ''}`,
        history: [{ at: timestamp, status: 'Submitted', note: `Incident filed by Room ${input.room}` }],
      };

      const notification: InAppNotification = {
        id: uid(),
        title: input.immediateAssistanceRequired ? `🚨 URGENT GUEST INCIDENT: Room ${input.room}` : `New Incident Report: Room ${input.room}`,
        message: `${input.title} (${input.location}) - ${input.description.slice(0, 100)}`,
        timestamp,
        roleId: 'general_manager',
        read: false,
        type: 'alert',
        itemId: id,
      };

      const fdNotification: InAppNotification = {
        ...notification,
        id: uid(),
        roleId: 'front_desk_coordinator',
      };

      setState((prev) => ({
        ...prev,
        guestIncidents: [newRecord, ...(prev.guestIncidents ?? [])],
        items: {
          ...prev.items,
          front_desk_coordinator: [workItem, ...(prev.items.front_desk_coordinator ?? [])],
          general_manager: [workItem, ...(prev.items.general_manager ?? [])],
        },
        notifications: [notification, fdNotification, ...(prev.notifications ?? [])].slice(0, 50),
        feed: [
          {
            id: uid(),
            at: timestamp,
            role: input.immediateAssistanceRequired ? 'Security Alert' : 'Front Desk',
            text: `Incident ${ref} (${input.category}) filed by Room ${input.room}: ${input.title}`,
          },
          ...prev.feed,
        ].slice(0, 30),
      }));

      notify(input.immediateAssistanceRequired ? `🚨 Urgent incident reported! Team dispatched.` : `Incident report ${ref} submitted to Front Desk & Security.`);
      return ref;
    },
    [notify],
  );

  const submitGuestLostItemReport = useCallback<DemoApi['submitGuestLostItemReport']>(
    (input) => {
      const timestamp = nowLabel();
      const ref = `LF-${input.room}-${String(Date.now()).slice(-4)}`;
      const mode = lostFoundBackendModeRef.current;

      if (mode === 'guest') {
        void createMyGuestLostReport({
          itemName: input.itemName,
          category: input.category,
          description: input.description,
          dateLost: input.dateLost || 'Today',
          timeLost: input.timeLost,
          lastLocation: input.lastLocation || 'Hotel Property',
          photoUrl: input.photoUrl,
          additionalInfo: input.additionalInfo,
        })
          .then((saved) => {
            setState((prev) => ({
              ...prev,
              guestLostReports: [
                saved,
                ...(prev.guestLostReports ?? []).filter((r) => r.id !== saved.id),
              ],
              feed: [
                {
                  id: uid(),
                  at: timestamp,
                  role: 'Guest Portal',
                  text: `Lost item report ${saved.ref} (${saved.itemName}) filed for Room ${saved.room}`,
                },
                ...prev.feed,
              ].slice(0, 30),
            }));
            notify(`Lost item report submitted (${saved.ref})`);
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error && err.message ? err.message : 'Unable to submit lost item report.';
            notify(msg);
          });
        return ref;
      }

      const id = `lr-${uid()}`;

      const newRecord: GuestLostItemRecord = {
        id,
        ref,
        room: input.room,
        guestName: input.guestName,
        itemName: input.itemName,
        category: input.category,
        description: input.description,
        dateLost: input.dateLost || "Today",
        timeLost: input.timeLost,
        lastLocation: input.lastLocation || "Hotel Property",
        photoUrl: input.photoUrl,
        additionalInfo: input.additionalInfo,
        status: 'Reported',
        submittedAt: `Today, ${timestamp}`,
        history: [
          { at: timestamp, status: 'Reported', note: `Last seen: ${input.lastLocation || 'Hotel Property'}` },
          { at: timestamp, status: 'Searching', note: 'Searching property inventory' },
        ],
      };

      const lostTask: WorkItem = {
        id: `fd-lf-${id}`,
        title: `Lost Item · ${input.itemName}`,
        meta: `Lost & Found · Room ${input.room} · ${input.guestName}`,
        status: 'Open',
        chip: 'Lost item report',
        tone: 'warning',
        room: input.room,
        guest: true,
        category: 'lost_found',
        description: `Item: ${input.itemName} (${input.category})\nLast location: ${input.lastLocation}\nLost around: ${input.dateLost}\n${input.description}`,
        createdAt: timestamp,
        ref,
        history: [{ at: timestamp, status: 'Reported', note: 'Report submitted by guest' }],
      };

      const guestNotif: GuestNotification = {
        id: `gnotif-${uid()}`,
        room: input.room,
        category: 'Service Request Updates',
        title: `Lost Item Reported · ${ref}`,
        message: `Your report for "${input.itemName}" has been received. Front Desk and Security are searching recent turn-in logs.`,
        date: 'Today',
        time: timestamp,
        read: false,
        targetTab: 'lost_found',
        targetId: ref,
      };

      setState((prev) => ({
        ...prev,
        guestLostReports: [newRecord, ...(prev.guestLostReports ?? [])],
        guestNotifications: [guestNotif, ...(prev.guestNotifications ?? [])],
        items: {
          ...prev.items,
          front_desk_coordinator: [lostTask, ...(prev.items.front_desk_coordinator ?? [])],
        },
        feed: [
          {
            id: uid(),
            at: timestamp,
            role: 'Guest Portal',
            text: `Lost item report ${ref} (${input.itemName}) filed for Room ${input.room}`,
          },
          ...prev.feed,
        ].slice(0, 30),
      }));

      notify(`Lost item report submitted (${ref})`);
      return ref;
    },
    [notify],
  );

  const submitGuestFoundItemClaim = useCallback<DemoApi['submitGuestFoundItemClaim']>(
    (input) => {
      const timestamp = nowLabel();
      const ref = `CLM-${input.room}-${String(Date.now()).slice(-4)}`;
      const mode = lostFoundBackendModeRef.current;

      if (mode === 'guest') {
        setState((prev) => ({
          ...prev,
          lostFound: (prev.lostFound ?? []).map((item) =>
            item.id === input.itemId
              ? { ...item, claimed: true, claimedRoom: input.room, lifecycleStatus: 'Claim Pending Verification' }
              : item,
          ),
        }));
        void claimMyGuestFoundItem(input.itemId, input.message)
          .then((claim) => {
            setState((prev) => ({
              ...prev,
              feed: [
                {
                  id: uid(),
                  at: timestamp,
                  role: 'Guest Portal',
                  text: `Room ${input.room} claimed found item #${input.itemId} (${input.itemName})`,
                },
                ...prev.feed,
              ].slice(0, 30),
            }));
            notify(`Claim submitted (${claim.claimRef || ref}) to Front Desk`);
            return fetchMyGuestLostFound();
          })
          .then((overview) => {
            if (overview) {
              setState((prev) => ({
                ...prev,
                lostFound: overview.foundItems ?? [],
                lostFoundRestrictedCount: overview.restrictedCount ?? 0,
              }));
            }
          })
          .catch((err: unknown) => {
            const msg = err instanceof Error && err.message ? err.message : 'Unable to submit claim.';
            notify(msg);
          });
        return ref;
      }

      setState((prev) => {
        const nextLostFound = (prev.lostFound ?? []).map((item) => {
          if (item.id === input.itemId) {
            return {
              ...item,
              claimed: true,
              claimedRoom: input.room,
            };
          }
          return item;
        });

        const claimTask: WorkItem = {
          id: `clm-${uid()}`,
          title: `Found Item Claim · ${input.itemName}`,
          meta: `Ownership Verification · Room ${input.room} · ${input.guestName}`,
          status: 'Open',
          chip: 'Claim verification',
          tone: 'info',
          room: input.room,
          guest: true,
          category: 'lost_found',
          description: `Guest claims item ${input.itemName} (Found item #${input.itemId}). Note: ${input.message}`,
          createdAt: timestamp,
          ref,
          history: [{ at: timestamp, status: 'Verification Pending', note: 'Guest submitted ownership verification details' }],
        };

        const guestNotif: GuestNotification = {
          id: `gnotif-${uid()}`,
          room: input.room,
          category: 'Service Request Updates',
          title: `Claim Submitted for ${input.itemName}`,
          message: 'Your ownership claim has been submitted to Front Desk. Please present matching ID to verify and collect.',
          date: 'Today',
          time: timestamp,
          read: false,
          targetTab: 'lost_found',
          targetId: ref,
        };

        return {
          ...prev,
          lostFound: nextLostFound,
          guestNotifications: [guestNotif, ...(prev.guestNotifications ?? [])],
          items: {
            ...prev.items,
            front_desk_coordinator: [claimTask, ...(prev.items.front_desk_coordinator ?? [])],
          },
          feed: [
            {
              id: uid(),
              at: timestamp,
              role: 'Guest Portal',
              text: `Room ${input.room} claimed found item #${input.itemId} (${input.itemName})`,
            },
            ...prev.feed,
          ].slice(0, 30),
        };
      });

      notify('Claim submitted to Front Desk for verification');
      return ref;
    },
    [notify],
  );

  const markGuestNotificationRead = useCallback<DemoApi['markGuestNotificationRead']>(
    (id) => {
      setState((prev) => ({
        ...prev,
        guestNotifications: (prev.guestNotifications ?? []).map((n) =>
          n.id === id ? { ...n, read: true } : n
        ),
      }));
    },
    [],
  );

  const markAllGuestNotificationsRead = useCallback<DemoApi['markAllGuestNotificationsRead']>(
    (room) => {
      setState((prev) => ({
        ...prev,
        guestNotifications: (prev.guestNotifications ?? []).map((n) =>
          n.room === room ? { ...n, read: true } : n
        ),
      }));
      notify('All notifications marked as read');
    },
    [notify],
  );

  const updateGuestProfile = useCallback<DemoApi['updateGuestProfile']>(
    (room, profile) => {
      setState((prev) => {
        const nextStays = (prev.frontDesk?.stays ?? []).map((s) => {
          if (s.room === room) {
            return {
              ...s,
              guest: profile.name || s.guest,
            };
          }
          return s;
        });

        const prevPrefs = prev.guestPreferences?.[room] ?? {
          allergies: [],
          dietaryRestrictions: [],
          dnd: false,
          personalInstructions: '',
          specialRequests: [],
        };

        const nextPrefs = {
          ...prev.guestPreferences,
          [room]: {
            ...prevPrefs,
            ...(profile.preferences ?? {}),
          },
        };

        return {
          ...prev,
          frontDesk: {
            ...prev.frontDesk,
            stays: nextStays,
          },
          guestPreferences: nextPrefs,
        };
      });
      notify('Guest profile updated successfully');
    },
    [notify],
  );

  const resetActionableExamples = useCallback(() => {
    setState((prev) => ({
      ...prev,
      items: {
        ...prev.items,
        front_desk_coordinator: seedItems.front_desk_coordinator,
      },
      frontDesk: {
        ...prev.frontDesk,
        stays: prev.frontDesk.stays.map((st) =>
          st.id === 'stay-hannah' ? { ...st, idChecked: false, preCheckIn: 'pending_verify' } : st
        ),
      },
      safetyAlerts: (prev.safetyAlerts ?? seedSafetyAlerts).map((a) =>
        a.id === 'alert-3' ? { ...a, status: 'draft_pending_validation' } : a
      ),
    }));
    notify('Action items reset for demonstration');
  }, [notify]);

  const api = useMemo<DemoApi>(
    () => ({
      state,
      hydrated,
      currentHotelSlug,
      currentHotelName,
      setCurrentHotelSlug,
      resetTenantToFreshState,
      addFloor,
      removeFloor,
      addRoom,
      removeRoom,
      setPersona,
      advance,
      cycleIntegration,
      reset,
      notify,
      setTheme,
      guestThemeOption: state.guestThemeOption ?? 'classic',
      setGuestThemeOption,
      setActiveDispatcherDept,
      submitGuestRequest,
      placeRoomServiceOrder,
      placeDiningOrder,
      addDiningMenuItem,
      updateDiningMenuItem,
      deleteDiningMenuItem,
      toggleDiningMenuItemAvailability,
      refreshDiningMenu,
      updateOrderStatus,
      acknowledgeSupervisorTask,
      rejectFulfillerTask,
      createSupervisorEscalation,
      updateSupervisorEscalationStatus,
      approveDutyStatusRequest,
      rejectDutyStatusRequest,
      approveTaskReassignRequest,
      rejectTaskReassignRequest,
      updateDispatcherTaskStatus,
      updateDispatcherTaskPriority,
      addDiningCategory,
      removeDiningCategory,
      cancelGuestItem,
      submitGuestFeedback,
      submitCustomDiningRequest,
      reviewCustomDishRequest,
      guestApproveCustomDiningQuote,
      guestReplyCustomDiningClarification,
      updateCustomDiningStatus,
      submitCompensationRefundRequest,
      reviewCompensationRefundRequest,
      guestProvideAdditionalRefundInfo,
      disputeFolioCharge,
      claimLostItem,
      addLostFoundItem,
      expressCheckout,
      fdAction,
      toggleStaffStatus,
      updateStaffRole,
      addStaffAccount,
      updateWorkflowConfig,
      updateEventsConfig,
      revokeRoomSession,
      restoreRoomSession,
      setIntegrationState,
      testConnector,
      simulateTestTask,
      recordAuditEvent,
      setSoundEnabled,
      setFulfillerAvailability,
      requestTaskReassignment,
      resolveReassignment,
      requestEmergencyShiftChange,
      notifyDepartmentSupervisor,
      attachTaskPhoto,
      markNotificationRead,
      clearAllNotifications,
      assignDispatcherTask,
      autoAssignTask,
      autoAssignAllPending,
      reassignDispatcherTask,
      linkDuplicateTask,
      escalateTaskToManager,
      redistributeUnstartedTasks,
      toggleRoutingRule,
      updateStaffAvailability,
      updateStaffCapacity,
      syncRegisteredStaffAccounts,
      reviewResourceRequest,
      createResourceRequest,
      submitShiftHandover,
      acknowledgeShiftHandover,
      resolveComplaintCase,
      addManagerNote,
      updateIncidentStatus,
      reviewExecutiveItem,
      addExecutiveComment,
      requestExecutiveDirective,
      approveInspection,
      reopenInspection,
      reviewFulfillerReassignment,
      escalateSupervisorIssue,
      createDispatcherTask,
      simulateGuestMessage,
      resolveFulfillerBlocker,
      claimTask,
      updateGuestPreferences,
      createHotelService,
      initiateInspectionDirective,
      createCompensationRequest,
      reviewDeptManagerCompensation,
      reviewGmCompensation,
      acceptSupervisorEscalatedTask,
      updateStaffShiftSchedule,
      createStaffShiftSchedule,
      saveDepartmentServicePolicy,
      remindersBackendConnected: remindersBackendMode !== 'none',
      syncGuestReminders,
      createGuestReminder,
      updateGuestReminderStatus,
      updateGuestReminderTime,
      updateGuestReminder,
      deleteGuestReminder,
      lostFoundBackendConnected: lostFoundBackendMode !== 'none',
      syncLostFound,
      updateLostFoundItemStatus,
      releaseLostFoundClaim,
      deleteLostFoundItem,
      updateGuestLostReportStatus,
      deleteGuestLostReport,
      submitSecuritySafetyAlert,
      validateSafetyAlertByFrontDesk,
      approveSafetyAlertByManager,
      broadcastSafetyAlert,
      resolveSafetyAlert,
      acknowledgeSafetyAlert,
      updateDndStatus,
      submitGuestMessageToFrontDesk,
      replyGuestMessage,
      submitGuestFrontDeskRequest,
      submitGuestComplaint,
      submitGuestIncident,
      submitGuestLostItemReport,
      submitGuestFoundItemClaim,
      markGuestNotificationRead,
      markAllGuestNotificationsRead,
      updateGuestProfile,
      gestureGuideOpen,
      setGestureGuideOpen,
      resetActionableExamples,
      toasts,
    }),
    [
      state,
      hydrated,
      setPersona,
      advance,
      cycleIntegration,
      reset,
      notify,
      setTheme,
      setGuestThemeOption,
      submitGuestRequest,
      placeRoomServiceOrder,
      placeDiningOrder,
      addDiningMenuItem,
      updateDiningMenuItem,
      deleteDiningMenuItem,
      toggleDiningMenuItemAvailability,
      refreshDiningMenu,
      updateOrderStatus,
      acknowledgeSupervisorTask,
      rejectFulfillerTask,
      createSupervisorEscalation,
      updateSupervisorEscalationStatus,
      approveDutyStatusRequest,
      rejectDutyStatusRequest,
      approveTaskReassignRequest,
      rejectTaskReassignRequest,
      updateDispatcherTaskStatus,
      updateDispatcherTaskPriority,
      addDiningCategory,
      removeDiningCategory,
      cancelGuestItem,
      submitGuestFeedback,
      submitCustomDiningRequest,
      reviewCustomDishRequest,
      guestApproveCustomDiningQuote,
      guestReplyCustomDiningClarification,
      updateCustomDiningStatus,
      submitCompensationRefundRequest,
      reviewCompensationRefundRequest,
      guestProvideAdditionalRefundInfo,
      disputeFolioCharge,
      claimLostItem,
      addLostFoundItem,
      expressCheckout,
      fdAction,
      toggleStaffStatus,
      updateStaffRole,
      addStaffAccount,
      updateWorkflowConfig,
      updateEventsConfig,
      revokeRoomSession,
      restoreRoomSession,
      setIntegrationState,
      testConnector,
      simulateTestTask,
      recordAuditEvent,
      setSoundEnabled,
      setFulfillerAvailability,
      requestTaskReassignment,
      resolveReassignment,
      requestEmergencyShiftChange,
      notifyDepartmentSupervisor,
      attachTaskPhoto,
      markNotificationRead,
      clearAllNotifications,
      assignDispatcherTask,
      autoAssignTask,
      autoAssignAllPending,
      reassignDispatcherTask,
      linkDuplicateTask,
      escalateTaskToManager,
      redistributeUnstartedTasks,
      toggleRoutingRule,
      updateStaffAvailability,
      updateStaffCapacity,
      syncRegisteredStaffAccounts,
      reviewResourceRequest,
      createResourceRequest,
      submitShiftHandover,
      acknowledgeShiftHandover,
      resolveComplaintCase,
      addManagerNote,
      updateIncidentStatus,
      reviewExecutiveItem,
      addExecutiveComment,
      requestExecutiveDirective,
      approveInspection,
      reopenInspection,
      reviewFulfillerReassignment,
      escalateSupervisorIssue,
      createDispatcherTask,
      simulateGuestMessage,
      resolveFulfillerBlocker,
      claimTask,
      updateGuestPreferences,
      createHotelService,
      initiateInspectionDirective,
      createCompensationRequest,
      reviewDeptManagerCompensation,
      reviewGmCompensation,
      acceptSupervisorEscalatedTask,
      updateStaffShiftSchedule,
      createStaffShiftSchedule,
      saveDepartmentServicePolicy,
      remindersBackendMode,
      syncGuestReminders,
      createGuestReminder,
      updateGuestReminderStatus,
      updateGuestReminderTime,
      updateGuestReminder,
      deleteGuestReminder,
      lostFoundBackendMode,
      syncLostFound,
      updateLostFoundItemStatus,
      releaseLostFoundClaim,
      deleteLostFoundItem,
      updateGuestLostReportStatus,
      deleteGuestLostReport,
      submitSecuritySafetyAlert,
      validateSafetyAlertByFrontDesk,
      approveSafetyAlertByManager,
      broadcastSafetyAlert,
      resolveSafetyAlert,
      acknowledgeSafetyAlert,
      updateDndStatus,
      submitGuestMessageToFrontDesk,
      replyGuestMessage,
      submitGuestFrontDeskRequest,
      submitGuestComplaint,
      submitGuestIncident,
      submitGuestLostItemReport,
      submitGuestFoundItemClaim,
      markGuestNotificationRead,
      markAllGuestNotificationsRead,
      updateGuestProfile,
      gestureGuideOpen,
      setGestureGuideOpen,
      resetActionableExamples,
      toasts,
      currentHotelSlug,
      currentHotelName,
      setCurrentHotelSlug,
      resetTenantToFreshState,
      addFloor,
      removeFloor,
      addRoom,
      removeRoom,
    ],
  );

  return (
    <DemoContext.Provider value={api}>
      {children}
      {state.persona !== 'task_fulfiller' && (
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4 sm:items-end sm:pr-6"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="toast-in pointer-events-auto flex max-w-sm items-start gap-3 rounded-xl border border-white/10 bg-ink-800/95 px-4 py-3 text-sm text-white shadow-2xl backdrop-blur"
          >
            <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" aria-hidden />
            <div>
              <p>{t.text}</p>
              <p className="mt-0.5 text-[11px] uppercase tracking-wider text-mist-400">Simulated action</p>
            </div>
          </div>
        ))}
      </div>
      )}
    </DemoContext.Provider>
  );
}

export function useDemo(): DemoApi {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error('useDemo must be used inside <DemoProvider>');
  return ctx;
}
