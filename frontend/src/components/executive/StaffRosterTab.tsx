'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  fetchHotelDepartments,
  fetchHotelEmployeeRoles,
  fetchHotelEmployees,
  resetHotelEmployeePassword,
  toggleHotelEmployeeStatus,
  updateHotelEmployee,
  updateHotelEmployeeRoles,
  type DepartmentRecord,
  type EmployeeRecord,
  type HotelRoleOption,
} from '@/lib/hotelEmployeesApi';
import { copyHotelLoginUrl } from '@/lib/hotelQrApi';
import { useDemo } from '@/lib/store';

type AssignableRole = 'FRONT_DESK' | 'SUPERVISOR' | 'FULFILLER';
type FixedDeptKey = 'housekeeping' | 'dining' | 'maintenance' | 'spa';

const FIXED_DEPARTMENTS: Array<{ key: FixedDeptKey; label: string }> = [
  { key: 'housekeeping', label: 'Housekeeping' },
  { key: 'dining', label: 'Dining' },
  { key: 'maintenance', label: 'Maintenance' },
  { key: 'spa', label: 'Spa' },
];

function normalizeDeptKey(name?: string | null): FixedDeptKey | null {
  if (!name) return null;
  const n = name.trim().toLowerCase();
  if (n.includes('house')) return 'housekeeping';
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
  const { currentHotelSlug, currentHotelName } = useDemo();

  // Authoritative hotel slug from authenticated backend session (fallback to current route slug for ADMIN)
  const hotelSlug = (user?.role === 'ADMIN' ? currentHotelSlug : user?.hotelSlug) || currentHotelSlug;
  const hotelLabel = user?.hotelName || currentHotelName || hotelSlug;

  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [hotelRoleOptions, setHotelRoleOptions] = useState<HotelRoleOption[]>(() =>
    ASSIGNABLE_ROLES.map((r) => ({ ...r, enabled: true })),
  );
  const [savingRoles, setSavingRoles] = useState(false);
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
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeRecord | null>(null);
  const [tempCredModal, setTempCredModal] = useState<TempCredentialModalState | null>(null);
  const [copiedPass, setCopiedPass] = useState(false);

  // Create Employee Form
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<AssignableRole>('FRONT_DESK');
  const [newDeptKey, setNewDeptKey] = useState<FixedDeptKey | ''>('');
  const [newInitialPass, setNewInitialPass] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [submittingCreate, setSubmittingCreate] = useState(false);

  // Edit Employee Form
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<AssignableRole>('FRONT_DESK');
  const [editDeptKey, setEditDeptKey] = useState<FixedDeptKey | ''>('');
  const [editError, setEditError] = useState<string | null>(null);
  const [submittingEdit, setSubmittingEdit] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3500);
  }, []);

  const loadData = useCallback(async () => {
    if (!hotelSlug) return;
    setRefreshing(true);
    setError(null);
    try {
      const [empList, deptList, roleList] = await Promise.all([
        fetchHotelEmployees(hotelSlug),
        fetchHotelDepartments(hotelSlug),
        fetchHotelEmployeeRoles(hotelSlug).catch(() =>
          ASSIGNABLE_ROLES.map((r) => ({ ...r, enabled: true })),
        ),
      ]);
      setEmployees(empList);
      setDepartments(deptList);
      if (roleList.length > 0) {
        setHotelRoleOptions(roleList);
        const firstEnabled = roleList.find((r) => r.enabled)?.value;
        if (firstEnabled) {
          setNewRole((prev) =>
            roleList.some((r) => r.value === prev && r.enabled) ? prev : firstEnabled,
          );
        }
      }
    } catch (err: unknown) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Failed to load staff roster.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [hotelSlug]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeDepartments = useMemo(() => departments.filter((d) => d.active), [departments]);
  const enabledRoleOptions = useMemo(
    () => hotelRoleOptions.filter((r) => r.enabled),
    [hotelRoleOptions],
  );

  const handleToggleHotelRole = async (roleValue: AssignableRole) => {
    if (!hotelSlug || savingRoles) return;
    const currentEnabled = enabledRoleOptions.map((r) => r.value);
    const isCurrentlyEnabled = currentEnabled.includes(roleValue);
    if (isCurrentlyEnabled && currentEnabled.length <= 1) {
      showToast('At least one employee role must remain enabled for the hotel.');
      return;
    }
    const nextEnabled = isCurrentlyEnabled
      ? currentEnabled.filter((r) => r !== roleValue)
      : [...currentEnabled, roleValue];

    setSavingRoles(true);
    try {
      const updated = await updateHotelEmployeeRoles(hotelSlug, nextEnabled);
      setHotelRoleOptions(updated);
      const firstActive = updated.find((r) => r.enabled)?.value;
      if (firstActive && !updated.some((r) => r.value === newRole && r.enabled)) {
        setNewRole(firstActive);
      }
      showToast('Updated permitted hotel roles for Add Employee.');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to update hotel role permissions.');
    } finally {
      setSavingRoles(false);
    }
  };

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
    setEditRole(emp.role as AssignableRole);
    setEditDeptKey(normalizeDeptKey(emp.departmentName) ?? '');
    setEditError(null);
  };

  const handleUpdateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmployee) return;
    setEditError(null);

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
        role: editRole,
        departmentId: resolvedDeptId,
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

  const handleResetPassword = async (emp: EmployeeRecord) => {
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

      setTempCredModal({
        title: 'Employee Password Reset',
        employee: res.employee,
        temporaryPassword: res.temporaryPassword,
      });
      showToast(`Reset temporary password for ${res.employee.fullName}.`);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to reset employee password.');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header & Action Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-3xl border border-white/10 bg-ink-900/80 p-6 backdrop-blur-xl shadow-xl">
        <div>
          <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
            <Users className="h-6 w-6 text-sky-400" />
            Staff Accounts & RBAC Governance
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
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
              const firstEnabled = enabledRoleOptions[0]?.value ?? 'FRONT_DESK';
              if (!enabledRoleOptions.some((r) => r.value === newRole)) {
                setNewRole(firstEnabled);
              }
              setAddModalOpen(true);
            }}
          >
            Add Employee
          </Button>
        </div>
      </div>

      {/* Hotel Chosen RBAC Roles Configuration (Persisted in Backend -> Controls Add/Edit Employee Dropdown) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-ink-900/50 px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-mist-400 flex items-center gap-1.5 mr-1">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
            Hotel Staff Roles (RBAC):
          </span>
          {hotelRoleOptions.map((r) => (
            <button
              key={r.value}
              type="button"
              disabled={savingRoles}
              onClick={() => handleToggleHotelRole(r.value)}
              className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold transition cursor-pointer inline-flex items-center gap-1.5 ${
                r.enabled
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/25'
                  : 'bg-white/5 border-white/10 text-mist-400 hover:bg-white/10'
              }`}
              title={r.enabled ? `Click to remove ${r.label} from employee dropdown` : `Click to allow ${r.label} in employee dropdown`}
            >
              <Check className={`w-3 h-3 ${r.enabled ? 'opacity-100 text-emerald-300' : 'opacity-25'}`} />
              <span>{r.label}</span>
            </button>
          ))}
        </div>
        <span className="text-[11px] text-mist-400">
          Selected roles appear in the Add Employee dropdown
        </span>
      </div>

      {/* Fixed Dashboard Departments Quick Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-ink-900/50 px-4 py-3 text-xs">
        <span className="font-semibold text-mist-400 flex items-center gap-1.5 mr-1">
          <Building2 className="w-3.5 h-3.5 text-amber-400" />
          Department Dashboards:
        </span>
        {FIXED_DEPARTMENTS.map((dept) => {
          const count = employees.filter((e) => normalizeDeptKey(e.departmentName) === dept.key).length;
          const active = deptFilter === dept.key;
          return (
            <button
              key={dept.key}
              type="button"
              onClick={() => {
                const next = active ? 'all' : dept.key;
                setDeptFilter(next);
                if (next !== 'all' && (roleFilter === 'FRONT_DESK' || roleFilter === 'GENERAL_MANAGER')) {
                  setRoleFilter('all');
                }
              }}
              className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold transition cursor-pointer ${
                active
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                  : 'bg-sky-500/10 border-sky-500/30 text-sky-200 hover:bg-sky-500/20'
              }`}
            >
              {dept.label} ({count})
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setDeptFilter((prev) => (prev === 'none' ? 'all' : 'none'))}
          className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold transition cursor-pointer ${
            deptFilter === 'none'
              ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
              : 'bg-white/5 border-white/15 text-mist-300 hover:bg-white/10'
          }`}
        >
          Front Desk / GM ({employees.filter((e) => !e.departmentName).length})
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Search & Filter Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-white/10 bg-ink-900/60 p-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-mist-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, employee code, email, or department..."
            className="w-full rounded-xl border border-white/10 bg-ink-950/70 py-2 pl-10 pr-4 text-xs text-white placeholder:text-mist-500 focus:outline-none focus:border-amber-400/50"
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
            className="rounded-xl border border-white/10 bg-ink-950/80 px-3 py-2 text-xs text-mist-200 focus:outline-none focus:border-amber-400/50 cursor-pointer"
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
            className="rounded-xl border border-white/10 bg-ink-950/80 px-3 py-2 text-xs text-mist-200 focus:outline-none focus:border-amber-400/50 cursor-pointer"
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
            className="rounded-xl border border-white/10 bg-ink-950/80 px-3 py-2 text-xs text-mist-200 focus:outline-none focus:border-amber-400/50 cursor-pointer"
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
              className="px-3 py-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-semibold text-amber-300 cursor-pointer transition"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Employees Table */}
      <div className="rounded-3xl border border-white/10 bg-ink-900/80 overflow-hidden shadow-xl backdrop-blur-xl">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 bg-white/[0.02] text-mist-400">
                <th className="p-4 font-semibold">Employee ID</th>
                <th className="p-4 font-semibold">Employee</th>
                <th className="p-4 font-semibold">Role</th>
                <th className="p-4 font-semibold">Department</th>
                <th className="p-4 font-semibold text-center">Status</th>
                <th className="p-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-mist-300">
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-12 text-center text-mist-400">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-amber-400" />
                    Loading employee directory from PostgreSQL...
                  </td>
                </tr>
              ) : filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-12 text-center text-mist-400">
                    No employees found for this hotel. Click &ldquo;Add Employee&rdquo; to create Front Desk, Supervisor, or Fulfiller accounts.
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => {
                  const isProtectedRole = emp.role === 'GENERAL_MANAGER' || emp.role === 'ADMIN';
                  return (
                    <tr key={emp.id} className="hover:bg-white/[0.02] transition">
                      <td className="p-4 font-mono font-bold text-amber-300">
                        {emp.employeeCode || `USR-${emp.id}`}
                      </td>
                      <td className="p-4">
                        <span className="font-bold text-white block text-sm">{emp.fullName}</span>
                        <span className="text-[11px] font-mono text-mist-400 block">{emp.email}</span>
                      </td>
                      <td className="p-4">
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-semibold text-white">
                          <ShieldCheck className="h-3.5 w-3.5 text-amber-300" />
                          <span>{ROLE_DISPLAY[emp.role] || emp.role}</span>
                        </span>
                      </td>
                      <td className="p-4">
                        {emp.departmentName ? (
                          <span className="px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-500/25 text-sky-200 font-medium">
                            {emp.departmentName}
                          </span>
                        ) : (
                          <span className="text-mist-500">—</span>
                        )}
                      </td>
                      <td className="p-4 text-center">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${emp.active
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                            }`}
                        >
                          {emp.active ? 'Active' : 'Disabled'}
                        </span>
                        {emp.mustChangePassword && (
                          <span className="block text-[10px] text-amber-300 mt-1">
                            Password change pending
                          </span>
                        )}
                      </td>
                      <td className="p-4">
                        {isProtectedRole ? (
                          <div className="text-right text-[11px] text-mist-500">Hotel Owner / GM</div>
                        ) : (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(emp)}
                              title="Edit Employee"
                              className="p-2 rounded-lg border border-white/10 hover:border-sky-400/50 text-sky-300 hover:bg-sky-500/10 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleResetPassword(emp)}
                              title="Reset Temporary Password"
                              className="p-2 rounded-lg border border-white/10 hover:border-amber-400/50 text-amber-300 hover:bg-amber-500/10 cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleEmployeeStatus(emp)}
                              title={emp.active ? 'Disable Account' : 'Enable Account'}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${emp.active
                                  ? 'border-rose-500/30 text-rose-300 hover:bg-rose-500/15'
                                  : 'border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/15'
                                }`}
                            >
                              <Power className="w-3 h-3" />
                              <span>{emp.active ? 'Disable' : 'Enable'}</span>
                            </button>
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

      {/* Add Employee Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#0b1326] p-6 sm:p-7 shadow-2xl space-y-4 text-slate-100">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div>
                <h3 className="text-lg font-serif font-bold text-white">Add Hotel Employee</h3>
                <p className="text-xs text-slate-400">
                  Creates a verified PostgreSQL login account scoped strictly to {hotelLabel}.
                </p>
              </div>
              <button type="button" onClick={() => setAddModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {createError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateEmployee} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Rohan Mehta"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#060c18] border border-white/10 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Work Email *</label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="rohan.mehta@hotel.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#060c18] border border-white/10 text-sm text-white"
                />
              </div>

              <div className={roleNeedsDepartment(newRole) ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'grid grid-cols-1 gap-3'}>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Permitted Role *</label>
                  <select
                    aria-label="Permitted role for new employee"
                    value={newRole}
                    onChange={(e) => {
                      const nextRole = e.target.value as AssignableRole;
                      setNewRole(nextRole);
                      if (!roleNeedsDepartment(nextRole)) {
                        setNewDeptKey('');
                      }
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#060c18] border border-white/10 text-sm text-white"
                  >
                    {enabledRoleOptions.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>

                {roleNeedsDepartment(newRole) && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Department *
                    </label>
                    <select
                      value={newDeptKey}
                      required
                      onChange={(e) => setNewDeptKey(e.target.value as FixedDeptKey | '')}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#060c18] border border-white/10 text-sm text-white"
                    >
                      <option value="">Select department...</option>
                      {FIXED_DEPARTMENTS.map((d) => (
                        <option key={d.key} value={d.key}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Initial Temporary Password (Optional — leave blank to auto-generate)
                </label>
                <input
                  type="password"
                  minLength={8}
                  value={newInitialPass}
                  onChange={(e) => setNewInitialPass(e.target.value)}
                  placeholder="Min 8 chars, or leave blank for random password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#060c18] border border-white/10 text-sm text-white"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Stored with BCrypt hashing. Employee will be required to set a personal password on first login.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs border border-white/10 text-slate-300 cursor-pointer"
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
        </div>
      )}

      {/* Edit Employee Modal */}
      {editingEmployee && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#0b1326] p-6 shadow-2xl space-y-4 text-slate-100">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h3 className="text-base font-serif font-bold text-white">Edit Employee</h3>
              <button type="button" onClick={() => setEditingEmployee(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                {editError}
              </div>
            )}

            <form onSubmit={handleUpdateEmployee} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#060c18] border border-white/10 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Permitted Role *</label>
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
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#060c18] border border-white/10 text-sm text-white"
                >
                  {(enabledRoleOptions.some((r) => r.value === editRole)
                    ? enabledRoleOptions
                    : hotelRoleOptions.filter((r) => r.enabled || r.value === editRole)
                  ).map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              {roleNeedsDepartment(editRole) && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Department *
                  </label>
                  <select
                    value={editDeptKey}
                    required
                    onChange={(e) => setEditDeptKey(e.target.value as FixedDeptKey | '')}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#060c18] border border-white/10 text-sm text-white"
                  >
                    <option value="">Select department...</option>
                    {FIXED_DEPARTMENTS.map((d) => (
                      <option key={d.key} value={d.key}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditingEmployee(null)} className="px-4 py-2 rounded-xl text-xs border border-white/10 text-slate-300 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={submittingEdit} className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-500 text-slate-950 cursor-pointer">
                  {submittingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* One-Time Temporary Password Modal */}
      {tempCredModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl border border-amber-500/40 bg-[#0b1326] p-6 shadow-2xl space-y-4 text-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-serif font-bold text-white">{tempCredModal.title}</h3>
                <p className="text-[11px] text-amber-300">
                  Displayed ONCE only. Stored as a BCrypt hash — cannot be retrieved later.
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[#060c18] border border-white/10 p-4 space-y-2 text-xs">
              <div><span className="text-slate-400">Name:</span> <strong className="text-white">{tempCredModal.employee.fullName}</strong></div>
              <div><span className="text-slate-400">Employee ID:</span> <strong className="font-mono text-amber-300">{tempCredModal.employee.employeeCode}</strong></div>
              <div><span className="text-slate-400">Role:</span> <strong className="text-white">{ROLE_DISPLAY[tempCredModal.employee.role]}</strong></div>
              {tempCredModal.employee.departmentName && (
                <div><span className="text-slate-400">Department:</span> <strong className="text-sky-300">{tempCredModal.employee.departmentName}</strong></div>
              )}
              <div><span className="text-slate-400">Email:</span> <strong className="font-mono text-white">{tempCredModal.employee.email}</strong></div>

              <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                <div>
                  <span className="text-slate-400 block">Temporary Password:</span>
                  <code className="text-sm font-mono font-bold text-emerald-400">{tempCredModal.temporaryPassword}</code>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await copyHotelLoginUrl(tempCredModal.temporaryPassword);
                    setCopiedPass(true);
                    setTimeout(() => setCopiedPass(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold cursor-pointer"
                >
                  {copiedPass ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedPass ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setTempCredModal(null)}
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-amber-500 text-slate-950 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-[#0c1424]/95 border border-amber-500/30 text-amber-200 text-xs font-medium shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
