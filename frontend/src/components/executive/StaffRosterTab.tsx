'use client';

import { useGmPopup, dismissOutside } from '@/components/executive/GmNavigation';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  KeyRound,
  Power,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/lib/authContext';
import { ApiError, type BackendRole } from '@/lib/authApi';
import {
  createHotelDepartment,
  createHotelEmployee,
  deleteHotelEmployee,
  fetchHotelDepartments,
  fetchHotelEmployees,
  resetHotelEmployeePassword,
  toggleHotelEmployeeStatus,
  updateHotelEmployee,
  type DepartmentRecord,
  type EmployeeGender,
  type EmployeeRecord,
} from '@/lib/hotelEmployeesApi';
import { copyHotelLoginUrl } from '@/lib/hotelQrApi';
import { attachRealtimeListeners } from '@/lib/realtimeSync';
import { type ServiceKey } from '@/lib/serviceVisibilityApi';
import { useServiceVisibility } from '@/lib/useServiceVisibility';
import { useDemo } from '@/lib/store';

type AssignableRole = 'FRONT_DESK' | 'SUPERVISOR' | 'FULFILLER';
type FixedDeptKey = 'housekeeping' | 'dining' | 'maintenance' | 'spa';

const FIXED_DEPARTMENTS: Array<{ key: FixedDeptKey; label: string; serviceKey: ServiceKey }> = [
  { key: 'housekeeping', label: 'Housekeeping', serviceKey: 'ROOM_SERVICE' },
  { key: 'dining', label: 'Dining', serviceKey: 'DINING' },
  { key: 'maintenance', label: 'Maintenance', serviceKey: 'MAINTENANCE' },
  { key: 'spa', label: 'Spa', serviceKey: 'SPA' },
];

function normalizeDeptKey(name?: string | null): FixedDeptKey | null {
  if (!name) return null;
  const n = name.trim().toLowerCase();
  if (n.includes('house') || n.includes('room service') || n.includes('room_service')) return 'housekeeping';
  if (n.includes('dining') || n.includes('food') || n.includes('bev') || n.includes('f&b')) return 'dining';
  if (n.includes('maint') || n.includes('eng')) return 'maintenance';
  if (n.includes('spa') || n.includes('well')) return 'spa';
  return null;
}

const ASSIGNABLE_ROLES: Array<{ value: AssignableRole; label: string; needsDept: boolean }> = [
  { value: 'FRONT_DESK', label: 'Front Desk', needsDept: false },
  { value: 'SUPERVISOR', label: 'Supervisor', needsDept: true },
  { value: 'FULFILLER', label: 'Task Fulfiller', needsDept: true },
];

const ROLE_DISPLAY: Record<BackendRole, string> = {
  ADMIN: 'Platform Admin',
  GENERAL_MANAGER: 'General Manager',
  SUPERVISOR: 'Supervisor',
  FRONT_DESK: 'Front Desk',
  FULFILLER: 'Task Fulfiller',
  GUEST: 'Guest',
};

interface TempCredentialModalState {
  title: string;
  employee: EmployeeRecord;
  temporaryPassword: string;
}

