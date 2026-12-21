'use client';

import { useState, useEffect, useMemo } from 'react';
import { X, Sparkles, Plus, Clock, UserCheck, AlertTriangle, Layers, MapPin, CheckCircle2, Trash2, Lock } from 'lucide-react';
import { useDemo } from '@/lib/store';
import { useAuth } from '@/lib/authContext';
import {
  createHotelMaintenanceIssue,
  assignHotelMaintenanceIssue,
} from '@/lib/maintenanceIssuesApi';
import type { StaffAccount } from '@/types/demo';

interface CreateTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  lockedDepartment?: string;
  staffList?: StaffAccount[];
  onTaskCreated?: () => void;
}

const DEPARTMENTS = [
  { id: 'Housekeeping', name: 'Housekeeping', categories: ['Room Cleaning', 'Linen & Towels', 'Toiletries & Amenities', 'Deep Clean / Turnover', 'Turndown Service'] },
  { id: 'Maintenance & Engineering', name: 'Maintenance & Engineering', categories: ['HVAC / Air Conditioning', 'Plumbing & Drainage', 'Electrical & Lighting', 'Carpentry & Furniture', 'TV & Keycard Lock'] },
  { id: 'Food & Beverages', name: 'Food & Beverages / Room Service', categories: ['In-Room Dining Delivery', 'Tray Clearance', 'Minibar Replenishment', 'Special Welcome Amenities'] },
  { id: 'Wellness', name: 'Spa & Wellness', categories: ['Spa Suite Preparation', 'Aromatherapy Setup', 'Hydrotherapy Maintenance', 'Wellness Consultation'] },
  { id: 'Front Desk Concierge', name: 'Front Desk Concierge', categories: ['Luggage Assistance', 'Valet & Courier', 'Guest Escort', 'Lost & Found Handling'] },
];

const CATEGORY_STORAGE_KEY = 'grand-azure-task-categories-v1';

function normalizeDepartmentId(raw?: string | null): string {
  const s = (raw || '').toLowerCase();
  if (s.includes('maint') || s.includes('eng')) return 'Maintenance & Engineering';
  if (s.includes('food') || s.includes('bev') || s.includes('dining') || s.includes('f&b')) return 'Food & Beverages';
  if (s.includes('well') || s.includes('spa')) return 'Wellness';
  if (s.includes('front') || s.includes('concierge')) return 'Front Desk Concierge';
  return 'Housekeeping';
}

function departmentMatches(deptA: string, deptB: string): boolean {
  return normalizeDepartmentId(deptA) === normalizeDepartmentId(deptB);
}

