'use client';

import { useState } from 'react';
import { X, UserCheck, Check } from 'lucide-react';
import { useDemo } from '@/lib/store';
import type { WorkItem, StaffAccount, DispatcherDepartment } from '@/types/demo';
import { cn } from '@/lib/utils';

interface AssignTaskModalProps {
  task: WorkItem;
  onClose: () => void;
  onAssigned?: (staffName: string) => void;
  onAssignDbTask?: (taskId: string, staff: StaffAccount, note?: string) => Promise<boolean>;
  onReassignDbTask?: (taskId: string, staff: StaffAccount, note?: string) => Promise<boolean>;
  department?: DispatcherDepartment | string;
  staffList?: StaffAccount[];
  tasks?: WorkItem[];
  lockDepartment?: boolean;
}

export function AssignTaskModal({
  task,
  onClose,
  onAssigned,
  onAssignDbTask,
  onReassignDbTask,
  department,
  staffList,
  tasks = [],
  lockDepartment = true,
}: AssignTaskModalProps) {
  const { state, assignDispatcherTask, reassignDispatcherTask } = useDemo();
  const isLight = state.theme === 'light';
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [assigning, setAssigning] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const isReassignMode = Boolean(task.reassignRequested || task.assigneeId || task.assignee);

  const rawDept =
    department ||
    task.department ||
    (task.category === 'housekeeping'
      ? 'Housekeeping'
      : task.category === 'maintenance'
        ? 'Maintenance & Engineering'
        : task.category === 'room_service'
          ? 'Food & Beverages'
          : task.category === 'spa'
            ? 'Wellness'
            : '');

  const matchDept = (deptStr: string, staffDept: string) => {
    const s = deptStr.toLowerCase();
    const d = staffDept.toLowerCase();
    if (s.includes('spa') || s.includes('well')) return d.includes('spa') || d.includes('well');
    if (s.includes('maint') || s.includes('eng')) return d.includes('maint') || d.includes('eng');
    if (s.includes('food') || s.includes('bev') || s.includes('dining') || s.includes('f&b')) {
      return d.includes('food') || d.includes('bev') || d.includes('dining') || d.includes('f&b');
    }
    if (s === 'room service') return d === s;
    if (s.includes('house')) return d.includes('house');
    return true;
  };

  const staffAccounts = staffList ?? state.staffAccounts ?? [];
  const filteredStaff = staffAccounts.filter((s) => {
    if (s.roleId !== 'task_fulfiller' && s.roleId !== 'department_dispatcher') return false;
    if ((s.availability || 'on_duty').toLowerCase() === 'off_duty') return false;
    if (task.reassignRequested) {
      const sameEmpId = task.assigneeId && s.employeeId.toLowerCase() === task.assigneeId.toLowerCase();
      const sameName = task.assignee && s.name.toLowerCase() === task.assignee.toLowerCase();
      if (sameEmpId || sameName) return false;
    }
    if (lockDepartment && rawDept) return matchDept(rawDept, s.department);
    return true;
  });

  const getActiveTaskCount = (staff: StaffAccount) => {
    const empId = staff.employeeId.toLowerCase();
    const empName = staff.name.toLowerCase();
    return tasks.filter((t) => {
      const st = (t.status || '').toLowerCase();
      if (st === 'completed' || st === 'delivered' || st === 'resolved' || st === 'cancelled') return false;
      const aId = (t.assigneeId || '').toLowerCase();
      const aName = (t.assignee || '').toLowerCase();
      return (aId && aId === empId) || (aName && aName === empName);
    }).length;
  };

  const selectedStaff = filteredStaff.find(
    (s) => s.id === selectedStaffId || s.employeeId === selectedStaffId,
  );

  const handleAssign = async () => {
    if (!selectedStaff || assigning) return;
    setAssigning(true);
    setSubmitError('');
    try {
      if (task.reassignRequested && onReassignDbTask) {
        const handled = await onReassignDbTask(
          task.id,
          selectedStaff,
          `Reassigned to ${selectedStaff.name}`,
        );
        if (handled) {
          onAssigned?.(selectedStaff.name);
          onClose();
          return;
        }
      } else if (onAssignDbTask) {
        const handled = await onAssignDbTask(
          task.id,
          selectedStaff,
          `Assigned to ${selectedStaff.name}`,
        );
        if (handled) {
          onAssigned?.(selectedStaff.name);
          onClose();
          return;
        }
      }

      if (
        (task.assigneeId || task.assignee) &&
        task.assigneeId !== selectedStaff.employeeId &&
        task.assignee !== selectedStaff.name
      ) {
        reassignDispatcherTask(task.id, selectedStaff.employeeId, 'Reassigned by Supervisor');
      } else {
        assignDispatcherTask(task.id, selectedStaff.employeeId);
      }

      onAssigned?.(selectedStaff.name);
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to reassign task.');
    } finally {
      setAssigning(false);
    }
  };

  const surface = isLight
    ? 'bg-[#ffffff] text-[#0f172a] border-[#e2e8f0]'
    : 'bg-[#0f172a] text-[#f8fafc] border-white/15';
  const muted = isLight ? 'text-[#64748b]' : 'text-[#94a3b8]';
  const box = isLight
    ? 'bg-[#f8fafc] border-[#e2e8f0]'
    : 'bg-white/[0.04] border-white/10';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 animate-fade-in"
      style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(4px)' }}
      onClick={() => !assigning && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="assign-modal-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'relative w-full max-w-lg rounded-[28px] border shadow-2xl p-5 sm:p-6 space-y-4 max-h-[90vh] flex flex-col',
          surface,
        )}
      >
        {/* Header */}
        <div
          className={cn(
            'flex items-center justify-between gap-3 pb-3 border-b shrink-0',
            isLight ? 'border-[#e2e8f0]' : 'border-white/10',
          )}
        >
          <div className="min-w-0">
            <h2 id="assign-modal-title" className="text-lg font-black tracking-tight">
              {isReassignMode ? 'Reassign Task' : 'Assign Task'}
            </h2>
            {task.room && (
              <p className={cn('text-xs font-semibold mt-0.5', muted)}>Room {task.room}</p>
            )}
          </div>
          <button
            type="button"
            disabled={assigning}
            onClick={onClose}
            className={cn(
              'h-8 w-8 rounded-full border flex items-center justify-center shrink-0 cursor-pointer transition',
              isLight
                ? 'border-[#e2e8f0] text-[#64748b] hover:bg-[#f1f5f9]'
                : 'border-white/10 text-[#94a3b8] hover:bg-white/10',
            )}
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Task Details (+ Assigned To & Reassign Reason when reassign requested) */}
        <div className={cn('rounded-2xl border p-3.5 space-y-2.5 shrink-0 text-xs', box)}>
          <div>
            <span className={cn('text-[10px] font-bold uppercase tracking-wider block', muted)}>
              Task Details
            </span>
            <p className="text-sm font-bold mt-0.5">{task.title}</p>
            {task.description && (
              <p className={cn('text-xs whitespace-pre-wrap break-words leading-relaxed mt-1', muted)}>
                {task.description}
              </p>
            )}
          </div>

          {task.reassignRequested && (
            <>
              <div className={cn('pt-2 border-t flex items-center justify-between gap-2', isLight ? 'border-[#e2e8f0]' : 'border-white/10')}>
                <span className={cn('text-[10px] font-bold uppercase tracking-wider', muted)}>
                  Assigned To
                </span>
                <span className="font-bold text-xs">{task.assignee || 'Assigned Staff'}</span>
              </div>

              <div className={cn('p-2.5 rounded-xl border', isLight ? 'bg-amber-50 border-amber-200 text-amber-950' : 'bg-amber-400/10 border-amber-400/30 text-amber-100')}>
                <span className={cn('text-[10px] font-bold uppercase tracking-wider block', isLight ? 'text-amber-700' : 'text-amber-300')}>
                  Reassign Reason
                </span>
                <p className="text-xs font-medium mt-0.5">
                  {task.reassignReason || 'Reassignment requested by fulfiller.'}
                </p>
              </div>
            </>
          )}
        </div>

        {/* Scrollable Available Task Fulfillers List with 1/5 Capacity */}
        <div className="space-y-2 min-h-0 flex-1 flex flex-col">
          <div className="flex items-center justify-between shrink-0">
            <span className={cn('text-[10px] font-bold uppercase tracking-wider', muted)}>
              Available Task Fulfillers
            </span>
            <span className={cn('text-[10px] font-mono font-semibold', muted)}>
              Capacity
            </span>
          </div>
          <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
            {filteredStaff.length === 0 ? (
              <div className={cn('rounded-2xl border border-dashed p-6 text-center text-xs', box, muted)}>
                No available task fulfillers in this department.
              </div>
            ) : (
              filteredStaff.map((staff) => {
                const isSelected =
                  selectedStaffId === staff.employeeId || selectedStaffId === staff.id;
                const isOffDuty = staff.availability && staff.availability !== 'on_duty';
                const activeCount = getActiveTaskCount(staff);
                const maxWorkload = staff.maxWorkload || 5;

                return (
                  <button
                    key={staff.id}
                    type="button"
                    onClick={() => setSelectedStaffId(staff.employeeId)}
                    className={cn(
                      'w-full flex items-center justify-between gap-3 p-3 rounded-2xl border text-left transition cursor-pointer',
                      isSelected
                        ? isLight
                          ? 'border-amber-500 bg-amber-50 text-[#0f172a] ring-1 ring-amber-400'
                          : 'border-amber-400 bg-amber-400/15 text-[#f8fafc]'
                        : isLight
                          ? 'border-[#e2e8f0] bg-[#ffffff] hover:bg-[#f8fafc] text-[#0f172a]'
                          : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07] text-[#f8fafc]',
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={cn(
                          'h-8 w-8 rounded-xl flex items-center justify-center font-bold text-xs shrink-0',
                          isSelected
                            ? 'bg-amber-400 text-[#0f172a]'
                            : isLight
                              ? 'bg-[#e2e8f0] text-[#334155]'
                              : 'bg-white/10 text-[#cbd5e1]',
                        )}
                      >
                        {staff.name
                          .split(' ')
                          .map((n) => n[0])
                          .join('')
                          .slice(0, 2)
                          .toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <span className="font-semibold text-sm truncate block">{staff.name}</span>
                        <span className={cn('text-[10px] font-semibold uppercase', isOffDuty ? 'text-amber-500' : 'text-emerald-500')}>
                          {staff.availability ? staff.availability.replace('_', ' ') : 'On Duty'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={cn(
                          'text-xs font-mono font-bold px-2 py-0.5 rounded-lg border',
                          activeCount >= maxWorkload
                            ? 'bg-rose-500/15 border-rose-500/30 text-rose-500'
                            : isLight
                              ? 'bg-[#f1f5f9] border-[#e2e8f0] text-[#0f172a]'
                              : 'bg-white/[0.06] border-white/10 text-[#f8fafc]',
                        )}
                      >
                        {activeCount}/{maxWorkload}
                      </span>
                      {isSelected && <Check className="h-4 w-4 text-amber-500 shrink-0" />}
                    </div>
                  </button>
                );
              })
            )}
          </div>
          {submitError && (
            <p role="alert" className="text-xs font-semibold text-rose-500 shrink-0">
              {submitError}
            </p>
          )}
        </div>

        {/* Footer */}
        <div
          className={cn(
            'flex items-center justify-end gap-2 pt-3 border-t shrink-0',
            isLight ? 'border-[#e2e8f0]' : 'border-white/10',
          )}
        >
          <button
            type="button"
            disabled={assigning}
            onClick={onClose}
            className={cn(
              'px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition',
              isLight
                ? 'border-[#e2e8f0] text-[#475569] hover:bg-[#f1f5f9]'
                : 'border-white/10 text-[#cbd5e1] hover:bg-white/10',
            )}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!selectedStaff || assigning}
            onClick={() => void handleAssign()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0f172a] text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
          >
            <UserCheck className="h-4 w-4" />
            <span>{isReassignMode ? 'Reassign' : 'Assign'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
