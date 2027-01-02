'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Lock, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useDemo } from '@/lib/store';
import type { StaffAccount } from '@/types/demo';
import { cn } from '@/lib/utils';

interface HousekeepingCreateTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  staffList?: StaffAccount[];
  onTaskCreated?: () => void;
}

const DEFAULT_HOUSEKEEPING_CATEGORIES = [
  'Room Cleaning',
  'Linen & Towels',
  'Toiletries & Amenities',
  'Deep Clean / Turnover',
  'Turndown Service',
];

const HK_CATEGORY_STORAGE_KEY = 'grand-azure-hk-task-categories-v1';

function isHousekeepingDept(raw?: string | null): boolean {
  const s = (raw || '').toLowerCase();
  return s.includes('house') || s === 'room service';
}

export function HousekeepingCreateTaskModal({
  isOpen,
  onClose,
  staffList,
  onTaskCreated,
}: HousekeepingCreateTaskModalProps) {
  const { state, currentHotelSlug, createDispatcherTask } = useDemo();
  const isLight = state.theme === 'light';
  const [mounted, setMounted] = useState(false);

  const [categories, setCategories] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(`${HK_CATEGORY_STORAGE_KEY}:${currentHotelSlug || 'default'}`);
        if (raw) {
          const parsed = JSON.parse(raw) as string[];
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch {
        // Use defaults
      }
    }
    return DEFAULT_HOUSEKEEPING_CATEGORIES;
  });
  const [category, setCategory] = useState(categories[0] || DEFAULT_HOUSEKEEPING_CATEGORIES[0]);
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [room, setRoom] = useState('');
  const [floor, setFloor] = useState<number>(4);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<'low' | 'standard' | 'urgent' | 'vip'>('standard');
  const [slaDue, setSlaDue] = useState('25 mins');
  const [assignmentMode, setAssignmentMode] = useState<'unassigned' | 'assigned'>('unassigned');
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
  }, [isOpen]);

  const housekeepingStaff = useMemo(() => {
    const source = staffList ?? state.staffAccounts ?? [];
    return source.filter((s) => s.roleId === 'task_fulfiller' && isHousekeepingDept(s.department));
  }, [staffList, state.staffAccounts]);

  if (!isOpen || !mounted) return null;

  const persistCategories = (next: string[]) => {
    setCategories(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(`${HK_CATEGORY_STORAGE_KEY}:${currentHotelSlug || 'default'}`, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
    }
  };

  const handleAddCategory = () => {
    const trimmed = newCategoryInput.trim();
    if (!trimmed) return;
    if (categories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      setError(`Category "${trimmed}" already exists.`);
      return;
    }
    persistCategories([...categories, trimmed]);
    setCategory(trimmed);
    setNewCategoryInput('');
    setShowAddCategory(false);
    setError(null);
  };

  const handleDeleteCategory = (catToRemove: string) => {
    const next = categories.filter((c) => c !== catToRemove);
    persistCategories(next);
    if (category === catToRemove) setCategory(next[0] || '');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Task title is required.');
      return;
    }
    let assigneeName: string | undefined;
    let assigneeId: string | undefined;
    if (assignmentMode === 'assigned') {
      if (!selectedStaffId) {
        setError('Please select a Housekeeping employee or choose "Leave Unassigned".');
        return;
      }
      const matched = housekeepingStaff.find((s) => s.id === selectedStaffId || s.employeeId === selectedStaffId);
      if (matched) {
        assigneeName = matched.name;
        assigneeId = matched.employeeId || matched.id;
      }
    }

    createDispatcherTask({
      title: title.trim(),
      department: 'Housekeeping',
      category,
      room: room.trim() || undefined,
      floor: room ? parseInt(room[0], 10) || floor : floor,
      priority,
      slaDue,
      description: description.trim() || 'Manual dispatch for Housekeeping',
      assigneeId,
      assigneeName,
    });
    onTaskCreated?.();
    onClose();
  };

  const inputClass = cn(
    'w-full rounded-xl border px-3 py-2 text-xs focus:outline-none',
    isLight
      ? 'border-slate-300 bg-[#ffffff] text-slate-900 placeholder:text-slate-400 focus:border-amber-500'
      : 'border-white/10 bg-ink-950 text-[#ffffff] placeholder:text-mist-600 focus:border-amber-400',
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[1100] h-screen w-screen flex items-center justify-center p-4 bg-black/65 backdrop-blur-md"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Create Housekeeping Task"
        className={cn(
          'w-full max-w-xl rounded-3xl border p-6 shadow-2xl max-h-[90vh] overflow-y-auto no-scrollbar',
          isLight
            ? 'border-slate-200 bg-[#ffffff] text-slate-900'
            : 'border-white/15 bg-ink-900 text-[#ffffff]',
        )}
      >
        <div className={cn('flex items-center justify-between border-b pb-4', isLight ? 'border-slate-200' : 'border-white/10')}>
          <div className="flex items-center gap-3">
            <div className={cn('grid h-10 w-10 place-items-center rounded-2xl border', isLight ? 'bg-amber-50 text-amber-600 border-amber-200' : 'bg-amber-400/20 text-amber-300 border-amber-400/30')}>
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold font-display">Create Housekeeping Task</h2>
              <p className={cn('text-xs', isLight ? 'text-slate-500' : 'text-mist-400')}>Dispatch cleaning, linen, or turnover task</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={cn('grid h-8 w-8 place-items-center rounded-full cursor-pointer', isLight ? 'bg-slate-100 text-slate-600 hover:bg-slate-200' : 'bg-white/10 text-mist-300 hover:text-[#ffffff]')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-500 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className={cn('font-semibold flex items-center gap-1.5', isLight ? 'text-slate-700' : 'text-mist-300')}>
                <span>Department</span>
                <Lock className="h-3 w-3 text-amber-500" />
              </label>
              <div className={cn('w-full rounded-xl border px-3 py-2 font-semibold flex items-center justify-between', isLight ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-amber-400/30 bg-amber-400/10 text-amber-200')}>
                <span>Housekeeping</span>
                <span className="text-[10px] uppercase tracking-wider">Locked</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className={cn('font-semibold', isLight ? 'text-slate-700' : 'text-mist-300')}>Task Category</label>
                <button
                  type="button"
                  onClick={() => setShowAddCategory((v) => !v)}
                  className={cn('inline-flex items-center gap-1 text-[11px] font-bold cursor-pointer', isLight ? 'text-amber-600' : 'text-amber-300')}
                >
                  <Plus className="h-3 w-3" />
                  <span>Add Category</span>
                </button>
              </div>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          {showAddCategory && (
            <div className={cn('rounded-2xl border p-3 space-y-2.5', isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-white/[0.02]')}>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newCategoryInput}
                  onChange={(e) => setNewCategoryInput(e.target.value)}
                  placeholder="New Housekeeping category..."
                  className={inputClass}
                />
                <button type="button" onClick={handleAddCategory} className="px-3 py-1.5 rounded-xl bg-amber-400 text-[#040d1a] font-bold text-xs cursor-pointer">
                  Save
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {categories.map((c) => (
                  <span key={c} className={cn('inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] border', isLight ? 'border-slate-200 bg-[#ffffff] text-slate-700' : 'border-white/10 bg-white/[0.03] text-mist-300')}>
                    <button type="button" onClick={() => setCategory(c)} className="cursor-pointer">{c}</button>
                    <button type="button" onClick={() => handleDeleteCategory(c)} className="text-slate-400 hover:text-rose-500 cursor-pointer"><Trash2 className="h-3 w-3" /></button>
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className={cn('font-semibold', isLight ? 'text-slate-700' : 'text-mist-300')}>Room Number (Optional)</label>
              <input
                type="text"
                placeholder="e.g. 402, 305"
                value={room}
                onChange={(e) => {
                  setRoom(e.target.value);
                  if (e.target.value && !isNaN(parseInt(e.target.value[0], 10))) setFloor(parseInt(e.target.value[0], 10));
                }}
                className={inputClass}
              />
            </div>
            <div className="space-y-1.5">
              <label className={cn('font-semibold', isLight ? 'text-slate-700' : 'text-mist-300')}>Floor Level</label>
              <select value={floor} onChange={(e) => setFloor(parseInt(e.target.value, 10))} className={inputClass}>
                {[1, 2, 3, 4, 5, 6, 7].map((fl) => (
                  <option key={fl} value={fl}>Floor {fl}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className={cn('font-semibold', isLight ? 'text-slate-700' : 'text-mist-300')}>Task Title *</label>
            <input type="text" placeholder="e.g. Extra Towels & Bathrobe, Room Refresh" value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} required />
          </div>

          <div className="space-y-1.5">
            <label className={cn('font-semibold', isLight ? 'text-slate-700' : 'text-mist-300')}>Instructions & Notes</label>
            <textarea rows={3} placeholder="Provide housekeeping notes..." value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className={cn('font-semibold', isLight ? 'text-slate-700' : 'text-mist-300')}>Priority Tier</label>
              <div className="grid grid-cols-4 gap-1.5">
                {(['low', 'standard', 'urgent', 'vip'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriority(p)}
                    className={cn(
                      'py-1.5 rounded-xl text-[11px] font-semibold border capitalize cursor-pointer',
                      priority === p
                        ? isLight ? 'border-amber-500 bg-amber-50 text-amber-900 font-bold' : 'border-amber-400 bg-amber-400/20 text-[#ffffff] font-bold'
                        : isLight ? 'border-slate-200 bg-slate-50 text-slate-600' : 'border-white/5 bg-white/[0.02] text-mist-400',
                    )}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className={cn('font-semibold', isLight ? 'text-slate-700' : 'text-mist-300')}>Target SLA Turnaround</label>
              <select value={slaDue} onChange={(e) => setSlaDue(e.target.value)} className={inputClass}>
                <option value="15 mins">15 mins (Express / Urgent)</option>
                <option value="25 mins">25 mins (Standard Housekeeping)</option>
                <option value="45 mins">45 mins (Deep Clean / Non-urgent)</option>
                <option value="60 mins">60 mins (Scheduled Turnover)</option>
              </select>
            </div>
          </div>

          <div className={cn('space-y-2 pt-2 border-t', isLight ? 'border-slate-200' : 'border-white/10')}>
            <label className={cn('font-semibold block', isLight ? 'text-slate-700' : 'text-mist-300')}>Initial Assignment Choice</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className={cn('p-3 rounded-2xl border cursor-pointer flex items-start gap-2.5', assignmentMode === 'unassigned' ? (isLight ? 'border-amber-400 bg-amber-50' : 'border-amber-400 bg-amber-400/10') : (isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-white/[0.02]'))}>
                <input type="radio" checked={assignmentMode === 'unassigned'} onChange={() => setAssignmentMode('unassigned')} className="mt-0.5 accent-amber-400" />
                <div>
                  <span className="font-bold block">Leave Unassigned</span>
                  <span className={cn('text-[11px]', isLight ? 'text-slate-500' : 'text-mist-300')}>Appears in open pool for housekeeping fulfillers.</span>
                </div>
              </label>
              <label className={cn('p-3 rounded-2xl border cursor-pointer flex items-start gap-2.5', assignmentMode === 'assigned' ? (isLight ? 'border-emerald-500 bg-emerald-50' : 'border-emerald-400 bg-emerald-500/10') : (isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-white/[0.02]'))}>
                <input type="radio" checked={assignmentMode === 'assigned'} onChange={() => setAssignmentMode('assigned')} className="mt-0.5 accent-emerald-400" />
                <div>
                  <span className="font-bold block">Assign Immediately</span>
                  <span className={cn('text-[11px]', isLight ? 'text-slate-500' : 'text-mist-300')}>Directly dispatch to selected housekeeper.</span>
                </div>
              </label>
            </div>
            {assignmentMode === 'assigned' && (
              <select value={selectedStaffId} onChange={(e) => setSelectedStaffId(e.target.value)} className={inputClass}>
                <option value="">-- Choose Housekeeping staff --</option>
                {housekeepingStaff.map((staff) => (
                  <option key={staff.id} value={staff.employeeId || staff.id}>
                    {staff.name} ({staff.employeeId}) · {staff.floorZone || 'All Floors'}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className={cn('mt-6 flex items-center justify-end gap-3 pt-4 border-t', isLight ? 'border-slate-200' : 'border-white/10')}>
            <button type="button" onClick={onClose} className={cn('px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer', isLight ? 'border-slate-300 text-slate-600' : 'border-white/10 text-mist-300')}>Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-amber-400 text-[#040d1a] text-xs font-bold hover:bg-amber-300 flex items-center gap-1.5 cursor-pointer">
              <Plus className="h-4 w-4" />
              <span>Create & Dispatch Task</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