export function CreateTaskModal({ isOpen, onClose, lockedDepartment, staffList, onTaskCreated }: CreateTaskModalProps) {
  const { state, currentHotelSlug, createDispatcherTask } = useDemo();
  const { user } = useAuth();

  const resolvedDeptId = normalizeDepartmentId(
    lockedDepartment || user?.departmentName || state.activeDispatcherDept || 'Housekeeping',
  );
  const isDeptLocked = Boolean(lockedDepartment || user?.departmentName || state.activeDispatcherDept);

  const [department, setDepartment] = useState(resolvedDeptId);
  const [customCategoriesByDept, setCustomCategoriesByDept] = useState<Record<string, string[]>>(() => {
    const defaults: Record<string, string[]> = {};
    for (const d of DEPARTMENTS) {
      defaults[d.id] = [...d.categories];
    }
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(`${CATEGORY_STORAGE_KEY}:${currentHotelSlug || 'default'}`);
        if (raw) {
          const parsed = JSON.parse(raw) as Record<string, string[]>;
          return { ...defaults, ...parsed };
        }
      } catch {
        // Use defaults if localStorage is unavailable or corrupted
      }
    }
    return defaults;
  });

  const currentDept = DEPARTMENTS.find((d) => d.id === department) || DEPARTMENTS[0];
  const activeCategories = useMemo(
    () => customCategoriesByDept[currentDept.id] ?? currentDept.categories,
    [customCategoriesByDept, currentDept],
  );

  const [category, setCategory] = useState(activeCategories[0] || '');
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [room, setRoom] = useState('');
  const [floor, setFloor] = useState<number>(4);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<'low' | 'standard' | 'urgent' | 'vip'>('standard');
  const [slaDue, setSlaDue] = useState('30 mins');
  const [assignmentMode, setAssignmentMode] = useState<'unassigned' | 'assigned'>('unassigned');
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDepartment(resolvedDeptId);
  }, [resolvedDeptId]);

  useEffect(() => {
    if (activeCategories.length > 0 && !activeCategories.includes(category)) {
      setCategory(activeCategories[0]);
    } else if (activeCategories.length === 0) {
      setCategory('');
    }
  }, [activeCategories, category]);

  if (!isOpen) return null;

  const persistCategories = (next: Record<string, string[]>) => {
    setCustomCategoriesByDept(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(
          `${CATEGORY_STORAGE_KEY}:${currentHotelSlug || 'default'}`,
          JSON.stringify(next),
        );
      } catch {
        // Ignore storage quota errors
      }
    }
  };

  const handleAddCategory = () => {
    const trimmed = newCategoryInput.trim();
    if (!trimmed) return;
    if (activeCategories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      setError(`Category "${trimmed}" already exists.`);
      return;
    }
    const nextList = [...activeCategories, trimmed];
    persistCategories({ ...customCategoriesByDept, [currentDept.id]: nextList });
    setCategory(trimmed);
    setNewCategoryInput('');
    setShowAddCategory(false);
    setError(null);
  };

  const handleDeleteCategory = (catToRemove: string) => {
    const nextList = activeCategories.filter((c) => c !== catToRemove);
    persistCategories({ ...customCategoriesByDept, [currentDept.id]: nextList });
    if (category === catToRemove) {
      setCategory(nextList[0] || '');
    }
  };

  const staffSource = staffList ?? state.staffAccounts ?? [];
  const staffAccounts = staffSource.filter(
    (s) => s.roleId === 'task_fulfiller' && departmentMatches(s.department, department),
  );

  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    if (!title.trim()) {
      setError('Task title is required.');
      return;
    }

    let assigneeName: string | undefined = undefined;
    let assigneeId: string | undefined = undefined;
    let matchedStaff: StaffAccount | undefined = undefined;

    if (assignmentMode === 'assigned') {
      if (!selectedStaffId) {
        setError('Please select an employee to assign this task to, or choose "Leave Unassigned".');
        return;
      }
      matchedStaff = staffAccounts.find((s) => s.id === selectedStaffId || s.employeeId === selectedStaffId);
      if (matchedStaff) {
        assigneeName = matchedStaff.name;
        assigneeId = matchedStaff.employeeId || matchedStaff.id;
      }
    }

    if (department === 'Maintenance & Engineering' && currentHotelSlug) {
      const cleanRoom = room.trim();
      if (!cleanRoom) {
        setError('Room number is required for Maintenance & Engineering tasks.');
        return;
      }
      setIsSubmitting(true);
      setError(null);
      try {
        const mappedPriority =
          priority === 'urgent' || priority === 'vip' ? 'urgent' : 'normal';
        const created = await createHotelMaintenanceIssue(currentHotelSlug, {
          roomNumber: cleanRoom,
          category,
          title: title.trim(),
          description: description.trim() || `Manual dispatch: ${title.trim()}`,
          priority: mappedPriority,
        });
        if (!created.issue) {
          setError(created.error || 'Failed to save maintenance task to the database.');
          setIsSubmitting(false);
          return;
        }
        if (assignmentMode === 'assigned' && matchedStaff) {
          const numericUserId = Number(String(matchedStaff.id).replace(/^emp-/, ''));
          if (Number.isFinite(numericUserId)) {
            await assignHotelMaintenanceIssue(
              currentHotelSlug,
              created.issue.id,
              numericUserId,
              `Assigned to ${matchedStaff.name} on task creation`,
            );
          }
        }
        onTaskCreated?.();
        setIsSubmitting(false);
        onClose();
        return;
      } catch {
        setError('Unable to reach server to create maintenance task.');
        setIsSubmitting(false);
        return;
      }
    }

    createDispatcherTask({
      title: title.trim(),
      department,
      category,
      room: room.trim() || undefined,
      floor: room ? parseInt(room[0], 10) || floor : floor,
      priority,
      slaDue,
      description: description.trim() || `Manual dispatch for ${department}`,
      assigneeId,
      assigneeName,
    });

    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
      <div className="w-full max-w-xl rounded-3xl border border-white/15 bg-ink-900 p-6 text-white shadow-2xl max-h-[90vh] overflow-y-auto no-scrollbar">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-2xl bg-amber-400/20 text-amber-300 border border-amber-400/30">
              <Plus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white font-display">Create Department Task</h2>
              <p className="text-xs text-mist-400">Dispatch new manual task to field fulfillers or leave in open pool</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-full bg-white/10 text-mist-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-300 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4 text-xs">
          {/* Department & Category */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="font-semibold text-mist-300 flex items-center gap-1.5">
                <span>Department / Service Area</span>
                {isDeptLocked && <Lock className="h-3 w-3 text-amber-400" />}
              </label>
              {isDeptLocked ? (
                <div className="w-full rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-amber-200 font-semibold flex items-center justify-between">
                  <span>{currentDept.name}</span>
                  <span className="text-[10px] uppercase tracking-wider text-amber-300">Locked</span>
                </div>
              ) : (
                <select
                  value={department}
                  onChange={(e) => {
                    setDepartment(e.target.value);
                  }}
                  className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-white focus:outline-none focus:border-amber-400"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="font-semibold text-mist-300">Task Category</label>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddCategory((v) => !v);
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 hover:text-amber-200 cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  <span>Add Category</span>
                </button>
              </div>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-white focus:outline-none focus:border-amber-400"
              >
                {activeCategories.length === 0 ? (
                  <option value="">No categories — add one below</option>
                ) : (
                  activeCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {/* Inline Add / Delete Category Manager (shown only when Add Category is clicked) */}
          {showAddCategory && (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3 space-y-2.5">
              <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newCategoryInput}
                    onChange={(e) => setNewCategoryInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCategory();
                      }
                    }}
                    placeholder={`New ${currentDept.name} category...`}
                    className="flex-1 rounded-xl border border-white/10 bg-ink-950 px-3 py-1.5 text-xs text-white placeholder-mist-500 focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    onClick={handleAddCategory}
                    className="px-3 py-1.5 rounded-xl bg-amber-400 text-ink-950 font-bold text-xs hover:bg-amber-300 transition cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddCategory(false);
                      setNewCategoryInput('');
                    }}
                    className="px-2.5 py-1.5 rounded-xl border border-white/10 text-mist-400 hover:text-white text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {activeCategories.map((c) => (
                  <span
                    key={c}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] border ${
                      category === c
                        ? 'border-amber-400/50 bg-amber-400/15 text-amber-200 font-semibold'
                        : 'border-white/10 bg-white/[0.03] text-mist-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setCategory(c)}
                      className="cursor-pointer hover:text-white"
                    >
                      {c}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCategory(c)}
                      title={`Delete ${c}`}
                      className="text-mist-400 hover:text-rose-400 transition cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Location: Room Number & Floor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="font-semibold text-mist-300">Room Number (Optional if General Area)</label>
              <input
                type="text"
                placeholder="e.g. 402, 305, 501"
                value={room}
                onChange={(e) => {
                  setRoom(e.target.value);
                  if (e.target.value && !isNaN(parseInt(e.target.value[0], 10))) {
                    setFloor(parseInt(e.target.value[0], 10));
                  }
                }}
                className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-white placeholder-mist-600 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-mist-300">Floor Level</label>
              <select
                value={floor}
                onChange={(e) => setFloor(parseInt(e.target.value, 10))}
                className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-white focus:outline-none focus:border-amber-400"
              >
                {[1, 2, 3, 4, 5, 6, 7].map((fl) => (
                  <option key={fl} value={fl}>
                    Floor {fl} {fl <= 5 ? '(Fulfiller Eligible Zone)' : '(Executive / Penthouse)'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Task Title */}
          <div className="space-y-1.5">
            <label className="font-semibold text-mist-300">Task Title *</label>
            <input
              type="text"
              placeholder="e.g. Extra Towels & Bathrobe, AC Thermostat Inspection, Room Refresh"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setError(null);
              }}
              className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-white placeholder-mist-600 focus:outline-none focus:border-amber-400"
              required
            />
          </div>

          {/* Task Description */}
          <div className="space-y-1.5">
            <label className="font-semibold text-mist-300">Instructions & Specific Notes</label>
            <textarea
              rows={3}
              placeholder="Provide exact instructions, guest request details, or defect notes..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-white placeholder-mist-600 focus:outline-none focus:border-amber-400"
            />
          </div>

          {/* Priority & SLA Due */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="font-semibold text-mist-300">Priority Tier</label>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { id: 'low', label: 'Low', color: 'bg-white/10 text-mist-300' },
                  { id: 'standard', label: 'Standard', color: 'bg-sky-500/20 text-sky-300' },
                  { id: 'urgent', label: 'Urgent', color: 'bg-orange-500/20 text-orange-300' },
                  { id: 'vip', label: 'VIP', color: 'bg-amber-400/20 text-amber-300' },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPriority(p.id as any)}
                    className={`py-1.5 rounded-xl text-[11px] font-semibold border transition ${
                      priority === p.id
                        ? 'border-amber-400 bg-amber-400/20 text-white font-bold'
                        : 'border-white/5 bg-white/[0.02] text-mist-400 hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-mist-300">Target SLA Turnaround</label>
              <select
                value={slaDue}
                onChange={(e) => setSlaDue(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-white focus:outline-none focus:border-amber-400"
              >
                <option value="15 mins">15 mins (Express / Urgent)</option>
                <option value="25 mins">25 mins (Standard Housekeeping)</option>
                <option value="30 mins">30 mins (Standard Engineering)</option>
                <option value="45 mins">45 mins (Deep Clean / Non-urgent)</option>
                <option value="60 mins">60 mins (Scheduled Turnover)</option>
              </select>
            </div>
          </div>

          {/* Assignment Option */}
          <div className="space-y-2 pt-2 border-t border-white/10">
            <label className="font-semibold text-mist-300 block">Initial Assignment Choice</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label
                className={`p-3 rounded-2xl border cursor-pointer transition flex items-start gap-2.5 ${
                  assignmentMode === 'unassigned'
                    ? 'border-amber-400 bg-amber-400/10 text-white'
                    : 'border-white/10 bg-white/[0.02] text-mist-400 hover:border-white/20'
                }`}
              >
                <input
                  type="radio"
                  name="assignMode"
                  checked={assignmentMode === 'unassigned'}
                  onChange={() => setAssignmentMode('unassigned')}
                  className="mt-0.5 accent-amber-400"
                />
                <div>
                  <span className="font-bold text-white block">Leave Unassigned</span>
                  <span className="text-[11px] text-mist-300">
                    Appears in open pool for eligible fulfillers (Floors 1–5) to claim immediately.
                  </span>
                </div>
              </label>

              <label
                className={`p-3 rounded-2xl border cursor-pointer transition flex items-start gap-2.5 ${
                  assignmentMode === 'assigned'
                    ? 'border-emerald-400 bg-emerald-500/10 text-white'
                    : 'border-white/10 bg-white/[0.02] text-mist-400 hover:border-white/20'
                }`}
              >
                <input
                  type="radio"
                  name="assignMode"
                  checked={assignmentMode === 'assigned'}
                  onChange={() => setAssignmentMode('assigned')}
                  className="mt-0.5 accent-emerald-400"
                />
                <div>
                  <span className="font-bold text-white block">Assign Immediately</span>
                  <span className="text-[11px] text-mist-300">
                    Directly dispatch to selected employee roster member.
                  </span>
                </div>
              </label>
            </div>

            {assignmentMode === 'assigned' && (
              <div className="mt-3 space-y-1.5 p-3 rounded-2xl border border-white/10 bg-white/[0.02]">
                <label className="font-semibold text-mist-300">Select Staff Assignee</label>
                <select
                  value={selectedStaffId}
                  onChange={(e) => {
                    setSelectedStaffId(e.target.value);
                    setError(null);
                  }}
                  className="w-full rounded-xl border border-white/10 bg-ink-950 px-3 py-2 text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="">-- Choose employee from roster --</option>
                  {staffAccounts.map((staff) => (
                    <option key={staff.id} value={staff.employeeId || staff.id}>
                      {staff.name} ({staff.employeeId}) · {staff.department} · {staff.floorZone || 'All Floors'}
                    </option>
                  ))}
                  <option value="EMP-0103">Vikram Singh (EMP-0103) · Housekeeping · Floors 1–5</option>
                  <option value="EMP-0104">Priya Sharma (EMP-0104) · Housekeeping · Floors 1–3</option>
                  <option value="EMP-0105">Arjun Nair (EMP-0105) · Maintenance · All Floors</option>
                </select>
              </div>
            )}
          </div>

          {/* Modal Actions */}
          <div className="mt-6 flex items-center justify-end gap-3 pt-4 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-white/10 bg-white/[0.04] text-xs font-semibold text-mist-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-amber-400 text-ink-950 text-xs font-bold hover:bg-amber-300 transition shadow-lg shadow-amber-400/20 active:scale-95 flex items-center gap-1.5"
            >
              <Plus className="h-4 w-4" />
              <span>Create & Dispatch Task</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