export function StaffRosterTab() {
  const { user, registerDevQuickAccessEntry } = useAuth();
  const { state, currentHotelSlug, currentHotelName } = useDemo();
  const isLight = state.theme === 'light';

  // Authoritative hotel slug from authenticated backend session (fallback to current route slug for ADMIN)
  const hotelSlug = (user?.role === 'ADMIN' ? currentHotelSlug : user?.hotelSlug) || currentHotelSlug;
  const hotelLabel = user?.hotelName || currentHotelName || hotelSlug;
  const { isServiceEnabled } = useServiceVisibility({
    scope: 'staff',
    hotelSlug: hotelSlug || 'grand-adp',
  });

  const enabledDepartments = useMemo(
    () => FIXED_DEPARTMENTS.filter((d) => isServiceEnabled(d.serviceKey)),
    [isServiceEnabled],
  );

  const departmentsForRole = useCallback(
    (role: AssignableRole) => {
      if (role === 'FULFILLER') return enabledDepartments.filter((d) => d.key !== 'dining');
      if (role === 'SUPERVISOR') return enabledDepartments.filter((d) => d.key !== 'spa');
      return enabledDepartments;
    },
    [enabledDepartments],
  );

  const rolesForDepartment = useCallback(
    (dept: FixedDeptKey | ''): typeof ASSIGNABLE_ROLES => {
      const canHaveSupervisor = departmentsForRole('SUPERVISOR').length > 0;
      const canHaveFulfiller = departmentsForRole('FULFILLER').length > 0;
      let list = ASSIGNABLE_ROLES.filter((r) => {
        if (r.value === 'SUPERVISOR') return canHaveSupervisor;
        if (r.value === 'FULFILLER') return canHaveFulfiller;
        // Front Desk is never disabled by sub-module toggles
        return true;
      });
      if (dept) {
        const deptObj = FIXED_DEPARTMENTS.find((d) => d.key === dept);
        if (deptObj && !isServiceEnabled(deptObj.serviceKey)) {
          list = list.filter((r) => r.value === 'FRONT_DESK');
        } else if (dept === 'dining') {
          list = list.filter((r) => r.value !== 'FULFILLER');
        } else if (dept === 'spa') {
          list = list.filter((r) => r.value !== 'SUPERVISOR');
        }
      }
      return list;
    },
    [departmentsForRole, isServiceEnabled],
  );

  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Filters
  const [query, setQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Modals
  const [submittingCreate, setSubmittingCreate] = useState(false);
  const [submittingEdit, setSubmittingEdit] = useState(false);
  const [addModalOpen, setAddModalOpen] = useGmPopup('addModalOpen', false, submittingCreate);
  const [editingEmployee, setEditingEmployee] = useGmPopup<EmployeeRecord | null>('editingEmployee', null, submittingEdit);
  const [pendingResetEmployee, setPendingResetEmployee] = useGmPopup<EmployeeRecord | null>('pendingResetEmployee', null);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [pendingDeleteEmployee, setPendingDeleteEmployee] = useGmPopup<EmployeeRecord | null>('pendingDeleteEmployee', null);
  const [deletingEmployee, setDeletingEmployee] = useState(false);
  const [tempCredModal, setTempCredModal] = useGmPopup<TempCredentialModalState | null>('tempCredModal', null);
  const [copiedPass, setCopiedPass] = useState(false);

  // Create Employee Form
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<AssignableRole>('FRONT_DESK');
  const [newDeptKey, setNewDeptKey] = useState<FixedDeptKey | ''>('');
  const [newGender, setNewGender] = useState<EmployeeGender>('');
  const [newInitialPass, setNewInitialPass] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit Employee Form
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editEmployeeCode, setEditEmployeeCode] = useState('');
  const [editRole, setEditRole] = useState<AssignableRole>('FRONT_DESK');
  const [editDeptKey, setEditDeptKey] = useState<FixedDeptKey | ''>('');
  const [editGender, setEditGender] = useState<EmployeeGender>('');
  const [editError, setEditError] = useState<string | null>(null);
  const [selectedEmployee, setSelectedEmployee] = useState<EmployeeRecord | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3500);
  }, []);

  const loadData = useCallback(async () => {
    if (!hotelSlug) return;
    setRefreshing(true);
    setError(null);
    try {
      const [empList, deptList] = await Promise.all([
        fetchHotelEmployees(hotelSlug),
        fetchHotelDepartments(hotelSlug),
      ]);
      setEmployees(empList);
      setDepartments(deptList);
    } catch (err: unknown) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Failed to load staff roster.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [hotelSlug]);

  useEffect(() => {
    loadData();
    if (!hotelSlug) return;
    return attachRealtimeListeners({
      scope: 'hotel',
      hotelSlug,
      eventPrefixes: ['SERVICES_'],
      onSync: () => {
        void loadData();
      },
    });
  }, [loadData, hotelSlug]);

  const activeDepartments = useMemo(() => departments.filter((d) => d.active), [departments]);

  const resolveOrCreateFixedDepartmentId = useCallback(
    async (key: FixedDeptKey): Promise<number> => {
      const target = FIXED_DEPARTMENTS.find((d) => d.key === key)!;
      const exactMatch = activeDepartments.find(
        (d) => d.name.trim().toLowerCase() === target.label.toLowerCase(),
      );
      if (exactMatch) return exactMatch.id;

      const normalizedMatch = activeDepartments.find((d) => normalizeDeptKey(d.name) === key);
      if (normalizedMatch) return normalizedMatch.id;

      const created = await createHotelDepartment(hotelSlug, target.label);
      setDepartments((prev) => [...prev, created]);
      return created.id;
    },
    [activeDepartments, hotelSlug],
  );

  const filteredEmployees = useMemo(() => {
    const q = query.trim().toLowerCase();
    return employees.filter((emp) => {
      if (q) {
        const hay = `${emp.fullName} ${emp.email} ${emp.employeeCode ?? ''} ${emp.departmentName ?? ''} ${ROLE_DISPLAY[emp.role] ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (deptFilter !== 'all') {
        if (deptFilter === 'none') {
          if (emp.departmentName) return false;
        } else {
          if (normalizeDeptKey(emp.departmentName) !== deptFilter) return false;
        }
      }
      if (roleFilter !== 'all' && emp.role !== roleFilter) return false;
      if (statusFilter === 'active' && !emp.active) return false;
      if (statusFilter === 'inactive' && emp.active) return false;
      return true;
    });
  }, [employees, query, deptFilter, roleFilter, statusFilter]);

  const hasActiveFilters =
    query.trim() !== '' || deptFilter !== 'all' || roleFilter !== 'all' || statusFilter !== 'all';

  const roleNeedsDepartment = (role: AssignableRole) => role === 'SUPERVISOR' || role === 'FULFILLER';

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    if (!newName.trim() || !newEmail.trim()) {
      setCreateError('Full name and email are required.');
      return;
    }
    if (roleNeedsDepartment(newRole) && !newDeptKey) {
      setCreateError(`Please select a department (Housekeeping, Dining, Maintenance, or Spa) for ${ROLE_DISPLAY[newRole]}.`);
      return;
    }
    if (newInitialPass.trim() && newInitialPass.trim().length < 8) {
      setCreateError('Initial password must be at least 8 characters (or leave blank to auto-generate).');
      return;
    }

    setSubmittingCreate(true);
    try {
      const resolvedDeptId =
        roleNeedsDepartment(newRole) && newDeptKey
          ? await resolveOrCreateFixedDepartmentId(newDeptKey)
          : null;

      const result = await createHotelEmployee(hotelSlug, {
        fullName: newName.trim(),
        email: newEmail.trim().toLowerCase(),
        role: newRole,
        departmentId: resolvedDeptId,
        gender: newGender || undefined,
        initialPassword: newInitialPass.trim() || undefined,
      });

      setEmployees((prev) => [result.employee, ...prev]);

      // Populate dev-only in-memory Quick Access (complete no-op in production)
      registerDevQuickAccessEntry({
        fullName: result.employee.fullName,
        email: result.employee.email,
        initialPassword: result.temporaryPassword,
        role: result.employee.role,
        hotelName: hotelLabel,
        hotelSlug,
        departmentName: result.employee.departmentName,
      });

      setAddModalOpen(false);
      setNewName('');
      setNewEmail('');
      setNewRole('FRONT_DESK');
      setNewDeptKey('');
      setNewGender('');
      setNewInitialPass('');

      setTempCredModal({
        title: 'Employee Account Provisioned',
        employee: result.employee,
        temporaryPassword: result.temporaryPassword,
      });
      showToast(`Created account for ${result.employee.fullName}.`);
    } catch (err: unknown) {
      setCreateError(err instanceof ApiError || err instanceof Error ? err.message : 'Failed to create employee.');
    } finally {
      setSubmittingCreate(false);
    }
  };

  const openEditModal = (emp: EmployeeRecord) => {
    if (emp.role === 'GENERAL_MANAGER' || emp.role === 'ADMIN') return;
    setEditingEmployee(emp);
    setEditName(emp.fullName);
    setEditEmail(emp.email);
    setEditEmployeeCode(emp.employeeCode ?? '');
    setEditRole(emp.role as AssignableRole);
    setEditDeptKey(normalizeDeptKey(emp.departmentName) ?? '');
    const g = (emp.gender || '').toUpperCase();
    setEditGender(g === 'MALE' || g === 'FEMALE' || g === 'OTHER' ? g : '');
    setEditError(null);
  };

  const handleUpdateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmployee) return;
    setEditError(null);

    if (!editName.trim() || !editEmail.trim()) {
      setEditError('Full name and work email are required.');
      return;
    }
    if (roleNeedsDepartment(editRole) && !editDeptKey) {
      setEditError(`A department is required for ${ROLE_DISPLAY[editRole]}.`);
      return;
    }

    setSubmittingEdit(true);
    try {
      const resolvedDeptId =
        roleNeedsDepartment(editRole) && editDeptKey
          ? await resolveOrCreateFixedDepartmentId(editDeptKey)
          : null;

      const updated = await updateHotelEmployee(hotelSlug, editingEmployee.id, {
        fullName: editName.trim(),
        email: editEmail.trim().toLowerCase(),
        employeeCode: editEmployeeCode.trim() || undefined,
        role: editRole,
        departmentId: resolvedDeptId,
        gender: editGender,
      });
      setEmployees((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setEditingEmployee(null);
      showToast(`Updated ${updated.fullName}.`);
    } catch (err: unknown) {
      setEditError(err instanceof ApiError || err instanceof Error ? err.message : 'Failed to update employee.');
    } finally {
      setSubmittingEdit(false);
    }
  };

  const handleToggleEmployeeStatus = async (emp: EmployeeRecord) => {
    try {
      const updated = await toggleHotelEmployeeStatus(hotelSlug, emp.id);
      setEmployees((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      showToast(
        updated.active
          ? `Reactivated ${updated.fullName}.`
          : `Deactivated ${updated.fullName} and revoked active sessions.`,
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to update employee status.');
    }
  };

  const handleConfirmDeleteEmployee = async () => {
    if (!pendingDeleteEmployee) return;
    const target = pendingDeleteEmployee;
    setDeletingEmployee(true);
    try {
      await deleteHotelEmployee(hotelSlug, target.id);
      setEmployees((prev) => prev.filter((item) => item.id !== target.id));
      setPendingDeleteEmployee(null);
      showToast(`Permanently deleted ${target.fullName}'s account. Shared hotel data preserved.`);
    } catch (err: unknown) {
      showToast(err instanceof ApiError || err instanceof Error ? err.message : 'Unable to delete employee account.');
    } finally {
      setDeletingEmployee(false);
    }
  };

  const handleResetPassword = async (emp: EmployeeRecord) => {
    setResettingPassword(true);
    try {
      const res = await resetHotelEmployeePassword(hotelSlug, emp.id);
      setEmployees((prev) => prev.map((item) => (item.id === res.employee.id ? res.employee : item)));

      registerDevQuickAccessEntry({
        fullName: res.employee.fullName,
        email: res.employee.email,
        initialPassword: res.temporaryPassword,
        role: res.employee.role,
        hotelName: hotelLabel,
        hotelSlug,
        departmentName: res.employee.departmentName,
      });
      setPendingResetEmployee(null);
      setTempCredModal({
        title: 'Employee Password Reset',
        employee: res.employee,
        temporaryPassword: res.temporaryPassword,
      });
      showToast(`Reset temporary password for ${res.employee.fullName}.`);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to reset employee password.');
    } finally {
      setResettingPassword(false);
    }
  };

  const modalBackdropCls = 'fixed inset-0 z-[1100] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4';
  const modalCardCls = `w-full rounded-3xl border shadow-2xl space-y-4 ${
    isLight
      ? 'border-slate-200 bg-[#ffffff] text-slate-900'
      : 'border-white/15 bg-[#0b1326] text-slate-100'
  }`;
  const modalHeaderCls = `flex items-center justify-between pb-3 border-b ${
    isLight ? 'border-slate-200' : 'border-white/10'
  }`;
  const modalTitleCls = isLight ? 'text-slate-900' : 'text-[#ffffff]';
  const modalCloseBtnCls = `p-1.5 rounded-lg transition-colors cursor-pointer ${
    isLight ? 'text-slate-500 hover:text-slate-800 hover:bg-slate-100' : 'text-slate-400 hover:text-[#ffffff] hover:bg-white/5'
  }`;
  const modalLabelCls = `block text-xs font-semibold mb-1 ${
    isLight ? 'text-slate-700' : 'text-slate-300'
  }`;
  const modalFieldCls = `w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-1 focus:ring-amber-400 ${
    isLight
      ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-amber-500'
      : 'bg-[#060c18] border-white/10 text-[#ffffff] placeholder:text-slate-500 focus:border-amber-400'
  }`;
  const modalCancelBtnCls = `px-4 py-2 rounded-xl text-xs border cursor-pointer transition-colors ${
    isLight
      ? 'border-slate-200 bg-[#ffffff] text-slate-700 hover:bg-slate-50'
      : 'border-white/10 text-slate-300 hover:bg-white/5'
  }`;
  const modalErrorCls = `p-3 rounded-xl border text-xs flex items-center gap-2 ${
    isLight
      ? 'bg-rose-50 border-rose-200 text-rose-700'
      : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
  }`;

  return (
    <div className="h-full min-h-0 flex flex-col gap-2.5 sm:gap-3 overflow-hidden animate-in fade-in duration-300">
      {error && (
        <div className="shrink-0 p-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="px-3 py-1 rounded-lg bg-rose-100 dark:bg-rose-500/20 hover:bg-rose-200 dark:hover:bg-rose-500/30 font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Mobile 2-Row Locked Control Header (shrink-0, non-scrollable) */}
      <div className="lg:hidden shrink-0 rounded-2xl border border-slate-200 dark:border-white/10 bg-[#ffffff] dark:bg-ink-900 p-2.5 space-y-2 shadow-sm">
        {/* Row 1 (100% width): Search + Refresh + + Add Employee */}
        <div className="flex items-center gap-1.5 w-full">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 dark:text-mist-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search employee..."
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950/70 py-1.5 pl-8 pr-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-mist-500 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400/50"
            />
          </div>
          <button
            type="button"
            onClick={loadData}
            disabled={refreshing}
            aria-label="Refresh employees"
            title="Refresh"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-mist-200 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setAddModalOpen(true);
            }}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl bg-amber-500 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-amber-400 cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Add Employee</span>
          </button>
        </div>

        {/* Row 2 (100% width): All Roles | All Departments | All Statuses */}
        <div className="grid grid-cols-3 gap-1.5 w-full">
          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => {
              const nextRole = e.target.value;
              setRoleFilter(nextRole);
              if (nextRole === 'FRONT_DESK' || nextRole === 'GENERAL_MANAGER') {
                setDeptFilter('all');
              }
            }}
            className="w-full min-w-0 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950/80 px-2 py-1.5 text-[11px] text-slate-800 dark:text-mist-200 focus:outline-none focus:border-amber-500 cursor-pointer"
          >
            <option value="all">All Roles</option>
            <option value="FRONT_DESK">Front Desk</option>
            <option value="SUPERVISOR">Supervisor</option>
            <option value="FULFILLER">Fulfiller</option>
            <option value="GENERAL_MANAGER">GM</option>
          </select>

          <select
            aria-label="Filter by department"
            value={deptFilter}
            onChange={(e) => {
              const nextDept = e.target.value;
              setDeptFilter(nextDept);
              if (nextDept !== 'all' && nextDept !== 'none' && (roleFilter === 'FRONT_DESK' || roleFilter === 'GENERAL_MANAGER')) {
                setRoleFilter('all');
              }
            }}
            className="w-full min-w-0 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950/80 px-2 py-1.5 text-[11px] text-slate-800 dark:text-mist-200 focus:outline-none focus:border-amber-500 cursor-pointer"
          >
            <option value="all">All Depts</option>
            {FIXED_DEPARTMENTS.map((d) => (
              <option key={d.key} value={d.key}>
                {d.label}
              </option>
            ))}
            <option value="none">No Dept</option>
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="w-full min-w-0 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950/80 px-2 py-1.5 text-[11px] text-slate-800 dark:text-mist-200 focus:outline-none focus:border-amber-500 cursor-pointer"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Disabled</option>
          </select>
        </div>
      </div>

      {/* Desktop Single-Row Sticky Search, Filters & Actions Bar (preserved) */}
      <div className="hidden lg:flex shrink-0 z-20 flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between rounded-2xl border border-slate-200 dark:border-white/10 bg-[#ffffff] dark:bg-ink-900 p-3 shadow-sm">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-mist-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, employee code, email, or department..."
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950/70 py-2 pl-9 pr-3 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-mist-500 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400/50"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => {
              const nextRole = e.target.value;
              setRoleFilter(nextRole);
              if (nextRole === 'FRONT_DESK' || nextRole === 'GENERAL_MANAGER') {
                setDeptFilter('all');
              }
            }}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950/80 px-3 py-2 text-xs text-slate-800 dark:text-mist-200 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400/50 cursor-pointer"
          >
            <option value="all">All Roles</option>
            <option value="FRONT_DESK">Front Desk</option>
            <option value="SUPERVISOR">Supervisor</option>
            <option value="FULFILLER">Task Fulfiller</option>
            <option value="GENERAL_MANAGER">General Manager</option>
          </select>

          <select
            aria-label="Filter by department"
            value={deptFilter}
            onChange={(e) => {
              const nextDept = e.target.value;
              setDeptFilter(nextDept);
              if (nextDept !== 'all' && nextDept !== 'none' && (roleFilter === 'FRONT_DESK' || roleFilter === 'GENERAL_MANAGER')) {
                setRoleFilter('all');
              }
            }}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950/80 px-3 py-2 text-xs text-slate-800 dark:text-mist-200 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400/50 cursor-pointer"
          >
            <option value="all">All Departments</option>
            {FIXED_DEPARTMENTS.map((d) => (
              <option key={d.key} value={d.key}>
                {d.label}
              </option>
            ))}
            <option value="none">No Department (Front Desk / GM)</option>
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950/80 px-3 py-2 text-xs text-slate-800 dark:text-mist-200 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400/50 cursor-pointer"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Disabled Only</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setDeptFilter('all');
                setRoleFilter('all');
                setStatusFilter('all');
              }}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-xs font-semibold text-amber-700 dark:text-amber-300 cursor-pointer transition"
            >
              Reset
            </button>
          )}

          <div className="flex items-center gap-2 ml-auto">
            <Button
              size="sm"
              variant="ghost"
              iconLeft={RefreshCw}
              onClick={loadData}
              disabled={refreshing}
            >
              Refresh
            </Button>

            <Button
              size="sm"
              variant="accent"
              iconLeft={UserPlus}
              onClick={() => {
                setCreateError(null);
                setAddModalOpen(true);
              }}
            >
              Add Employee
            </Button>
          </div>
        </div>
      </div>

      {/* Mobile Compact 3-Column Employee List (Employee | Role | Department) */}
      <div className="md:hidden flex-1 min-h-0 flex flex-col rounded-2xl border border-slate-200 dark:border-white/10 bg-[#ffffff] dark:bg-ink-900/80 overflow-hidden shadow-sm">
        <div className="shrink-0 grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 px-3.5 py-2.5 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0f172a] text-[11px] font-semibold text-slate-600 dark:text-mist-400">
          <span>Employee</span>
          <span>Role</span>
          <span>Department</span>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-200 dark:divide-white/[0.05]">
          {loading ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-mist-400">
              <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-amber-500" />
              Loading employees...
            </div>
          ) : filteredEmployees.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-mist-400">
              No employees found.
            </div>
          ) : (
            filteredEmployees.map((emp) => (
              <button
                key={emp.id}
                type="button"
                onClick={() => setSelectedEmployee(emp)}
                className="w-full grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 px-3.5 py-3 text-left text-xs hover:bg-slate-50 dark:hover:bg-white/[0.03] active:bg-slate-100 dark:active:bg-white/[0.06] transition cursor-pointer"
              >
                <span className="font-bold text-slate-900 dark:text-white truncate">{emp.fullName}</span>
                <span className="text-[11px] font-medium text-slate-700 dark:text-mist-200 truncate">
                  {ROLE_DISPLAY[emp.role] || emp.role}
                </span>
                <span className="text-[11px] text-sky-700 dark:text-sky-300 truncate">
                  {emp.departmentName || '—'}
                </span>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Desktop Employees Table with sticky header & independent row scroll (preserved) */}
      <div className="hidden md:flex flex-1 min-h-0 flex-col rounded-3xl border border-slate-200 dark:border-white/10 bg-[#ffffff] dark:bg-ink-900/80 overflow-hidden shadow-lg dark:shadow-xl backdrop-blur-xl">
        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#0f172a] shadow-xs">
              <tr className="border-b border-slate-200 dark:border-white/10 text-slate-600 dark:text-mist-400">
                <th className="p-4 font-semibold">Employee ID</th>
                <th className="p-4 font-semibold">Employee</th>
                <th className="p-4 font-semibold">Role</th>
                <th className="p-4 font-semibold">Department</th>
                <th className="p-4 font-semibold text-center">Status</th>
                <th className="p-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/[0.05] text-slate-700 dark:text-mist-300">
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-12 text-center text-slate-500 dark:text-mist-400">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-amber-500 dark:text-amber-400" />
                    Loading employee directory from PostgreSQL...
                  </td>
                </tr>
              ) : filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-12 text-center text-slate-500 dark:text-mist-400">
                    No employees found for this hotel. Click &ldquo;Add Employee&rdquo; to create Front Desk, Supervisor, or Fulfiller accounts.
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => {
                  const isProtectedRole = emp.role === 'GENERAL_MANAGER' || emp.role === 'ADMIN';
                  return (
                    <tr
                      key={emp.id}
                      onClick={() => setSelectedEmployee(emp)}
                      className="hover:bg-slate-50/80 dark:hover:bg-white/[0.02] transition cursor-pointer"
                    >
                      <td className="p-4 font-mono font-bold text-amber-700 dark:text-amber-300">
                        {emp.employeeCode || `USR-${emp.id}`}
                      </td>
                      <td className="p-4">
                        <span className="font-bold text-slate-900 dark:text-white block text-sm">{emp.fullName}</span>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="text-[11px] font-mono text-slate-500 dark:text-mist-400">{emp.email}</span>
                          {emp.gender && (
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                              emp.gender === 'FEMALE'
                                ? 'bg-pink-50 dark:bg-pink-500/15 text-pink-700 dark:text-pink-300 border-pink-200 dark:border-pink-500/30'
                                : emp.gender === 'MALE'
                                  ? 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30'
                                  : 'bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-mist-300 border-slate-200 dark:border-white/15'
                            }`}>
                              {emp.gender === 'FEMALE' ? 'Female' : emp.gender === 'MALE' ? 'Male' : 'Other'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/[0.04] px-2.5 py-1 text-xs font-semibold text-slate-800 dark:text-white">
                          <ShieldCheck className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
                          <span>{ROLE_DISPLAY[emp.role] || emp.role}</span>
                        </span>
                      </td>
                      <td className="p-4">
                        {emp.departmentName ? (
                          <span className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/25 text-sky-700 dark:text-sky-200 font-medium">
                            {emp.departmentName}
                          </span>
                        ) : (
                          <span className="text-slate-400 dark:text-mist-500">—</span>
                        )}
                      </td>
                      <td className="p-4 text-center">
                        {emp.serviceDisabled ? (
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/30">
                              Disabled
                            </span>
                            <span className="text-[10px] font-medium text-amber-700 dark:text-amber-300/90">
                              {emp.disabledByService ? `${emp.disabledByService} Off` : 'Service Off'}
                            </span>
                          </div>
                        ) : (
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${emp.active
                              ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                              : 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
                              }`}
                          >
                            {emp.active ? 'Active' : 'Disabled'}
                          </span>
                        )}
                        {emp.active && !emp.serviceDisabled && emp.role === 'FULFILLER' && (
                          <span className={`block text-[10px] font-semibold mt-1 ${
                            emp.dutyStatus === 'OFF_DUTY'
                              ? 'text-slate-500 dark:text-mist-400'
                              : emp.dutyStatus === 'ON_BREAK'
                                ? 'text-sky-600 dark:text-sky-300'
                                : 'text-emerald-600 dark:text-emerald-300'
                          }`}>
                            {emp.dutyStatus === 'OFF_DUTY' ? 'Off Duty' : emp.dutyStatus === 'ON_BREAK' ? 'On Break' : 'On Duty'}
                          </span>
                        )}
                        {emp.mustChangePassword && (
                          <span className="block text-[10px] text-amber-600 dark:text-amber-300 mt-1">
                            Password change pending
                          </span>
                        )}
                      </td>
                      <td className="p-4">
                        {isProtectedRole ? (
                          <div className="text-right text-[11px] text-slate-400 dark:text-mist-500">Hotel Owner / GM</div>
                        ) : (
                          <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => openEditModal(emp)}
                              title="Edit Employee"
                              className="p-2 rounded-lg border border-slate-200 dark:border-white/10 hover:border-sky-400 dark:hover:border-sky-400/50 text-sky-600 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-500/10 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingResetEmployee(emp)}
                              title="Reset Temporary Password"
                              className="p-2 rounded-lg border border-slate-200 dark:border-white/10 hover:border-amber-400 dark:hover:border-amber-400/50 text-amber-600 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-500/10 cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(emp.serviceDisabled && !emp.active)}
                              onClick={() => handleToggleEmployeeStatus(emp)}
                              title={
                                emp.serviceDisabled
                                  ? `Disabled while ${emp.disabledByService || 'linked service'} is turned off`
                                  : emp.active
                                    ? 'Disable Account'
                                    : 'Enable Account'
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                                emp.serviceDisabled
                                  ? 'border-slate-200 dark:border-white/10 text-slate-400 dark:text-mist-500 cursor-not-allowed opacity-60'
                                  : emp.active
                                    ? 'border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer'
                                    : 'border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 cursor-pointer'
                              }`}
                            >
                              <Power className="w-3 h-3" />
                              <span>{emp.active && !emp.serviceDisabled ? 'Disable' : 'Enable'}</span>
                            </button>
                            {!emp.active && (
                              <button
                                type="button"
                                onClick={() => setPendingDeleteEmployee(emp)}
                                title={`Permanently delete ${emp.fullName}`}
                                aria-label={`Permanently delete ${emp.fullName}`}
                                className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Centered Employee Details Modal (Mobile & Desktop) */}
      {selectedEmployee && typeof document !== 'undefined' && createPortal(
        <div
          onClick={() => setSelectedEmployee(null)}
          className="fixed inset-0 z-[120] flex h-screen w-screen items-center justify-center bg-black/70 p-4 backdrop-blur-md animate-in fade-in duration-150"
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Employee details for ${selectedEmployee.fullName}`}
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-3xl border p-5 sm:p-6 shadow-2xl space-y-4 ${
              isLight ? 'bg-[#ffffff] border-slate-200 text-slate-900' : 'bg-[#0b1325] border-white/15 text-slate-100'
            }`}
          >
            <div className={`flex items-start justify-between gap-3 pb-3 border-b ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-bold truncate">{selectedEmployee.fullName}</h3>
                <p className={`text-xs font-mono truncate mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  {selectedEmployee.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEmployee(null)}
                aria-label="Close employee details"
                className={`p-1.5 rounded-xl cursor-pointer shrink-0 ${
                  isLight ? 'text-slate-500 hover:bg-slate-100 hover:text-slate-900' : 'text-slate-400 hover:bg-white/10 hover:text-white'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <dl className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className={isLight ? 'text-slate-500' : 'text-slate-400'}>Employee ID</dt>
                <dd className="font-mono font-bold text-amber-600 dark:text-amber-300">
                  {selectedEmployee.employeeCode || `USR-${selectedEmployee.id}`}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className={isLight ? 'text-slate-500' : 'text-slate-400'}>Role</dt>
                <dd className="font-semibold">{ROLE_DISPLAY[selectedEmployee.role] || selectedEmployee.role}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className={isLight ? 'text-slate-500' : 'text-slate-400'}>Department</dt>
                <dd className="font-semibold">{selectedEmployee.departmentName || '—'}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className={isLight ? 'text-slate-500' : 'text-slate-400'}>Account Status</dt>
                <dd>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                      selectedEmployee.serviceDisabled
                        ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/30'
                        : selectedEmployee.active
                          ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                          : 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
                    }`}
                  >
                    {selectedEmployee.serviceDisabled
                      ? `Disabled (${selectedEmployee.disabledByService || 'Service Off'})`
                      : selectedEmployee.active
                        ? 'Active'
                        : 'Disabled'}
                  </span>
                </dd>
              </div>
            </dl>

            {!(selectedEmployee.role === 'GENERAL_MANAGER' || selectedEmployee.role === 'ADMIN') && (
              <div className={`pt-3 border-t flex flex-wrap items-center gap-2 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
                <button
                  type="button"
                  onClick={() => {
                    const emp = selectedEmployee;
                    setSelectedEmployee(null);
                    openEditModal(emp);
                  }}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                    isLight ? 'border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100' : 'border-sky-500/30 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20'
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const emp = selectedEmployee;
                    setSelectedEmployee(null);
                    setPendingResetEmployee(emp);
                  }}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                    isLight ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100' : 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(selectedEmployee.serviceDisabled && !selectedEmployee.active)}
                  onClick={async () => {
                    const emp = selectedEmployee;
                    await handleToggleEmployeeStatus(emp);
                    setSelectedEmployee((prev) =>
                      prev && prev.id === emp.id ? { ...prev, active: !emp.active } : prev,
                    );
                  }}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border ${
                    selectedEmployee.serviceDisabled
                      ? 'border-slate-200 dark:border-white/10 text-slate-400 cursor-not-allowed opacity-60'
                      : selectedEmployee.active
                        ? isLight
                          ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer'
                          : 'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 cursor-pointer'
                        : isLight
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer'
                          : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 cursor-pointer'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>{selectedEmployee.active && !selectedEmployee.serviceDisabled ? 'Disable' : 'Enable'}</span>
                </button>

                {!selectedEmployee.active && (
                  <button
                    type="button"
                    onClick={() => {
                      const emp = selectedEmployee;
                      setSelectedEmployee(null);
                      setPendingDeleteEmployee(emp);
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-rose-500/40 bg-rose-600 text-white hover:bg-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Permanently</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}

      {/* Add Employee Modal */}
      {addModalOpen && typeof document !== 'undefined' && createPortal(
        <div onClick={dismissOutside(() => !submittingCreate && setAddModalOpen(false))} className={modalBackdropCls}>
          <div className={`${modalCardCls} max-w-lg p-6 sm:p-7`}>
            <div className={modalHeaderCls}>
              <div>
                <h3 className={`text-lg font-serif font-bold ${modalTitleCls}`}>Add Hotel Employee</h3>
              </div>
              <button type="button" disabled={submittingCreate} onClick={() => setAddModalOpen(false)} className={modalCloseBtnCls}>
                <X className="w-4 h-4" />
              </button>
            </div>

            {createError && (
              <div className={modalErrorCls}>
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateEmployee} className="space-y-4">
              <div>
                <label className={modalLabelCls}>Full Name *</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Rohan Mehta"
                  className={modalFieldCls}
                />
              </div>

              <div>
                <label className={modalLabelCls}>Work Email *</label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="rohan.mehta@hotel.com"
                  className={modalFieldCls}
                />
              </div>

              <div className={roleNeedsDepartment(newRole) ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'grid grid-cols-1 gap-3'}>
                <div>
                  <label className={modalLabelCls}>Permitted Role *</label>
                  <select
                    aria-label="Permitted role for new employee"
                    value={newRole}
                    onChange={(e) => {
                      const nextRole = e.target.value as AssignableRole;
                      setNewRole(nextRole);
                      if (!roleNeedsDepartment(nextRole)) {
                        setNewDeptKey('');
                      } else if (
                        (nextRole === 'FULFILLER' && newDeptKey === 'dining') ||
                        (nextRole === 'SUPERVISOR' && newDeptKey === 'spa')
                      ) {
                        setNewDeptKey('');
                      }
                    }}
                    className={modalFieldCls}
                  >
                    {rolesForDepartment(newDeptKey).map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>

                {roleNeedsDepartment(newRole) && (
                  <div>
                    <label className={modalLabelCls}>
                      Department *
                    </label>
                    <select
                      value={newDeptKey}
                      required
                      onChange={(e) => {
                        const dept = e.target.value as FixedDeptKey | '';
                        setNewDeptKey(dept);
                        if (!rolesForDepartment(dept).some((role) => role.value === newRole)) {
                          setNewRole(dept === 'spa' ? 'FULFILLER' : 'SUPERVISOR');
                        }
                      }}
                      className={modalFieldCls}
                    >
                      <option value="">Select department...</option>
                      {departmentsForRole(newRole).map((d) => (
                        <option key={d.key} value={d.key}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className={modalLabelCls}>
                  Gender (Used for Spa therapist routing)
                </label>
                <select
                  aria-label="Gender of new employee"
                  value={newGender}
                  onChange={(e) => setNewGender(e.target.value as EmployeeGender)}
                  className={modalFieldCls}
                >
                  <option value="">Not specified</option>
                  <option value="FEMALE">Female</option>
                  <option value="MALE">Male</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              <div>
                <label className={modalLabelCls}>
                  Initial Temporary Password (Optional — leave blank to auto-generate)
                </label>
                <input
                  type="password"
                  minLength={8}
                  value={newInitialPass}
                  onChange={(e) => setNewInitialPass(e.target.value)}
                  placeholder="Min 8 chars, or leave blank for random password"
                  className={modalFieldCls}
                />
                <p className={`text-[11px] mt-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  Stored with BCrypt hashing. Employee will be required to set a personal password on first login.
                </p>
              </div>

              <div>
                <label className={modalLabelCls}>Gender</label>
                <select
                  aria-label="Gender for editing employee"
                  value={editGender}
                  onChange={(e) => setEditGender(e.target.value as EmployeeGender)}
                  className={modalFieldCls}
                >
                  <option value="">Not specified</option>
                  <option value="FEMALE">Female</option>
                  <option value="MALE">Male</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={submittingCreate} onClick={() => setAddModalOpen(false)}
                  className={modalCancelBtnCls}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingCreate}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-50 cursor-pointer"
                >
                  {submittingCreate ? 'Creating...' : 'Create Employee Account'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}

      {/* Edit Employee Modal */}
      {editingEmployee && typeof document !== 'undefined' && createPortal(
        <div onClick={dismissOutside(() => !submittingEdit && setEditingEmployee(null))} className={modalBackdropCls}>
          <div className={`${modalCardCls} max-w-md p-6`}>
            <div className={modalHeaderCls}>
              <h3 className={`text-base font-serif font-bold ${modalTitleCls}`}>Edit Employee</h3>
              <button type="button" disabled={submittingEdit} onClick={() => setEditingEmployee(null)} className={modalCloseBtnCls}>
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className={modalErrorCls}>
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            <form onSubmit={handleUpdateEmployee} className="space-y-3.5">
              <div>
                <label className={modalLabelCls}>Full Name *</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className={modalFieldCls}
                />
              </div>

              <div>
                <label className={modalLabelCls}>Work Email *</label>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="rohan.mehta@hotel.com"
                  className={modalFieldCls}
                />
              </div>

              <div>
                <label className={modalLabelCls}>Employee ID</label>
                <input
                  type="text"
                  value={editEmployeeCode}
                  onChange={(e) => setEditEmployeeCode(e.target.value)}
                  placeholder="e.g. FD-1024"
                  className={modalFieldCls}
                />
              </div>

              <div>
                <label className={modalLabelCls}>Permitted Role *</label>
                <select
                  aria-label="Permitted role for editing employee"
                  value={editRole}
                  onChange={(e) => {
                    const nextRole = e.target.value as AssignableRole;
                    setEditRole(nextRole);
                    if (!roleNeedsDepartment(nextRole)) {
                      setEditDeptKey('');
                    }
                  }}
                  className={modalFieldCls}
                >
                    {rolesForDepartment(editDeptKey).map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              {roleNeedsDepartment(editRole) && (
                <div>
                  <label className={modalLabelCls}>
                    Department *
                  </label>
                  <select
                    value={editDeptKey}
                    required
                    onChange={(e) => {
                      const dept = e.target.value as FixedDeptKey | '';
                      setEditDeptKey(dept);
                      if (!rolesForDepartment(dept).some((role) => role.value === editRole)) {
                        setEditRole(dept === 'spa' ? 'FULFILLER' : 'SUPERVISOR');
                      }
                    }}
                    className={modalFieldCls}
                  >
                    <option value="">Select department...</option>
                    {departmentsForRole(editRole).map((d) => (
                      <option key={d.key} value={d.key}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className={modalLabelCls}>Gender</label>
                <select
                  aria-label="Gender for editing employee"
                  value={editGender}
                  onChange={(e) => setEditGender(e.target.value as EmployeeGender)}
                  className={modalFieldCls}
                >
                  <option value="">Not specified</option>
                  <option value="FEMALE">Female</option>
                  <option value="MALE">Male</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" disabled={submittingEdit} onClick={() => setEditingEmployee(null)} className={modalCancelBtnCls}>
                  Cancel
                </button>
                <button type="submit" disabled={submittingEdit} className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer">
                  {submittingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}

      {/* Permanent Delete Disabled Employee Warning Modal */}
      {pendingDeleteEmployee && typeof document !== 'undefined' && createPortal(
        <div
          onClick={dismissOutside(() => !deletingEmployee && setPendingDeleteEmployee(null))}
          className={modalBackdropCls}
        >
          <div className={`w-full max-w-md rounded-3xl border p-6 shadow-2xl space-y-4 ${
            isLight
              ? 'border-rose-300 bg-[#ffffff] text-slate-900'
              : 'border-rose-500/40 bg-[#0b1326] text-slate-100'
          }`}>
            <div className="flex items-start gap-3">
              <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                isLight
                  ? 'bg-rose-50 border-rose-200 text-rose-600'
                  : 'bg-rose-500/15 border-rose-500/30 text-rose-400'
              }`}>
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className={`text-base font-serif font-bold ${modalTitleCls}`}>
                  Permanently Delete Staff Account?
                </h3>
                <p className={`text-xs mt-1 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                  This action cannot be undone. Permanently deleting this account will erase their personal staff profile details, login credentials, and personal activity history.
                </p>
              </div>
            </div>

            <div className={`rounded-xl border p-3.5 space-y-1.5 text-xs ${
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#060c18] border-white/10'
            }`}>
              <div><span className={isLight ? 'text-slate-500' : 'text-slate-400'}>Name:</span> <strong className={modalTitleCls}>{pendingDeleteEmployee.fullName}</strong></div>
              <div><span className={isLight ? 'text-slate-500' : 'text-slate-400'}>Employee ID:</span> <strong className={`font-mono ${isLight ? 'text-amber-700' : 'text-amber-300'}`}>{pendingDeleteEmployee.employeeCode || `USR-${pendingDeleteEmployee.id}`}</strong></div>
              <div><span className={isLight ? 'text-slate-500' : 'text-slate-400'}>Role:</span> <strong className={modalTitleCls}>{ROLE_DISPLAY[pendingDeleteEmployee.role] || pendingDeleteEmployee.role}</strong></div>
              <div><span className={isLight ? 'text-slate-500' : 'text-slate-400'}>Department:</span> <strong className={modalTitleCls}>{pendingDeleteEmployee.departmentName || '—'}</strong></div>
            </div>

            <p className={`rounded-xl border p-3 text-[11px] leading-relaxed ${
              isLight
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
            }`}>
              Shared hotel data — including rooms, guest stays, bookings, folios, requests, and all other staff accounts — will remain completely intact.
            </p>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingEmployee}
                onClick={() => setPendingDeleteEmployee(null)}
                className={modalCancelBtnCls}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingEmployee}
                onClick={() => void handleConfirmDeleteEmployee()}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50 cursor-pointer"
              >
                {deletingEmployee ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Reset Password Confirmation Modal */}
      {pendingResetEmployee && typeof document !== 'undefined' && createPortal(
        <div
          onClick={dismissOutside(() => !resettingPassword && setPendingResetEmployee(null))}
          className={modalBackdropCls}
        >
          <div className={`w-full max-w-sm rounded-3xl border p-6 shadow-2xl space-y-4 ${
            isLight
              ? 'border-amber-300 bg-[#ffffff] text-slate-900'
              : 'border-amber-500/35 bg-[#0b1326] text-slate-100'
          }`}>
            <div className="flex items-start gap-3">
              <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                isLight
                  ? 'bg-amber-50 border-amber-200 text-amber-600'
                  : 'bg-amber-500/15 border-amber-500/30 text-amber-400'
              }`}>
                <KeyRound className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className={`text-base font-serif font-bold ${modalTitleCls}`}>Confirm Password Reset</h3>
                <p className={`text-xs mt-1 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                  Are you sure you want to reset the password for <strong className={modalTitleCls}>{pendingResetEmployee.fullName}</strong> ({pendingResetEmployee.email})? A new temporary password will be generated and their active sessions will be signed out.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={resettingPassword}
                onClick={() => setPendingResetEmployee(null)}
                className={modalCancelBtnCls}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resettingPassword}
                onClick={() => void handleResetPassword(pendingResetEmployee)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-50 cursor-pointer"
              >
                {resettingPassword ? 'Resetting...' : 'Confirm Reset'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* One-Time Temporary Password Modal */}
      {tempCredModal && typeof document !== 'undefined' && createPortal(
        <div onClick={dismissOutside(() => setTempCredModal(null))} className={modalBackdropCls}>
          <div className={`w-full max-w-md rounded-3xl border p-6 shadow-2xl space-y-4 ${
            isLight
              ? 'border-amber-400/60 bg-[#ffffff] text-slate-900'
              : 'border-amber-500/40 bg-[#0b1326] text-slate-100'
          }`}>
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${
                isLight
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                  : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
              }`}>
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className={`text-base font-serif font-bold ${modalTitleCls}`}>{tempCredModal.title}</h3>
                <p className={`text-[11px] ${isLight ? 'text-amber-700' : 'text-amber-300'}`}>
                  Displayed ONCE only. Stored as a BCrypt hash — cannot be retrieved later.
                </p>
              </div>
            </div>

            <div className={`rounded-xl border p-4 space-y-2 text-xs ${
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#060c18] border-white/10'
            }`}>
              <div><span className={isLight ? 'text-slate-500' : 'text-slate-400'}>Name:</span> <strong className={modalTitleCls}>{tempCredModal.employee.fullName}</strong></div>
              <div><span className={isLight ? 'text-slate-500' : 'text-slate-400'}>Employee ID:</span> <strong className={`font-mono ${isLight ? 'text-amber-700' : 'text-amber-300'}`}>{tempCredModal.employee.employeeCode}</strong></div>
              <div><span className={isLight ? 'text-slate-500' : 'text-slate-400'}>Role:</span> <strong className={modalTitleCls}>{ROLE_DISPLAY[tempCredModal.employee.role]}</strong></div>
              {tempCredModal.employee.departmentName && (
                <div><span className={isLight ? 'text-slate-500' : 'text-slate-400'}>Department:</span> <strong className={isLight ? 'text-sky-700' : 'text-sky-300'}>{tempCredModal.employee.departmentName}</strong></div>
              )}
              <div><span className={isLight ? 'text-slate-500' : 'text-slate-400'}>Email:</span> <strong className={`font-mono ${modalTitleCls}`}>{tempCredModal.employee.email}</strong></div>

              <div className={`pt-2 border-t flex items-center justify-between gap-2 ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
                <div>
                  <span className={`block ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Temporary Password:</span>
                  <code className={`text-sm font-mono font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>{tempCredModal.temporaryPassword}</code>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await copyHotelLoginUrl(tempCredModal.temporaryPassword);
                    setCopiedPass(true);
                    setTimeout(() => setCopiedPass(false), 2000);
                  }}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    isLight
                      ? 'bg-slate-200/80 hover:bg-slate-200 text-slate-800'
                      : 'bg-white/10 hover:bg-white/15 text-[#ffffff]'
                  }`}
                >
                  {copiedPass ? <Check className={`w-3.5 h-3.5 ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`} /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedPass ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setTempCredModal(null)}
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {toast && (
        <div className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl border text-xs font-medium ${
          isLight
            ? 'bg-[#ffffff] border-amber-400/60 text-amber-800 shadow-xl'
            : 'bg-[#0c1424]/95 border-amber-500/30 text-amber-200 shadow-2xl'
        }`}>
          {toast}
        </div>
      )}
    </div>
  );
}
