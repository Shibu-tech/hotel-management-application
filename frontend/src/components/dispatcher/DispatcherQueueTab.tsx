'use client';

import { useState, useMemo, useRef } from 'react';
import {
  Search,
  UserCheck,
  Clock,
  Layers,
  MapPin,
  CheckCircle2,
  Table,
  LayoutGrid,
  X,
  Plus,
  AlertTriangle,
  Eye,
  Check,
  XCircle,
  RefreshCw,
  Flame,
  Camera,
  ImageIcon,
} from 'lucide-react';
import { useDemo } from '@/lib/store';
import { uploadImageWithDataUrlFallback } from '@/lib/imageUploadApi';
import { seedItems } from '@/lib/mockData';
import { AssignTaskModal } from '@/components/dispatcher/AssignTaskModal';
import { CreateTaskModal } from '@/components/dispatcher/CreateTaskModal';
import { DispatcherCompletedTasksTab } from '@/components/dispatcher/DispatcherCompletedTasksTab';
import type { WorkItem, DispatcherDepartment, StaffAccount } from '@/types/demo';
import type { RoomTileData } from '@/lib/inventoryRooms';
import type { BackendMaintenanceIssueDto } from '@/lib/maintenanceIssuesApi';
import type { TaskEscalationDto } from '@/lib/taskEscalationsApi';
import { cn } from '@/lib/utils';

interface DispatcherQueueTabProps {
  tasks?: WorkItem[];
  activeDept?: DispatcherDepartment;
  staffList?: StaffAccount[];
  rooms?: RoomTileData[];
  maintenanceIssues?: BackendMaintenanceIssueDto[];
  taskEscalations?: TaskEscalationDto[];
  onAssignDbTask?: (taskId: string, staff: StaffAccount, note?: string) => Promise<boolean>;
  onReassignDbTask?: (taskId: string, staff: StaffAccount, note?: string) => Promise<boolean>;
  onUpdateDbTaskStatus?: (taskId: string, status: string, note?: string, photoUrl?: string) => Promise<boolean>;
  onUpdateDbTaskPriority?: (taskId: string, priority: string) => Promise<boolean>;
  onBlockerDecision?: (task: WorkItem, decision: 'ACCEPT' | 'REJECT', note?: string) => Promise<boolean>;
  onEscalateTask?: (task: WorkItem, reason: string) => Promise<boolean>;
  onTaskCreated?: () => void;
}

function getLatestNoteForStatuses(task: WorkItem, statuses: string[]): string | undefined {
  const lower = new Set(statuses.map((s) => s.toLowerCase()));
  const match = [...(task.history ?? [])]
    .reverse()
    .find((h) => h.status && lower.has(h.status.toLowerCase()) && h.note && h.note.trim());
  return match?.note;
}

function isTaskCompleted(task: WorkItem): boolean {
  const s = (task.status || '').toLowerCase();
  return s === 'completed' || s === 'delivered' || s === 'resolved';
}

function isTaskAwaitingReview(task: WorkItem): boolean {
  const s = (task.status || '').toLowerCase();
  return s === 'awaiting inspection' || s === 'supervisor reviewing' || s === 'under_review';
}

function isTaskBlocked(task: WorkItem): boolean {
  const s = (task.status || '').toLowerCase();
  if (s === 'blocked' || s === 'escalated' || s === 'reassignment requested') {
    return true;
  }
  if (task.blockerDecision === 'PENDING') {
    return true;
  }
  // ACCEPTED only means "awaiting reassignment" while no new assignee has been set yet
  if (task.blockerDecision === 'ACCEPTED' && !task.assignee) {
    return true;
  }
  return false;
}

