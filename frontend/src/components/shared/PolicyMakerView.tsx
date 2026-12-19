'use client';

import { dismissOutside, useGmPopup } from '../executive/GmNavigation';
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  ShieldCheck,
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
  isLight = false,
}: PolicyMakerViewProps) {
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
    if (!title.trim()) {
      setError('Please enter a policy title.');
      return;
    }
    if (isPolicyHtmlEmpty(contentHtml)) {
      setError('Please add policy content before publishing.');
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
          await updateGmPolicy(editingId, payload);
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
          await updateHotelStaffPolicy(hotelSlug, editingId, payload);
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

  async function handleTogglePublished(p: RolePolicyDto) {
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
      showNotice(!p.published ? 'Policy published.' : 'Policy hidden (draft).');
      await loadPolicies();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update policy status.');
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
      setPendingDelete(null);
      showNotice('Policy deleted.');
      await loadPolicies();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete policy.');
    }
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div
        className={cn(
          'rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3',
          isLight ? 'border-slate-200 bg-white' : 'border-white/10 bg-ink-900/70',
        )}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={cn(
              'grid h-10 w-10 place-items-center rounded-xl border shrink-0',
              isLight
                ? 'border-amber-300 bg-amber-50 text-amber-700'
                : 'border-amber-400/30 bg-amber-400/10 text-amber-300',
            )}
          >
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className={cn('text-sm sm:text-base font-bold', isLight ? 'text-slate-900' : 'text-white')}>
              {mode === 'admin' ? 'General Manager Policies' : 'Department & Role Policies'}
            </h2>
            <p className={cn('text-xs', isLight ? 'text-slate-500' : 'text-mist-400')}>
              {mode === 'admin'
                ? 'Create global or per-hotel Service Policies & Authority rules delivered to GM profiles.'
                : 'Write and publish SOP & authority policies for Front Desk, Supervisors, and Task Fulfillers.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openNewEditor}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-ink-950 font-bold text-xs px-4 py-2 transition cursor-pointer shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New Policy</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        {mode === 'admin' ? (
          <select
            value={adminHotelFilter}
            onChange={(e) => setAdminHotelFilter(e.target.value)}
            className={cn(
              'rounded-xl border px-3 py-2 text-xs font-semibold outline-none',
              isLight
                ? 'border-slate-300 bg-white text-slate-800'
                : 'border-white/10 bg-ink-900 text-white',
            )}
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
          <>
            <div className="flex items-center gap-1.5 flex-wrap">
              {policyRoles.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setGmRoleFilter(r.id);
                    if (!r.hasDept) setGmDeptFilter('all');
                  }}
                  className={cn(
                    'rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer',
                    gmRoleFilter === r.id
                      ? 'border-amber-400/60 bg-amber-400/15 text-amber-400'
                      : isLight
                        ? 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        : 'border-white/10 bg-white/[0.03] text-mist-300 hover:text-white',
                  )}
                >
                  {r.label}
                </button>
              ))}
            </div>
            {gmRoleFilter !== 'FRONT_DESK' && (
              <select
                value={gmDeptFilter}
                onChange={(e) => setGmDeptFilter(e.target.value)}
                className={cn(
                  'rounded-xl border px-3 py-2 text-xs font-semibold outline-none',
                  isLight
                    ? 'border-slate-300 bg-white text-slate-800'
                    : 'border-white/10 bg-ink-900 text-white',
                )}
              >
                <option value="all">All Departments</option>
                {(mode === 'gm' ? availableDepartments(gmRoleFilter) : FIXED_DEPARTMENTS).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            )}
          </>
        )}
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-400">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-400">
          {error}
        </div>
      )}

      {/* Policy List */}
      {loading ? (
        <div className={cn('rounded-2xl border p-8 text-center text-xs', isLight ? 'border-slate-200 text-slate-500' : 'border-white/10 text-mist-400')}>
          Loading policies...
        </div>
      ) : policies.length === 0 ? (
        <div className={cn('rounded-2xl border border-dashed p-10 text-center space-y-2', isLight ? 'border-slate-300 bg-slate-50' : 'border-white/15 bg-white/[0.02]')}>
          <p className={cn('text-sm font-semibold', isLight ? 'text-slate-700' : 'text-white')}>
            No policies created yet
          </p>
          <p className={cn('text-xs', isLight ? 'text-slate-500' : 'text-mist-400')}>
            While empty, the &ldquo;Service Policies &amp; Authority&rdquo; card stays hidden from this role&apos;s Profile Dropdown.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {policies.map((p, idx) => (
            <article
              key={p.id}
              className={cn(
                'rounded-2xl border p-4 space-y-3 transition',
                isLight ? 'border-slate-200 bg-white' : 'border-white/10 bg-ink-900/70',
                !p.published && 'opacity-70',
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-white/10">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className={cn('text-sm font-bold', isLight ? 'text-slate-900' : 'text-white')}>
                      {p.title}
                    </h3>
                    <span
                      className={cn(
                        'rounded-md px-2 py-0.5 text-[10px] font-bold uppercase',
                        p.published
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          : 'bg-slate-500/15 text-slate-400 border border-slate-500/30',
                      )}
                    >
                      {p.published ? 'Published' : 'Draft'}
                    </span>
                    <span className="rounded-md px-2 py-0.5 text-[10px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                      {mode === 'admin'
                        ? p.hotelName || 'Global (All GMs)'
                        : p.departmentName || 'All Departments'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleMove(idx, -1)}
                    disabled={idx === 0}
                    className={cn('p-1.5 rounded-lg border transition cursor-pointer disabled:opacity-30', isLight ? 'border-slate-200 hover:bg-slate-100' : 'border-white/10 hover:bg-white/10')}
                    title="Move up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleMove(idx, 1)}
                    disabled={idx === policies.length - 1}
                    className={cn('p-1.5 rounded-lg border transition cursor-pointer disabled:opacity-30', isLight ? 'border-slate-200 hover:bg-slate-100' : 'border-white/10 hover:bg-white/10')}
                    title="Move down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleTogglePublished(p)}
                    className={cn('p-1.5 rounded-lg border transition cursor-pointer', isLight ? 'border-slate-200 hover:bg-slate-100' : 'border-white/10 hover:bg-white/10')}
                    title={p.published ? 'Hide (set Draft)' : 'Publish'}
                  >
                    {p.published ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditEditor(p)}
                    className={cn('p-1.5 rounded-lg border transition cursor-pointer', isLight ? 'border-slate-200 hover:bg-slate-100' : 'border-white/10 hover:bg-white/10')}
                    title="Edit policy"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(p)}
                    className="p-1.5 rounded-lg border border-rose-500/30 text-rose-400 hover:bg-rose-500/15 transition cursor-pointer"
                    title="Delete policy"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <PolicyHtmlRenderer html={p.contentHtml} isLight={isLight} />
            </article>
          ))}
        </div>
      )}

      {/* Editor Modal */}
      {editorOpen && (
        <div onClick={dismissOutside(() => !saving && setEditorOpen(false))} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md">
          <div
            className={cn(
              'w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden',
              isLight ? 'border-slate-200 bg-white text-slate-900' : 'border-white/15 bg-ink-900 text-white',
            )}
          >
            <div className={cn('flex items-center justify-between px-5 py-4 border-b', isLight ? 'border-slate-200' : 'border-white/10')}>
              <h3 className="font-display text-base font-bold">
                {editingId ? 'Edit Policy' : 'Create Policy'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {mode === 'admin' ? (
                <div>
                  <label className="block text-[11px] font-bold uppercase text-mist-400 mb-1">
                    Target Scope
                  </label>
                  <select
                    value={targetHotelId}
                    onChange={(e) => setTargetHotelId(e.target.value)}
                    className={cn(
                      'w-full rounded-xl border px-3 py-2 text-xs outline-none',
                      isLight ? 'border-slate-300 bg-white text-slate-900' : 'border-white/10 bg-ink-950 text-white',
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
                    <label className="block text-[11px] font-bold uppercase text-mist-400 mb-1">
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
                        isLight ? 'border-slate-300 bg-white text-slate-900' : 'border-white/10 bg-ink-950 text-white',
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
                      <label className="block text-[11px] font-bold uppercase text-mist-400 mb-1">
                        Department
                      </label>
                      <select
                        value={targetDept}
                        onChange={(e) => setTargetDept(e.target.value)}
                        className={cn(
                          'w-full rounded-xl border px-3 py-2 text-xs outline-none',
                          isLight ? 'border-slate-300 bg-white text-slate-900' : 'border-white/10 bg-ink-950 text-white',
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
                <label className="block text-[11px] font-bold uppercase text-mist-400 mb-1">
                  Policy Title *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Refund & Escalation Authority"
                  className={cn(
                    'w-full rounded-xl border px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-amber-400',
                    isLight ? 'border-slate-300 bg-white text-slate-900' : 'border-white/10 bg-ink-950 text-white',
                  )}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold uppercase text-mist-400">
                    Policy Content
                  </label>
                  <button
                    type="button"
                    onClick={() => setPreviewMode((p) => !p)}
                    className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 cursor-pointer"
                  >
                    {previewMode ? 'Back to Editor' : 'Preview'}
                  </button>
                </div>
                {previewMode ? (
                  <div className={cn('rounded-2xl border p-4 min-h-[200px]', isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-white/[0.03]')}>
                    <PolicyHtmlRenderer html={contentHtml} isLight={isLight} />
                  </div>
                ) : (
                  <RichTextPolicyEditor
                    value={contentHtml}
                    onChange={setContentHtml}
                    isLight={isLight}
                  />
                )}
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={published}
                  onChange={(e) => setPublished(e.target.checked)}
                  className="rounded accent-amber-400"
                />
                <span>Publish immediately to target profile</span>
              </label>

              {error && (
                <p className="text-xs font-semibold text-rose-400">{error}</p>
              )}
            </div>

            <div className={cn('flex items-center justify-end gap-2 px-5 py-3.5 border-t', isLight ? 'border-slate-200' : 'border-white/10')}>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className={cn('rounded-xl border px-4 py-2 text-xs font-semibold cursor-pointer', isLight ? 'border-slate-300 text-slate-700' : 'border-white/10 text-mist-300')}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving}
                className="rounded-xl bg-amber-400 hover:bg-amber-300 text-ink-950 font-bold text-xs px-4 py-2 cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Apply / Publish'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div onClick={dismissOutside(() => !saving && setPendingDelete(null))} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className={cn('w-full max-w-sm rounded-2xl border p-5 space-y-3', isLight ? 'border-slate-200 bg-white text-slate-900' : 'border-white/15 bg-ink-900 text-white')}>
            <h4 className="text-sm font-bold">Delete &ldquo;{pendingDelete.title}&rdquo;?</h4>
            <p className={cn('text-xs', isLight ? 'text-slate-500' : 'text-mist-400')}>
              This immediately removes the policy from the target role&apos;s Profile Dropdown Popover.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className={cn('rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer', isLight ? 'border-slate-300' : 'border-white/10')}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="rounded-xl bg-rose-600 hover:bg-rose-500 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
