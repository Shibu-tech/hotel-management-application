'use client';

import { useState, useEffect, useMemo } from 'react';
import { X, Plus, UserCheck, AlertTriangle, Check } from 'lucide-react';
import { useDemo } from '@/lib/store';
import { useAuth } from '@/lib/authContext';
import { fetchHotelInventory } from '@/lib/hotelRoomsApi';
import {
  createHotelMaintenanceIssue,
  assignHotelMaintenanceIssue,
} from '@/lib/maintenanceIssuesApi';
import type { StaffAccount } from '@/types/demo';
import { cn } from '@/lib/utils';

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
  const { state, currentHotelSlug: storeHotelSlug, createDispatcherTask } = useDemo();
  const { user } = useAuth();
  const isLight = state.theme === 'light';
  const hotelSlug = user?.hotelSlug || storeHotelSlug;

  const resolvedDeptId = normalizeDepartmentId(
    lockedDepartment || user?.departmentName || state.activeDispatcherDept || 'Housekeeping',
  );

  const [customCategoriesByDept, setCustomCategoriesByDept] = useState<Record<string, string[]>>(() => {
    const defaults: Record<string, string[]> = {};
    for (const d of DEPARTMENTS) {
      defaults[d.id] = [...d.categories];
    }
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(`${CATEGORY_STORAGE_KEY}:${hotelSlug || 'default'}`);
        if (raw) {
          const parsed = JSON.parse(raw) as Record<string, string[]>;
          return { ...defaults, ...parsed };
        }
      } catch {
        // Ignore corrupt localStorage
      }
    }
    return defaults;
  });

  const currentDept = DEPARTMENTS.find((d) => d.id === resolvedDeptId) || DEPARTMENTS[0];
  const activeCategories = useMemo(
    () => customCategoriesByDept[currentDept.id] ?? currentDept.categories,
    [customCategoriesByDept, currentDept],
  );

  const [category, setCategory] = useState(activeCategories[0] || '');
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [hotelRoomNumbers, setHotelRoomNumbers] = useState<string[]>([]);
  const [room, setRoom] = useState('');
  const [issue, setIssue] = useState('');
  const [priority, setPriority] = useState<'normal' | 'urgent'>('normal');
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Load actual rooms belonging to this hotel
  useEffect(() => {
    if (!isOpen) return;
    if (hotelSlug) {
      let active = true;
      fetchHotelInventory(hotelSlug)
        .then((inv) => {
          if (!active) return;
          const nums = (inv?.allRooms ?? [])
            .map((r) => String(r.no || '').trim())
            .filter(Boolean)
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
          if (nums.length > 0) {
            setHotelRoomNumbers(Array.from(new Set(nums)));
          }
        })
        .catch(() => {
          // Fallback to store rooms below
        });
      return () => {
        active = false;
      };
    }
  }, [isOpen, hotelSlug]);

  const roomOptions = useMemo(() => {
    if (hotelRoomNumbers.length > 0) return hotelRoomNumbers;
    const fallback = (state.customRooms?.length ? state.customRooms : state.frontDesk?.rooms ?? [])
      .map((r) => String(r.no || '').trim())
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return Array.from(new Set(fallback));
  }, [hotelRoomNumbers, state.customRooms, state.frontDesk?.rooms]);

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
          `${CATEGORY_STORAGE_KEY}:${hotelSlug || 'default'}`,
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

  // Strictly show only ON DUTY task fulfillers for this department
  const staffSource = staffList ?? state.staffAccounts ?? [];
  const onDutyFulfillers = staffSource.filter(
    (s) =>
      s.roleId === 'task_fulfiller' &&
      departmentMatches(s.department, resolvedDeptId) &&
      (s.availability || 'on_duty').toLowerCase() === 'on_duty',
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanRoom = room.trim();
    const cleanIssue = issue.trim();
    if (!cleanRoom) {
      setError('Please select a room number.');
      return;
    }
    if (!cleanIssue) {
      setError('Please enter the issue reported by the guest.');
      return;
    }
    if (!selectedStaffId) {
      setError('Please select an on-duty task fulfiller to assign this task.');
      return;
    }

    const matchedStaff = onDutyFulfillers.find(
      (s) => s.id === selectedStaffId || s.employeeId === selectedStaffId,
    );
    if (!matchedStaff) {
      setError('Selected task fulfiller is no longer available.');
      return;
    }

    if (resolvedDeptId === 'Maintenance & Engineering' && hotelSlug) {
      setIsSubmitting(true);
      setError(null);
      try {
        const created = await createHotelMaintenanceIssue(hotelSlug, {
          roomNumber: cleanRoom,
          category: category || 'General',
          title: cleanIssue,
          description: cleanIssue,
          priority,
        });
        if (!created.issue) {
          setError(created.error || 'Failed to create maintenance task.');
          setIsSubmitting(false);
          return;
        }
        const numericUserId = Number(String(matchedStaff.id).replace(/^emp-/, ''));
        if (Number.isFinite(numericUserId)) {
          await assignHotelMaintenanceIssue(
            hotelSlug,
            created.issue.id,
            numericUserId,
            `Assigned to ${matchedStaff.name} on task creation`,
          );
        }
        setRoom('');
        setIssue('');
        setPriority('normal');
        setSelectedStaffId('');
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
      title: cleanIssue,
      department: resolvedDeptId,
      category: category || 'General',
      room: cleanRoom,
      floor: parseInt(cleanRoom[0], 10) || 1,
      priority: priority === 'urgent' ? 'urgent' : 'standard',
      slaDue: priority === 'urgent' ? '15 mins' : '30 mins',
      description: cleanIssue,
      assigneeId: matchedStaff.employeeId || matchedStaff.id,
      assigneeName: matchedStaff.name,
    });

    setRoom('');
    setIssue('');
    setPriority('normal');
    setSelectedStaffId('');
    onTaskCreated?.();
    onClose();
  }

  const surface = isLight
    ? 'bg-[#ffffff] text-[#0f172a] border-[#e2e8f0]'
    : 'bg-[#0f172a] text-[#f8fafc] border-white/15';
  const muted = isLight ? 'text-[#64748b]' : 'text-[#94a3b8]';
  const inputCls = isLight
    ? 'bg-[#f8fafc] border-[#cbd5e1] text-[#0f172a] placeholder-[#94a3b8]'
    : 'bg-white/[0.04] border-white/15 text-[#f8fafc] placeholder-[#64748b]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
      style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(4px)' }}
      onClick={() => !isSubmitting && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label="Create task"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'w-full max-w-lg rounded-3xl border p-5 sm:p-6 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden',
          surface,
        )}
      >
        {/* Header */}
        <div
          className={cn(
            'flex items-center justify-between gap-3 pb-3.5 border-b shrink-0',
            isLight ? 'border-[#e2e8f0]' : 'border-white/10',
          )}
        >
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-amber-400/20 text-amber-500 border border-amber-400/30">
              <Plus className="h-4 w-4" />
            </div>
            <h2 className="text-base font-bold">Create Task</h2>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className={cn(
              'grid h-8 w-8 place-items-center rounded-full border transition cursor-pointer',
              isLight
                ? 'border-[#e2e8f0] text-[#64748b] hover:bg-[#f1f5f9]'
                : 'border-white/10 text-[#94a3b8] hover:bg-white/10',
            )}
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mt-3 p-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-500 flex items-center gap-2 shrink-0">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-3 flex flex-col flex-1 min-h-0 overflow-hidden text-xs">
          {/* Sticky Top Form Fields */}
          <div className="shrink-0 space-y-3">
          {/* Task Category + Minimal Add Category */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label className={cn('font-semibold', muted)}>Task Category</label>
              <button
                type="button"
                onClick={() => {
                  setShowAddCategory((v) => !v);
                  setError(null);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-500 hover:text-amber-400 cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                <span>Add Category</span>
              </button>
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className={cn('w-full rounded-xl border px-3 py-1.5 focus:outline-none focus:border-amber-400', inputCls)}
            >
              {activeCategories.map((c) => (
                <option key={c} value={c} style={{ backgroundColor: isLight ? '#ffffff' : '#0f172a', color: isLight ? '#0f172a' : '#f8fafc' }}>
                  {c}
                </option>
              ))}
            </select>

            {showAddCategory && (
              <div className="flex items-center gap-1.5 pt-1">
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
                  placeholder="New category..."
                  className={cn('flex-1 rounded-xl border px-3 py-1.5 text-xs focus:outline-none focus:border-amber-400', inputCls)}
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleAddCategory}
                  className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0f172a] font-bold text-xs cursor-pointer"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddCategory(false);
                    setNewCategoryInput('');
                  }}
                  className={cn('px-2.5 py-1.5 rounded-xl border text-xs cursor-pointer', isLight ? 'border-[#e2e8f0] text-[#64748b]' : 'border-white/10 text-[#94a3b8]')}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          {/* Room Number (Vertical Dropdown from Hotel Rooms) */}
          <div className="space-y-1">
            <label className={cn('font-semibold block', muted)}>Room Number</label>
            <select
              value={room}
              onChange={(e) => {
                setRoom(e.target.value);
                setError(null);
              }}
              className={cn('w-full rounded-xl border px-3 py-1.5 focus:outline-none focus:border-amber-400', inputCls)}
              required
            >
              <option value="" style={{ backgroundColor: isLight ? '#ffffff' : '#0f172a', color: isLight ? '#0f172a' : '#f8fafc' }}>
                Select room
              </option>
              {roomOptions.map((no) => (
                <option key={no} value={no} style={{ backgroundColor: isLight ? '#ffffff' : '#0f172a', color: isLight ? '#0f172a' : '#f8fafc' }}>
                  Room {no}
                </option>
              ))}
            </select>
          </div>

          {/* Single Issue Field */}
          <div className="space-y-1">
            <label className={cn('font-semibold block', muted)}>Issue</label>
            <textarea
              rows={2}
              value={issue}
              onChange={(e) => {
                setIssue(e.target.value);
                setError(null);
              }}
              placeholder="Describe the issue reported by the guest..."
              className={cn('w-full rounded-xl border px-3 py-1.5 focus:outline-none focus:border-amber-400 resize-none', inputCls)}
              required
            />
          </div>

          {/* Priority: Only Normal & Urgent */}
          <div className="space-y-1">
            <label className={cn('font-semibold block', muted)}>Priority</label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'normal', label: 'Normal' },
                  { id: 'urgent', label: 'Urgent' },
                ] as const
              ).map((p) => {
                const active = priority === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPriority(p.id)}
                    className={cn(
                      'py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer',
                      active
                        ? p.id === 'urgent'
                          ? 'border-amber-500 bg-amber-400/20 text-amber-500'
                          : isLight
                            ? 'border-[#0f172a] bg-[#0f172a] text-[#ffffff]'
                            : 'border-amber-400 bg-amber-400/20 text-[#f8fafc]'
                        : isLight
                          ? 'border-[#e2e8f0] bg-[#f8fafc] text-[#475569] hover:border-[#cbd5e1]'
                          : 'border-white/10 bg-white/[0.03] text-[#94a3b8] hover:text-white',
                    )}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>
          </div>

          {/* Assign Header (Sticky) + Scrollable On-Duty Task Fulfillers List */}
          <div className="mt-3 pt-2.5 border-t flex flex-col flex-1 min-h-0" style={{ borderColor: isLight ? '#e2e8f0' : 'rgba(255,255,255,0.1)' }}>
            <div className="flex items-center justify-between shrink-0 mb-2">
              <label className={cn('font-semibold flex items-center gap-1.5', muted)}>
                <UserCheck className="h-3.5 w-3.5 text-amber-500" />
                <span>Assign (On-Duty Staff)</span>
              </label>
              <span className={cn('text-[10px] font-semibold', muted)}>
                {onDutyFulfillers.length} on duty
              </span>
            </div>

            {onDutyFulfillers.length === 0 ? (
              <div className={cn('rounded-xl border border-dashed p-4 text-center text-xs shrink-0', isLight ? 'border-[#cbd5e1] text-[#64748b]' : 'border-white/15 text-[#94a3b8]')}>
                No on-duty task fulfillers available right now.
              </div>
            ) : (
              <div className="flex-1 min-h-[110px] overflow-y-auto space-y-1.5 pr-1">
                {onDutyFulfillers.map((staff) => {
                  const value = staff.employeeId || staff.id;
                  const isSelected = selectedStaffId === value || selectedStaffId === staff.id;
                  return (
                    <button
                      key={staff.id}
                      type="button"
                      onClick={() => {
                        setSelectedStaffId(value);
                        setError(null);
                      }}
                      className={cn(
                        'w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border text-left transition cursor-pointer',
                        isSelected
                          ? isLight
                            ? 'border-amber-500 bg-amber-50 text-[#0f172a] ring-1 ring-amber-400'
                            : 'border-amber-400 bg-amber-400/15 text-[#f8fafc]'
                          : isLight
                            ? 'border-[#e2e8f0] bg-[#ffffff] hover:bg-[#f8fafc] text-[#0f172a]'
                            : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07] text-[#f8fafc]',
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={cn(
                            'h-7 w-7 rounded-lg flex items-center justify-center font-bold text-[11px] shrink-0',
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
                        <span className="font-semibold text-xs truncate">{staff.name}</span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500">
                          On Duty
                        </span>
                        {isSelected && <Check className="h-3.5 w-3.5 text-amber-500 shrink-0" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Sticky Footer Actions */}
          <div
            className="shrink-0 flex items-center justify-end gap-2 pt-3 mt-2 border-t"
            style={{ borderColor: isLight ? '#e2e8f0' : 'rgba(255,255,255,0.1)' }}
          >
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className={cn(
                'px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer',
                isLight ? 'border-[#e2e8f0] text-[#475569] hover:bg-[#f1f5f9]' : 'border-white/10 text-[#cbd5e1] hover:bg-white/10',
              )}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || onDutyFulfillers.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0f172a] text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <UserCheck className="h-3.5 w-3.5" />
              <span>{isSubmitting ? 'Assigning...' : 'Assign'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
