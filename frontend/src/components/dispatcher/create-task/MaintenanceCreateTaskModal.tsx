'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, BedDouble, Lock, Plus, Trash2, Wrench, X } from 'lucide-react';
import { useDemo } from '@/lib/store';
import {
  createHotelMaintenanceIssue,
  fetchHotelMaintenanceIssues,
  fetchMaintenanceCategories,
  addMaintenanceCategory,
  deleteMaintenanceCategory,
  type BackendMaintenanceIssueDto,
  type MaintenanceCategoryDto,
} from '@/lib/maintenanceIssuesApi';
import { attachRealtimeListeners } from '@/lib/realtimeSync';
import { fetchHotelInventory } from '@/lib/hotelRoomsApi';
import type { RoomTileData } from '@/lib/inventoryRooms';
import {
  MAINTENANCE_CATEGORIES,
  buildMaintenanceDescription,
  buildMaintenanceTitle,
  createInitialMaintenanceFormValue,
  getMaintenanceCategoryById,
  validateMaintenanceFormValue,
  type MaintenanceTaskFormValue,
} from '@/lib/maintenanceForm';
import { MaintenanceTaskFields } from '@/components/shared/MaintenanceTaskFields';
import type { StaffAccount } from '@/types/demo';
import { cn } from '@/lib/utils';

interface MaintenanceCreateTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  staffList?: StaffAccount[];
  rooms?: RoomTileData[];
  maintenanceIssues?: BackendMaintenanceIssueDto[];
  onTaskCreated?: () => void;
}

interface OccupiedRoomOption {
  roomNumber: string;
  guestName: string;
  checkoutRaw?: string | null;
}

function isMaintenanceDeptName(raw?: string | null): boolean {
  const s = (raw || '').toLowerCase();
  return s.includes('maint') || s.includes('eng');
}

