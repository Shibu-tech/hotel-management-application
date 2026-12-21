'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Layers,
  Power,
  RefreshCw,
  ShieldAlert,
  Sliders,
  X,
} from 'lucide-react';
import {
  bulkAssignAdminHotelServices,
  fetchAdminGlobalServices,
  fetchAdminHotelServices,
  HotelServiceControlDto,
  MASTER_SERVICE_KEYS,
  PlatformServiceDto,
  ServiceKey,
  toggleAdminGlobalService,
  toggleAdminHotelService,
} from '@/lib/serviceVisibilityApi';
import {
  ServiceDependencyChips,
  ServiceToggleSwitch,
} from '@/components/shared/ServiceDependencyChips';
import { cn } from '@/lib/utils';

export function AdminGlobalKillSwitchPanel({
  isLight,
  onNotify,
}: {
  isLight: boolean;
  onNotify: (message: string) => void;
}) {
  const [services, setServices] = useState<PlatformServiceDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onNotifyRef = useRef(onNotify);

  useEffect(() => {
    onNotifyRef.current = onNotify;
  }, [onNotify]);

  const loadGlobalServices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminGlobalServices();
      setServices(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load platform services.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGlobalServices();
  }, [loadGlobalServices]);

  const handleToggleGlobal = async (svc: PlatformServiceDto, nextEnabled: boolean) => {
    setBusyKey(svc.serviceKey);
    try {
      const updated = await toggleAdminGlobalService(svc.serviceKey, nextEnabled);
      setServices((prev) =>
        prev.map((item) => (item.serviceKey === updated.serviceKey ? updated : item)),
      );
      onNotifyRef.current(
        nextEnabled
          ? `${updated.displayName} enabled globally across the platform.`
          : `${updated.displayName} killed globally — hidden across every GM, staff & guest portal.`,
      );
    } catch (err: unknown) {
      onNotifyRef.current(err instanceof Error ? err.message : 'Unable to update global kill-switch.');
    } finally {
      setBusyKey(null);
    }
  };

  const activeCount = services.filter((s) => s.globallyEnabled).length;
  const killedCount = services.length - activeCount;

  return (
    <section
      className={cn(
        'rounded-2xl border p-5 shadow-xl space-y-4',
        isLight ? 'bg-[#ffffff] border-slate-200 text-slate-900' : 'bg-[#0c1426] border-white/10 text-slate-100',
      )}
    >
      <div className={cn(
        'flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b',
        isLight ? 'border-slate-200' : 'border-white/10',
      )}>
        <div className="flex items-center gap-3">
          <div className={cn(
            'w-10 h-10 rounded-xl border flex items-center justify-center shrink-0',
            isLight
              ? 'bg-amber-50 border-amber-200 text-amber-700'
              : 'bg-amber-500/15 border-amber-500/30 text-amber-400',
          )}>
            <Power className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-serif font-bold">Global Service Kill-Switches</h2>
              <span className={cn(
                'px-2 py-0.5 rounded-full text-[11px] font-semibold border',
                isLight
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
              )}>
                {activeCount} / {services.length || MASTER_SERVICE_KEYS.length} Global ON
              </span>
              {killedCount > 0 && (
                <span className={cn(
                  'px-2 py-0.5 rounded-full text-[11px] font-semibold border',
                  isLight
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-rose-500/15 text-rose-400 border-rose-500/30',
                )}>
                  {killedCount} Globally Killed
                </span>
              )}
            </div>
            <p className={cn('text-xs mt-0.5', isLight ? 'text-slate-600' : 'text-slate-400')}>
              Killing a service globally immediately removes its module from every General Manager, Staff portal, and Guest portal on the platform.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadGlobalServices()}
          disabled={loading}
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer shrink-0',
            isLight
              ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10',
          )}
        >
          <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
          <span>Sync</span>
        </button>
      </div>

      {error && (
        <div className={cn(
          'p-3 rounded-xl border text-xs flex items-center gap-2',
          isLight ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-rose-500/10 border-rose-500/30 text-rose-300',
        )}>
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {services.map((svc) => {
          const isKilled = !svc.globallyEnabled;
          return (
            <div
              key={svc.serviceKey}
              className={cn(
                'rounded-xl border p-4 transition-all space-y-2.5',
                isKilled
                  ? isLight
                    ? 'bg-rose-50/70 border-rose-200'
                    : 'bg-rose-950/20 border-rose-500/30'
                  : isLight
                    ? 'bg-slate-50/70 border-slate-200'
                    : 'bg-white/[0.02] border-white/10',
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm">{svc.displayName}</span>
                    <span className={cn(
                      'px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider border',
                      isLight
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-amber-500/10 text-amber-400 border-amber-500/20',
                    )}>
                      {svc.category}
                    </span>
                    {isKilled && (
                      <span className={cn(
                        'px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border',
                        isLight
                          ? 'bg-rose-100 text-rose-700 border-rose-200'
                          : 'bg-rose-500/20 text-rose-400 border-rose-500/30',
                      )}>
                        Globally Killed
                      </span>
                    )}
                  </div>
                  <p className={cn('text-xs mt-1', isLight ? 'text-slate-600' : 'text-slate-400')}>{svc.description}</p>
                </div>

                <ServiceToggleSwitch
                  checked={svc.globallyEnabled}
                  loading={busyKey === svc.serviceKey}
                  onChange={(next) => void handleToggleGlobal(svc, next)}
                  label={`Toggle global kill-switch for ${svc.displayName}`}
                />
              </div>

              <ServiceDependencyChips
                dependencies={svc.dependencies}
                active={svc.globallyEnabled}
                compact
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function HotelServiceAssignmentModal({
  hotel,
  isLight,
  onClose,
  onNotify,
}: {
  hotel: { id: number; name: string; slug: string };
  isLight: boolean;
  onClose: () => void;
  onNotify: (message: string) => void;
}) {
  const [matrix, setMatrix] = useState<HotelServiceControlDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const onNotifyRef = useRef(onNotify);

  useEffect(() => {
    onNotifyRef.current = onNotify;
  }, [onNotify]);

  const loadMatrix = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchAdminHotelServices(hotel.id);
      setMatrix(data);
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load hotel services.');
    } finally {
      setLoading(false);
    }
  }, [hotel.id]);

  useEffect(() => {
    void loadMatrix();
  }, [loadMatrix]);

  const handleToggleHotelAllowed = async (
    svc: HotelServiceControlDto,
    nextAllowed: boolean,
  ) => {
    setBusyKey(svc.serviceKey);
    try {
      const updated = await toggleAdminHotelService(hotel.id, svc.serviceKey, nextAllowed);
      setMatrix((prev) =>
        prev.map((item) => (item.serviceKey === updated.serviceKey ? updated : item)),
      );
      onNotifyRef.current(
        nextAllowed
          ? `Assigned "${updated.displayName}" to ${hotel.name}.`
          : `Removed "${updated.displayName}" assignment from ${hotel.name}.`,
      );
    } catch (err: unknown) {
      onNotifyRef.current(err instanceof Error ? err.message : 'Failed to update hotel assignment.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleBulkAssign = async (allowAll: boolean) => {
    setBulkBusy(true);
    try {
      const keys: ServiceKey[] = allowAll ? [...MASTER_SERVICE_KEYS] : [];
      const updated = await bulkAssignAdminHotelServices(hotel.id, keys);
      setMatrix(updated);
      onNotifyRef.current(
        allowAll
          ? `Assigned all ${MASTER_SERVICE_KEYS.length} services to ${hotel.name}.`
          : `Cleared all service assignments for ${hotel.name}.`,
      );
    } catch (err: unknown) {
      onNotifyRef.current(err instanceof Error ? err.message : 'Bulk update failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const assignedCount = matrix.filter((m) => m.superAdminAllowed).length;
  const effectiveCount = matrix.filter((m) => m.effectiveEnabled).length;

  return (
    <div className={cn('fixed inset-0 z-50 backdrop-blur-xs flex items-center justify-center p-4', isLight ? 'bg-slate-900/45' : 'bg-black/75')}>
      <div
        className={cn(
          'w-full max-w-3xl rounded-3xl border p-6 shadow-2xl max-h-[90vh] flex flex-col gap-4',
          isLight
            ? 'bg-[#ffffff] border-slate-200 text-slate-900'
            : 'bg-[#0b1325] border-white/15 text-slate-100',
        )}
      >
        <div className={cn(
          'flex items-start justify-between gap-3 pb-3 border-b',
          isLight ? 'border-slate-200' : 'border-white/10',
        )}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={cn(
              'w-10 h-10 rounded-xl border flex items-center justify-center shrink-0',
              isLight ? 'bg-amber-50 border-amber-200 text-amber-700' : 'bg-amber-500/15 border-amber-500/30 text-amber-400',
            )}>
              <Sliders className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-serif font-bold truncate">
                Hotel Service Entitlements · {hotel.name}
              </h2>
              <p className={cn('text-xs', isLight ? 'text-slate-600' : 'text-slate-400')}>
                Only services enabled globally AND assigned below appear in /{hotel.slug}&rsquo;s General Manager dashboard.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={cn(
              'p-1.5 rounded-lg cursor-pointer',
              isLight ? 'hover:bg-slate-100 text-slate-500' : 'hover:bg-white/10 text-slate-400',
            )}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className={cn(
              'px-2.5 py-1 rounded-full border font-semibold',
              isLight ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-amber-500/15 text-amber-400 border-amber-500/30',
            )}>
              {assignedCount} / {matrix.length} Assigned to Hotel
            </span>
            <span className={cn(
              'px-2.5 py-1 rounded-full border font-semibold',
              isLight ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
            )}>
              {effectiveCount} Active Live
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={bulkBusy || loading}
              onClick={() => void handleBulkAssign(true)}
              className={cn(
                'px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-50',
                isLight
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                  : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25',
              )}
            >
              Allow All
            </button>
            <button
              type="button"
              disabled={bulkBusy || loading}
              onClick={() => void handleBulkAssign(false)}
              className={cn(
                'px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-50',
                isLight
                  ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                  : 'bg-rose-500/15 text-rose-400 border-rose-500/30 hover:bg-rose-500/25',
              )}
            >
              Revoke All
            </button>
          </div>
        </div>

        <div className="overflow-y-auto pr-1 space-y-2.5 flex-1">
          {loadError && (
            <div className={cn(
              'p-3 rounded-xl border text-xs flex items-center justify-between gap-2',
              isLight ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-rose-500/10 border-rose-500/30 text-rose-300',
            )}>
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{loadError}</span>
              </div>
              <button
                type="button"
                onClick={() => void loadMatrix()}
                className={cn(
                  'px-2.5 py-1 rounded-lg font-semibold cursor-pointer',
                  isLight ? 'bg-rose-100 hover:bg-rose-200' : 'bg-rose-500/20 hover:bg-rose-500/30',
                )}
              >
                Retry
              </button>
            </div>
          )}
          {loading && matrix.length === 0 ? (
            <div className={cn('p-10 text-center text-xs', isLight ? 'text-slate-500' : 'text-slate-400')}>
              <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-amber-500" />
              Loading hotel service matrix...
            </div>
          ) : (
            matrix.map((svc) => (
              <div
                key={svc.serviceKey}
                className={cn(
                  'rounded-xl border p-3.5 space-y-2',
                  svc.effectiveEnabled
                    ? isLight
                      ? 'bg-slate-50 border-slate-200'
                      : 'bg-white/[0.03] border-white/10'
                    : isLight
                      ? 'bg-slate-100/60 border-slate-200 opacity-75'
                      : 'bg-white/[0.01] border-white/5 opacity-75',
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm">{svc.displayName}</span>
                      {!svc.globallyEnabled && (
                        <span className={cn(
                          'px-1.5 py-0.5 rounded text-[10px] font-bold border',
                          isLight ? 'bg-rose-100 text-rose-700 border-rose-200' : 'bg-rose-500/20 text-rose-400 border-rose-500/30',
                        )}>
                          Killed Globally
                        </span>
                      )}
                      {svc.globallyEnabled && svc.superAdminAllowed && (
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border',
                            svc.gmEnabled
                              ? isLight
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                              : isLight
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-amber-500/15 text-amber-400 border-amber-500/30',
                          )}
                        >
                          {svc.gmEnabled ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <Layers className="w-3 h-3" />
                          )}
                          <span>{svc.gmEnabled ? 'GM: Enabled' : 'GM: Paused'}</span>
                        </span>
                      )}
                    </div>
                    <p className={cn('text-xs mt-0.5', isLight ? 'text-slate-600' : 'text-slate-400')}>{svc.description}</p>
                  </div>

                  <ServiceToggleSwitch
                    checked={svc.superAdminAllowed}
                    loading={busyKey === svc.serviceKey || bulkBusy}
                    onChange={(next) => void handleToggleHotelAllowed(svc, next)}
                    label={`Assign ${svc.displayName} to ${hotel.name}`}
                  />
                </div>

                <ServiceDependencyChips
                  dependencies={svc.dependencies}
                  active={svc.effectiveEnabled}
                  compact
                />
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
