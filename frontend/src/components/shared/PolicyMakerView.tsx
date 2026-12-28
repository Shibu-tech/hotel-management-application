'use client';

import { dismissOutside, useGmPopup } from '../executive/GmNavigation';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { RichTextPolicyEditor, isPolicyHtmlEmpty } from '@/components/shared/RichTextPolicyEditor';
import { PolicyHtmlRenderer } from '@/components/shared/RolePolicyViewer';
import {
  createGmPolicy,
  createHotelStaffPolicy,
  deleteGmPolicy,
  deleteHotelStaffPolicy,
  listGmPolicies,
  listHotelStaffPolicies,
  reorderGmPolicies,
  reorderHotelStaffPolicies,
  updateGmPolicy,
  updateHotelStaffPolicy,
  type RolePolicyDto,
  type StaffPolicyTargetRole,
} from '@/lib/rolePoliciesApi';
import { cn } from '@/lib/utils';
import { useDemo } from '@/lib/store';
import { fetchHotelEmployees, type EmployeeRecord } from '@/lib/hotelEmployeesApi';

const STAFF_ROLES: { id: StaffPolicyTargetRole; label: string; hasDept: boolean }[] = [
  { id: 'FRONT_DESK', label: 'Front Desk', hasDept: false },
  { id: 'SUPERVISOR', label: 'Supervisor', hasDept: true },
  { id: 'FULFILLER', label: 'Task Fulfiller', hasDept: true },
];

const FIXED_DEPARTMENTS = ['Housekeeping', 'Dining', 'Maintenance', 'Spa'];

interface PolicyMakerViewProps {
  mode: 'admin' | 'gm';
  hotelSlug?: string;
  hotels?: Array<{ id: number; name: string; slug: string }>;
  isLight?: boolean;
}

