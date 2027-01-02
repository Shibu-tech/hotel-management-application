'use client';

import { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  MapPin,
  SlidersHorizontal,
  X,
  Briefcase,
  UserCheck,
} from 'lucide-react';
import { useDemo } from '@/lib/store';
import { seedItems } from '@/lib/mockData';
import { AssignTaskModal } from '@/components/dispatcher/AssignTaskModal';
import type {
  StaffAccount,
  WorkItem,
  DispatcherDepartment,
} from '@/types/demo';

interface DispatcherWorkloadTabProps {
  staffList?: StaffAccount[];
  department?: DispatcherDepartment;
  tasks?: WorkItem[];
}

export function DispatcherWorkloadTab({ staffList, department, tasks }: DispatcherWorkloadTabProps = {}) {
  const {
    state,
    updateStaffCapacity,
  } = useDemo();
  const isLight = state.theme === 'light';

  const isRegisteredOnlyDept =
    department === 'Food & Beverages' ||
    department === 'Maintenance & Engineering' ||
    department === 'Housekeeping';

  const [reassignModalTask, setReassignModalTask] = useState<WorkItem | null>(null);
  const [editingCapacityStaff, setEditingCapacityStaff] = useState<StaffAccount | null>(null);
  const [capacityInput, setCapacityInput] = useState<number>(5);
  const [selectedStaffModal, setSelectedStaffModal] = useState<StaffAccount | null>(null);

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

  const seedItemIds = useMemo(
    () =>
      new Set([
        ...(seedItems.task_fulfiller ?? []).map((t) => t.id),
        ...(seedItems.department_dispatcher ?? []).map((t) => t.id),
        ...(seedItems.department_dispatcher_supervisor ?? []).map((t) => t.id),
      ]),
    [],
  );

  const getFulfillerTasks = (employeeId: string, staffName?: string) => {
    const allItems = [
      ...(tasks ?? []),
      ...(state.items.task_fulfiller ?? []),
      ...(state.items.department_dispatcher_supervisor ?? []),
      ...(state.items.department_dispatcher ?? []),
    ];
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

  const handleSaveCapacity = () => {
    if (!editingCapacityStaff) return;
    const validated = Math.max(1, Math.min(20, Math.round(capacityInput)));
    updateStaffCapacity(editingCapacityStaff.id, validated);
    setEditingCapacityStaff(null);
  };

  return (
    <div className="space-y-4">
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
        {fulfillers.map((staff) => {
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

      {/* Edit Individual Capacity Modal */}
      {editingCapacityStaff && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[1200] flex items-center justify-center p-4 animate-fade-in"
          style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(6px)' }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="capacity-modal-title"
          onClick={() => setEditingCapacityStaff(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`relative w-full max-w-md rounded-3xl border p-6 shadow-2xl space-y-5 ${
              isLight
                ? 'border-slate-200 bg-[#ffffff] text-[#0f172a]'
                : 'border-white/15 bg-[#0f172a] text-[#f8fafc]'
            }`}
          >
            <div className={`flex items-start justify-between border-b pb-3 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
              <div className="flex items-center gap-2.5">
                <span className={`grid h-8 w-8 place-items-center rounded-xl ${isLight ? 'bg-amber-100 text-amber-700' : 'bg-amber-400/15 text-amber-300'}`}>
                  <SlidersHorizontal className="h-4 w-4" />
                </span>
                <div>
                  <h2 id="capacity-modal-title" className={`text-base font-bold font-display ${isLight ? 'text-[#0f172a]' : 'text-[#f8fafc]'}`}>
                    Set Max Task Capacity
                  </h2>
                  <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    {editingCapacityStaff.name} ({editingCapacityStaff.employeeId})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingCapacityStaff(null)}
                className={`rounded-xl border p-1.5 transition cursor-pointer ${
                  isLight
                    ? 'border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                    : 'border-white/10 text-slate-400 hover:text-white hover:bg-white/10'
                }`}
                aria-label="Close dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                Configure the maximum concurrent tasks this employee can hold before being marked as overloaded.
              </p>

              <div>
                <label className={`block text-xs font-semibold mb-2 ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                  Concurrent Active Task Limit (1 – 20 tasks):
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setCapacityInput((prev) => Math.max(1, prev - 1))}
                    className={`h-10 w-10 rounded-xl border text-lg font-bold transition flex items-center justify-center cursor-pointer ${
                      isLight
                        ? 'border-slate-300 bg-slate-100 text-[#0f172a] hover:bg-slate-200'
                        : 'border-white/15 bg-white/[0.06] text-[#f8fafc] hover:bg-white/15'
                    }`}
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={capacityInput}
                    onChange={(e) => setCapacityInput(Math.max(1, Math.min(20, parseInt(e.target.value, 10) || 1)))}
                    className={`flex-1 h-10 rounded-xl border text-center font-mono text-lg font-bold focus:border-amber-400 focus:outline-none ${
                      isLight
                        ? 'border-slate-300 bg-[#f8fafc] text-[#0f172a]'
                        : 'border-white/15 bg-white/[0.06] text-amber-300'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setCapacityInput((prev) => Math.min(20, prev + 1))}
                    className={`h-10 w-10 rounded-xl border text-lg font-bold transition flex items-center justify-center cursor-pointer ${
                      isLight
                        ? 'border-slate-300 bg-slate-100 text-[#0f172a] hover:bg-slate-200'
                        : 'border-white/15 bg-white/[0.06] text-[#f8fafc] hover:bg-white/15'
                    }`}
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className={`text-[10px] uppercase font-bold tracking-wider ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Quick Presets:</span>
                <div className="flex gap-2">
                  {[3, 5, 8, 10, 15].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCapacityInput(preset)}
                      className={`flex-1 py-1.5 rounded-lg border text-xs font-mono font-bold transition cursor-pointer ${
                        capacityInput === preset
                          ? isLight
                            ? 'border-amber-500 bg-amber-100 text-amber-900'
                            : 'border-amber-400 bg-amber-400/20 text-amber-200'
                          : isLight
                            ? 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                            : 'border-white/10 bg-white/[0.04] text-slate-300 hover:text-white'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className={`flex justify-end gap-3 pt-3 border-t ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
              <button
                type="button"
                onClick={() => setEditingCapacityStaff(null)}
                className={`px-4 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                  isLight
                    ? 'border-slate-200 text-slate-600 hover:bg-slate-100'
                    : 'border-white/10 text-slate-300 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveCapacity}
                className="px-5 py-2 rounded-xl bg-amber-400 text-[#0f172a] text-xs font-bold hover:bg-amber-300 transition shadow-lg shadow-amber-500/20 cursor-pointer"
              >
                Save Capacity Limit
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Employee Details & Assigned Tasks Modal */}
      {selectedStaffModal && (() => {
        const staff = fulfillers.find((s) => s.id === selectedStaffModal.id) ?? selectedStaffModal;
        const staffTasks = getFulfillerTasks(staff.employeeId, staff.name);
        const maxLoad = staff.maxWorkload || 5;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in"
            style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(4px)' }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="employee-modal-title"
            onClick={() => setSelectedStaffModal(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-xl max-h-[85vh] flex flex-col rounded-3xl border border-white/10 bg-ink-900 shadow-2xl text-white overflow-hidden"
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
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-mist-300 flex items-center gap-2">
                    <Briefcase className="h-3.5 w-3.5 text-amber-300" />
                    <span>Assigned Tasks ({staffTasks.length})</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setCapacityInput(maxLoad);
                      setEditingCapacityStaff(staff);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-amber-400/40 bg-amber-400/10 hover:bg-amber-400/20 text-xs font-bold text-amber-400 transition cursor-pointer"
                    title="Edit maximum task workload limit"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>Edit Workload ({staffTasks.length}/{maxLoad})</span>
                  </button>
                </div>

                {staffTasks.length === 0 ? (
                  <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-6 text-center text-mist-400 text-xs">
                    No active tasks assigned.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {staffTasks.map((t) => (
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
          tasks={tasks}
          lockDepartment={true}
          onClose={() => setReassignModalTask(null)}
        />
      )}
    </div>
  );
}
