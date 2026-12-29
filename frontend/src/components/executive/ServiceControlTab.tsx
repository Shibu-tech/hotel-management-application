'use client';

import { useGmPopup } from '@/components/executive/GmNavigation';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Layers,
  Lock,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sliders,
  X,
} from 'lucide-react';
import { useDemo } from '@/lib/store';
import { attachRealtimeListeners } from '@/lib/realtimeSync';
import {
  fetchGmHotelServices,
  HotelServiceControlDto,
  toggleGmHotelService,
} from '@/lib/serviceVisibilityApi';
import {
  formatRoleName,
  ServiceDependencyChips,
  ServiceToggleSwitch,
} from '@/components/shared/ServiceDependencyChips';
import { GuestThemeSelectorModal } from '@/components/guest/GuestThemeSelectorModal';
import { cn } from '@/lib/utils';

export function ServiceControlTab() {
  const { currentHotelSlug, notify, state, setGuestThemeOption } = useDemo();
  const slug = currentHotelSlug || 'grand-adp';
  const guestThemeOption = state.guestThemeOption || 'classic';
  const isLight = state.theme === 'light';
  const [themeSelectorOpen, setThemeSelectorOpen] = useGmPopup('themeSelectorOpen', false);

  const [services, setServices] = useState<HotelServiceControlDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingDisable, setPendingDisable] = useState<HotelServiceControlDto | null>(null);
  const [checkedDeps, setCheckedDeps] = useState<Record<string, boolean>>({});
  const [fallbackAck, setFallbackAck] = useState(false);

  const loadServices = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const data = await fetchGmHotelServices(slug);
      setServices(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load hotel services.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void loadServices();
    return attachRealtimeListeners({
      scope: 'hotel', hotelSlug: slug, eventPrefixes: ['SERVICES_'],
      onSync: () => { void loadServices(true); },
    });
  }, [slug, loadServices]);

  const applyToggle = async (svc: HotelServiceControlDto, nextEnabled: boolean) => {
    setBusyKey(svc.serviceKey);
    try {
      const updated = await toggleGmHotelService(slug, svc.serviceKey, nextEnabled);
      setServices((prev) =>
        prev.map((item) => (item.serviceKey === updated.serviceKey ? updated : item)),
      );
      notify(
        nextEnabled
          ? `${updated.displayName} activated across Guest & Staff portals for this hotel.`
          : `${updated.displayName} hidden across Guest & Staff portals for this hotel.`,
      );
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to toggle service.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggle = (svc: HotelServiceControlDto, nextEnabled: boolean) => {
    if (nextEnabled) {
      void applyToggle(svc, true);
      return;
    }
    setCheckedDeps({});
    setFallbackAck(false);
    setPendingDisable(svc);
  };

  const getDepId = (dep: HotelServiceControlDto['dependencies'][number]) =>
    `${dep.roleName}:${dep.departmentScope || ''}:${dep.moduleKey}`;

  const allPendingDepsChecked = pendingDisable
    ? pendingDisable.dependencies.length > 0
      ? pendingDisable.dependencies.every((dep) => Boolean(checkedDeps[getDepId(dep)]))
      : fallbackAck
    : false;

  const confirmDisableService = async () => {
    if (!pendingDisable || !allPendingDepsChecked) return;
    const target = pendingDisable;
    setPendingDisable(null);
    setCheckedDeps({});
    setFallbackAck(false);
    await applyToggle(target, false);
  };

  const activeCount = services.filter((s) => s.effectiveEnabled).length;
  const pausedCount = services.length - activeCount;

  return (
    <div className="h-full min-h-0 flex flex-col gap-3 sm:gap-4 w-full min-w-0 overflow-hidden">
      <div className="shrink-0 rounded-2xl border border-slate-200 dark:border-white/10 bg-[#ffffff] dark:bg-ink-900/90 p-3 sm:px-4 sm:py-3 shadow-sm">
        {/* Desktop: single full-width horizontal sticky row */}
        <div className="hidden lg:flex items-center justify-between gap-4 w-full">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.04] px-3 py-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-mist-400 whitespace-nowrap">
                Platform Permitted
              </span>
              <span className="text-sm font-black text-slate-900 dark:text-[#ffffff] tabular-nums">
                {services.length}
              </span>
            </div>
            <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                Active
              </span>
              <span className="text-sm font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                {activeCount}
              </span>
            </div>
            <div className="inline-flex items-center gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 whitespace-nowrap">
                Paused
              </span>
              <span className="text-sm font-black text-amber-700 dark:text-amber-300 tabular-nums">
                {pausedCount}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setThemeSelectorOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-mist-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
              title="Choose the guest portal's experience theme"
            >
              <Palette className="h-3.5 w-3.5 text-amber-500 shrink-0" />
              <span>Guest Portal Theme</span>
            </button>

            <button
              type="button"
              onClick={() => void loadServices()}
              disabled={loading}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-mist-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={cn('h-3.5 w-3.5 shrink-0', loading && 'animate-spin')} />
              <span>Refresh Matrix</span>
            </button>
          </div>
        </div>

        {/* Mobile: 2-row sticky header */}
        <div className="lg:hidden space-y-2">
          <div className="grid grid-cols-3 gap-1.5">
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] px-2.5 py-2 min-w-0 text-center">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-mist-400 truncate">
                Permitted
              </span>
              <p className="text-base font-black text-slate-900 dark:text-[#ffffff] mt-0.5 tabular-nums leading-tight">
                {services.length}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-2 min-w-0 text-center">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 truncate">
                Active
              </span>
              <p className="text-base font-black text-emerald-700 dark:text-emerald-300 mt-0.5 tabular-nums leading-tight">
                {activeCount}
              </p>
            </div>
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-2.5 py-2 min-w-0 text-center">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 truncate">
                Paused
              </span>
              <p className="text-base font-black text-amber-700 dark:text-amber-300 mt-0.5 tabular-nums leading-tight">
                {pausedCount}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setThemeSelectorOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-mist-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
              title="Choose the guest portal's experience theme"
            >
              <Palette className="h-3.5 w-3.5 text-amber-500 shrink-0" />
              <span className="truncate">Guest Portal Theme</span>
            </button>

            <button
              type="button"
              onClick={() => void loadServices()}
              disabled={loading}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-mist-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={cn('h-3.5 w-3.5 shrink-0', loading && 'animate-spin')} />
              <span className="truncate">Refresh Matrix</span>
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden pb-6 space-y-4">
      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs font-semibold text-rose-400">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-white/10 bg-[#ffffff] dark:bg-ink-900/80 p-10 sm:p-12 text-center text-xs text-slate-400">
          <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-amber-400" />
          Loading hotel service entitlements...
        </div>
      ) : services.length === 0 ? (
        <div className="rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-white/10 bg-[#ffffff] dark:bg-ink-900/80 p-8 sm:p-10 text-center space-y-2">
          <Lock className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-slate-700 dark:text-white">
            No Services Assigned Yet
          </p>
          <p className="text-xs text-slate-500 dark:text-mist-400 max-w-md mx-auto">
            All platform services are either globally disabled or not currently assigned to this property by the Super Admin.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 sm:gap-4">
          {services.map((svc) => {
            const active = svc.effectiveEnabled;
            return (
              <div
                key={svc.serviceKey}
                className={cn(
                  'rounded-2xl border p-3.5 sm:p-5 transition-all space-y-3 min-w-0',
                  active
                    ? 'bg-[#ffffff] dark:bg-ink-900/80 border-slate-200 dark:border-white/10 shadow-md'
                    : 'bg-slate-100/70 dark:bg-white/[0.02] border-slate-200/80 dark:border-white/5 opacity-80',
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-bold text-slate-900 dark:text-white">
                        {svc.displayName}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/25">
                        {svc.category}
                      </span>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border',
                          active
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30'
                            : 'bg-slate-500/15 text-slate-500 dark:text-mist-400 border-slate-500/25',
                        )}
                      >
                        {active ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <Layers className="h-3 w-3" />
                        )}
                        <span>{active ? 'Live Across Portals' : 'Hidden From Portals'}</span>
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-mist-400 mt-1">
                      {svc.description}
                    </p>
                  </div>

                  <ServiceToggleSwitch
                    checked={svc.gmEnabled}
                    loading={busyKey === svc.serviceKey}
                    onChange={(next) => void handleToggle(svc, next)}
                    label={`Toggle ${svc.displayName} for ${slug}`}
                  />
                </div>

                <div className="pt-2 border-t border-slate-200/80 dark:border-white/10 space-y-1.5">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <ShieldCheck className="h-3 w-3 text-amber-400" />
                    <span>Linked Modules ({svc.dependencies.length})</span>
                  </span>
                  <ServiceDependencyChips dependencies={svc.dependencies} active={active} />
                </div>
              </div>
            );
          })}
        </div>
      )}
      </div>

      {pendingDisable && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label={`Disable ${pendingDisable.displayName}`}
          onClick={() => setPendingDisable(null)}
        >
          <div
            className={cn(
              'w-full max-w-lg max-h-[85vh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden',
              isLight
                ? 'border-rose-200 bg-[#ffffff] text-slate-900'
                : 'border-rose-500/30 bg-[#0b1322] text-[#ffffff]',
            )}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className={cn(
                'flex items-start justify-between gap-3 px-5 py-4 border-b shrink-0',
                isLight ? 'border-slate-200 bg-rose-50/70' : 'border-white/10 bg-rose-500/10',
              )}
            >
              <div className="flex items-start gap-3 min-w-0">
                <span
                  className={cn(
                    'grid h-10 w-10 place-items-center rounded-2xl border shrink-0',
                    isLight
                      ? 'bg-rose-100 border-rose-300 text-rose-600'
                      : 'bg-rose-500/20 border-rose-500/40 text-rose-300',
                  )}
                >
                  <AlertTriangle className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h3 className={cn('text-base font-black', isLight ? 'text-slate-900' : 'text-[#ffffff]')}>
                    Disable {pendingDisable.displayName}?
                  </h3>
                  <p className={cn('text-xs mt-0.5', isLight ? 'text-slate-600' : 'text-slate-300')}>
                    {['ROOM_SERVICE', 'DINING', 'MAINTENANCE', 'SPA'].includes(pendingDisable.serviceKey)
                      ? 'Warning: turning this department service off will automatically disable its linked staff roles across Staff & RBAC, block their portal access, and hide all linked modules below until re-enabled. Tick every item to confirm.'
                      : 'Warning: turning this feature off will hide its linked modules below from the Guest Portal and Front Desk portal without disabling the Front Desk role itself. Tick every item to confirm.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingDisable(null)}
                aria-label="Close warning modal"
                className={cn(
                  'p-1.5 rounded-xl transition cursor-pointer shrink-0',
                  isLight
                    ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                    : 'text-slate-400 hover:text-[#ffffff] hover:bg-white/10',
                )}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Linked Module Checkboxes */}
            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className={cn('text-[11px] font-bold uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-slate-400')}>
                  Affected Roles &amp; Linked Modules ({pendingDisable.dependencies.length})
                </span>
                {pendingDisable.dependencies.length > 0 && (
                  <span className={cn('text-[11px] font-semibold', allPendingDepsChecked ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400')}>
                    {pendingDisable.dependencies.filter((d) => checkedDeps[getDepId(d)]).length}/{pendingDisable.dependencies.length} ticked
                  </span>
                )}
              </div>

              {pendingDisable.dependencies.length > 0 ? (
                pendingDisable.dependencies.map((dep) => {
                  const id = getDepId(dep);
                  const checked = Boolean(checkedDeps[id]);
                  return (
                    <label
                      key={id}
                      className={cn(
                        'flex items-start gap-3 p-3 rounded-2xl border cursor-pointer transition select-none',
                        checked
                          ? isLight
                            ? 'border-rose-300 bg-rose-50/70'
                            : 'border-rose-500/40 bg-rose-500/10'
                          : isLight
                            ? 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                            : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setCheckedDeps((prev) => ({ ...prev, [id]: e.target.checked }))
                        }
                        className="mt-0.5 h-4 w-4 accent-rose-600 rounded cursor-pointer shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={cn('text-xs font-bold', isLight ? 'text-slate-900' : 'text-[#ffffff]')}>
                            {formatRoleName(dep.roleName)}
                          </span>
                          {dep.departmentScope && (
                            <span
                              className={cn(
                                'px-1.5 py-0.5 rounded-md text-[10px] font-semibold border',
                                isLight
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30',
                              )}
                            >
                              {dep.departmentScope}
                            </span>
                          )}
                        </div>
                        <p className={cn('text-xs mt-0.5', isLight ? 'text-slate-600' : 'text-slate-300')}>
                          Will be removed: <strong className={isLight ? 'text-slate-900' : 'text-[#ffffff]'}>{dep.moduleLabel}</strong>
                        </p>
                      </div>
                    </label>
                  );
                })
              ) : (
                <label
                  className={cn(
                    'flex items-start gap-3 p-3 rounded-2xl border cursor-pointer transition select-none',
                    isLight
                      ? 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                      : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={fallbackAck}
                    onChange={(e) => setFallbackAck(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-rose-600 rounded cursor-pointer shrink-0"
                  />
                  <span className={cn('text-xs', isLight ? 'text-slate-700' : 'text-slate-200')}>
                    I understand that disabling <strong>{pendingDisable.displayName}</strong> will hide it from this hotel&apos;s portals.
                  </span>
                </label>
              )}
            </div>

            {/* Footer */}
            <div
              className={cn(
                'flex items-center justify-end gap-2.5 px-5 py-3.5 border-t shrink-0',
                isLight ? 'border-slate-200 bg-slate-50/70' : 'border-white/10 bg-white/[0.02]',
              )}
            >
              <button
                type="button"
                onClick={() => setPendingDisable(null)}
                className={cn(
                  'px-4 py-2 rounded-xl border text-xs font-bold transition cursor-pointer',
                  isLight
                    ? 'border-slate-300 bg-[#ffffff] text-slate-700 hover:bg-slate-100'
                    : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10',
                )}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!allPendingDepsChecked || busyKey === pendingDisable.serviceKey}
                onClick={() => void confirmDisableService()}
                className={cn(
                  'px-4 py-2 rounded-xl text-xs font-bold transition',
                  allPendingDepsChecked
                    ? 'bg-rose-600 hover:bg-rose-500 text-[#ffffff] cursor-pointer shadow-sm'
                    : isLight
                      ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                      : 'bg-white/10 text-slate-500 cursor-not-allowed',
                )}
              >
                Accept &amp; Disable
              </button>
            </div>
          </div>
        </div>
      )}

      <GuestThemeSelectorModal
        isOpen={themeSelectorOpen}
        onClose={() => setThemeSelectorOpen(false)}
        currentTheme={guestThemeOption}
        onSelectTheme={(theme) => {
          setGuestThemeOption(theme);
          notify(`Guest portal theme set to ${theme.charAt(0).toUpperCase()}${theme.slice(1)}.`);
        }}
      />
    </div>
  );
}