export function DispatcherQueueTab({
  tasks,
  activeDept,
  staffList,
  rooms,
  maintenanceIssues,
  taskEscalations = [],
  onAssignDbTask,
  onReassignDbTask,
  onUpdateDbTaskStatus,
  onUpdateDbTaskPriority,
  onBlockerDecision,
  onEscalateTask,
  onTaskCreated,
}: DispatcherQueueTabProps = {}) {
  const {
    state,
    updateDispatcherTaskStatus,
    updateDispatcherTaskPriority,
    notify,
  } = useDemo();
  const isLight = state.theme === 'light';

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPriority, setSelectedPriority] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [selectedFloor, setSelectedFloor] = useState('all');
  const [taskSubTab, setTaskSubTab] = useState<'queue' | 'completed'>('queue');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  // Modals state
  const [assignModalTask, setAssignModalTask] = useState<WorkItem | null>(null);
  const [reviewModalTask, setReviewModalTask] = useState<WorkItem | null>(null);
  const [reassignDecisionTask, setReassignDecisionTask] = useState<WorkItem | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [detailModalTask, setDetailModalTask] = useState<WorkItem | null>(null);
  const [completeModalTask, setCompleteModalTask] = useState<WorkItem | null>(null);
  const [completePhotoPreview, setCompletePhotoPreview] = useState<string | null>(null);
  const [completePhotoError, setCompletePhotoError] = useState<string | null>(null);
  const [completeNote, setCompleteNote] = useState('');
  const [completeBusy, setCompleteBusy] = useState(false);
  const completeGalleryRef = useRef<HTMLInputElement>(null);
  const completeCameraRef = useRef<HTMLInputElement>(null);
  const [escalateModalTask, setEscalateModalTask] = useState<WorkItem | null>(null);
  const [escalateReason, setEscalateReason] = useState('');
  const [escalateBusy, setEscalateBusy] = useState(false);
  const [escalateError, setEscalateError] = useState('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const effectiveDept = activeDept || state.activeDispatcherDept || 'Housekeeping';
  const isDiningDept = effectiveDept === 'Food & Beverages';

  const latestEscalationBySource = useMemo(() => {
    const map = new Map<string, TaskEscalationDto>();
    for (const esc of taskEscalations) {
      if (!map.has(esc.sourceId)) {
        map.set(esc.sourceId, esc);
      }
    }
    return map;
  }, [taskEscalations]);

  const handleMarkComplete = (taskId: string, note?: string, photoUrl?: string) => {
    if (onUpdateDbTaskStatus) {
      void onUpdateDbTaskStatus(taskId, 'Completed', note || 'Marked complete by Supervisor', photoUrl).then((handled) => {
        if (!handled) {
          updateDispatcherTaskStatus(taskId, 'Completed');
        }
        notify('Task marked complete.');
      });
    } else {
      updateDispatcherTaskStatus(taskId, 'Completed');
      notify('Task marked complete.');
    }
    setReviewModalTask((prev) => (prev?.id === taskId ? null : prev));
    setDetailModalTask((prev) => (prev?.id === taskId ? null : prev));
    setCompleteModalTask((prev) => (prev?.id === taskId ? null : prev));
  };

  const openCompleteModal = (task: WorkItem) => {
    setCompleteModalTask(task);
    setCompletePhotoPreview(task.completionPhotoUrl || null);
    setCompletePhotoError(null);
    setCompleteNote('');
  };

  const handleCompletePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setCompletePhotoError('Image must be under 5 MB.');
      return;
    }
    setCompletePhotoError(null);
    void uploadImageWithDataUrlFallback(file, 'completion-proof').then((url) => {
      if (url) setCompletePhotoPreview(url);
    });
  };

  const handleSubmitCompleteModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeModalTask || completeBusy) return;
    setCompleteBusy(true);
    try {
      handleMarkComplete(
        completeModalTask.id,
        completeNote.trim() || 'Marked complete by Supervisor',
        completePhotoPreview || undefined,
      );
      setCompletePhotoPreview(null);
      setCompleteNote('');
      setCompletePhotoError(null);
    } finally {
      setCompleteBusy(false);
    }
  };

  const handleDecision = async (task: WorkItem, decision: 'ACCEPT' | 'REJECT') => {
    if (decisionBusy) return;
    setDecisionBusy(true);
    try {
      let handled = false;
      if (onBlockerDecision) {
        handled = await onBlockerDecision(task, decision, decisionNote.trim() || undefined);
      }
      if (!handled) {
        if (decision === 'ACCEPT') {
          updateDispatcherTaskStatus(task.id, 'Unassigned');
          notify('Blocker accepted. Click Reassign to assign another fulfiller.');
        } else {
          updateDispatcherTaskStatus(task.id, 'Assigned');
          notify('Blocker rejected. Task remains with the current fulfiller.');
        }
      }
      setReassignDecisionTask(null);
      setDecisionNote('');
    } finally {
      setDecisionBusy(false);
    }
  };

  const handleConfirmEscalate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!escalateModalTask || escalateBusy) return;
    const reasonText = escalateReason.trim();
    if (!reasonText) {
      setEscalateError('Please enter a reason for escalating this task.');
      return;
    }
    setEscalateBusy(true);
    setEscalateError('');
    try {
      let handled = false;
      if (onEscalateTask) {
        handled = await onEscalateTask(escalateModalTask, reasonText);
      }
      if (!handled) {
        setEscalateError('Unable to escalate task right now. Please try again.');
        return;
      }
      notify('Task escalated to General Manager.');
      setEscalateModalTask(null);
      setEscalateReason('');
      setDetailModalTask((prev) => (prev?.id === escalateModalTask.id ? null : prev));
    } catch (err) {
      setEscalateError(err instanceof Error ? err.message : 'Unable to escalate task right now.');
    } finally {
      setEscalateBusy(false);
    }
  };

  const seedItemIds = useMemo(
    () =>
      new Set([
        ...(seedItems.task_fulfiller ?? []).map((t) => t.id),
        ...(seedItems.department_dispatcher ?? []).map((t) => t.id),
        ...(seedItems.department_dispatcher_supervisor ?? []).map((t) => t.id),
      ]),
    [],
  );

  const registeredDiningStaff = useMemo(() => {
    const source = staffList ?? (state.staffAccounts ?? []);
    return source.filter((s) => {
      const d = (s.department || '').toLowerCase();
      return d.includes('food') || d.includes('bev') || d.includes('dining') || d.includes('f&b');
    });
  }, [staffList, state.staffAccounts]);

  const rawTasks = useMemo(() => {
    const base = tasks
      ? tasks
      : [
          ...(state.items.department_dispatcher_supervisor ?? []),
          ...(state.items.department_dispatcher ?? []),
        ]
          .filter((t, i, arr) => arr.findIndex((x) => x.id === t.id) === i)
          .filter((t) => {
            const deptStr = (t.department || '').toLowerCase();
            const catStr = (t.category || '').toLowerCase();
            if (effectiveDept === 'Housekeeping') {
              return (
                deptStr.includes('housekeeping') ||
                ['housekeeping', 'lost_found', 'turnover', 'linen'].includes(catStr)
              );
            }
            if (effectiveDept === 'Wellness') {
              return (
                deptStr.includes('spa') ||
                deptStr.includes('wellness') ||
                ['spa', 'wellness', 'massage', 'hydrotherapy', 'medical', 'therapy'].includes(catStr)
              );
            }
            if (effectiveDept === 'Maintenance & Engineering') {
              return (
                deptStr.includes('maintenance') ||
                deptStr.includes('engineering') ||
                ['maintenance', 'hvac', 'plumbing', 'electrical', 'repair'].includes(catStr)
              );
            }
            if (effectiveDept === 'Food & Beverages') {
              return (
                deptStr.includes('food') ||
                deptStr.includes('beverage') ||
                deptStr.includes('f&b') ||
                ['room_service', 'dining', 'fnb', 'kitchen', 'restaurant', 'bar'].includes(catStr)
              );
            }
            return true;
          });

    const enriched = base.map((t) => {
      const esc = latestEscalationBySource.get(t.id);
      if (!esc) return t;
      const statusLower = (t.status || '').toLowerCase();
      const stillOpenBlocker =
        statusLower === 'blocked' ||
        statusLower === 'escalated' ||
        statusLower === 'reassignment requested' ||
        esc.status === 'PENDING';
      if (!stillOpenBlocker) {
        return t;
      }
      return {
        ...t,
        blockerReason: t.blockerReason || esc.blockerReason,
        blockerDecision: t.blockerDecision || esc.reassignDecision,
      };
    });

    if (!isDiningDept) return enriched;

    const registeredIds = new Set(registeredDiningStaff.map((s) => s.employeeId.toLowerCase()));
    const registeredNames = new Set(registeredDiningStaff.map((s) => s.name.toLowerCase()));
    return enriched
      .filter((t) => !seedItemIds.has(t.id))
      .filter((t) => {
        if (t.id.startsWith('db-order-')) return true;
        const assigneeId = (t.assigneeId || '').trim().toLowerCase();
        const assigneeName = (t.assignee || '').trim().toLowerCase();
        if (!assigneeId && !assigneeName) return false;
        return (
          (assigneeId && registeredIds.has(assigneeId)) ||
          (assigneeName && registeredNames.has(assigneeName))
        );
      });
  }, [
    tasks,
    state.items.department_dispatcher_supervisor,
    state.items.department_dispatcher,
    effectiveDept,
    isDiningDept,
    registeredDiningStaff,
    seedItemIds,
    latestEscalationBySource,
  ]);

  const completedCount = useMemo(() => rawTasks.filter(isTaskCompleted).length, [rawTasks]);
  const activeQueueCount = useMemo(() => rawTasks.filter((t) => !isTaskCompleted(t)).length, [rawTasks]);

  const filteredTasks = useMemo(() => {
    return rawTasks.filter((task) => {
      if (isTaskCompleted(task)) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          (task.title || '').toLowerCase().includes(q) ||
          (task.meta || '').toLowerCase().includes(q) ||
          (task.ref || '').toLowerCase().includes(q) ||
          (task.room || '').toLowerCase().includes(q) ||
          (task.description || '').toLowerCase().includes(q) ||
          (task.assignee || '').toLowerCase().includes(q);
        if (!match) return false;
      }

      if (selectedPriority !== 'all' && task.priority !== selectedPriority) return false;

      if (selectedStatus !== 'all') {
        if (selectedStatus === 'unassigned' && task.status !== 'Unassigned' && task.status !== 'Received' && task.status !== 'Order Placed') return false;
        if (selectedStatus === 'assigned' && task.status !== 'Assigned') return false;
        if (
          selectedStatus === 'in_progress' &&
          task.status !== 'In progress' &&
          task.status !== 'Accepted' &&
          task.status !== 'Preparing in Kitchen' &&
          task.status !== 'Out for Delivery'
        ) return false;
        if (selectedStatus === 'review' && !isTaskAwaitingReview(task)) return false;
        if (selectedStatus === 'blocked' && !isTaskBlocked(task)) return false;
      }

      if (selectedFloor !== 'all') {
        const taskFloor = task.floor ? String(task.floor) : task.room ? task.room[0] : '';
        if (taskFloor !== selectedFloor) return false;
      }

      return true;
    });
  }, [rawTasks, searchQuery, selectedPriority, selectedStatus, selectedFloor]);

  const unassignedCount = rawTasks.filter(
    (t) => t.status === 'Unassigned' || t.status === 'Received' || t.status === 'Order Placed',
  ).length;

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedPriority('all');
    setSelectedStatus('all');
    setSelectedFloor('all');
  };

  const hasActiveFilters =
    searchQuery !== '' ||
    selectedPriority !== 'all' ||
    selectedStatus !== 'all' ||
    selectedFloor !== 'all';

  async function autoAssignRoomService(task: WorkItem) {
    const candidate = staffList?.find(staff =>
      staff.roleId === 'task_fulfiller' && staff.status === 'active' && staff.department === task.department
    );
    if (!candidate || !onAssignDbTask) { setAssignModalTask(task); return; }
    try {
      if (!await onAssignDbTask(task.id, candidate)) setAssignModalTask(task);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not assign task.');
    }
  }

  const renderPrimaryAction = (task: WorkItem) => {
    if (task.ref?.startsWith('RS-') && task.status === 'Awaiting inspection') {
      return <span className="text-xs text-slate-400">Review in Room service inspections</span>;
    }
    if (isTaskAwaitingReview(task)) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setReviewModalTask(task);
          }}
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold text-xs transition cursor-pointer',
            isLight
              ? 'bg-sky-50 border-sky-300 text-sky-700 hover:bg-sky-100'
              : 'bg-sky-500/15 border-sky-500/35 text-sky-300 hover:bg-sky-500/25',
          )}
        >
          <Eye className="h-3.5 w-3.5" />
          <span>Review</span>
        </button>
      );
    }

    if (effectiveDept === 'Maintenance & Engineering') {
      if (task.reassignRequested) {
        return (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setAssignModalTask(task);
            }}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold text-xs transition cursor-pointer',
              isLight
                ? 'bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100'
                : 'bg-rose-500/15 border-rose-500/35 text-rose-300 hover:bg-rose-500/25',
            )}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Reassign</span>
          </button>
        );
      }
      if (isTaskBlocked(task)) {
        const isAcceptedForReassign = task.blockerDecision === 'ACCEPTED' && !task.assignee;
        return (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (isAcceptedForReassign) {
                setAssignModalTask(task);
              } else {
                setReassignDecisionTask(task);
                setDecisionNote('');
              }
            }}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold text-xs transition cursor-pointer',
              isLight
                ? 'bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100'
                : 'bg-rose-500/15 border-rose-500/35 text-rose-300 hover:bg-rose-500/25',
            )}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Reassign</span>
          </button>
        );
      }
      // Once assigned or reassigned in Maintenance supervisor, hide the Assign/Reassign button
      // so only Mark Complete and Escalate buttons remain
      if (task.wasReassigned || Boolean(task.assignee && task.assignee.trim())) {
        return null;
      }
    }

    if (isTaskBlocked(task)) {
      const isAcceptedForReassign = task.blockerDecision === 'ACCEPTED' && !task.assignee;
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (isAcceptedForReassign) {
              setAssignModalTask(task);
            } else {
              setReassignDecisionTask(task);
              setDecisionNote('');
            }
          }}
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold text-xs transition cursor-pointer',
            isLight
              ? 'bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100'
              : 'bg-rose-500/15 border-rose-500/35 text-rose-300 hover:bg-rose-500/25',
          )}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Reassign</span>
        </button>
      );
    }

    return (
      <div className="flex flex-wrap gap-1.5">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setAssignModalTask(task);
        }}
        className={cn(
          'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold text-xs transition cursor-pointer',
          isLight
            ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
            : 'bg-amber-400/15 border-amber-400/35 text-amber-300 hover:bg-amber-400/25',
        )}
      >
        <UserCheck className="h-3.5 w-3.5" />
        <span>Assign</span>
      </button>
      {task.ref?.startsWith('RS-') && task.status === 'Unassigned' && (
        <button type="button" onClick={event => { event.stopPropagation(); void autoAssignRoomService(task); }}
          className="rounded-xl border border-current/20 px-2 py-1 text-xs font-semibold">Auto assign</button>
      )}
      </div>
    );
  };

  const renderMarkCompleteAction = (task: WorkItem) => task.ref?.startsWith('RS-') ? null : (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openCompleteModal(task);
      }}
      className={cn(
        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold text-xs transition cursor-pointer',
        isLight
          ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
          : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25',
      )}
    >
      <CheckCircle2 className="h-3.5 w-3.5" />
      <span>Mark Complete</span>
    </button>
  );

  const renderEscalateAction = (task: WorkItem) => {
    const alreadyEscalated = latestEscalationBySource.get(task.id)?.status === 'ESCALATED';
    return (
      <button
        type="button"
        disabled={alreadyEscalated}
        onClick={(e) => {
          e.stopPropagation();
          setEscalateModalTask(task);
          setEscalateReason(task.blockerReason || '');
          setEscalateError('');
        }}
        className={cn(
          'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold text-xs transition',
          alreadyEscalated
            ? 'bg-rose-500/10 text-rose-400 border-rose-500/25 cursor-not-allowed'
            : isLight
              ? 'bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100 cursor-pointer'
              : 'bg-rose-500/15 border-rose-500/35 text-rose-300 hover:bg-rose-500/25 cursor-pointer',
        )}
      >
        <Flame className="h-3.5 w-3.5" />
        <span>{alreadyEscalated ? 'Escalated' : 'Escalate'}</span>
      </button>
    );
  };

  const getPrioritySelectStyle = (priority?: string) => {
    const p = (priority || 'normal').toLowerCase();
    if (p === 'critical' || p === 'safety') {
      return isLight
        ? { backgroundColor: '#ffe4e6', color: '#be123c', borderColor: '#fda4af' }
        : { backgroundColor: 'rgba(244,63,94,0.2)', color: '#fda4af', borderColor: 'rgba(244,63,94,0.4)' };
    }
    if (p === 'urgent') {
      return isLight
        ? { backgroundColor: '#fef3c7', color: '#b45309', borderColor: '#fcd34d' }
        : { backgroundColor: 'rgba(251,191,36,0.2)', color: '#fcd34d', borderColor: 'rgba(251,191,36,0.4)' };
    }
    if (p === 'vip') {
      return isLight
        ? { backgroundColor: '#f3e8ff', color: '#7e22ce', borderColor: '#d8b4fe' }
        : { backgroundColor: 'rgba(168,85,247,0.2)', color: '#d8b4fe', borderColor: 'rgba(168,85,247,0.4)' };
    }
    if (p === 'low') {
      return isLight
        ? { backgroundColor: '#e0f2fe', color: '#0369a1', borderColor: '#7dd3fc' }
        : { backgroundColor: 'rgba(14,165,233,0.2)', color: '#7dd3fc', borderColor: 'rgba(14,165,233,0.4)' };
    }
    return isLight
      ? { backgroundColor: '#f1f5f9', color: '#0f172a', borderColor: '#cbd5e1' }
      : { backgroundColor: '#1e293b', color: '#f1f5f9', borderColor: 'rgba(255,255,255,0.2)' };
  };

  const renderPrioritySelect = (task: WorkItem) => (
    <select
      aria-label="Change task priority"
      value={task.priority || 'normal'}
      onChange={(e) => {
        const nextPriority = e.target.value;
        if (onUpdateDbTaskPriority) {
          void onUpdateDbTaskPriority(task.id, nextPriority).then((handled) => {
            if (!handled) {
              updateDispatcherTaskPriority(task.id, nextPriority);
            }
            notify(`Priority updated to ${nextPriority.toUpperCase()}.`);
          });
        } else {
          updateDispatcherTaskPriority(task.id, nextPriority);
        }
      }}
      style={getPrioritySelectStyle(task.priority)}
      className="text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-lg border focus:outline-none cursor-pointer"
    >
      {effectiveDept === 'Maintenance & Engineering' ? (
        <>
          <option value="normal" style={{ backgroundColor: isLight ? '#ffffff' : '#0f172a', color: isLight ? '#0f172a' : '#f8fafc' }}>Normal</option>
          <option value="urgent" style={{ backgroundColor: isLight ? '#ffffff' : '#0f172a', color: isLight ? '#0f172a' : '#f8fafc' }}>Urgent</option>
        </>
      ) : (
        <>
          <option value="low" style={{ backgroundColor: isLight ? '#ffffff' : '#0f172a', color: isLight ? '#0f172a' : '#f8fafc' }}>Low</option>
          <option value="normal" style={{ backgroundColor: isLight ? '#ffffff' : '#0f172a', color: isLight ? '#0f172a' : '#f8fafc' }}>Normal</option>
          <option value="urgent" style={{ backgroundColor: isLight ? '#ffffff' : '#0f172a', color: isLight ? '#0f172a' : '#f8fafc' }}>Urgent</option>
          <option value="vip" style={{ backgroundColor: isLight ? '#ffffff' : '#0f172a', color: isLight ? '#0f172a' : '#f8fafc' }}>VIP</option>
          <option value="critical" style={{ backgroundColor: isLight ? '#ffffff' : '#0f172a', color: isLight ? '#0f172a' : '#f8fafc' }}>Critical</option>
        </>
      )}
    </select>
  );

  const renderStatusAssignee = (task: WorkItem, inline = false) => {
    const isUnassigned = task.status === 'Unassigned' || task.status === 'Received';
    const blocked = isTaskBlocked(task);
    const awaitingReview = isTaskAwaitingReview(task);

    const badge = task.reassignRequested ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/35 text-[10px] font-bold">
        <RefreshCw className="h-3 w-3" />
        Reassign Requested
      </span>
    ) : blocked ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[10px] font-bold">
        <AlertTriangle className="h-3 w-3" />
        {task.blockerDecision === 'ACCEPTED' && !task.assignee ? 'Awaiting Reassign' : 'Blocked'}
      </span>
    ) : awaitingReview ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30 text-[10px] font-bold">
        Ready for Review
      </span>
    ) : isUnassigned ? (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[10px] font-bold">
        <AlertTriangle className="h-3 w-3" />
        Unassigned
      </span>
    ) : (
      <span className="inline-block text-[10px] font-semibold text-emerald-300">
        {task.status}
      </span>
    );

    if (inline) {
      return (
        <div className="flex items-center gap-1.5 flex-wrap">
          {badge}
          {task.assignee && (
            <span className="text-[11px] font-bold text-white truncate max-w-[140px]">
              · {task.assignee}
            </span>
          )}
        </div>
      );
    }

    return (
      <>
        {badge}
        {task.assignee && (
          <p className="text-[11px] font-bold text-white truncate max-w-[140px]">
            {task.assignee}
          </p>
        )}
      </>
    );
  };

  const modalSurface = isLight
    ? 'bg-[#ffffff] text-[#0f172a] border-[#e2e8f0]'
    : 'bg-[#0f172a] text-[#f8fafc] border-white/15';
  const modalMuted = isLight ? 'text-[#64748b]' : 'text-[#94a3b8]';
  const modalBox = isLight
    ? 'bg-[#f8fafc] border-[#e2e8f0]'
    : 'bg-white/[0.04] border-white/10';

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
      {/* Sticky Upper Controls: Subtabs + Filters/Search/Actions */}
      <div className="shrink-0 space-y-2">
        {/* Subtab Navigation Switcher */}
        <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-ink-900/90 border border-white/10 backdrop-blur-xl w-fit shadow-sm">
          <button
            type="button"
            onClick={() => setTaskSubTab('queue')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              taskSubTab === 'queue'
                ? 'bg-amber-400 text-ink-950 shadow-sm shadow-amber-400/20'
                : 'text-mist-300 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Task Queue</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                taskSubTab === 'queue'
                  ? 'bg-black/15 text-[#0f172a]'
                  : 'bg-white/10 text-mist-300'
              }`}
            >
              {activeQueueCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setTaskSubTab('completed')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
              taskSubTab === 'completed'
                ? 'bg-amber-400 text-ink-950 shadow-sm shadow-amber-400/20'
                : 'text-mist-300 hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Completed Task</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                taskSubTab === 'completed'
                  ? 'bg-black/15 text-[#0f172a]'
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
              }`}
            >
              {completedCount}
            </span>
          </button>
        </div>

        {taskSubTab === 'queue' && (
          /* Minimal Front-Desk Style Toolbar: Filters + Search (left) | Create Task (right) */
          <div className="rounded-2xl border border-white/10 bg-ink-900/90 p-2 backdrop-blur-md shadow-sm">
            <div className="flex flex-col lg:flex-row lg:items-center gap-2">
              {/* Mobile row 1 / Desktop search: Small search bar (+ Create Task on mobile) */}
              <div className="flex items-center gap-1.5 lg:order-2 lg:flex-none">
                <div className="relative flex-1 min-w-0 lg:flex-none lg:w-56 xl:w-64">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-mist-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search room, issue, assignee..."
                    className="h-8 w-full rounded-xl border border-white/10 bg-ink-950/60 pl-8 pr-7 text-xs text-white placeholder-mist-500 focus:border-amber-400 focus:outline-none focus:ring-1 focus:ring-amber-400"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-mist-400 hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Mobile Create Task (< lg) */}
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(true)}
                  className="lg:hidden h-8 inline-flex items-center justify-center gap-1 px-3 rounded-xl bg-amber-400 text-ink-950 text-[11px] font-bold hover:bg-amber-300 transition active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Create Task</span>
                </button>
              </div>

              {/* Mobile row 2 / Desktop left: All Priorities, All Statuses, All Floors */}
              <div className="flex items-center gap-1.5 lg:order-1 shrink-0">
                <div className="grid grid-cols-3 lg:flex items-center gap-1.5 flex-1">
                  <select
                    value={selectedPriority}
                    onChange={(e) => setSelectedPriority(e.target.value)}
                    aria-label="All Priorities"
                    className="h-8 rounded-xl border border-white/10 bg-ink-950/80 px-2 lg:px-2.5 text-[11px] lg:text-xs text-mist-200 focus:border-amber-400 focus:outline-none min-w-0 w-full lg:w-auto"
                  >
                    <option value="all">All Priorities</option>
                    <option value="critical">Critical</option>
                    <option value="safety">Safety</option>
                    <option value="urgent">Urgent</option>
                    <option value="vip">VIP</option>
                    <option value="normal">Normal</option>
                  </select>

                  <select
                    value={selectedStatus}
                    onChange={(e) => setSelectedStatus(e.target.value)}
                    aria-label="All Statuses"
                    className="h-8 rounded-xl border border-white/10 bg-ink-950/80 px-2 lg:px-2.5 text-[11px] lg:text-xs text-mist-200 focus:border-amber-400 focus:outline-none min-w-0 w-full lg:w-auto"
                  >
                    <option value="all">All Statuses</option>
                    <option value="unassigned">Unassigned</option>
                    <option value="assigned">Assigned</option>
                    <option value="in_progress">In Progress</option>
                    <option value="review">Ready for Review</option>
                    <option value="blocked">Blocked / Reassign</option>
                  </select>

                  <select
                    value={selectedFloor}
                    onChange={(e) => setSelectedFloor(e.target.value)}
                    aria-label="All Floors"
                    className="h-8 rounded-xl border border-white/10 bg-ink-950/80 px-2 lg:px-2.5 text-[11px] lg:text-xs text-mist-200 focus:border-amber-400 focus:outline-none min-w-0 w-full lg:w-auto"
                  >
                    <option value="all">All Floors</option>
                    <option value="1">Level 1</option>
                    <option value="2">Level 2</option>
                    <option value="3">Level 3</option>
                    <option value="4">Level 4</option>
                    <option value="5">Level 5 (VIP)</option>
                  </select>
                </div>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="lg:hidden h-8 inline-flex items-center justify-center gap-1 px-2 rounded-xl border border-white/10 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/10 transition cursor-pointer shrink-0"
                  >
                    <X className="h-3 w-3" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              {/* Desktop right: Reset (if active) + Create Task + View Toggle (desktop only) */}
              <div className="hidden lg:flex items-center justify-end gap-2 lg:order-3 lg:ml-auto shrink-0">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="h-8 inline-flex items-center justify-center gap-1 px-2.5 rounded-xl border border-white/10 text-xs font-semibold text-rose-300 hover:bg-rose-500/10 transition cursor-pointer shrink-0"
                  >
                    <X className="h-3 w-3" />
                    <span>Reset</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(true)}
                  className="h-8 inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl bg-amber-400 text-ink-950 text-xs font-bold hover:bg-amber-300 transition shadow-sm active:scale-95 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Create Task</span>
                </button>

                <div className="flex items-center h-8 rounded-xl border border-white/10 bg-ink-950/60 p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setViewMode('table')}
                    className={`h-7 w-7 inline-flex items-center justify-center rounded-lg transition cursor-pointer ${
                      viewMode === 'table' ? 'bg-amber-400 text-ink-950' : 'text-mist-400 hover:text-white'
                    }`}
                    title="Table View"
                    aria-label="Table View"
                    aria-pressed={viewMode === 'table'}
                  >
                    <Table className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('cards')}
                    className={`h-7 w-7 inline-flex items-center justify-center rounded-lg transition cursor-pointer ${
                      viewMode === 'cards' ? 'bg-amber-400 text-ink-950' : 'text-mist-400 hover:text-white'
                    }`}
                    title="Cards View"
                    aria-label="Cards View"
                    aria-pressed={viewMode === 'cards'}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {taskSubTab === 'queue' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Scrollable Task List Only */}
          {filteredTasks.length === 0 ? (
            <div className="flex-1 min-h-0 overflow-y-auto rounded-2xl border border-white/10 bg-ink-900/60 p-10 text-center text-mist-400 space-y-3">
              <Clock className="h-8 w-8 mx-auto text-mist-500" />
              <p className="font-semibold text-white text-base">No active tasks match your filters</p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-4 py-2 rounded-xl bg-amber-400 text-ink-950 text-xs font-bold hover:bg-amber-300 transition cursor-pointer"
                >
                  Clear All Filters
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile (< md): Spacious Cards View only (no table view on mobile) */}
              <div className={cn('md:hidden flex-1 min-h-0 overflow-y-auto pr-0.5', viewMode === 'cards' && 'hidden')}>
                <div className="grid grid-cols-1 gap-3 pb-2">
                  {filteredTasks.map((task) => {
                    const blocked = isTaskBlocked(task);
                    const awaitingReview = isTaskAwaitingReview(task);

                    return (
                      <div
                        key={task.id}
                        onClick={() => setDetailModalTask(task)}
                        className="rounded-2xl border border-white/10 bg-ink-900/90 p-4 backdrop-blur-xl shadow-sm flex flex-col justify-between space-y-3 hover:border-white/25 transition cursor-pointer"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <MapPin className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                              <span className="font-bold text-white truncate">
                                {task.room ? `Room ${task.room}` : 'Property'}
                              </span>
                              <span className="text-[11px] text-mist-400 shrink-0">
                                · {task.floor ? `Level ${task.floor}` : task.room ? `Level ${task.room[0]}` : 'General'}
                              </span>
                            </div>
                            <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                              {renderPrioritySelect(task)}
                            </div>
                          </div>

                          <h3 className="font-semibold text-sm text-white leading-snug break-words">{task.title}</h3>
                          {task.ref?.startsWith('RS-') && <p className="text-xs opacity-75">{task.meta}</p>}

                          {blocked && task.blockerReason && (
                            <p className="text-[11px] text-rose-300 line-clamp-2">Blocker: {task.blockerReason}</p>
                          )}
                          {awaitingReview && (
                            <p className="text-[11px] text-sky-300">Ready for supervisor review</p>
                          )}

                          <div className="pt-0.5">{renderStatusAssignee(task, true)}</div>
                        </div>

                        <div
                          className="border-t border-white/[0.08] pt-3 flex items-center justify-end gap-2 flex-wrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {renderPrimaryAction(task)}
                          {renderMarkCompleteAction(task)}
                          {renderEscalateAction(task)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Desktop (md+): Table View */}
              <div className={cn('hidden flex-1 min-h-0 flex-col rounded-3xl border border-white/10 bg-ink-900/90 backdrop-blur-xl shadow-xl overflow-hidden', viewMode === 'table' && 'md:flex')}>
                <div className="flex-1 min-h-0 overflow-auto pb-2">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b border-white/[0.08] bg-ink-900/95 backdrop-blur-md text-[10px] uppercase font-bold tracking-wider text-mist-400">
                      <tr>
                        <th className="py-3.5 pl-6 pr-3 whitespace-nowrap">Priority</th>
                        <th className="py-3.5 px-3 whitespace-nowrap">Room / Location</th>
                        <th className="py-3.5 px-3 whitespace-nowrap">Task Details</th>
                        <th className="py-3.5 px-3 whitespace-nowrap">Dual SLAs (Ack / Res)</th>
                        <th className="py-3.5 px-3 whitespace-nowrap">Status &amp; Assignee</th>
                        <th className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {filteredTasks.map((task) => {
                        const isUnassigned = task.status === 'Unassigned' || task.status === 'Received';
                        const blocked = isTaskBlocked(task);
                        const awaitingReview = isTaskAwaitingReview(task);

                        return (
                          <tr
                            key={task.id}
                            onClick={() => setDetailModalTask(task)}
                            className="hover:bg-white/[0.04] transition cursor-pointer"
                          >
                            <td className="py-4 pl-6 pr-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              {renderPrioritySelect(task)}
                            </td>

                            <td className="py-4 px-3 whitespace-nowrap">
                              <div className="flex items-center gap-1.5 font-semibold text-white">
                                <MapPin className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                                <span>{task.room ? `Room ${task.room}` : 'Property'}</span>
                              </div>
                              <span className="text-[10px] text-mist-400">
                                {task.floor ? `Level ${task.floor}` : task.room ? `Level ${task.room[0]}` : 'General'}
                              </span>
                            </td>

                            <td className="py-4 px-3 min-w-[180px] max-w-xs">
                              <p className="font-semibold text-white truncate">{task.title}</p>
                              {task.ref?.startsWith('RS-') && <p className="text-xs opacity-75">{task.meta}</p>}
                              {blocked && task.blockerReason && (
                                <p className="text-[10px] text-rose-400 truncate mt-0.5">
                                  Blocker: {task.blockerReason}
                                </p>
                              )}
                              {awaitingReview && (
                                <p className="text-[10px] text-sky-400 truncate mt-0.5">
                                  Submitted for supervisor review
                                </p>
                              )}
                            </td>

                            <td className="py-4 px-3 space-y-1 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    task.ackStatus === 'overdue'
                                      ? 'bg-rose-400 animate-pulse'
                                      : isUnassigned
                                      ? 'bg-amber-400'
                                      : 'bg-emerald-400'
                                  }`}
                                />
                                <span className="text-[11px] font-mono font-medium">
                                  Ack: {task.ackSlaDue || '5m'}
                                </span>
                              </div>
                              <div className="text-[10px] text-mist-400 font-mono">
                                Res: {task.slaDue || '30m'}
                              </div>
                            </td>

                            <td className="py-4 px-3 space-y-1 whitespace-nowrap">
                              {renderStatusAssignee(task)}
                            </td>

                            <td className="py-4 pl-3 pr-6 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center justify-end gap-2 flex-nowrap">
                                {renderPrimaryAction(task)}
                                {renderMarkCompleteAction(task)}
                                {renderEscalateAction(task)}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Cards View when explicitly selected */}
              {viewMode === 'cards' && (
                <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 pb-2">
                    {filteredTasks.map((task) => {
                      const blocked = isTaskBlocked(task);
                      const awaitingReview = isTaskAwaitingReview(task);

                      return (
                        <div
                          key={task.id}
                          onClick={() => setDetailModalTask(task)}
                          className="rounded-2xl border border-white/10 bg-ink-900/90 p-4 backdrop-blur-xl shadow-sm flex flex-col justify-between space-y-3 hover:border-white/25 transition cursor-pointer"
                        >
                          <div className="space-y-2">
                            <div className="flex items-center justify-between text-xs gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <MapPin className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                                <span className="font-bold text-white truncate">
                                  {task.room ? `Room ${task.room}` : 'Property'}
                                </span>
                                <span className="text-[11px] text-mist-400 shrink-0">
                                  · {task.floor ? `Level ${task.floor}` : task.room ? `Level ${task.room[0]}` : 'General'}
                                </span>
                              </div>
                              <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                                {renderPrioritySelect(task)}
                              </div>
                            </div>

                            <h3 className="font-semibold text-sm text-white leading-snug break-words">{task.title}</h3>
                            {task.ref?.startsWith('RS-') && <p className="text-xs opacity-75">{task.meta}</p>}

                            {blocked && task.blockerReason && (
                              <p className="text-[11px] text-rose-300 line-clamp-2">Blocker: {task.blockerReason}</p>
                            )}
                            {awaitingReview && (
                              <p className="text-[11px] text-sky-300">Ready for supervisor review</p>
                            )}

                            <div className="pt-0.5">{renderStatusAssignee(task, true)}</div>
                          </div>

                          <div
                            className="border-t border-white/[0.08] pt-3 flex items-center justify-end gap-2 flex-wrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {renderPrimaryAction(task)}
                            {renderMarkCompleteAction(task)}
                            {renderEscalateAction(task)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <DispatcherCompletedTasksTab
          tasks={rawTasks}
          activeDept={effectiveDept}
          onOpenDetails={(t) => setDetailModalTask(t)}
        />
      )}

      {/* Assign / Scrollable Task Fulfiller Picker */}
      {assignModalTask && (
        <AssignTaskModal
          task={assignModalTask}
          department={assignModalTask.department === 'Room Service' ? assignModalTask.department : effectiveDept}
          staffList={staffList}
          tasks={rawTasks}
          onAssignDbTask={onAssignDbTask}
          onReassignDbTask={onReassignDbTask}
          lockDepartment={true}
          onClose={() => setAssignModalTask(null)}
        />
      )}

      {/* Centered Blurred Task Details Modal (styled like Front Desk Room modal) */}
      {detailModalTask && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-6 animate-fade-in"
          style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(4px)' }}
          onClick={() => setDetailModalTask(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Task details"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'w-full max-w-xl max-h-[calc(100dvh-1.25rem)] sm:max-h-[calc(100vh-3.5rem)] rounded-[28px] border shadow-2xl flex flex-col overflow-hidden',
              modalSurface,
            )}
          >
            {/* Header */}
            <div className={cn('p-4 sm:p-5 border-b flex items-start justify-between gap-3', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-xl font-black tracking-tight">
                    {detailModalTask.room ? `Room ${detailModalTask.room}` : 'Property'}
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-400/20 text-amber-500 border border-amber-400/30">
                    {detailModalTask.priority || 'normal'}
                  </span>
                </div>
                <p className={cn('text-xs mt-1 font-medium', modalMuted)}>
                  {detailModalTask.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailModalTask(null)}
                className={cn('h-8 w-8 rounded-full border flex items-center justify-center shrink-0 cursor-pointer transition', isLight ? 'border-[#e2e8f0] text-[#64748b] hover:bg-[#f1f5f9]' : 'border-white/10 text-[#94a3b8] hover:bg-white/10')}
                aria-label="Close task details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Minimal Guest-Shared Body */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-3 text-xs">
              {detailModalTask.orderLines && detailModalTask.orderLines.length > 0 && (
                <div className={cn('p-3.5 rounded-2xl border space-y-2', modalBox)}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={cn('text-[10px] font-bold uppercase tracking-wider', modalMuted)}>
                      Ordered Items ({detailModalTask.orderLines.length})
                    </span>
                    {typeof detailModalTask.amount === 'number' && detailModalTask.amount > 0 && (
                      <span className="text-xs font-bold font-mono text-amber-500">
                        Total: ₹{detailModalTask.amount}
                      </span>
                    )}
                  </div>
                  <div className={cn('divide-y rounded-xl border px-3 py-1.5', isLight ? 'divide-[#e2e8f0] border-[#e2e8f0] bg-white' : 'divide-white/10 border-white/10 bg-white/[0.02]')}>
                    {detailModalTask.orderLines.map((line, idx) => {
                      const qty = Number(line.qty) || 1;
                      const unitPrice = Number(line.price) || 0;
                      const lineTotal = qty * unitPrice;
                      return (
                        <div key={`${line.itemId || line.name}-${idx}`} className="py-2 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono font-bold text-amber-500 shrink-0">{qty}×</span>
                            <span className="font-semibold text-sm truncate">{line.name}</span>
                          </div>
                          <span className="font-mono font-bold text-xs shrink-0">₹{lineTotal}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {detailModalTask.description && (
                <div className={cn('p-3.5 rounded-2xl border space-y-1', modalBox)}>
                  <span className={cn('text-[10px] font-bold uppercase tracking-wider', modalMuted)}>Details</span>
                  <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">{detailModalTask.description}</p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className={cn('p-3 rounded-2xl border', modalBox)}>
                  <span className={cn('text-[10px] font-bold uppercase block', modalMuted)}>Assignee</span>
                  <span className="font-bold text-xs">{detailModalTask.assignee || 'Unassigned'}</span>
                </div>
                <div className={cn('p-3 rounded-2xl border', modalBox)}>
                  <span className={cn('text-[10px] font-bold uppercase block', modalMuted)}>Category</span>
                  <span className="font-bold text-xs capitalize">{(detailModalTask.category || 'general').replace(/_/g, ' ')}</span>
                </div>
              </div>

              {detailModalTask.preferredTime && (
                <div className={cn('p-3 rounded-2xl border', modalBox)}>
                  <span className={cn('text-[10px] font-bold uppercase block', modalMuted)}>Preferred Time</span>
                  <span className="font-bold text-xs">{detailModalTask.preferredTime}</span>
                </div>
              )}

              {detailModalTask.blockerReason && (
                <div className="p-3.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-500">Blocker Reason</span>
                  <p className="font-medium text-xs">{detailModalTask.blockerReason}</p>
                </div>
              )}

              {(detailModalTask.review || getLatestNoteForStatuses(detailModalTask, ['Awaiting inspection', 'Supervisor reviewing', 'under_review'])) && (
                <div className="p-3.5 rounded-2xl border border-sky-500/30 bg-sky-500/10 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-sky-500">Fulfiller Completion Message</span>
                  <p className="font-medium text-xs">
                    {detailModalTask.review || getLatestNoteForStatuses(detailModalTask, ['Awaiting inspection', 'Supervisor reviewing', 'under_review'])}
                  </p>
                </div>
              )}

              {detailModalTask.photoUrl && (
                <div className={cn('rounded-2xl overflow-hidden border', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={detailModalTask.photoUrl} alt="Task photo" className="w-full max-h-60 object-cover" />
                </div>
              )}
            </div>

            {!isTaskCompleted(detailModalTask) && (
              <div className={cn('p-4 border-t flex items-center justify-end gap-2 flex-wrap', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
                {renderPrimaryAction(detailModalTask)}
                {renderMarkCompleteAction(detailModalTask)}
                {(() => {
                  const alreadyEscalated = latestEscalationBySource.get(detailModalTask.id)?.status === 'ESCALATED';
                  return (
                    <button
                      type="button"
                      disabled={alreadyEscalated}
                      onClick={() => {
                        setEscalateModalTask(detailModalTask);
                        setEscalateReason(detailModalTask.blockerReason || '');
                        setEscalateError('');
                      }}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs shadow-sm transition',
                        alreadyEscalated
                          ? 'bg-rose-500/20 text-rose-500 border border-rose-500/30 cursor-not-allowed'
                          : 'bg-rose-600 hover:bg-rose-700 text-[#ffffff] cursor-pointer',
                      )}
                    >
                      <Flame className="h-3.5 w-3.5" />
                      <span>{alreadyEscalated ? 'Escalated' : 'Escalate'}</span>
                    </button>
                  );
                })()}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Review Fulfiller Completion Modal */}
      {reviewModalTask && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 animate-fade-in"
          style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(4px)' }}
          onClick={() => setReviewModalTask(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Review completed task"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn('w-full max-w-md rounded-[28px] border shadow-2xl p-5 space-y-4', modalSurface)}
          >
            <div className={cn('flex items-start justify-between gap-2 pb-3 border-b', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
              <div>
                <h3 className="text-base font-black">Review Completed Task</h3>
                {reviewModalTask.room && (
                  <p className={cn('text-xs mt-0.5', modalMuted)}>
                    Room {reviewModalTask.room}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setReviewModalTask(null)}
                className={cn('h-8 w-8 rounded-full border flex items-center justify-center cursor-pointer', isLight ? 'border-[#e2e8f0] text-[#64748b]' : 'border-white/10 text-[#94a3b8]')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className={cn('p-3 rounded-2xl border', modalBox)}>
                <span className={cn('text-[10px] font-bold uppercase block', modalMuted)}>Task</span>
                <p className="font-bold text-sm mt-0.5">{reviewModalTask.title}</p>
                {reviewModalTask.assignee && (
                  <p className={cn('text-[11px] mt-1', modalMuted)}>Fulfiller: {reviewModalTask.assignee}</p>
                )}
              </div>

              <div className="p-3.5 rounded-2xl border border-sky-500/30 bg-sky-500/10 space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-500 block">
                  Completion Message
                </span>
                <p className="text-sm font-medium whitespace-pre-wrap break-words">
                  {reviewModalTask.review ||
                    getLatestNoteForStatuses(reviewModalTask, ['Awaiting inspection', 'Supervisor reviewing', 'under_review']) ||
                    'Completed by fulfiller and submitted for review.'}
                </p>
              </div>

              {(reviewModalTask.completionPhotoUrl || reviewModalTask.photoUrl) && (
                <div className={cn('rounded-2xl overflow-hidden border', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
                  <div className={cn('px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider border-b', modalMuted, isLight ? 'border-[#e2e8f0] bg-[#f8fafc]' : 'border-white/10 bg-white/[0.03]')}>
                    {reviewModalTask.completionPhotoUrl ? 'Completed Task Photo' : 'Attached Photo'}
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={reviewModalTask.completionPhotoUrl || reviewModalTask.photoUrl}
                    alt="Completion evidence"
                    className="w-full max-h-60 object-contain bg-black/5"
                  />
                </div>
              )}
            </div>

            <div className={cn('flex items-center justify-end gap-2 pt-3 border-t', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
              <button
                type="button"
                onClick={() => setReviewModalTask(null)}
                className={cn('px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer', isLight ? 'border-[#e2e8f0] text-[#475569] hover:bg-[#f1f5f9]' : 'border-white/10 text-[#cbd5e1] hover:bg-white/10')}
              >
                Close
              </button>
              <button
                type="button"
                onClick={() =>
                  handleMarkComplete(
                    reviewModalTask.id,
                    'Reviewed and marked complete by Supervisor',
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-[#ffffff] text-xs font-bold cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Mark Complete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reassign Blocker Decision Modal (Accept / Reject) */}
      {reassignDecisionTask && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 animate-fade-in"
          style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(4px)' }}
          onClick={() => !decisionBusy && setReassignDecisionTask(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Review blocker request"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn('w-full max-w-md rounded-[28px] border shadow-2xl p-5 space-y-4', modalSurface)}
          >
            <div className={cn('flex items-start justify-between gap-2 pb-3 border-b', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
              <div>
                <h3 className="text-base font-black flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-rose-500" />
                  <span>Blocker Request</span>
                </h3>
                <p className={cn('text-xs mt-0.5', modalMuted)}>
                  {reassignDecisionTask.ref || reassignDecisionTask.id.slice(0, 8)} · {reassignDecisionTask.room ? `Room ${reassignDecisionTask.room}` : 'Property'}
                </p>
              </div>
              <button
                type="button"
                disabled={decisionBusy}
                onClick={() => setReassignDecisionTask(null)}
                className={cn('h-8 w-8 rounded-full border flex items-center justify-center cursor-pointer', isLight ? 'border-[#e2e8f0] text-[#64748b]' : 'border-white/10 text-[#94a3b8]')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className={cn('p-3 rounded-2xl border', modalBox)}>
                <span className={cn('text-[10px] font-bold uppercase block', modalMuted)}>Task</span>
                <p className="font-bold text-sm mt-0.5">{reassignDecisionTask.title}</p>
                <p className={cn('text-[11px] mt-1', modalMuted)}>
                  Fulfiller: {reassignDecisionTask.assignee || 'Assigned staff'}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-rose-500 block">
                  Reason Given
                </span>
                <p className="text-sm font-medium">
                  {reassignDecisionTask.blockerReason ||
                    getLatestNoteForStatuses(reassignDecisionTask, ['Blocked', 'Escalated']) ||
                    'Fulfiller flagged a blocker for this task.'}
                </p>
              </div>

              <div className="space-y-1">
                <label className={cn('text-[10px] font-bold uppercase block', modalMuted)}>
                  Note (optional)
                </label>
                <textarea
                  rows={2}
                  value={decisionNote}
                  onChange={(e) => setDecisionNote(e.target.value)}
                  placeholder="Add a note for the fulfiller..."
                  className={cn(
                    'w-full rounded-xl border p-2.5 text-xs focus:outline-none resize-none',
                    isLight
                      ? 'bg-[#f8fafc] border-[#e2e8f0] text-[#0f172a]'
                      : 'bg-white/[0.04] border-white/10 text-[#f8fafc]',
                  )}
                />
              </div>
            </div>

            <div className={cn('flex items-center justify-end gap-2 pt-3 border-t', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
              <button
                type="button"
                disabled={decisionBusy}
                onClick={() => void handleDecision(reassignDecisionTask, 'REJECT')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <XCircle className="h-4 w-4" />
                <span>Reject</span>
              </button>
              <button
                type="button"
                disabled={decisionBusy}
                onClick={() => void handleDecision(reassignDecisionTask, 'ACCEPT')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-[#ffffff] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                <span>Accept</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Supervisor Mark Complete Modal (photo + completion message, matching Fulfiller portal) */}
      <input
        ref={completeGalleryRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleCompletePhotoChange}
      />
      <input
        ref={completeCameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleCompletePhotoChange}
      />
      {completeModalTask && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6 animate-fade-in"
          style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(4px)' }}
          onClick={() => !completeBusy && setCompleteModalTask(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Mark task complete"
        >
          <form
            onSubmit={handleSubmitCompleteModal}
            onClick={(e) => e.stopPropagation()}
            className={cn('w-full max-w-md rounded-[28px] border shadow-2xl p-5 space-y-4', modalSurface)}
          >
            <div className={cn('flex items-start justify-between gap-2 pb-3 border-b', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
              <div className="flex items-center gap-2">
                <Camera className="h-5 w-5 text-emerald-500" />
                <div>
                  <h3 className="text-base font-black">Complete Task &amp; Upload Photo</h3>
                  {completeModalTask.room && (
                    <p className={cn('text-xs mt-0.5', modalMuted)}>Room {completeModalTask.room}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={completeBusy}
                onClick={() => setCompleteModalTask(null)}
                className={cn('h-8 w-8 rounded-full border flex items-center justify-center cursor-pointer', isLight ? 'border-[#e2e8f0] text-[#64748b]' : 'border-white/10 text-[#94a3b8]')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className={cn('rounded-2xl border p-3 text-xs', modalBox)}>
              <p className="font-bold text-sm">{completeModalTask.title}</p>
            </div>

            <div className="space-y-2">
              {completePhotoPreview ? (
                <div className={cn('relative rounded-2xl overflow-hidden border', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={completePhotoPreview}
                    alt="Completion proof"
                    className="w-full h-44 object-contain bg-black/60"
                  />
                  <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => completeGalleryRef.current?.click()}
                      className="rounded-lg bg-black/80 px-2.5 py-1 text-[10px] font-semibold text-[#ffffff] cursor-pointer"
                    >
                      Change
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompletePhotoPreview(null)}
                      className="rounded-lg bg-rose-600 px-2.5 py-1 text-[10px] font-semibold text-[#ffffff] cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <div className={cn('flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-4 text-center space-y-2', isLight ? 'border-[#cbd5e1] bg-[#f8fafc]' : 'border-white/15 bg-white/[0.03]')}>
                  <Camera className={cn('h-6 w-6', modalMuted)} />
                  <p className="text-xs font-semibold">Attach completion photo (optional)</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => completeGalleryRef.current?.click()}
                      className={cn('inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer', isLight ? 'border-[#cbd5e1] bg-[#ffffff] text-[#0f172a]' : 'border-white/15 bg-white/[0.06] text-[#f8fafc]')}
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      Upload
                    </button>
                    <button
                      type="button"
                      onClick={() => completeCameraRef.current?.click()}
                      className={cn('inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer', isLight ? 'border-[#cbd5e1] bg-[#ffffff] text-[#0f172a]' : 'border-white/15 bg-white/[0.06] text-[#f8fafc]')}
                    >
                      <Camera className="h-3.5 w-3.5" />
                      Camera
                    </button>
                  </div>
                </div>
              )}
              {completePhotoError && <p className="text-xs text-rose-500">{completePhotoError}</p>}
            </div>

            <div className="space-y-1">
              <label className={cn('text-[10px] font-bold uppercase block', modalMuted)}>
                Completion Message
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={completeNote}
                onChange={(e) => setCompleteNote(e.target.value)}
                placeholder="Share brief notes about the completed task..."
                className={cn(
                  'w-full rounded-xl border p-2.5 text-xs focus:outline-none resize-none',
                  isLight ? 'bg-[#f8fafc] border-[#e2e8f0] text-[#0f172a]' : 'bg-white/[0.04] border-white/10 text-[#f8fafc]',
                )}
              />
            </div>

            <div className={cn('flex items-center justify-end gap-2 pt-3 border-t', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
              <button
                type="button"
                disabled={completeBusy}
                onClick={() => setCompleteModalTask(null)}
                className={cn('px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer', isLight ? 'border-[#e2e8f0] text-[#475569]' : 'border-white/10 text-[#cbd5e1]')}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={completeBusy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-[#ffffff] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Mark Complete</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Escalate Task Modal (triggered from Task Details modal or Queue Actions) */}
      {escalateModalTask && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6 animate-fade-in"
          style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(4px)' }}
          onClick={() => !escalateBusy && setEscalateModalTask(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Escalate task to General Manager"
        >
          <form
            onSubmit={handleConfirmEscalate}
            onClick={(e) => e.stopPropagation()}
            className={cn('w-full max-w-md rounded-[28px] border shadow-2xl p-5 space-y-4', modalSurface)}
          >
            <div className={cn('flex items-start justify-between gap-2 pb-3 border-b', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
              <div>
                <h3 className="text-base font-black flex items-center gap-2">
                  <Flame className="h-4 w-4 text-rose-500" />
                  <span>Escalate to General Manager</span>
                </h3>
                {escalateModalTask.room && (
                  <p className={cn('text-xs mt-0.5', modalMuted)}>Room {escalateModalTask.room}</p>
                )}
              </div>
              <button
                type="button"
                disabled={escalateBusy}
                onClick={() => setEscalateModalTask(null)}
                className={cn('h-8 w-8 rounded-full border flex items-center justify-center cursor-pointer', isLight ? 'border-[#e2e8f0] text-[#64748b]' : 'border-white/10 text-[#94a3b8]')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className={cn('p-3 rounded-2xl border', modalBox)}>
                <span className={cn('text-[10px] font-bold uppercase block', modalMuted)}>Issue</span>
                <p className="font-bold text-sm mt-0.5">{escalateModalTask.title}</p>
              </div>

              <div className="space-y-1">
                <label className={cn('text-[10px] font-bold uppercase block', modalMuted)}>
                  Escalation Reason
                </label>
                <textarea
                  rows={3}
                  required
                  value={escalateReason}
                  onChange={(e) => {
                    setEscalateReason(e.target.value);
                    setEscalateError('');
                  }}
                  placeholder="Why does this task need General Manager attention?"
                  className={cn(
                    'w-full rounded-xl border p-2.5 text-xs focus:outline-none resize-none',
                    isLight
                      ? 'bg-[#f8fafc] border-[#e2e8f0] text-[#0f172a]'
                      : 'bg-white/[0.04] border-white/10 text-[#f8fafc]',
                  )}
                />
              </div>

              {escalateError && (
                <p role="alert" className="text-xs font-semibold text-rose-500">
                  {escalateError}
                </p>
              )}
            </div>

            <div className={cn('flex items-center justify-end gap-2 pt-3 border-t', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
              <button
                type="button"
                disabled={escalateBusy}
                onClick={() => setEscalateModalTask(null)}
                className={cn('px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer', isLight ? 'border-[#e2e8f0] text-[#475569]' : 'border-white/10 text-[#cbd5e1]')}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={escalateBusy || !escalateReason.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-[#ffffff] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Flame className="h-4 w-4" />
                <span>Send to General Manager</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Manual Task Creation Modal */}
      <CreateTaskModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        lockedDepartment={effectiveDept}
        staffList={staffList}
        rooms={rooms}
        maintenanceIssues={maintenanceIssues}
        onTaskCreated={onTaskCreated}
      />
    </div>
  );
}
