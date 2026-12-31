'use client';

import { useState, useMemo, useEffect, useCallback } from 'react';
import { useAuth } from '@/lib/authContext';
import { attachRealtimeListeners } from '@/lib/realtimeSync';
import {
  fetchTaskReassignments,
  fetchReplacementRecommendations,
  approveTaskReassignment,
  rejectTaskReassignment,
  type TaskReassignmentDto,
  type ReplacementRecommendationDto,
} from '@/lib/taskReassignmentsApi';
import {
  Users,
  Layers,
  Sparkles,
  RefreshCw,
  MapPin,
  Clock,
  CheckCircle2,
  AlertTriangle,
  UserCheck,
  Shield,
  Activity,
  Bed,
  Wrench,
  UtensilsCrossed,
  Filter,
  SlidersHorizontal,
  X,
  ChevronRight,
  Briefcase,
  Inbox,
  Check,
  Send,
  Coffee,
  UserMinus,
  MessageSquare,
  Search,
  CheckCircle,
  XCircle,
  AlertCircle,
  ArrowRightLeft,
  UserPlus,
  BadgeAlert,
} from 'lucide-react';
import { useDemo } from '@/lib/store';
import { seedItems, seedDutyStatusRequests, seedTaskReassignRequests } from '@/lib/mockData';
import { AssignTaskModal } from '@/components/dispatcher/AssignTaskModal';
import type {
  StaffAccount,
  WorkItem,
  DispatcherDepartment,
  DutyStatusRequest,
  DutyStatusType,
  TaskReassignRequest,
} from '@/types/demo';

interface DispatcherWorkloadTabProps {
  staffList?: StaffAccount[];
  department?: DispatcherDepartment;
  tasks?: WorkItem[];
  onTaskTransferred?: (updated?: TaskReassignmentDto) => void;
}