function naturalCompareRoomNo(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

export function MaintenanceCreateTaskModal({
  isOpen,
  onClose,
  staffList,
  rooms,
  maintenanceIssues,
  onTaskCreated,
}: MaintenanceCreateTaskModalProps) {
  const { state, currentHotelSlug, notify } = useDemo();
  const isLight = state.theme === 'light';

  const [mounted, setMounted] = useState(false);
  const [fetchedRooms, setFetchedRooms] = useState<RoomTileData[] | null>(null);
  const [fetchedIssues, setFetchedIssues] = useState<BackendMaintenanceIssueDto[] | null>(null);
  const [loadingRooms, setLoadingRooms] = useState(false);

  const [selectedRoomNo, setSelectedRoomNo] = useState('');
  const [formValue, setFormValue] = useState<MaintenanceTaskFormValue>(() =>
    createInitialMaintenanceFormValue(),
  );
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [showValidation, setShowValidation] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dbCategories, setDbCategories] = useState<MaintenanceCategoryDto[]>([]);
  const [manageCategoriesOpen, setManageCategoriesOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [catBusy, setCatBusy] = useState(false);
  const [catError, setCatError] = useState<string | null>(null);
  const [pendingDeleteCat, setPendingDeleteCat] = useState<MaintenanceCategoryDto | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Reset form and fetch fresh occupied rooms / maintenance workload whenever opened
  useEffect(() => {
    if (!isOpen) return;
    setFormValue(createInitialMaintenanceFormValue());
    setSelectedStaffId('');
    setShowValidation(false);
    setError(null);
    setIsSubmitting(false);

    if (!currentHotelSlug) return;
    let active = true;
    setLoadingRooms(true);
    fetchHotelInventory(currentHotelSlug)
      .then((inv) => {
        if (active && inv?.allRooms) {
          setFetchedRooms(inv.allRooms);
        }
      })
      .finally(() => {
        if (active) setLoadingRooms(false);
      });
    fetchHotelMaintenanceIssues(currentHotelSlug, false)
      .then((issues) => {
        if (active) setFetchedIssues(issues);
      })
      .catch(() => {
        // Fallback to passed maintenanceIssues
      });
    fetchMaintenanceCategories(currentHotelSlug)
      .then((cats) => {
        if (active) setDbCategories(cats);
      })
      .catch(() => {});
    const detach = attachRealtimeListeners({
      scope: 'hotel',
      hotelSlug: currentHotelSlug,
      eventPrefixes: ['MAINTENANCE_CATEGORIES_UPDATED'],
      onSync: () => {
        fetchMaintenanceCategories(currentHotelSlug)
          .then((cats) => {
            if (active) setDbCategories(cats);
          })
          .catch(() => {});
      },
    });
    return () => {
      active = false;
      detach();
    };
  }, [isOpen, currentHotelSlug]);

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isSubmitting, onClose]);

  const occupiedRooms = useMemo<OccupiedRoomOption[]>(() => {
    const sourceRooms =
      fetchedRooms && fetchedRooms.length > 0
        ? fetchedRooms
        : rooms && rooms.length > 0
          ? rooms
          : [];
    const map = new Map<string, OccupiedRoomOption>();

    for (const r of sourceRooms) {
      const isOccupied = Boolean(r.occupied || r.stay?.status === 'in_house');
      if (!isOccupied || !r.no) continue;
      const guestName =
        r.guestName?.trim() || r.stay?.guest?.trim() || 'In-House Guest';
      map.set(r.no, {
        roomNumber: r.no,
        guestName,
        checkoutRaw: r.stay?.departureDate || r.stay?.departure || null,
      });
    }

    // Fallback check against in-house stays if inventory wasn't available
    if (map.size === 0) {
      for (const st of state.frontDesk?.stays ?? []) {
        if (st.status !== 'in_house' || !st.room) continue;
        if (!map.has(st.room)) {
          map.set(st.room, {
            roomNumber: st.room,
            guestName: st.guest?.trim() || 'In-House Guest',
            checkoutRaw: st.departureDate || st.departure || null,
          });
        }
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      naturalCompareRoomNo(a.roomNumber, b.roomNumber),
    );
  }, [fetchedRooms, rooms, state.frontDesk?.stays]);

  useEffect(() => {
    if (!isOpen) return;
    if (selectedRoomNo && occupiedRooms.some((r) => r.roomNumber === selectedRoomNo)) return;
    setSelectedRoomNo(occupiedRooms[0]?.roomNumber || '');
  }, [isOpen, occupiedRooms, selectedRoomNo]);

  const selectedRoomOption = useMemo(
    () => occupiedRooms.find((r) => r.roomNumber === selectedRoomNo) || null,
    [occupiedRooms, selectedRoomNo],
  );

  // Live active task count per Maintenance Fulfiller
  const activeTaskCountByStaff = useMemo(() => {
    const counts = new Map<string, number>();
    const issueSource = fetchedIssues ?? maintenanceIssues ?? [];
    for (const iss of issueSource) {
      const st = (iss.status || '').trim().toLowerCase();
      if (st === 'completed' || st === 'resolved' || st === 'closed' || st === 'cancelled') {
        continue;
      }
      if (iss.assigneeId) {
        const key = String(iss.assigneeId);
        counts.set(key, (counts.get(key) || 0) + 1);
      } else if (iss.assigneeName) {
        const nameKey = `name:${iss.assigneeName.trim().toLowerCase()}`;
        counts.set(nameKey, (counts.get(nameKey) || 0) + 1);
      }
    }
    return counts;
  }, [fetchedIssues, maintenanceIssues]);

  // Maintenance Fulfillers only (On-Duty selectable, Off-Duty/On-Break muted & disabled)
  const maintenanceFulfillers = useMemo(() => {
    const source = staffList ?? state.staffAccounts ?? [];
    return source
      .filter((s) => s.roleId === 'task_fulfiller' && isMaintenanceDeptName(s.department))
      .sort((a, b) => {
        const aOn = (a.availability || 'on_duty') === 'on_duty';
        const bOn = (b.availability || 'on_duty') === 'on_duty';
        if (aOn !== bOn) return aOn ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [staffList, state.staffAccounts]);

  if (!isOpen || !mounted) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setShowValidation(true);
    setError(null);

    if (!selectedRoomNo) {
      setError('Please select an occupied room.');
      return;
    }

    const validationError = validateMaintenanceFormValue(formValue);
    if (validationError) {
      setError(validationError);
      return;
    }

    const builtInCat = getMaintenanceCategoryById(formValue.categoryId);
    const matchedDbCat = dbCategories.find(
      (c) => String(c.id) === formValue.categoryId || c.name.toLowerCase() === (formValue.categoryId || '').toLowerCase(),
    );
    const resolvedCategoryName = builtInCat?.name || matchedDbCat?.name || (formValue.categoryId || '').trim();
    if (!resolvedCategoryName) {
      setError('Please select what needs attention.');
      return;
    }

    if (!currentHotelSlug) {
      setError('Hotel context is unavailable. Please refresh and try again.');
      return;
    }

    let assigneeNumericId: number | undefined;
    let assigneeName: string | undefined;
    if (selectedStaffId) {
      const matched = maintenanceFulfillers.find((s) => s.id === selectedStaffId);
      if (matched && (matched.availability || 'on_duty') === 'on_duty') {
        const parsedId = Number(String(matched.id).replace(/^emp-/, ''));
        if (Number.isFinite(parsedId) && parsedId > 0) {
          assigneeNumericId = parsedId;
          assigneeName = matched.name;
        }
      }
    }

    setIsSubmitting(true);
    try {
      const taskTitle = builtInCat
        ? buildMaintenanceTitle(formValue)
        : `${resolvedCategoryName} · ${formValue.description.trim().slice(0, 35)}`;
      const res = await createHotelMaintenanceIssue(currentHotelSlug, {
        roomNumber: selectedRoomNo,
        category: resolvedCategoryName,
        subcategory: formValue.subcategory || undefined,
        title: taskTitle,
        description: buildMaintenanceDescription(formValue),
        priority: formValue.priority,
        photoUrl: formValue.photos[0] || undefined,
        assigneeId: assigneeNumericId,
      });

      if (!res.issue) {
        setError(res.error || 'Failed to create maintenance task.');
        setIsSubmitting(false);
        return;
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fd-rooms-sync'));
      }
      onTaskCreated?.();
      notify(
        assigneeName
          ? `Maintenance task for Room ${selectedRoomNo} assigned to ${assigneeName}.`
          : `Maintenance task created for Room ${selectedRoomNo} and added to queue.`,
      );
      setIsSubmitting(false);
      onClose();
    } catch {
      setError('Unable to reach server to create maintenance task.');
      setIsSubmitting(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[1100] h-screen w-screen flex items-center justify-center p-3 sm:p-5 bg-black/65 backdrop-blur-md"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Create Maintenance Task"
        className={cn(
          'w-full max-w-xl max-h-[92dvh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden',
          isLight
            ? 'border-slate-200 bg-[#ffffff] text-slate-900'
            : 'border-white/15 bg-ink-900 text-[#ffffff]',
        )}
      >
        {/* Header */}
        <div
          className={cn(
            'flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b shrink-0',
            isLight ? 'border-slate-200 bg-slate-50/70' : 'border-white/10 bg-white/[0.02]',
          )}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={cn(
                'grid h-9 w-9 shrink-0 place-items-center rounded-xl border',
                isLight
                  ? 'border-cyan-200 bg-cyan-50 text-cyan-700'
                  : 'border-cyan-400/30 bg-cyan-400/15 text-cyan-300',
              )}
            >
              <Wrench className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold truncate">Create Maintenance Task</h2>
                <span
                  className={cn(
                    'hidden sm:inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold shrink-0',
                    isLight
                      ? 'border-cyan-200 bg-cyan-50 text-cyan-700'
                      : 'border-cyan-400/30 bg-cyan-400/10 text-cyan-300',
                  )}
                >
                  <Lock className="h-2.5 w-2.5" />
                  <span>Maintenance</span>
                </span>
              </div>
              <p className={cn('text-[11px] truncate', isLight ? 'text-slate-500' : 'text-mist-400')}>
                Assign directly to an on-duty technician & sync live with Guest Portal
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close modal"
            className={cn(
              'grid h-8 w-8 shrink-0 place-items-center rounded-xl border transition cursor-pointer',
              isLight
                ? 'border-slate-200 bg-[#ffffff] text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                : 'border-white/10 bg-white/5 text-mist-300 hover:text-[#ffffff] hover:bg-white/10',
            )}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form id="maintenance-create-task-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {error && (
            <div
              className={cn(
                'flex items-start gap-2 rounded-xl border p-3 text-xs font-medium',
                isLight
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-300',
              )}
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Top Field: Occupied Room & Guest Selector */}
          <div className="space-y-1.5">
            <label
              htmlFor="maint-occupied-room"
              className={cn(
                'flex items-center gap-1.5 text-[11px] font-bold tracking-wide',
                isLight ? 'text-slate-700' : 'text-mist-200',
              )}
            >
              <BedDouble className={cn('h-3.5 w-3.5', isLight ? 'text-cyan-600' : 'text-cyan-400')} />
              <span>Occupied Room & Guest</span>
            </label>
            {loadingRooms && occupiedRooms.length === 0 ? (
              <div
                className={cn(
                  'rounded-xl border px-3 py-2.5 text-xs',
                  isLight
                    ? 'border-slate-200 bg-slate-50 text-slate-500'
                    : 'border-white/10 bg-ink-950/60 text-mist-400',
                )}
              >
                Loading occupied rooms...
              </div>
            ) : occupiedRooms.length === 0 ? (
              <div
                className={cn(
                  'rounded-xl border px-3 py-2.5 text-xs font-medium',
                  isLight
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-amber-400/30 bg-amber-500/10 text-amber-200',
                )}
              >
                No occupied / in-house rooms found right now.
              </div>
            ) : (
              <select
                id="maint-occupied-room"
                value={selectedRoomNo}
                onChange={(e) => {
                  setSelectedRoomNo(e.target.value);
                  setError(null);
                }}
                className={cn(
                  'w-full rounded-xl border px-3 py-2.5 text-xs font-semibold focus:outline-none transition-colors cursor-pointer',
                  isLight
                    ? 'border-slate-300 bg-[#ffffff] text-slate-900 focus:border-cyan-600'
                    : 'border-white/15 bg-ink-950 text-[#ffffff] focus:border-cyan-400',
                )}
              >
                {occupiedRooms.map((r) => (
                  <option key={r.roomNumber} value={r.roomNumber}>
                    Room {r.roomNumber} ({r.guestName})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Exact 6 Guest Portal Maintenance Fields + Live Manage Categories */}
          <MaintenanceTaskFields
            value={formValue}
            onChange={(next) => {
              setFormValue(next);
              if (error) setError(null);
            }}
            isLight={isLight}
            checkoutRaw={selectedRoomOption?.checkoutRaw}
            showErrors={showValidation}
            compact
            categoryOptions={
              dbCategories.length > 0
                ? dbCategories.map((c) => ({ id: String(c.id), name: c.name }))
                : MAINTENANCE_CATEGORIES.map((c) => ({ id: c.id, name: c.name }))
            }
            onOpenManageCategories={() => {
              setCatError(null);
              setPendingDeleteCat(null);
              setManageCategoriesOpen(true);
            }}
          />

          {/* Bottom Field: Assign On-Duty Maintenance Staff */}
          <div
            className={cn(
              'space-y-2 pt-3 border-t',
              isLight ? 'border-slate-200' : 'border-white/10',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={cn(
                  'text-[11px] font-bold tracking-wide',
                  isLight ? 'text-slate-700' : 'text-mist-200',
                )}
              >
                Assign On-Duty Maintenance Staff
              </span>
              {selectedStaffId && (
                <button
                  type="button"
                  onClick={() => setSelectedStaffId('')}
                  className={cn(
                    'text-[10px] font-semibold cursor-pointer',
                    isLight ? 'text-slate-500 hover:text-slate-800' : 'text-mist-400 hover:text-[#ffffff]',
                  )}
                >
                  Clear selection
                </button>
              )}
            </div>

            <div
              className={cn(
                'max-h-48 overflow-y-auto rounded-xl border p-1.5 space-y-1.5',
                isLight
                  ? 'border-slate-200 bg-slate-50/70'
                  : 'border-white/10 bg-ink-950/80',
              )}
            >
              {maintenanceFulfillers.length === 0 ? (
                <p
                  className={cn(
                    'px-3 py-3 text-[11px]',
                    isLight ? 'text-slate-500' : 'text-mist-400',
                  )}
                >
                  No Maintenance Fulfillers found. Task will be created in the unassigned Maintenance queue.
                </p>
              ) : (
                maintenanceFulfillers.map((member) => {
                  const availability = member.availability || 'on_duty';
                  const isOnDuty = availability === 'on_duty';
                  const isSelected = isOnDuty && selectedStaffId === member.id;
                  const numericKey = String(member.id).replace(/^emp-/, '');
                  const taskCount =
                    activeTaskCountByStaff.get(numericKey) ??
                    activeTaskCountByStaff.get(`name:${member.name.trim().toLowerCase()}`) ??
                    0;
                  const statusLabel = isOnDuty
                    ? 'On Duty'
                    : availability === 'break'
                      ? 'On Break'
                      : 'Off Duty';

                  return (
                    <button
                      key={member.id}
                      type="button"
                      disabled={!isOnDuty}
                      aria-disabled={!isOnDuty}
                      aria-pressed={isSelected}
                      onClick={() => {
                        if (!isOnDuty) return;
                        setSelectedStaffId((prev) => (prev === member.id ? '' : member.id));
                      }}
                      className={cn(
                        'w-full flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left text-xs transition',
                        !isOnDuty
                          ? isLight
                            ? 'opacity-50 blur-[0.3px] cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500 select-none'
                            : 'opacity-50 blur-[0.3px] cursor-not-allowed border-white/5 bg-white/[0.02] text-mist-400 select-none'
                          : isSelected
                            ? isLight
                              ? 'border-cyan-600 bg-cyan-50 text-slate-900 font-semibold ring-1 ring-cyan-500/30 cursor-pointer'
                              : 'border-cyan-400/70 bg-cyan-500/15 text-[#ffffff] font-semibold ring-1 ring-cyan-400/40 cursor-pointer'
                            : isLight
                              ? 'border-slate-200 bg-[#ffffff] text-slate-800 hover:border-cyan-400 hover:bg-slate-50 cursor-pointer'
                              : 'border-white/10 bg-white/[0.03] text-mist-200 hover:border-cyan-400/50 hover:bg-white/[0.06] cursor-pointer',
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold truncate">{member.name}</p>
                        <p
                          className={cn(
                            'text-[10px] font-mono truncate mt-0.5',
                            isLight ? 'text-slate-500' : 'text-mist-400',
                          )}
                        >
                          {member.employeeId} · {member.department}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold',
                            isOnDuty
                              ? isLight
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                              : isLight
                                ? 'bg-slate-200/70 text-slate-500 border-slate-300'
                                : 'bg-white/5 text-slate-400 border-white/10',
                          )}
                        >
                          {statusLabel}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold font-mono',
                            taskCount === 0
                              ? isLight
                                ? 'bg-sky-50 text-sky-700 border-sky-200'
                                : 'bg-sky-500/15 text-sky-300 border-sky-400/30'
                              : isLight
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-amber-500/15 text-amber-300 border-amber-400/30',
                          )}
                        >
                          {taskCount} {taskCount === 1 ? 'Task' : 'Tasks'}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </form>

        {/* Footer */}
        <div
          className={cn(
            'flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-t shrink-0',
            isLight ? 'border-slate-200 bg-slate-50/70' : 'border-white/10 bg-white/[0.02]',
          )}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className={cn(
              'px-4 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer',
              isLight
                ? 'border-slate-300 bg-[#ffffff] text-slate-700 hover:bg-slate-100'
                : 'border-white/10 bg-white/[0.04] text-mist-300 hover:text-[#ffffff]',
            )}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="maintenance-create-task-form"
            disabled={isSubmitting || occupiedRooms.length === 0}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#ffffff] text-xs font-bold shadow-sm transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>{isSubmitting ? 'Creating...' : 'Create & Assign Task'}</span>
          </button>
        </div>
      </div>

      {/* Manage Maintenance Categories Modal (Identical to Front Desk Request Categories Modal) */}
      {manageCategoriesOpen && (
        <div
          className="fixed inset-0 z-[1200] flex items-center justify-center p-4 animate-fade-in"
          style={{ background: 'rgba(8, 14, 28, 0.72)', backdropFilter: 'blur(6px)' }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !catBusy) setManageCategoriesOpen(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Maintenance Categories"
        >
          <div
            className={cn(
              'w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden',
              isLight
                ? 'border-slate-200 bg-[#ffffff] text-slate-900'
                : 'border-white/15 bg-[#0f172a] text-[#f8fafc]',
            )}
          >
            <div className={cn('flex items-center justify-between px-5 py-3.5 border-b', isLight ? 'border-slate-200' : 'border-white/10')}>
              <h3 className="text-sm font-bold">Maintenance Categories</h3>
              <button
                type="button"
                disabled={catBusy}
                onClick={() => setManageCategoriesOpen(false)}
                className={cn(
                  'grid h-8 w-8 place-items-center rounded-xl border transition cursor-pointer',
                  isLight
                    ? 'border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                    : 'border-white/10 text-slate-400 hover:bg-white/10 hover:text-white',
                )}
                aria-label="Close categories"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => {
                    setNewCatName(e.target.value);
                    if (catError) setCatError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (!currentHotelSlug || !newCatName.trim() || catBusy) return;
                      setCatBusy(true);
                      setCatError(null);
                      void addMaintenanceCategory(currentHotelSlug, newCatName.trim())
                        .then((created) => {
                          setDbCategories((prev) => [...prev, created]);
                          setNewCatName('');
                          notify(`Added category "${created.name}". Synced with Guest Portal.`);
                        })
                        .catch((err) => {
                          setCatError(err instanceof Error ? err.message : 'Could not add category.');
                        })
                        .finally(() => setCatBusy(false));
                    }
                  }}
                  placeholder="Add category (e.g. Elevator / Lift)"
                  disabled={catBusy}
                  className={cn(
                    'flex-1 rounded-xl border px-3 py-2 text-xs focus:outline-none focus:border-amber-400',
                    isLight
                      ? 'border-amber-300/80 bg-[#ffffff] text-slate-900 placeholder:text-slate-400'
                      : 'border-white/15 bg-white/[0.05] text-white placeholder:text-slate-400',
                  )}
                  autoFocus
                />
                <button
                  type="button"
                  disabled={catBusy || !newCatName.trim() || !currentHotelSlug}
                  onClick={() => {
                    if (!currentHotelSlug || !newCatName.trim() || catBusy) return;
                    setCatBusy(true);
                    setCatError(null);
                    void addMaintenanceCategory(currentHotelSlug, newCatName.trim())
                      .then((created) => {
                        setDbCategories((prev) => [...prev, created]);
                        setNewCatName('');
                        notify(`Added category "${created.name}". Synced with Guest Portal.`);
                      })
                      .catch((err) => {
                        setCatError(err instanceof Error ? err.message : 'Could not add category.');
                      })
                      .finally(() => setCatBusy(false));
                  }}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-amber-400/90 hover:bg-amber-400 text-[#0f172a] font-bold text-xs disabled:opacity-50 cursor-pointer shrink-0 transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </div>

              {catError && (
                <p role="alert" className="text-xs text-rose-500 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
                  {catError}
                </p>
              )}

              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {dbCategories.length === 0 ? (
                  <p className={cn('text-center py-4', isLight ? 'text-slate-400' : 'text-slate-500')}>
                    No maintenance categories added yet.
                  </p>
                ) : (
                  dbCategories.map((cat) => (
                    <div
                      key={cat.id}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5',
                        isLight
                          ? 'border-slate-200 bg-slate-50/70 text-slate-900'
                          : 'border-white/10 bg-white/[0.03] text-white',
                      )}
                    >
                      <span className="font-medium truncate">{cat.name}</span>
                      {pendingDeleteCat?.id === cat.id ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={catBusy || !currentHotelSlug}
                            onClick={() => {
                              if (!currentHotelSlug) return;
                              setCatBusy(true);
                              setCatError(null);
                              void deleteMaintenanceCategory(currentHotelSlug, cat.id)
                                .then(() => {
                                  setDbCategories((prev) => prev.filter((c) => c.id !== cat.id));
                                  if (formValue.categoryId === String(cat.id) || formValue.categoryId === cat.name) {
                                    setFormValue((prev) => ({ ...prev, categoryId: null, subcategory: null }));
                                  }
                                  setPendingDeleteCat(null);
                                  notify(`Deleted category "${cat.name}". Synced with Guest Portal.`);
                                })
                                .catch((err) => {
                                  setCatError(err instanceof Error ? err.message : 'Could not delete category.');
                                })
                                .finally(() => setCatBusy(false));
                            }}
                            className="px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-[#ffffff] text-[11px] font-bold cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            disabled={catBusy}
                            onClick={() => setPendingDeleteCat(null)}
                            className={cn(
                              'px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer',
                              isLight ? 'border-slate-300 text-slate-600' : 'border-white/15 text-slate-300',
                            )}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={catBusy}
                          onClick={() => setPendingDeleteCat(cat)}
                          className={cn(
                            'p-1 rounded-lg transition cursor-pointer shrink-0',
                            isLight
                              ? 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                              : 'text-slate-400 hover:text-rose-400 hover:bg-rose-500/10',
                          )}
                          aria-label={`Delete ${cat.name}`}
                          title={`Delete ${cat.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