export function PolicyMakerView({
  mode,
  hotelSlug,
  hotels = [],
  isLight: isLightProp,
}: PolicyMakerViewProps) {
  const { state } = useDemo();
  const isLight = isLightProp !== undefined ? isLightProp : state.theme === 'light';
  const [policies, setPolicies] = useState<RolePolicyDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [adminHotelFilter, setAdminHotelFilter] = useState<string>('all'); // 'all' | 'global' | hotelId
  const [gmRoleFilter, setGmRoleFilter] = useState<StaffPolicyTargetRole>('FRONT_DESK');
  const [gmDeptFilter, setGmDeptFilter] = useState<string>('all');

  // Editor state
  const [editorOpen, setEditorOpen] = useGmPopup('policyEditor', false, saving);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [contentHtml, setContentHtml] = useState('');
  const [published, setPublished] = useState(true);
  const [targetHotelId, setTargetHotelId] = useState<string>('global');
  const [targetRole, setTargetRole] = useState<StaffPolicyTargetRole>('FRONT_DESK');
  const [targetDept, setTargetDept] = useState<string>('all');
  const [previewMode, setPreviewMode] = useState(false);

  const [pendingDelete, setPendingDelete] = useGmPopup<RolePolicyDto | null>('policyDelete', null, saving);
  const [pendingStatusToggle, setPendingStatusToggle] = useState<RolePolicyDto | null>(null);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [selectedPolicy, setSelectedPolicy] = useState<RolePolicyDto | null>(null);
  const [hotelStaff, setHotelStaff] = useState<EmployeeRecord[]>([]);

  useEffect(() => {
    if (mode !== 'gm' || !hotelSlug) { setHotelStaff([]); return; }
    let active = true;
    fetchHotelEmployees(hotelSlug).then((rows) => { if (active) setHotelStaff(rows.filter((row) => row.active)); })
      .catch(() => { if (active) setHotelStaff([]); });
    return () => { active = false; };
  }, [mode, hotelSlug]);

  const activeStaffTargets = mode === 'admin' ? [] : STAFF_ROLES.flatMap((role) => {
    if (role.id === 'FRONT_DESK') return hotelStaff.some((s) => s.role === role.id) ? [role] : [];
    const depts = Array.from(new Set(hotelStaff
      .filter((s) => s.role === role.id && s.departmentName)
      .map((s) => s.departmentName!.trim())
      .filter((d) => !(role.id === 'FULFILLER' && /^(dining|food|f&b)/i.test(d))
        && !(role.id === 'SUPERVISOR' && /^(spa|wellness)/i.test(d)))));
    return depts.length ? [role] : [];
  });
  const policyRoles = mode === 'gm' ? activeStaffTargets : STAFF_ROLES;

  // Keep gmRoleFilter synced to an available active role (e.g. when no Front Desk staff exists yet)
  useEffect(() => {
    if (mode !== 'gm' || policyRoles.length === 0) return;
    if (!policyRoles.some((r) => r.id === gmRoleFilter)) {
      setGmRoleFilter(policyRoles[0].id);
      setGmDeptFilter('all');
    }
  }, [mode, policyRoles, gmRoleFilter]);
  const availableDepartments = (role: StaffPolicyTargetRole) => role === 'FRONT_DESK' ? [] : Array.from(new Set(hotelStaff
    .filter((s) => s.active && s.role === role && s.departmentName)
    .map((s) => s.departmentName!.trim())
    .filter((d) => !(role === 'FULFILLER' && /^(dining|food|f&b)/i.test(d))
      && !(role === 'SUPERVISOR' && /^(spa|wellness)/i.test(d)))));

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3000);
  }, []);

  const loadPolicies = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (mode === 'admin') {
        const hid =
          adminHotelFilter !== 'all' && adminHotelFilter !== 'global'
            ? Number(adminHotelFilter)
            : null;
        const rows = await listGmPolicies(hid);
        setPolicies(
          adminHotelFilter === 'global' ? rows.filter((r) => r.hotelId === null) : rows,
        );
      } else if (hotelSlug) {
        const rows = await listHotelStaffPolicies(
          hotelSlug,
          gmRoleFilter,
          gmRoleFilter === 'FRONT_DESK' || gmDeptFilter === 'all' ? null : gmDeptFilter,
        );
        setPolicies(rows);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load policies.');
    } finally {
      setLoading(false);
    }
  }, [mode, adminHotelFilter, hotelSlug, gmRoleFilter, gmDeptFilter]);

  useEffect(() => {
    void loadPolicies();
  }, [loadPolicies]);

  function openNewEditor() {
    setEditingId(null);
    setTitle('');
    setContentHtml('');
    setPublished(true);
    setPreviewMode(false);
    setTargetHotelId(
      adminHotelFilter !== 'all' && adminHotelFilter !== 'global' ? adminHotelFilter : 'global',
    );
    setTargetRole(
      mode === 'gm' && policyRoles.length > 0 && !policyRoles.some((r) => r.id === gmRoleFilter)
        ? policyRoles[0].id
        : gmRoleFilter,
    );
    setTargetDept(gmRoleFilter === 'FRONT_DESK' ? 'all' : gmDeptFilter);
    setError(null);
    setEditorOpen(true);
  }

  function openEditEditor(p: RolePolicyDto) {
    setEditingId(p.id);
    setTitle(p.title);
    setContentHtml(p.contentHtml);
    setPublished(p.published);
    setPreviewMode(false);
    setTargetHotelId(p.hotelId ? String(p.hotelId) : 'global');
    if (p.targetRole !== 'GENERAL_MANAGER') {
      setTargetRole(p.targetRole);
      setTargetDept(p.departmentName || 'all');
    }
    setError(null);
    setEditorOpen(true);
  }

  async function handleSave() {
    if (mode === 'gm') {
      if (policyRoles.length === 0) {
        setError('Create an active staff role (Front Desk, Supervisor, or Task Fulfiller) in Staff & RBAC Accounts first.');
        return;
      }
      if (!targetRole || !policyRoles.some((r) => r.id === targetRole)) {
        setError('Please select a valid role before saving.');
        return;
      }
    }
    if (!title.trim()) {
      setError('Policy title is required. Please enter a title before saving.');
      return;
    }
    if (isPolicyHtmlEmpty(contentHtml)) {
      setError('Policy content cannot be empty. Please write your policy details before saving.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (mode === 'admin') {
        const payload = {
          hotelId: targetHotelId === 'global' ? null : Number(targetHotelId),
          title: title.trim(),
          contentHtml,
          published,
        };
        if (editingId) {
          const updated = await updateGmPolicy(editingId, payload);
          if (selectedPolicy?.id === editingId) setSelectedPolicy(updated);
          showNotice('General Manager policy updated.');
        } else {
          await createGmPolicy(payload);
          showNotice('General Manager policy published.');
        }
      } else if (hotelSlug) {
        const payload = {
          targetRole,
          departmentName: targetRole === 'FRONT_DESK' || targetDept === 'all' ? null : targetDept,
          title: title.trim(),
          contentHtml,
          published,
        };
        if (editingId) {
          const updated = await updateHotelStaffPolicy(hotelSlug, editingId, payload);
          if (selectedPolicy?.id === editingId) setSelectedPolicy(updated);
          showNotice('Role policy updated.');
        } else {
          await createHotelStaffPolicy(hotelSlug, payload);
          showNotice('Role policy published.');
        }
      }
      setEditorOpen(false);
      await loadPolicies();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save policy.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmTogglePublished() {
    if (!pendingStatusToggle) return;
    const p = pendingStatusToggle;
    setTogglingStatus(true);
    try {
      if (mode === 'admin') {
        await updateGmPolicy(p.id, {
          hotelId: p.hotelId,
          title: p.title,
          contentHtml: p.contentHtml,
          published: !p.published,
        });
      } else if (hotelSlug) {
        await updateHotelStaffPolicy(hotelSlug, p.id, {
          targetRole: p.targetRole,
          departmentName: p.departmentName,
          title: p.title,
          contentHtml: p.contentHtml,
          published: !p.published,
        });
      }
      showNotice(!p.published ? 'Policy published.' : 'Policy moved to Draft.');
      if (selectedPolicy?.id === p.id) {
        setSelectedPolicy({ ...selectedPolicy, published: !p.published });
      }
      setPendingStatusToggle(null);
      await loadPolicies();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update policy status.');
    } finally {
      setTogglingStatus(false);
    }
  }

  async function handleMove(index: number, delta: -1 | 1) {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= policies.length) return;
    const reordered = [...policies];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(nextIdx, 0, moved);
    setPolicies(reordered);
    try {
      const ids = reordered.map((r) => r.id);
      if (mode === 'admin') {
        await reorderGmPolicies(ids);
      } else if (hotelSlug) {
        await reorderHotelStaffPolicies(hotelSlug, ids);
      }
    } catch {
      await loadPolicies();
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    try {
      if (mode === 'admin') {
        await deleteGmPolicy(pendingDelete.id);
      } else if (hotelSlug) {
        await deleteHotelStaffPolicy(hotelSlug, pendingDelete.id);
      }
      if (selectedPolicy?.id === pendingDelete.id) {
        setSelectedPolicy(null);
      }
      setPendingDelete(null);
      showNotice('Policy deleted.');
      await loadPolicies();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete policy.');
    }
  }

  return (
    <div className="space-y-4">
      {/* Row 1: Single horizontal row — Role Filter Pills (Left) + New Policy Button (Far Right) */}
      <div className="space-y-2">
        <div className="flex w-full flex-nowrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto no-scrollbar">
            {mode === 'admin' ? (
              <select
                value={adminHotelFilter}
                onChange={(e) => setAdminHotelFilter(e.target.value)}
                className={cn(
                  'rounded-xl border px-3 py-2 text-xs font-semibold outline-none shrink-0',
                  isLight
                    ? 'border-slate-300 bg-[#ffffff] text-[#0f172a]'
                    : 'border-white/10 bg-[#0f172a] text-[#ffffff]',
                )}
                style={isLight ? { backgroundColor: '#ffffff', color: '#0f172a' } : undefined}
              >
                <option value="all">All Scopes (Global + Hotels)</option>
                <option value="global">Global Only (All GMs)</option>
                {hotels.map((h) => (
                  <option key={h.id} value={String(h.id)}>
                    {h.name} (Global + Hotel)
                  </option>
                ))}
              </select>
            ) : (
              policyRoles.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setGmRoleFilter(r.id);
                    if (!r.hasDept) setGmDeptFilter('all');
                  }}
                  className={cn(
                    'rounded-xl border px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold transition cursor-pointer shrink-0 whitespace-nowrap',
                    gmRoleFilter === r.id
                      ? isLight
                        ? 'border-amber-400 bg-[#fef3c7] text-[#78350f] font-bold shadow-xs'
                        : 'border-amber-400/60 bg-amber-400/15 text-amber-300'
                      : isLight
                        ? 'border-slate-300 bg-[#ffffff] text-[#334155] hover:bg-slate-50 hover:text-[#0f172a]'
                        : 'border-white/10 bg-[#121a2e] text-mist-300 hover:text-[#ffffff]',
                  )}
                >
                  {r.label}
                </button>
              ))
            )}
          </div>

          <button
            type="button"
            onClick={openNewEditor}
            disabled={mode === 'gm' && policyRoles.length === 0}
            className="inline-flex shrink-0 items-center justify-center gap-1 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0f172a] font-bold text-[11px] sm:text-xs px-2.5 sm:px-4 py-1.5 sm:py-2 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-xs whitespace-nowrap"
            title={mode === 'gm' && policyRoles.length === 0 ? 'Create a staff role first in Staff & RBAC Accounts' : 'Create new policy'}
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span>New Policy</span>
          </button>
        </div>

        {/* Row 2: Secondary Department Filter (shown below when Supervisor / Fulfiller selected) */}
        {mode !== 'admin' && gmRoleFilter !== 'FRONT_DESK' && (
          <div className="flex items-center">
            <select
              value={gmDeptFilter}
              onChange={(e) => setGmDeptFilter(e.target.value)}
              className={cn(
                'rounded-xl border px-3 py-1.5 text-xs font-semibold outline-none',
                isLight
                  ? 'border-slate-300 bg-[#ffffff] text-[#0f172a]'
                  : 'border-white/10 bg-[#0f172a] text-[#ffffff]',
              )}
              style={isLight ? { backgroundColor: '#ffffff', color: '#0f172a' } : undefined}
            >
              <option value="all">All Departments</option>
              {(mode === 'gm' ? availableDepartments(gmRoleFilter) : FIXED_DEPARTMENTS).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {notice && (
        <div className={cn(
          'rounded-xl border px-3.5 py-2 text-xs font-semibold',
          isLight
            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
            : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
        )}>
          {notice}
        </div>
      )}
      {error && !editorOpen && (
        <div className={cn(
          'rounded-xl border px-3.5 py-2 text-xs font-semibold flex items-center gap-2',
          isLight
            ? 'border-rose-300 bg-rose-50 text-rose-700'
            : 'border-rose-500/30 bg-rose-500/10 text-rose-300',
        )}>
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Policy Cards Grid (always visible underneath centered detail modal) */}
      {loading ? (
        <div className={cn('rounded-2xl border p-8 text-center text-xs', isLight ? 'border-slate-200 text-slate-500' : 'border-white/10 text-mist-400')}>
          Loading policies...
        </div>
      ) : mode === 'gm' && policyRoles.length === 0 ? (
        <div className={cn('rounded-2xl border border-dashed p-10 text-center space-y-2', isLight ? 'border-slate-300 bg-slate-50' : 'border-white/15 bg-white/[0.02]')}>
          <p className={cn('text-sm font-semibold', isLight ? 'text-slate-700' : 'text-white')}>
            No active staff roles created yet
          </p>
          <p className={cn('text-xs', isLight ? 'text-slate-500' : 'text-mist-400')}>
            Create a Front Desk, Supervisor, or Task Fulfiller account in Staff &amp; RBAC Accounts first. Created roles will automatically appear here for policy assignment.
          </p>
        </div>
      ) : policies.length === 0 ? (
        <div className={cn('rounded-2xl border border-dashed p-10 text-center space-y-2', isLight ? 'border-slate-300 bg-[#ffffff]' : 'border-white/15 bg-white/[0.02]')}>
          <p className={cn('text-sm font-semibold', isLight ? 'text-slate-800' : 'text-[#ffffff]')}>
            No policies created yet
          </p>
          <p className={cn('text-xs', isLight ? 'text-slate-500' : 'text-mist-400')}>
            While empty, the &ldquo;Service Policies &amp; Authority&rdquo; card stays hidden from this role&apos;s Profile Dropdown.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {policies.map((p, idx) => (
            <div
              key={p.id}
              onClick={() => setSelectedPolicy(p)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedPolicy(p);
                }
              }}
              className={cn(
                'rounded-2xl border p-4 flex flex-col justify-between gap-3 transition cursor-pointer group shadow-xs',
                isLight
                  ? 'border-slate-200 hover:border-amber-400 hover:shadow-md'
                  : 'border-white/10 hover:border-amber-400/50',
                !p.published && 'opacity-80',
              )}
              style={{
                backgroundColor: isLight ? '#ffffff' : '#0f172a',
                color: isLight ? '#0f172a' : '#ffffff',
              }}
            >
              <div className="space-y-2 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={cn(
                      'rounded-md px-2 py-0.5 text-[10px] font-semibold border truncate max-w-[80%]',
                      isLight
                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                        : 'bg-amber-500/10 text-amber-300 border-amber-500/20',
                    )}
                  >
                    {mode === 'admin'
                      ? p.hotelName || 'Global (All GMs)'
                      : `${STAFF_ROLES.find((r) => r.id === p.targetRole)?.label || p.targetRole}${p.departmentName ? ` · ${p.departmentName}` : ''}`}
                  </span>
                  <ChevronRight
                    className={cn(
                      'h-4 w-4 shrink-0 transition group-hover:translate-x-0.5',
                      isLight ? 'text-slate-400 group-hover:text-amber-700' : 'text-mist-400 group-hover:text-amber-300',
                    )}
                  />
                </div>
                <h3 className={cn('text-sm font-bold line-clamp-2', isLight ? 'text-slate-900' : 'text-white')}>
                  {p.title}
                </h3>
              </div>

              <div
                className={cn(
                  'flex items-center justify-between gap-2 pt-2.5 border-t',
                  isLight ? 'border-slate-100' : 'border-white/10',
                )}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPendingStatusToggle(p);
                  }}
                  title={p.published ? 'Click to move to Draft' : 'Click to Publish'}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase border transition cursor-pointer',
                    p.published
                      ? isLight
                        ? 'bg-[#ecfdf5] text-[#047857] border-[#a7f3d0] hover:bg-[#d1fae5]'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                      : isLight
                        ? 'bg-[#f1f5f9] text-[#475569] border-[#cbd5e1] hover:bg-[#e2e8f0]'
                        : 'bg-slate-500/15 text-slate-300 border-slate-500/30 hover:bg-slate-500/25',
                  )}
                >
                  {p.published ? <Eye className="h-3 w-3 shrink-0" /> : <EyeOff className="h-3 w-3 shrink-0" />}
                  <span>{p.published ? 'Published' : 'Draft'}</span>
                </button>

                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => void handleMove(idx, -1)}
                    disabled={idx === 0}
                    className={cn('p-1 rounded-lg border transition cursor-pointer disabled:opacity-30', isLight ? 'border-slate-200 text-slate-600 hover:bg-slate-100' : 'border-white/10 text-mist-300 hover:bg-white/10')}
                    title="Move up"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleMove(idx, 1)}
                    disabled={idx === policies.length - 1}
                    className={cn('p-1 rounded-lg border transition cursor-pointer disabled:opacity-30', isLight ? 'border-slate-200 text-slate-600 hover:bg-slate-100' : 'border-white/10 text-mist-300 hover:bg-white/10')}
                    title="Move down"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditEditor(p)}
                    className={cn('p-1 rounded-lg border transition cursor-pointer', isLight ? 'border-slate-200 text-slate-600 hover:bg-slate-100' : 'border-white/10 text-mist-300 hover:bg-white/10')}
                    title="Edit policy"
                  >
                    <Edit3 className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(p)}
                    className={cn('p-1 rounded-lg border transition cursor-pointer', isLight ? 'border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100' : 'border-rose-500/30 text-rose-400 hover:bg-rose-500/15')}
                    title="Delete policy"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Centered Floating Policy Detail Modal with Full-Screen Backdrop Blur */}
      {selectedPolicy && !editorOpen && typeof document !== 'undefined' && createPortal(
        <div
          onClick={dismissOutside(() => setSelectedPolicy(null))}
          className="fixed inset-0 z-[1050] flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-md animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          aria-label={selectedPolicy.title}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'w-full max-w-2xl max-h-[88vh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden',
              isLight ? 'border-slate-200' : 'border-white/15',
            )}
            style={{
              backgroundColor: isLight ? '#ffffff' : '#0f172a',
              color: isLight ? '#0f172a' : '#ffffff',
            }}
          >
            {/* Modal Header */}
            <div
              className={cn(
                'flex items-start justify-between gap-3 px-5 py-4 border-b shrink-0',
                isLight ? 'border-slate-200 bg-[#f8fafc]' : 'border-white/10 bg-white/[0.02]',
              )}
            >
              <div className="min-w-0 space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={cn(
                      'rounded-md px-2 py-0.5 text-[10px] font-semibold border',
                      isLight
                        ? 'bg-[#fffbeb] text-[#92400e] border-[#fcd34d]'
                        : 'bg-amber-500/10 text-amber-300 border-amber-500/25',
                    )}
                  >
                    {mode === 'admin'
                      ? selectedPolicy.hotelName || 'Global (All GMs)'
                      : `${STAFF_ROLES.find((r) => r.id === selectedPolicy.targetRole)?.label || selectedPolicy.targetRole}${selectedPolicy.departmentName ? ` · ${selectedPolicy.departmentName}` : ''}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPendingStatusToggle(selectedPolicy)}
                    title={selectedPolicy.published ? 'Click to move to Draft' : 'Click to Publish'}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase border transition cursor-pointer',
                      selectedPolicy.published
                        ? isLight
                          ? 'bg-[#ecfdf5] text-[#047857] border-[#a7f3d0] hover:bg-[#d1fae5]'
                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                        : isLight
                          ? 'bg-[#f1f5f9] text-[#475569] border-[#cbd5e1] hover:bg-[#e2e8f0]'
                          : 'bg-slate-500/15 text-slate-300 border-slate-500/30 hover:bg-slate-500/25',
                    )}
                  >
                    {selectedPolicy.published ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                    <span>{selectedPolicy.published ? 'Published' : 'Draft'}</span>
                  </button>
                </div>
                <h3
                  className="text-base sm:text-lg font-bold leading-snug break-words"
                  style={{ color: isLight ? '#0f172a' : '#ffffff' }}
                >
                  {selectedPolicy.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPolicy(null)}
                aria-label="Close policy details"
                className={cn(
                  'p-1.5 rounded-xl border transition cursor-pointer shrink-0',
                  isLight
                    ? 'border-slate-200 bg-[#ffffff] text-[#475569] hover:bg-slate-100 hover:text-[#0f172a]'
                    : 'border-white/10 bg-white/[0.04] text-mist-300 hover:bg-white/10 hover:text-[#ffffff]',
                )}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
              <div
                className={cn(
                  'rounded-2xl border p-4 sm:p-5',
                  isLight ? 'border-slate-200' : 'border-white/10',
                )}
                style={{
                  backgroundColor: isLight ? '#f8fafc' : 'rgba(255, 255, 255, 0.03)',
                  color: isLight ? '#0f172a' : '#e2e8f0',
                }}
              >
                <PolicyHtmlRenderer html={selectedPolicy.contentHtml} isLight={isLight} />
              </div>
            </div>

            {/* Modal Footer Actions */}
            <div
              className={cn(
                'flex items-center justify-end gap-2 px-5 py-3.5 border-t shrink-0',
                isLight ? 'border-slate-200 bg-[#f8fafc]' : 'border-white/10 bg-white/[0.02]',
              )}
            >
              <button
                type="button"
                onClick={() => setPendingDelete(selectedPolicy)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer mr-auto',
                  isLight
                    ? 'border-rose-300 bg-[#fff1f2] text-[#be123c] hover:bg-rose-100'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20',
                )}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
              <button
                type="button"
                onClick={() => setPendingStatusToggle(selectedPolicy)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer',
                  isLight
                    ? 'border-slate-300 bg-[#ffffff] text-[#334155] hover:bg-slate-100'
                    : 'border-white/10 bg-white/[0.04] text-mist-200 hover:bg-white/10',
                )}
              >
                {selectedPolicy.published ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                <span>{selectedPolicy.published ? 'Move to Draft' : 'Publish'}</span>
              </button>
              <button
                type="button"
                onClick={() => openEditEditor(selectedPolicy)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0f172a] px-3.5 py-1.5 text-xs font-bold transition cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Edit Policy</span>
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Editor Modal */}
      {editorOpen && typeof document !== 'undefined' && createPortal(
        <div onClick={dismissOutside(() => !saving && setEditorOpen(false))} className="fixed inset-0 z-[1100] flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs">
          <div
            className={cn(
              'w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden',
              isLight ? 'border-slate-200' : 'border-white/15',
            )}
            style={{
              backgroundColor: isLight ? '#ffffff' : '#0f172a',
              color: isLight ? '#0f172a' : '#ffffff',
            }}
          >
            <div className={cn('flex items-center justify-between gap-3 px-5 py-4 border-b', isLight ? 'border-slate-200' : 'border-white/10')}>
              <h3 className="font-display text-base font-bold">
                {editingId ? 'Edit Policy' : 'Create Policy'}
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPublished((prev) => !prev)}
                  title={published ? 'Published — click to switch to Draft' : 'Draft — click to switch to Published'}
                  aria-label={published ? 'Status: Published. Click to switch to Draft' : 'Status: Draft. Click to switch to Published'}
                  aria-pressed={published}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer',
                    published
                      ? isLight
                        ? 'bg-[#ecfdf5] border-[#a7f3d0] text-[#047857] hover:bg-[#d1fae5]'
                        : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25'
                      : isLight
                        ? 'bg-[#f1f5f9] border-[#cbd5e1] text-[#475569] hover:bg-[#e2e8f0]'
                        : 'bg-slate-500/15 border-slate-500/30 text-slate-300 hover:bg-slate-500/25',
                  )}
                >
                  {published ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  <span className="hidden sm:inline">{published ? 'Published' : 'Draft'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  aria-label="Close modal"
                  className={cn('p-1.5 rounded-lg cursor-pointer transition', isLight ? 'text-slate-500 hover:bg-slate-100 hover:text-slate-900' : 'text-mist-400 hover:bg-white/10 hover:text-white')}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {mode === 'admin' ? (
                <div>
                  <label className={cn('block text-[11px] font-bold uppercase mb-1', isLight ? 'text-slate-500' : 'text-mist-400')}>
                    Target Scope
                  </label>
                  <select
                    value={targetHotelId}
                    onChange={(e) => setTargetHotelId(e.target.value)}
                    className={cn(
                      'w-full rounded-xl border px-3 py-2 text-xs outline-none',
                      isLight ? 'border-slate-300 bg-[#ffffff] text-slate-900' : 'border-white/10 bg-ink-950 text-[#ffffff]',
                    )}
                  >
                    <option value="global">Global (All General Managers)</option>
                    {hotels.map((h) => (
                      <option key={h.id} value={String(h.id)}>
                        {h.name} (GM Only)
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={cn('block text-[11px] font-bold uppercase mb-1', isLight ? 'text-slate-500' : 'text-mist-400')}>
                      Target Role
                    </label>
                    <select
                      value={targetRole}
                      onChange={(e) => {
                        const r = e.target.value as StaffPolicyTargetRole;
                        setTargetRole(r);
                        setTargetDept('all');
                      }}
                      className={cn(
                        'w-full rounded-xl border px-3 py-2 text-xs outline-none',
                        isLight ? 'border-slate-300 bg-[#ffffff] text-slate-900' : 'border-white/10 bg-ink-950 text-[#ffffff]',
                      )}
                    >
                      {policyRoles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {targetRole !== 'FRONT_DESK' && (
                    <div>
                      <label className={cn('block text-[11px] font-bold uppercase mb-1', isLight ? 'text-slate-500' : 'text-mist-400')}>
                        Department
                      </label>
                      <select
                        value={targetDept}
                        onChange={(e) => setTargetDept(e.target.value)}
                        className={cn(
                          'w-full rounded-xl border px-3 py-2 text-xs outline-none',
                          isLight ? 'border-slate-300 bg-[#ffffff] text-slate-900' : 'border-white/10 bg-ink-950 text-[#ffffff]',
                        )}
                      >
                        <option value="all">All Departments</option>
                        {(mode === 'gm' ? availableDepartments(targetRole) : FIXED_DEPARTMENTS).map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className={cn('block text-[11px] font-bold uppercase mb-1', isLight ? 'text-slate-500' : 'text-mist-400')}>
                  Policy Title *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Refund & Escalation Authority"
                  className={cn(
                    'w-full rounded-xl border px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-amber-400',
                    isLight ? 'border-slate-300 bg-[#ffffff] text-slate-900' : 'border-white/10 bg-ink-950 text-[#ffffff]',
                  )}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className={cn('text-[11px] font-bold uppercase', isLight ? 'text-slate-600' : 'text-mist-300')}>
                    Policy Content
                  </label>
                  <button
                    type="button"
                    onClick={() => setPreviewMode((p) => !p)}
                    className={cn(
                      'text-[11px] font-semibold cursor-pointer',
                      isLight ? 'text-amber-700 hover:text-amber-600' : 'text-amber-400 hover:text-amber-300',
                    )}
                  >
                    {previewMode ? 'Back to Editor' : 'Preview'}
                  </button>
                </div>
                {previewMode && (
                  <div className={cn('rounded-2xl border p-4 min-h-[200px]', isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-white/[0.03]')}>
                    <PolicyHtmlRenderer html={contentHtml} isLight={isLight} />
                  </div>
                )}
                <div hidden={previewMode}>
                  <RichTextPolicyEditor
                    value={contentHtml}
                    onChange={setContentHtml}
                    isLight={isLight}
                  />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className={cn(
                    'rounded-xl border px-3 py-2 text-xs font-semibold flex items-center gap-2',
                    isLight
                      ? 'border-rose-300 bg-rose-50 text-rose-700'
                      : 'border-rose-500/40 bg-rose-500/15 text-rose-300',
                  )}
                >
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
            </div>

            <div className={cn('flex items-center justify-end gap-2 px-5 py-3.5 border-t', isLight ? 'border-slate-200' : 'border-white/10')}>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className={cn('rounded-xl border px-4 py-2 text-xs font-semibold cursor-pointer', isLight ? 'border-slate-300 text-slate-700 hover:bg-slate-50' : 'border-white/10 text-mist-300')}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving}
                className="rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs px-4 py-2 cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Apply / Publish'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Published / Draft Status Toggle Confirmation Modal */}
      {pendingStatusToggle && typeof document !== 'undefined' && createPortal(
        <div
          onClick={dismissOutside(() => !togglingStatus && setPendingStatusToggle(null))}
          className="fixed inset-0 z-[1150] flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={pendingStatusToggle.published ? 'Move policy to Draft' : 'Publish policy'}
            className={cn(
              'w-full max-w-sm rounded-2xl border p-5 space-y-3 shadow-2xl',
              isLight ? 'border-slate-200' : 'border-white/15',
            )}
            style={{
              backgroundColor: isLight ? '#ffffff' : '#0f172a',
              color: isLight ? '#0f172a' : '#ffffff',
            }}
          >
            <div className="flex items-start gap-3">
              <div
                className={cn(
                  'grid h-9 w-9 shrink-0 place-items-center rounded-xl border',
                  pendingStatusToggle.published
                    ? isLight
                      ? 'bg-[#f1f5f9] border-[#cbd5e1] text-[#475569]'
                      : 'bg-slate-500/15 border-slate-500/30 text-slate-300'
                    : isLight
                      ? 'bg-[#ecfdf5] border-[#a7f3d0] text-[#047857]'
                      : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300',
                )}
              >
                {pendingStatusToggle.published ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </div>
              <div className="min-w-0">
                <h4 className="text-sm font-bold">
                  {pendingStatusToggle.published ? 'Move to Draft?' : 'Publish Policy?'}
                </h4>
                <p className={cn('text-xs mt-1 leading-relaxed', isLight ? 'text-[#475569]' : 'text-mist-300')}>
                  {pendingStatusToggle.published
                    ? `Switching "${pendingStatusToggle.title}" to Draft will hide it from the assigned staff portal(s).`
                    : `Switching "${pendingStatusToggle.title}" to Published will make it immediately visible to the assigned staff portal(s).`}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={togglingStatus}
                onClick={() => setPendingStatusToggle(null)}
                className={cn(
                  'rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer',
                  isLight ? 'border-slate-300 text-[#334155] hover:bg-slate-50' : 'border-white/10 text-mist-200 hover:bg-white/5',
                )}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={togglingStatus}
                onClick={() => void handleConfirmTogglePublished()}
                className={cn(
                  'rounded-xl px-3.5 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-60',
                  pendingStatusToggle.published
                    ? isLight
                      ? 'bg-[#334155] hover:bg-[#1e293b] text-[#ffffff]'
                      : 'bg-slate-600 hover:bg-slate-500 text-[#ffffff]'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-[#0f172a]',
                )}
              >
                {togglingStatus
                  ? 'Updating...'
                  : pendingStatusToggle.published
                    ? 'Move to Draft'
                    : 'Publish'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Delete Confirmation Modal */}
      {pendingDelete && typeof document !== 'undefined' && createPortal(
        <div onClick={dismissOutside(() => !saving && setPendingDelete(null))} className="fixed inset-0 z-[1100] flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs">
          <div className={cn('w-full max-w-sm rounded-2xl border p-5 space-y-3', isLight ? 'border-slate-200 bg-[#ffffff] text-slate-900' : 'border-white/15 bg-ink-900 text-[#ffffff]')}>
            <h4 className="text-sm font-bold">Delete &ldquo;{pendingDelete.title}&rdquo;?</h4>
            <p className={cn('text-xs', isLight ? 'text-slate-500' : 'text-mist-400')}>
              This immediately removes the policy from the target role&apos;s Profile Dropdown Popover.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className={cn('rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer', isLight ? 'border-slate-300 text-slate-700 hover:bg-slate-50' : 'border-white/10')}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="rounded-xl bg-rose-600 hover:bg-rose-500 text-[#ffffff] px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