export function DispatcherWorkloadTab({ staffList, department, tasks, onTaskTransferred }: DispatcherWorkloadTabProps = {}) {
  const { user } = useAuth();
  const {
    state,
    currentHotelSlug: storeHotelSlug,
    redistributeUnstartedTasks,
    updateStaffCapacity,
    approveDutyStatusRequest,
    rejectDutyStatusRequest,
    approveTaskReassignRequest,
    rejectTaskReassignRequest,
    notify,
  } = useDemo();
  const hotelSlug = user?.hotelSlug || storeHotelSlug;

  // Live backend task reassignment requests
  const [backendReassignments, setBackendReassignments] = useState<TaskReassignmentDto[]>([]);
  const [recommendations, setRecommendations] = useState<ReplacementRecommendationDto[]>([]);
  const [recsLoading, setRecsLoading] = useState(false);
  const [reassignSubmitting, setReassignSubmitting] = useState(false);

  const loadBackendReassignments = useCallback(() => {
    if (!hotelSlug) return;
    fetchTaskReassignments(hotelSlug, department ? { department } : undefined)
      .then((rows) => setBackendReassignments(rows))
      .catch(() => {});
  }, [hotelSlug, department]);

  useEffect(() => {
    if (!hotelSlug) return;
    loadBackendReassignments();
    const detach = attachRealtimeListeners({
      scope: 'hotel',
      hotelSlug,
      eventPrefixes: ['TASK_REASSIGNMENT_', 'MAINTENANCE_', 'ROOM_SERVICE_'],
      onSync: () => loadBackendReassignments(),
    });
    return () => detach();
  }, [hotelSlug, loadBackendReassignments]);

  const isRegisteredOnlyDept =
    department === 'Food & Beverages' ||
    department === 'Maintenance & Engineering' ||
    department === 'Housekeeping';

  // Top Section Switcher: 'requests' vs 'workload' (default to 'workload' for Dining & Maintenance to show registered team)
  const [activeSubTab, setActiveSubTab] = useState<'requests' | 'workload'>(
    isRegisteredOnlyDept ? 'workload' : 'requests',
  );

  // Workload states
  const [reassignModalTask, setReassignModalTask] = useState<WorkItem | null>(null);
  const [editingCapacityStaff, setEditingCapacityStaff] = useState<StaffAccount | null>(null);
  const [capacityInput, setCapacityInput] = useState<number>(5);
  const [selectedStaffModal, setSelectedStaffModal] = useState<StaffAccount | null>(null);

  // Requests states
  const [requestCategoryFilter, setRequestCategoryFilter] = useState<'all' | 'duty' | 'reassign'>('all');
  const [requestStatusFilter, setRequestStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [dutyTypeFilter, setDutyTypeFilter] = useState<'all' | DutyStatusType>('all');
  const [requestSearchQuery, setRequestSearchQuery] = useState('');

  // Duty status reject modal
  const [rejectingDutyRequest, setRejectingDutyRequest] = useState<DutyStatusRequest | null>(null);
  const [dutyRejectReason, setDutyRejectReason] = useState('');
  const [dutyRejectionError, setDutyRejectionError] = useState('');

  // Task reassign modals
  const [reassigningRequest, setReassigningRequest] = useState<TaskReassignRequest | null>(null);
  const [selectedNewAssigneeId, setSelectedNewAssigneeId] = useState('');
  const [reassignSupervisorNote, setReassignSupervisorNote] = useState('');
  const [reassignSelectionError, setReassignSelectionError] = useState('');

  const [rejectingReassignRequest, setRejectingReassignRequest] = useState<TaskReassignRequest | null>(null);
  const [reassignRejectReason, setReassignRejectReason] = useState('');
  const [reassignRejectError, setReassignRejectError] = useState('');

  // Minimal detail review modals (opened on card click or Review button)
  const [detailReassignRequest, setDetailReassignRequest] = useState<TaskReassignRequest | null>(null);
  const [detailDutyRequest, setDetailDutyRequest] = useState<DutyStatusRequest | null>(null);

  const [actionSuccessNotice, setActionSuccessNotice] = useState<string | null>(null);

  // Filter staff by department (same department members)
  const staffAccounts = staffList ?? (state.staffAccounts ?? []).filter((s) => {
    if (!department) return true;
    const d = s.department.toLowerCase();
    if (department === 'Housekeeping') return d.includes('house');
    if (department === 'Wellness') return d.includes('spa') || d.includes('wellness');
    if (department === 'Maintenance & Engineering') return d.includes('maint') || d.includes('eng');
    if (department === 'Food & Beverages') return d.includes('food') || d.includes('bev') || d.includes('dining') || d.includes('f&b');
    return true;
  });
  const fulfillers = staffAccounts.filter((s) => s.roleId === 'task_fulfiller');
  const filteredFulfillers = fulfillers;

  const seedItemIds = useMemo(
    () =>
      new Set([
        ...(seedItems.task_fulfiller ?? []).map((t) => t.id),
        ...(seedItems.department_dispatcher ?? []).map((t) => t.id),
        ...(seedItems.department_dispatcher_supervisor ?? []).map((t) => t.id),
      ]),
    [],
  );
  const seedDutyReqIds = useMemo(() => new Set((seedDutyStatusRequests ?? []).map((r) => r.id)), []);
  const seedReassignReqIds = useMemo(() => new Set((seedTaskReassignRequests ?? []).map((r) => r.id)), []);

  // Calculate active workload and find tasks assigned to each fulfiller
  const getFulfillerTasks = (employeeId: string, staffName?: string) => {
    const allItems = [
      ...(tasks ?? []),
      ...(state.items.task_fulfiller ?? []),
      ...(state.items.department_dispatcher_supervisor ?? []),
      ...(state.items.department_dispatcher ?? []),
    ];
    // Deduplicate by task ID and exclude dummy seed items for Dining & Maintenance
    const uniqueItems = allItems
      .filter((t, i, arr) => arr.findIndex((x) => x.id === t.id) === i)
      .filter((t) => !(isRegisteredOnlyDept && seedItemIds.has(t.id)));

    return uniqueItems.filter((t) => {
      if (['Completed', 'Delivered', 'Cancelled', 'Rejected', 'Closed'].includes(t.status)) return false;
      const matchId = t.assigneeId && (t.assigneeId === employeeId || t.assigneeId.toLowerCase() === employeeId.toLowerCase());
      const matchName = staffName && t.assignee && (
        t.assignee.toLowerCase() === staffName.toLowerCase() ||
        t.assignee.toLowerCase().includes(staffName.toLowerCase()) ||
        staffName.toLowerCase().includes(t.assignee.toLowerCase())
      );
      return Boolean(matchId || matchName);
    });
  };

  const handleRebalance = () => {
    redistributeUnstartedTasks(department);
  };

  const openCapacityModal = (staff: StaffAccount) => {
    setEditingCapacityStaff(staff);
    setCapacityInput(staff.maxWorkload || 5);
  };

  const handleSaveCapacity = () => {
    if (!editingCapacityStaff) return;
    const validated = Math.max(1, Math.min(20, Math.round(capacityInput)));
    updateStaffCapacity(editingCapacityStaff.id, validated);
    setEditingCapacityStaff(null);
  };

  // Filter Duty Requests for this department (exclude dummy seed requests for Dining & Maintenance)
  const allDutyRequests = state.dutyStatusRequests ?? [];
  const deptDutyRequests = allDutyRequests.filter((req) => {
    if (isRegisteredOnlyDept && seedDutyReqIds.has(req.id)) return false;
    if (!department) return true;
    const d = req.department.toLowerCase();
    if (department === 'Housekeeping') return d.includes('house');
    if (department === 'Wellness') return d.includes('spa') || d.includes('wellness');
    if (department === 'Maintenance & Engineering') return d.includes('maint') || d.includes('eng');
    if (department === 'Food & Beverages') return d.includes('food') || d.includes('bev') || d.includes('dining') || d.includes('f&b');
    return true;
  });

  // Merge live backend Task Reassign Requests (mapped to TaskReassignRequest shape)
  const mappedBackendReassignRequests: TaskReassignRequest[] = useMemo(() => {
    return backendReassignments.map((r) => ({
      id: `db-reassign-${r.id}`,
      taskId: r.sourceType === 'MAINTENANCE' && !r.sourceId.startsWith('db-maint-') ? `db-maint-${r.sourceId}` : r.sourceId,
      taskRef: r.taskRef || r.sourceId,
      taskTitle: r.taskTitle,
      room: r.roomNumber || undefined,
      priority: (r.priority?.toLowerCase() || 'normal') as TaskReassignRequest['priority'],
      department: r.department as DispatcherDepartment,
      requesterStaffId: r.requesterId != null ? String(r.requesterId) : '',
      requesterEmployeeId: r.requesterEmployeeCode || (r.requesterId != null ? `ID-${r.requesterId}` : ''),
      requesterName: r.requesterName,
      reason: r.reason,
      status:
        r.status === 'REASSIGNED'
          ? 'reassigned'
          : r.status === 'REJECTED'
            ? 'rejected'
            : 'pending',
      reassignedToStaffId: r.newAssigneeId != null ? String(r.newAssigneeId) : undefined,
      reassignedToEmployeeId: r.newAssigneeCode || undefined,
      reassignedToName: r.newAssigneeName || undefined,
      supervisorNotes: r.supervisorNote || undefined,
      reviewedBy: r.reviewedBy || undefined,
      submittedAt: r.createdAt
        ? new Date(r.createdAt).toLocaleString([], { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })
        : 'Just now',
      reviewedAt: r.reviewedAt
        ? new Date(r.reviewedAt).toLocaleString([], { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })
        : undefined,
    }));
  }, [backendReassignments]);

  // Filter Task Reassign Requests for this department (backend requests take priority; exclude dummy seed requests for registered-only depts)
  const allTaskReassignRequests = state.taskReassignRequests ?? [];
  const localTaskReassignRequests = allTaskReassignRequests.filter((req) => {
    if (isRegisteredOnlyDept && seedReassignReqIds.has(req.id)) return false;
    if (!department) return true;
    const d = req.department.toLowerCase();
    if (department === 'Housekeeping') return d.includes('house');
    if (department === 'Wellness') return d.includes('spa') || d.includes('wellness');
    if (department === 'Maintenance & Engineering') return d.includes('maint') || d.includes('eng');
    if (department === 'Food & Beverages') return d.includes('food') || d.includes('bev') || d.includes('dining') || d.includes('f&b');
    return true;
  });
  const deptTaskReassignRequests = useMemo(() => {
    const backendIds = new Set(mappedBackendReassignRequests.map((r) => `${r.taskId}::${r.requesterName}`));
    return [
      ...mappedBackendReassignRequests,
      ...localTaskReassignRequests.filter((r) => !backendIds.has(`${r.taskId}::${r.requesterName}`)),
    ];
  }, [mappedBackendReassignRequests, localTaskReassignRequests]);

  const pendingDutyCount = deptDutyRequests.filter((r) => r.status === 'pending').length;
  const pendingReassignCount = deptTaskReassignRequests.filter((r) => r.status === 'pending').length;
  const totalPendingRequestsCount = pendingDutyCount + pendingReassignCount;

  // Filtered Duty Requests
  const filteredDutyRequests = deptDutyRequests.filter((req) => {
    if (requestCategoryFilter === 'reassign') return false;
    if (requestStatusFilter !== 'all' && req.status !== requestStatusFilter) return false;
    if (dutyTypeFilter !== 'all' && req.requestedStatus !== dutyTypeFilter) return false;
    if (requestSearchQuery.trim()) {
      const q = requestSearchQuery.toLowerCase();
      const matchName = req.employeeName.toLowerCase().includes(q);
      const matchEmpId = req.employeeId.toLowerCase().includes(q);
      const matchReason = req.reason.toLowerCase().includes(q);
      const matchRole = req.role.toLowerCase().includes(q);
      if (!matchName && !matchEmpId && !matchReason && !matchRole) return false;
    }
    return true;
  });

  // Filtered Task Reassign Requests
  const filteredTaskReassignRequests = deptTaskReassignRequests.filter((req) => {
    if (requestCategoryFilter === 'duty') return false;
    if (requestStatusFilter === 'pending' && req.status !== 'pending') return false;
    if (requestStatusFilter === 'approved' && req.status !== 'reassigned') return false;
    if (requestStatusFilter === 'rejected' && req.status !== 'rejected') return false;
    if (requestSearchQuery.trim()) {
      const q = requestSearchQuery.toLowerCase();
      const matchName = req.requesterName.toLowerCase().includes(q);
      const matchEmpId = req.requesterEmployeeId.toLowerCase().includes(q);
      const matchReason = req.reason.toLowerCase().includes(q);
      const matchTitle = req.taskTitle.toLowerCase().includes(q);
      const matchRef = (req.taskRef || '').toLowerCase().includes(q);
      if (!matchName && !matchEmpId && !matchReason && !matchTitle && !matchRef) return false;
    }
    return true;
  });

  // Handlers for Duty Requests
  const handleApproveDuty = (req: DutyStatusRequest) => {
    approveDutyStatusRequest(req.id);
    setActionSuccessNotice(`Approved duty status change to ${formatDutyStatus(req.requestedStatus)} for ${req.employeeName}`);
    setTimeout(() => setActionSuccessNotice(null), 4000);
  };

  const handleOpenRejectDutyModal = (req: DutyStatusRequest) => {
    setRejectingDutyRequest(req);
    setDutyRejectReason('');
    setDutyRejectionError('');
  };

  const handleConfirmRejectDuty = () => {
    if (!rejectingDutyRequest) return;
    if (!dutyRejectReason.trim()) {
      setDutyRejectionError('Please provide a reason for rejecting this request.');
      return;
    }
    rejectDutyStatusRequest(rejectingDutyRequest.id, dutyRejectReason.trim());
    setActionSuccessNotice(`Rejected duty change for ${rejectingDutyRequest.employeeName} with explanation sent.`);
    setRejectingDutyRequest(null);
    setDutyRejectReason('');
    setDutyRejectionError('');
    setTimeout(() => setActionSuccessNotice(null), 4000);
  };

  // Handlers for Task Reassign Requests
  const handleOpenReassignModal = (req: TaskReassignRequest) => {
    setReassigningRequest(req);
    setReassignSupervisorNote('');
    setReassignSelectionError('');
    setRecommendations([]);

    // Fetch backend-scored replacement recommendations (capacity, duty status, skills, location)
    if (hotelSlug && req.id.startsWith('db-reassign-')) {
      const dbId = Number(req.id.replace('db-reassign-', ''));
      if (Number.isFinite(dbId)) {
        setRecsLoading(true);
        setSelectedNewAssigneeId('');
        fetchReplacementRecommendations(hotelSlug, dbId)
          .then((recs) => {
            setRecommendations(recs);
            const firstRec = recs.find((r) => r.recommended) || recs[0];
            if (firstRec) setSelectedNewAssigneeId(String(firstRec.userId));
          })
          .finally(() => setRecsLoading(false));
        return;
      }
    }

    // Fallback for local-only requests
    const otherColleagues = fulfillers.filter((s) => s.employeeId !== req.requesterEmployeeId && s.id !== req.requesterStaffId);
    setSelectedNewAssigneeId(otherColleagues[0]?.id || otherColleagues[0]?.employeeId || '');
  };

  const handleConfirmReassign = async () => {
    if (!reassigningRequest || reassignSubmitting) return;
    if (!selectedNewAssigneeId) {
      setReassignSelectionError('Please choose a member from the same department.');
      return;
    }

    if (hotelSlug && reassigningRequest.id.startsWith('db-reassign-')) {
      const dbId = Number(reassigningRequest.id.replace('db-reassign-', ''));
      const newAssigneeNumericId = Number(selectedNewAssigneeId);
      if (Number.isFinite(dbId) && Number.isFinite(newAssigneeNumericId)) {
        setReassignSubmitting(true);
        setReassignSelectionError('');
        try {
          const updated = await approveTaskReassignment(
            hotelSlug,
            dbId,
            newAssigneeNumericId,
            reassignSupervisorNote.trim() || undefined,
          );
          const msg = `Task "${updated.taskTitle}" transferred to ${updated.newAssigneeName || 'colleague'}. Both employees have been notified.`;
          setActionSuccessNotice(msg);
          notify(msg);
          setReassigningRequest(null);
          setSelectedNewAssigneeId('');
          setReassignSupervisorNote('');
          setRecommendations([]);
          loadBackendReassignments();
          onTaskTransferred?.(updated);
          setTimeout(() => setActionSuccessNotice(null), 5000);
        } catch (err) {
          setReassignSelectionError(err instanceof Error ? err.message : 'Unable to approve reassignment.');
        } finally {
          setReassignSubmitting(false);
        }
        return;
      }
    }

    approveTaskReassignRequest(reassigningRequest.id, selectedNewAssigneeId, reassignSupervisorNote.trim());
    const targetStaff = fulfillers.find((s) => s.id === selectedNewAssigneeId || s.employeeId === selectedNewAssigneeId);
    setActionSuccessNotice(`Reassigned "${reassigningRequest.taskTitle}" to ${targetStaff?.name || 'department member'}. Both employees notified.`);
    setReassigningRequest(null);
    setSelectedNewAssigneeId('');
    setReassignSupervisorNote('');
    setReassignSelectionError('');
    setTimeout(() => setActionSuccessNotice(null), 4000);
  };

  const handleOpenRejectReassignModal = (req: TaskReassignRequest) => {
    setRejectingReassignRequest(req);
    setReassignRejectReason('');
    setReassignRejectError('');
  };

  const handleConfirmRejectReassign = async () => {
    if (!rejectingReassignRequest || reassignSubmitting) return;
    if (!reassignRejectReason.trim()) {
      setReassignRejectError('Please provide a reason for rejecting this reassignment request.');
      return;
    }

    if (hotelSlug && rejectingReassignRequest.id.startsWith('db-reassign-')) {
      const dbId = Number(rejectingReassignRequest.id.replace('db-reassign-', ''));
      if (Number.isFinite(dbId)) {
        setReassignSubmitting(true);
        setReassignRejectError('');
        try {
          await rejectTaskReassignment(hotelSlug, dbId, reassignRejectReason.trim());
          setActionSuccessNotice(`Declined reassignment for ${rejectingReassignRequest.requesterName}. Employee notified.`);
          setRejectingReassignRequest(null);
          setReassignRejectReason('');
          loadBackendReassignments();
          setTimeout(() => setActionSuccessNotice(null), 4000);
        } catch (err) {
          setReassignRejectError(err instanceof Error ? err.message : 'Unable to reject reassignment.');
        } finally {
          setReassignSubmitting(false);
        }
        return;
      }
    }

    rejectTaskReassignRequest(rejectingReassignRequest.id, reassignRejectReason.trim());
    setActionSuccessNotice(`Declined reassignment for ${rejectingReassignRequest.requesterName}. Attendant retained.`);
    setRejectingReassignRequest(null);
    setReassignRejectReason('');
    setReassignRejectError('');
    setTimeout(() => setActionSuccessNotice(null), 4000);
  };

  function formatDutyStatus(status: DutyStatusType) {
    switch (status) {
      case 'on_duty':
        return 'On Duty';
      case 'break':
        return 'Break';
      case 'off_duty':
        return 'Off Duty';
    }
  }

  function getDutyStatusBadge(status: DutyStatusType) {
    switch (status) {
      case 'on_duty':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            On Duty
          </span>
        );
      case 'break':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
            <Coffee className="w-3 h-3 text-amber-400" />
            On Break
          </span>
        );
      case 'off_duty':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-500/15 text-slate-400 border border-slate-500/30">
            <UserMinus className="w-3 h-3 text-slate-400" />
            Off Duty
          </span>
        );
    }
  }

  return (
    <div className="space-y-3">
      {/* Top 2-Section Switcher: Requests | Team Workload (matches Task Queue / Completed Task) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-ink-900/90 border border-white/10 backdrop-blur-xl w-fit shadow-sm">
          <button
            type="button"
            onClick={() => setActiveSubTab('requests')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeSubTab === 'requests'
                ? 'bg-amber-400 text-[#0f172a] shadow-sm'
                : 'text-mist-300 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>Requests</span>
            {totalPendingRequestsCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                  activeSubTab === 'requests'
                    ? 'bg-black/15 text-[#0f172a]'
                    : 'bg-amber-400 text-[#0f172a]'
                }`}
              >
                {totalPendingRequestsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('workload')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              activeSubTab === 'workload'
                ? 'bg-amber-400 text-[#0f172a] shadow-sm'
                : 'text-mist-300 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Team Workload</span>
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold ${
                activeSubTab === 'workload'
                  ? 'bg-black/15 text-[#0f172a]'
                  : 'bg-white/10 text-mist-300'
              }`}
            >
              {fulfillers.length}
            </span>
          </button>
        </div>

        {/* Global Notice Toast */}
        {actionSuccessNotice && (
          <div className="px-3 py-1.5 bg-emerald-500/15 border border-emerald-500/40 rounded-xl flex items-center gap-2 text-xs text-emerald-400 font-medium animate-fadeIn">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{actionSuccessNotice}</span>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* SECTION 1: REQUESTS (Minimal Front-Desk Style)                            */}
      {/* ========================================================================= */}
      {activeSubTab === 'requests' && (
        <div className="space-y-3 animate-fadeIn">
          {/* Single Minimal Toolbar: Left (All Requests, Task Reassignments, Duty Status) | Right (Search & Filters) */}
          <div className="rounded-2xl border border-white/10 bg-ink-900/90 p-2 backdrop-blur-md shadow-sm">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
              {/* Left: Category Tabs */}
              <div className="flex items-center gap-1 p-0.5 rounded-xl bg-ink-950/60 border border-white/10 w-full sm:w-fit overflow-x-auto no-scrollbar shrink-0">
                <button
                  type="button"
                  onClick={() => setRequestCategoryFilter('all')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    requestCategoryFilter === 'all'
                      ? 'bg-amber-400 text-[#0f172a] shadow-sm'
                      : 'text-mist-300 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  All Requests ({deptDutyRequests.length + deptTaskReassignRequests.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRequestCategoryFilter('reassign')}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    requestCategoryFilter === 'reassign'
                      ? 'bg-amber-400 text-[#0f172a] shadow-sm'
                      : 'text-mist-300 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <span>Task Reassignments ({deptTaskReassignRequests.length})</span>
                  {pendingReassignCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-black/15 text-[#0f172a]">
                      {pendingReassignCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setRequestCategoryFilter('duty')}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    requestCategoryFilter === 'duty'
                      ? 'bg-amber-400 text-[#0f172a] shadow-sm'
                      : 'text-mist-300 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <span>Duty Status ({deptDutyRequests.length})</span>
                  {pendingDutyCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-black/15 text-[#0f172a]">
                      {pendingDutyCount}
                    </span>
                  )}
                </button>
              </div>

              {/* Right: Search Bar + Search Filters */}
              <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap min-w-0 lg:justify-end">
                <div className="relative flex-1 min-w-[150px] lg:flex-none lg:w-56 xl:w-64">
                  <Search className="pointer-events-none w-3.5 h-3.5 text-mist-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search task, staff, reason..."
                    value={requestSearchQuery}
                    onChange={(e) => setRequestSearchQuery(e.target.value)}
                    className="h-8 w-full bg-ink-950/60 border border-white/10 rounded-xl pl-8 pr-7 text-xs text-white placeholder-mist-500 focus:outline-none focus:border-amber-400 transition"
                  />
                  {requestSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setRequestSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-mist-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <select
                  aria-label="Filter by status"
                  value={requestStatusFilter}
                  onChange={(e) => setRequestStatusFilter(e.target.value as 'all' | 'pending' | 'approved' | 'rejected')}
                  className="h-8 rounded-xl border border-white/10 bg-ink-950/80 px-2.5 text-xs text-mist-200 focus:border-amber-400 focus:outline-none cursor-pointer shrink-0"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending</option>
                  <option value="approved">Resolved</option>
                  <option value="rejected">Rejected</option>
                </select>

                {requestCategoryFilter !== 'reassign' && (
                  <select
                    aria-label="Filter by target duty status"
                    value={dutyTypeFilter}
                    onChange={(e) => setDutyTypeFilter(e.target.value as any)}
                    className="h-8 rounded-xl border border-white/10 bg-ink-950/80 px-2.5 text-xs text-mist-200 focus:border-amber-400 focus:outline-none cursor-pointer shrink-0"
                  >
                    <option value="all">All Duty Types</option>
                    <option value="break">Break</option>
                    <option value="off_duty">Off Duty</option>
                    <option value="on_duty">On Duty</option>
                  </select>
                )}
              </div>
            </div>
          </div>

          {/* Live Employee Duty Status (shown under Duty Status tab) */}
          {requestCategoryFilter === 'duty' && (
            <div className="rounded-2xl border border-white/10 bg-ink-900/90 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-mist-300">
                  Team Duty Status ({fulfillers.length})
                </h3>
                <div className="flex items-center gap-3 text-[11px] font-medium text-mist-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    {fulfillers.filter((s) => !s.availability || s.availability === 'on_duty').length} On Duty
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                    {fulfillers.filter((s) => s.availability === 'off_duty').length} Off Duty
                  </span>
                </div>
              </div>

              {fulfillers.length === 0 ? (
                <p className="text-xs text-mist-400 py-4 text-center">
                  No staff members found in this department.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {fulfillers.map((staff) => {
                    const avail = staff.availability || 'on_duty';
                    const isOff = avail === 'off_duty';
                    const isBreak = avail === 'break';
                    return (
                      <div
                        key={staff.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="h-8 w-8 rounded-xl bg-amber-400/15 border border-amber-400/25 text-amber-300 font-bold text-xs flex items-center justify-center shrink-0">
                            {staff.name
                              .split(' ')
                              .map((n) => n[0])
                              .join('')
                              .slice(0, 2)}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">{staff.name}</p>
                            <p className="text-[10px] font-mono text-mist-400 truncate">
                              {staff.employeeId}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${
                            isOff
                              ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                              : isBreak
                              ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                              : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isOff ? 'bg-rose-400' : isBreak ? 'bg-amber-400' : 'bg-emerald-400'
                            }`}
                          />
                          {isOff ? 'Off Duty' : isBreak ? 'On Break' : 'On Duty'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Minimal List of Requests (Click any card or Review button to see full details) */}
          {filteredDutyRequests.length === 0 && filteredTaskReassignRequests.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-ink-900/60 p-12 text-center">
              <Inbox className="w-10 h-10 text-mist-500 mx-auto mb-2.5" />
              <h3 className="text-sm font-bold text-white">No requests found</h3>
              <p className="text-xs text-mist-400 mt-1">
                {requestSearchQuery || requestStatusFilter !== 'all' || dutyTypeFilter !== 'all'
                  ? 'Try adjusting your search or filters.'
                  : 'All staff requests have been reviewed.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* 1. TASK REASSIGNMENT REQUESTS (Minimal Clickable Rows) */}
              {filteredTaskReassignRequests.map((req) => {
                const isPending = req.status === 'pending';
                const isReassigned = req.status === 'reassigned';

                return (
                  <div
                    key={req.id}
                    onClick={() => setDetailReassignRequest(req)}
                    className="rounded-2xl border border-white/10 bg-ink-900/90 px-4 py-3.5 shadow-sm hover:border-amber-400/40 transition flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-white truncate">{req.taskTitle}</span>
                        {req.room && (
                          <span className="text-[11px] font-medium text-mist-300 inline-flex items-center gap-1 shrink-0">
                            <MapPin className="w-3 h-3 text-amber-300" />
                            Room {req.room}
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full shrink-0 ${
                            req.priority === 'critical' || req.priority === 'urgent'
                              ? 'bg-rose-500/15 text-rose-400 border border-rose-500/25'
                              : req.priority === 'vip'
                              ? 'bg-purple-500/15 text-purple-400 border border-purple-500/25'
                              : 'bg-white/[0.06] text-mist-300 border border-white/10'
                          }`}
                        >
                          {req.priority || 'normal'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap text-xs text-mist-400">
                        <span>
                          Assigned: <strong className="text-white">{req.requesterName}</strong>
                        </span>
                        {isReassigned && req.reassignedToName && (
                          <>
                            <span>→</span>
                            <span className="text-emerald-400 font-semibold">
                              Reassigned to {req.reassignedToName}
                            </span>
                          </>
                        )}
                        <span>·</span>
                        <span className="font-mono text-[11px]">{req.submittedAt}</span>
                      </div>
                    </div>

                    <div
                      className="flex items-center justify-end gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isPending ? (
                        <button
                          type="button"
                          onClick={() => setDetailReassignRequest(req)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0f172a] font-bold text-xs transition cursor-pointer"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                          <span>Review</span>
                        </button>
                      ) : isReassigned ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[11px] font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{req.reassignedToName ? `Reassigned · ${req.reassignedToName}` : 'Reassigned'}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-400 border border-rose-500/30 text-[11px] font-bold">
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Declined</span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* 2. DUTY STATUS REQUESTS (Minimal Clickable Rows) */}
              {filteredDutyRequests.map((req) => {
                const isPending = req.status === 'pending';
                const isApproved = req.status === 'approved';

                return (
                  <div
                    key={req.id}
                    onClick={() => setDetailDutyRequest(req)}
                    className="rounded-2xl border border-white/10 bg-ink-900/90 px-4 py-3.5 shadow-sm hover:border-amber-400/40 transition flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-white truncate">{req.employeeName}</span>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-400 border border-amber-400/30">
                          Duty Status
                        </span>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap text-xs text-mist-400">
                        {getDutyStatusBadge(req.currentStatus)}
                        <span>→</span>
                        {getDutyStatusBadge(req.requestedStatus)}
                        <span>·</span>
                        <span className="font-mono text-[11px]">{req.submittedAt}</span>
                      </div>
                    </div>

                    <div
                      className="flex items-center justify-end gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isPending ? (
                        <button
                          type="button"
                          onClick={() => setDetailDutyRequest(req)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0f172a] font-bold text-xs transition cursor-pointer"
                        >
                          <span>Review</span>
                        </button>
                      ) : isApproved ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[11px] font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approved</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-400 border border-rose-500/30 text-[11px] font-bold">
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Rejected</span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Request Details Modal: Task Reassignment (Step 5 & 6 — shows details + Reassign button) */}
      {detailReassignRequest && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(4px)' }}
          onClick={() => setDetailReassignRequest(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Reassignment request details"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl border border-white/15 bg-ink-900 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-white">Task Reassignment Details</h3>
                <p className="text-[11px] font-mono text-mist-400 mt-0.5">
                  Requested {detailReassignRequest.submittedAt}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailReassignRequest(null)}
                className="h-8 w-8 rounded-full border border-white/10 flex items-center justify-center text-mist-400 hover:text-white cursor-pointer"
                aria-label="Close details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-2xl border border-white/10 bg-white/[0.03] space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-mist-400 block">
                  Task Details
                </span>
                <p className="text-sm font-semibold text-white">{detailReassignRequest.taskTitle}</p>
                <p className="text-[11px] text-mist-300 font-mono">
                  {detailReassignRequest.room ? `Room ${detailReassignRequest.room} · ` : ''}
                  {(detailReassignRequest.priority || 'normal').toUpperCase()}
                  {detailReassignRequest.department ? ` · ${detailReassignRequest.department}` : ''}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-2xl border border-white/10 bg-white/[0.03] space-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-mist-400 block">
                    Assigned To
                  </span>
                  <p className="text-sm font-bold text-white">{detailReassignRequest.requesterName}</p>
                  <p className="text-[11px] font-mono text-mist-400">
                    {detailReassignRequest.requesterEmployeeId}
                  </p>
                </div>

                <div className="p-3 rounded-2xl border border-white/10 bg-white/[0.03] space-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-mist-400 block">
                    Reassigned To
                  </span>
                  {detailReassignRequest.status === 'reassigned' && detailReassignRequest.reassignedToName ? (
                    <>
                      <p className="text-sm font-bold text-emerald-400">{detailReassignRequest.reassignedToName}</p>
                      {detailReassignRequest.reviewedAt && (
                        <p className="text-[11px] font-mono text-mist-400">
                          {detailReassignRequest.reviewedAt}
                        </p>
                      )}
                    </>
                  ) : detailReassignRequest.status === 'rejected' ? (
                    <p className="text-sm font-semibold text-rose-400">Declined</p>
                  ) : (
                    <p className="text-sm font-semibold text-amber-400">Pending decision</p>
                  )}
                </div>
              </div>

              <div className="p-3 rounded-2xl border border-sky-500/30 bg-sky-500/10 space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-400 block">
                  Reassign Reason
                </span>
                <p className="text-xs text-white leading-relaxed whitespace-pre-wrap break-words">
                  {detailReassignRequest.reason}
                </p>
              </div>

              {detailReassignRequest.supervisorNotes && (
                <div className="p-3 rounded-2xl border border-white/10 bg-white/[0.03] space-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-mist-400 block">
                    Supervisor Note
                  </span>
                  <p className="text-xs text-mist-200">{detailReassignRequest.supervisorNotes}</p>
                </div>
              )}
            </div>

            {detailReassignRequest.status === 'pending' && (
              <div className="pt-3 border-t border-white/10 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = detailReassignRequest;
                    setDetailReassignRequest(null);
                    handleOpenRejectReassignModal(target);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 text-xs font-bold cursor-pointer transition"
                >
                  Reject
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = detailReassignRequest;
                    setDetailReassignRequest(null);
                    handleOpenReassignModal(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0f172a] text-xs font-bold cursor-pointer transition"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  <span>Reassign</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Request Details Modal: Duty Status */}
      {detailDutyRequest && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(4px)' }}
          onClick={() => setDetailDutyRequest(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Duty status request details"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-white/15 bg-ink-900 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
              <div>
                <h3 className="text-base font-bold text-white">{detailDutyRequest.employeeName}</h3>
                <p className="text-[11px] font-mono text-mist-400 mt-0.5">
                  {detailDutyRequest.employeeId} · {detailDutyRequest.submittedAt}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailDutyRequest(null)}
                className="h-8 w-8 rounded-full border border-white/10 flex items-center justify-center text-mist-400 hover:text-white cursor-pointer"
                aria-label="Close details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                {getDutyStatusBadge(detailDutyRequest.currentStatus)}
                <span className="text-amber-400 font-bold">→</span>
                {getDutyStatusBadge(detailDutyRequest.requestedStatus)}
              </div>
              <div className="p-3 rounded-2xl border border-white/10 bg-white/[0.03] space-y-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-mist-400 block">Reason</span>
                <p className="text-white">{detailDutyRequest.reason}</p>
              </div>
              {detailDutyRequest.supervisorReviewNotes && (
                <div className="p-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 space-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400 block">Supervisor Note</span>
                  <p className="text-mist-200">{detailDutyRequest.supervisorReviewNotes}</p>
                </div>
              )}
            </div>

            {detailDutyRequest.status === 'pending' && (
              <div className="pt-3 border-t border-white/10 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = detailDutyRequest;
                    setDetailDutyRequest(null);
                    handleOpenRejectDutyModal(target);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-rose-500/30 bg-rose-500/15 text-rose-400 text-xs font-bold cursor-pointer"
                >
                  Reject
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = detailDutyRequest;
                    setDetailDutyRequest(null);
                    handleApproveDuty(target);
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-[#ffffff] text-xs font-bold cursor-pointer"
                >
                  Accept
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SECTION 2: TEAM WORKLOAD (Minimal View)                                   */}
      {/* ========================================================================= */}
      {activeSubTab === 'workload' && (
        <div className="space-y-4 animate-fadeIn">
          {/* Minimal Filter / Overview Bar */}
          <div className="rounded-2xl border border-white/10 bg-ink-900/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-xl border border-amber-400/30 bg-amber-400/10 text-amber-200 text-xs font-semibold flex items-center gap-2">
                <span>Available Attendants</span>
                <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-100">
                  {fulfillers.length}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-4 text-[11px] text-mist-400 font-medium">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Available (&lt;60%)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-400" />
                Moderate (60–80%)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-rose-400" />
                Overloaded (&gt;80%)
              </span>
            </div>
          </div>

          {/* Minimal Staff Grid Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredFulfillers.map((staff) => {
              const activeTasks = getFulfillerTasks(staff.employeeId, staff.name);
              const maxLoad = staff.maxWorkload || 5;
              const percentage = Math.round((activeTasks.length / maxLoad) * 100);
              const isFull = activeTasks.length >= maxLoad;
              const isHeavy = percentage >= 80;
              const isModerate = percentage >= 60 && percentage < 80;

              return (
                <div
                  key={staff.id}
                  onClick={() => setSelectedStaffModal(staff)}
                  className={`rounded-2xl border bg-ink-900/90 p-4 shadow-sm flex flex-col gap-3 transition cursor-pointer hover:border-amber-400/45 ${
                    isFull ? 'border-rose-500/30' : 'border-white/10'
                  }`}
                  title="Click to view employee details and assigned tasks"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-9 w-9 rounded-xl bg-amber-400/10 border border-amber-400/20 text-amber-300 font-bold flex items-center justify-center text-xs shrink-0">
                        {staff.name
                          .split(' ')
                          .map((n) => n[0])
                          .join('')
                          .slice(0, 2)}
                      </div>
                      <h3 className="font-bold text-sm text-white truncate">{staff.name}</h3>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold shrink-0 ${
                        staff.availability === 'break'
                          ? 'border-amber-400/40 bg-amber-400/10 text-amber-300'
                          : staff.availability === 'off_duty'
                          ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                          : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          staff.availability === 'break'
                            ? 'bg-amber-400'
                            : staff.availability === 'off_duty'
                            ? 'bg-rose-400'
                            : 'bg-emerald-400'
                        }`}
                      />
                      {staff.availability === 'break'
                        ? 'On Break'
                        : staff.availability === 'off_duty'
                        ? 'Off Duty'
                        : 'On Duty'}
                    </span>
                  </div>

                  <div className="space-y-2 pt-2.5 border-t border-white/[0.06]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-mist-400">Shift</span>
                      <span className="font-semibold text-white">{staff.shift} Shift</span>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <span className="text-mist-400">Current Workload</span>
                      <strong
                        className={`font-mono ${
                          isFull ? 'text-rose-400' : isModerate ? 'text-amber-300' : 'text-emerald-400'
                        }`}
                      >
                        {activeTasks.length} / {maxLoad} Tasks
                      </strong>
                    </div>

                    <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isFull ? 'bg-rose-500' : isHeavy ? 'bg-rose-400' : isModerate ? 'bg-amber-400' : 'bg-emerald-400'
                        }`}
                        style={{ width: `${Math.min(100, percentage)}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: TASK REASSIGNMENT MODAL (Same Department Members Only)            */}
      {/* ========================================================================= */}
      {reassigningRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full p-6 shadow-2xl relative">
            <button
              type="button"
              onClick={() => {
                setReassigningRequest(null);
                setSelectedNewAssigneeId('');
                setReassignSupervisorNote('');
                setReassignSelectionError('');
              }}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-500/30 flex items-center justify-center text-sky-400">
                <ArrowRightLeft className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Reassign Task to Colleague</h3>
                <p className="text-xs text-slate-400">
                  Select a team member from <strong className="text-amber-300">{department || reassigningRequest.department}</strong>
                </p>
              </div>
            </div>

            {/* Review Summary: Employee Details, Task Details & Reason */}
            <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800/80 mb-4 text-xs space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-2.5 space-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Employee Details
                  </span>
                  <p className="text-white font-bold">{reassigningRequest.requesterName}</p>
                  <p className="text-[11px] font-mono text-slate-400">
                    {reassigningRequest.requesterEmployeeId} · {reassigningRequest.department}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-2.5 space-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Task Details
                  </span>
                  <p className="text-white font-bold">{reassigningRequest.taskTitle}</p>
                  <p className="text-[11px] text-slate-400 font-mono">
                    {reassigningRequest.room ? `Room ${reassigningRequest.room} · ` : ''}
                    {(reassigningRequest.priority || 'normal').toUpperCase()}
                    {reassigningRequest.taskRef ? ` · ${reassigningRequest.taskRef}` : ''}
                  </p>
                </div>
              </div>
              <div className="rounded-lg bg-sky-500/10 border border-sky-500/25 p-2.5 space-y-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300 block">
                  Reason Provided by Employee
                </span>
                <p className="text-sky-100 leading-relaxed whitespace-pre-wrap break-words">
                  &ldquo;{reassigningRequest.reason}&rdquo;
                </p>
              </div>
            </div>

            {/* Recommended & Eligible Replacement Staff List */}
            <div className="space-y-2 mb-4">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-200">
                  Replacement Employees <span className="text-rose-400">*</span>
                </label>
                {recommendations.length > 0 && (
                  <span className="text-[10px] font-medium text-sky-300">
                    Ranked by capacity, duty, skills &amp; location
                  </span>
                )}
              </div>

              {recsLoading ? (
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-center text-xs text-slate-400">
                  Calculating recommended replacements...
                </div>
              ) : recommendations.filter((r) => (r.dutyStatus || 'ON_DUTY').toUpperCase() !== 'OFF_DUTY').length > 0 ? (
                <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                  {(['recommended', 'other'] as const).map((group) => {
                    const eligibleRecs = recommendations.filter(
                      (r) => (r.dutyStatus || 'ON_DUTY').toUpperCase() !== 'OFF_DUTY',
                    );
                    const items =
                      group === 'recommended'
                        ? eligibleRecs.filter((r) => r.recommended)
                        : eligibleRecs.filter((r) => !r.recommended);
                    if (items.length === 0) return null;
                    return (
                      <div key={group} className="space-y-1.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-0.5">
                          {group === 'recommended' ? 'Recommended Replacements' : 'Other Eligible Staff'}
                        </p>
                        {items.map((rec) => {
                          const isSelected = selectedNewAssigneeId === String(rec.userId);
                          return (
                            <div
                              key={rec.userId}
                              onClick={() => {
                                setSelectedNewAssigneeId(String(rec.userId));
                                if (reassignSelectionError) setReassignSelectionError('');
                              }}
                              className={`p-3 rounded-xl border cursor-pointer transition-all space-y-2 ${
                                isSelected
                                  ? 'bg-sky-500/15 border-sky-400 ring-1 ring-sky-400 text-white'
                                  : 'bg-slate-950/80 border-slate-800 hover:border-slate-700 text-slate-300'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-8 h-8 rounded-lg bg-sky-500/20 text-sky-300 font-bold text-xs flex items-center justify-center shrink-0">
                                    {rec.fullName.split(' ').map((n) => n[0]).join('').slice(0, 2)}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <p className="text-xs font-bold text-white truncate">{rec.fullName}</p>
                                      {rec.recommended && (
                                        <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                          Recommended
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-400 font-mono truncate">
                                      {rec.employeeCode || `ID-${rec.userId}`} · {rec.locationSummary}
                                    </p>
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-sky-500/20 text-sky-300">
                                    {rec.score}% Match
                                  </span>
                                  <span className="block text-[10px] font-mono text-slate-400 mt-0.5">
                                    {rec.activeTasks}/{rec.maxWorkload} active
                                  </span>
                                </div>
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {rec.matchReasons.map((reason, idx) => (
                                  <span
                                    key={idx}
                                    className="px-2 py-0.5 rounded-md text-[10px] bg-white/[0.06] text-slate-200 border border-white/10"
                                  >
                                    {reason}
                                  </span>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              ) : fulfillers.filter((s) => s.employeeId !== reassigningRequest.requesterEmployeeId && (s.availability || 'on_duty').toLowerCase() !== 'off_duty').length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-center text-xs text-slate-400">
                  No other on-duty staff members found in this department.
                </div>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {fulfillers
                    .filter((s) => s.employeeId !== reassigningRequest.requesterEmployeeId && (s.availability || 'on_duty').toLowerCase() !== 'off_duty')
                    .map((colleague) => {
                      const activeCount = getFulfillerTasks(colleague.employeeId, colleague.name).length;
                      const isSelected = selectedNewAssigneeId === colleague.id || selectedNewAssigneeId === colleague.employeeId;

                      return (
                        <div
                          key={colleague.id}
                          onClick={() => {
                            setSelectedNewAssigneeId(colleague.id);
                            if (reassignSelectionError) setReassignSelectionError('');
                          }}
                          className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                            isSelected
                              ? 'bg-sky-500/15 border-sky-400 ring-1 ring-sky-400 text-white'
                              : 'bg-slate-950/80 border-slate-800 hover:border-slate-700 text-slate-300'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-sky-500/20 text-sky-300 font-bold text-xs flex items-center justify-center">
                              {colleague.name.split(' ').map((n) => n[0]).join('')}
                            </div>
                            <div>
                              <p className="text-xs font-bold text-white">{colleague.name}</p>
                              <p className="text-[11px] text-slate-400 font-mono">
                                {colleague.employeeId} · Shift: {colleague.shift} · Zone: {colleague.floorZone}
                              </p>
                            </div>
                          </div>

                          <div className="text-right">
                            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                              {activeCount} / {colleague.maxWorkload || 5} Active
                            </span>
                            <span
                              className={`block text-[10px] font-bold mt-0.5 ${
                                colleague.availability === 'break'
                                  ? 'text-amber-400'
                                  : colleague.availability === 'off_duty'
                                  ? 'text-rose-400'
                                  : 'text-emerald-400'
                              }`}
                            >
                              {colleague.availability?.replace('_', ' ') || 'on duty'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}

              {reassignSelectionError && (
                <p className="text-[11px] text-rose-400 flex items-center gap-1 mt-1">
                  <AlertCircle className="w-3 h-3" />
                  {reassignSelectionError}
                </p>
              )}
            </div>

            {/* Optional Supervisor Note */}
            <div className="space-y-1.5 mb-5">
              <label className="block text-xs font-semibold text-slate-200">
                Supervisor Reassignment Note (Optional)
              </label>
              <textarea
                rows={2}
                value={reassignSupervisorNote}
                onChange={(e) => setReassignSupervisorNote(e.target.value)}
                placeholder="e.g., Reassigned to balance 4th floor checkout rush."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500 transition-colors resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setReassigningRequest(null);
                  setSelectedNewAssigneeId('');
                  setReassignSupervisorNote('');
                  setReassignSelectionError('');
                }}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium text-xs rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={reassignSubmitting}
                onClick={handleConfirmReassign}
                className="px-4 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-sky-500/30 flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 disabled:opacity-50"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                {reassignSubmitting ? 'Transferring...' : 'Approve & Transfer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: REJECT TASK REASSIGNMENT MODAL                                   */}
      {/* ========================================================================= */}
      {rejectingReassignRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative">
            <button
              type="button"
              onClick={() => {
                setRejectingReassignRequest(null);
                setReassignRejectReason('');
                setReassignRejectError('');
              }}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center text-rose-400">
                <XCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Decline Task Reassignment</h3>
                <p className="text-xs text-slate-400">
                  Retain {rejectingReassignRequest.requesterName} on "{rejectingReassignRequest.taskTitle}"
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-200">
                Reason for Declining Reassignment <span className="text-rose-400">*</span>
              </label>
              <textarea
                rows={3}
                value={reassignRejectReason}
                onChange={(e) => {
                  setReassignRejectReason(e.target.value);
                  if (reassignRejectError) setReassignRejectError('');
                }}
                placeholder="e.g., Other attendants are currently engaged with checkout cleans. Please proceed with this task or notify supervisor if immediate assistance is required."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-500 transition-colors resize-none"
              />
              {reassignRejectError && (
                <p className="text-[11px] text-rose-400 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" />
                  {reassignRejectError}
                </p>
              )}

              {/* Quick Presets */}
              <div className="pt-2">
                <span className="text-[10px] text-slate-500 block mb-1.5">Quick Presets:</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'All other department members are at maximum workload capacity.',
                    'Task is already past acknowledgment SLA; immediate on-site action needed.',
                    'Requested tool/kit is available in the Floor service closet.',
                    'Please complete this guest request before taking scheduled break.',
                  ].map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setReassignRejectReason(preset)}
                      className="text-[10px] px-2 py-1 bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 rounded-lg border border-slate-700 transition-colors text-left cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setRejectingReassignRequest(null);
                  setReassignRejectReason('');
                  setReassignRejectError('');
                }}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium text-xs rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRejectReassign}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-rose-600/30 flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
              >
                <Send className="w-3.5 h-3.5" />
                Submit Decline
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: REJECT DUTY STATUS MODAL                                         */}
      {/* ========================================================================= */}
      {rejectingDutyRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl relative">
            <button
              type="button"
              onClick={() => {
                setRejectingDutyRequest(null);
                setDutyRejectReason('');
                setDutyRejectionError('');
              }}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center text-rose-400">
                <XCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Reject Duty Status Request</h3>
                <p className="text-xs text-slate-400">
                  Provide a clear explanation for {rejectingDutyRequest.employeeName}
                </p>
              </div>
            </div>

            <div className="p-3 bg-slate-950 rounded-xl border border-slate-800/80 mb-4 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-400">Staff:</span>
                <span className="text-white font-medium">
                  {rejectingDutyRequest.employeeName} ({rejectingDutyRequest.employeeId})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Requested Transition:</span>
                <span className="text-amber-400 font-medium">
                  {formatDutyStatus(rejectingDutyRequest.currentStatus)} → {formatDutyStatus(rejectingDutyRequest.requestedStatus)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Employee Note:</span>
                <span className="text-slate-300 italic truncate max-w-[280px]">"{rejectingDutyRequest.reason}"</span>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-200">
                Reason for Rejection <span className="text-rose-400">*</span>
              </label>
              <textarea
                rows={3}
                value={dutyRejectReason}
                onChange={(e) => {
                  setDutyRejectReason(e.target.value);
                  if (dutyRejectionError) setDutyRejectionError('');
                }}
                placeholder="e.g., High guest checkout volume from 11:00-13:00 requires full staff coverage. Please reschedule your break after 13:00."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-500 transition-colors resize-none"
              />
              {dutyRejectionError && (
                <p className="text-[11px] text-rose-400 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" />
                  {dutyRejectionError}
                </p>
              )}

              {/* Quick Presets */}
              <div className="pt-2">
                <span className="text-[10px] text-slate-500 block mb-1.5">Quick Presets:</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'High occupancy period; minimum floor coverage required.',
                    'Urgent VIP room turnover pending in your zone.',
                    'Another team member is already on scheduled break.',
                    'Please coordinate with supervisor for shift coverage first.',
                  ].map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setDutyRejectReason(preset)}
                      className="text-[10px] px-2 py-1 bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 rounded-lg border border-slate-700 transition-colors text-left cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setRejectingDutyRequest(null);
                  setDutyRejectReason('');
                  setDutyRejectionError('');
                }}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium text-xs rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRejectDuty}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-rose-600/30 flex items-center gap-1.5 cursor-pointer transition-all active:scale-95"
              >
                <Send className="w-3.5 h-3.5" />
                Submit Rejection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Individual Capacity Modal */}
      {editingCapacityStaff && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/80 backdrop-blur-md animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="capacity-modal-title"
        >
          <div className="relative w-full max-w-md rounded-3xl border border-white/10 bg-ink-900/95 p-6 shadow-2xl backdrop-blur-2xl text-white space-y-5">
            <div className="flex items-start justify-between border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2.5">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-amber-400/10 text-amber-300">
                  <SlidersHorizontal className="h-4 w-4" />
                </span>
                <div>
                  <h2 id="capacity-modal-title" className="text-base font-bold font-display text-white">
                    Set Max Task Capacity
                  </h2>
                  <p className="text-xs text-mist-400">
                    {editingCapacityStaff.name} ({editingCapacityStaff.employeeId})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingCapacityStaff(null)}
                className="rounded-xl border border-white/10 p-1.5 text-mist-400 hover:text-white hover:bg-white/[0.06] transition cursor-pointer"
                aria-label="Close dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <p className="text-xs text-mist-300 leading-relaxed">
                Configure the maximum concurrent tasks this employee can hold before being marked as overloaded and excluded from automated auto-routing.
              </p>

              <div>
                <label className="block text-xs font-semibold text-mist-300 mb-2">
                  Concurrent Active Task Limit (1 – 20 tasks):
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setCapacityInput((prev) => Math.max(1, prev - 1))}
                    className="h-10 w-10 rounded-xl border border-white/10 bg-white/[0.04] text-lg font-bold hover:bg-white/10 text-white transition flex items-center justify-center cursor-pointer"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={capacityInput}
                    onChange={(e) => setCapacityInput(Math.max(1, Math.min(20, parseInt(e.target.value, 10) || 1)))}
                    className="flex-1 h-10 rounded-xl border border-white/10 bg-black/40 text-center font-mono text-lg font-bold text-amber-300 focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setCapacityInput((prev) => Math.min(20, prev + 1))}
                    className="h-10 w-10 rounded-xl border border-white/10 bg-white/[0.04] text-lg font-bold hover:bg-white/10 text-white transition flex items-center justify-center cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Quick Presets */}
              <div className="space-y-1.5">
                <span className="text-[10px] text-mist-400 uppercase font-bold tracking-wider">Quick Presets:</span>
                <div className="flex gap-2">
                  {[3, 5, 8, 10, 15].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCapacityInput(preset)}
                      className={`flex-1 py-1.5 rounded-lg border text-xs font-mono font-bold transition cursor-pointer ${
                        capacityInput === preset
                          ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                          : 'border-white/10 bg-white/[0.03] text-mist-300 hover:text-white'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => setEditingCapacityStaff(null)}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-semibold text-mist-300 hover:text-white hover:bg-white/[0.05] transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveCapacity}
                className="px-5 py-2 rounded-xl bg-amber-400 text-ink-950 text-xs font-bold hover:bg-amber-300 transition shadow-lg shadow-amber-500/20 cursor-pointer"
              >
                Save Capacity Limit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Employee Details & Assigned Tasks Modal */}
      {selectedStaffModal && (() => {
        const staff = selectedStaffModal;
        const tasks = getFulfillerTasks(staff.employeeId, staff.name);

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/80 backdrop-blur-md animate-fade-in"
            role="dialog"
            aria-modal="true"
            aria-labelledby="employee-modal-title"
            onClick={() => setSelectedStaffModal(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-xl max-h-[85vh] flex flex-col rounded-3xl border border-white/10 bg-ink-900/95 shadow-2xl backdrop-blur-2xl text-white overflow-hidden"
            >
              {/* Minimal Header: Name, Duty Status, Department & Shift */}
              <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] p-5 bg-white/[0.02]">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-11 w-11 rounded-2xl bg-amber-400/10 border border-amber-400/25 text-amber-300 font-bold flex items-center justify-center text-sm shrink-0">
                    {staff.name
                      .split(' ')
                      .map((n) => n[0])
                      .join('')
                      .slice(0, 2)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 id="employee-modal-title" className="text-lg font-bold font-display text-white truncate">
                        {staff.name}
                      </h2>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold shrink-0 ${
                          staff.availability === 'break'
                            ? 'border-amber-400/40 bg-amber-400/10 text-amber-300'
                            : staff.availability === 'off_duty'
                            ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                            : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            staff.availability === 'break'
                              ? 'bg-amber-400'
                              : staff.availability === 'off_duty'
                              ? 'bg-rose-400'
                              : 'bg-emerald-400'
                          }`}
                        />
                        {staff.availability === 'break'
                          ? 'On Break'
                          : staff.availability === 'off_duty'
                          ? 'Off Duty'
                          : 'On Duty'}
                      </span>
                    </div>
                    <p className="text-xs text-mist-400 mt-0.5">
                      {staff.department} · {staff.shift} Shift
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedStaffModal(null)}
                  className="rounded-xl border border-white/10 p-2 text-mist-400 hover:text-white hover:bg-white/[0.06] transition cursor-pointer shrink-0"
                  aria-label="Close dialog"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Minimal Assigned Tasks: Room No + Issue + Reassign */}
              <div className="p-5 overflow-y-auto space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-mist-300 flex items-center gap-2">
                  <Briefcase className="h-3.5 w-3.5 text-amber-300" />
                  <span>Assigned Tasks ({tasks.length})</span>
                </h3>

                {tasks.length === 0 ? (
                  <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-6 text-center text-mist-400 text-xs">
                    No active tasks assigned.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {tasks.map((t) => (
                      <div
                        key={t.id}
                        className="rounded-2xl border border-white/[0.08] bg-ink-950/70 px-4 py-3 hover:border-white/20 transition flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300">
                            <MapPin className="h-3 w-3 shrink-0" />
                            {t.room ? `Room ${t.room}` : 'Property'}
                          </span>
                          <h4 className="font-semibold text-sm text-white truncate">{t.title}</h4>
                        </div>

                        <button
                          type="button"
                          onClick={() => setReassignModalTask(t)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 text-xs font-bold text-amber-300 hover:bg-amber-400/20 hover:border-amber-400/70 transition cursor-pointer shrink-0 active:scale-95"
                          title="Reassign this task to another attendant"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          <span>Reassign</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border-t border-white/[0.08] px-5 py-3 bg-white/[0.02] flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => setSelectedStaffModal(null)}
                  className="px-4 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/10 text-white text-xs font-semibold transition cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Reassign Modal */}
      {reassignModalTask && (
        <AssignTaskModal
          task={reassignModalTask}
          department={department}
          staffList={staffAccounts}
          lockDepartment={true}
          onClose={() => setReassignModalTask(null)}
        />
      )}
    </div>
  );
}
