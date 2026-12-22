'use client';

import React from 'react';
import { RoleDependencyDto } from '@/lib/serviceVisibilityApi';
import { cn } from '@/lib/utils';

const ROLE_LABELS: Record<string, string> = {
  GUEST: 'Guest Portal',
  FRONT_DESK: 'Front Desk',
  SUPERVISOR: 'Supervisor',
  FULFILLER: 'Fulfiller',
  GENERAL_MANAGER: 'General Manager',
};

const ROLE_STYLES: Record<string, string> = {
  GUEST: 'bg-sky-500/12 text-sky-600 dark:text-sky-300 border-sky-500/25',
  FRONT_DESK: 'bg-rose-500/12 text-rose-600 dark:text-rose-300 border-rose-500/25',
  SUPERVISOR: 'bg-violet-500/12 text-violet-600 dark:text-violet-300 border-violet-500/25',
  FULFILLER: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 border-emerald-500/25',
  GENERAL_MANAGER: 'bg-amber-500/12 text-amber-600 dark:text-amber-300 border-amber-500/25',
};

export function formatRoleName(roleName: string): string {
  return ROLE_LABELS[roleName] || roleName;
}

export function ServiceDependencyChips({
  dependencies,
  active = true,
  compact = false,
}: {
  dependencies: RoleDependencyDto[];
  active?: boolean;
  compact?: boolean;
}) {
  if (!dependencies.length) return null;

  return (
    <div className="flex flex-wrap gap-1.5">
      {dependencies.map((dep) => {
        const tone = active
          ? ROLE_STYLES[dep.roleName] || 'bg-slate-500/12 text-slate-600 dark:text-slate-300 border-slate-500/25'
          : 'bg-slate-500/10 text-slate-400 border-slate-500/20 line-through opacity-75';

        return (
          <span
            key={`${dep.roleName}:${dep.moduleKey}`}
            title={`${formatRoleName(dep.roleName)}${dep.departmentScope ? ` (${dep.departmentScope})` : ''} · ${dep.routePattern}`}
            className={cn(
              'inline-flex items-center gap-1 rounded-lg border font-medium',
              compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]',
              tone,
            )}
          >
            <span className="font-bold">{formatRoleName(dep.roleName)}</span>
            {dep.departmentScope && (
              <span className="opacity-80">({dep.departmentScope})</span>
            )}
            <span className="opacity-65">· {dep.moduleLabel}</span>
          </span>
        );
      })}
    </div>
  );
}

export function ServiceToggleSwitch({
  checked,
  disabled,
  loading,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  loading?: boolean;
  onChange: (nextValue: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled || loading}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus:outline-none',
        checked
          ? 'bg-emerald-500 border-emerald-400'
          : 'bg-slate-300 dark:bg-white/15 border-slate-400/50 dark:border-white/20',
        disabled || loading ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
      )}
    >
      <span
        className={cn(
          'inline-block h-4 w-4 transform rounded-full bg-[#ffffff] shadow-sm transition-transform',
          checked ? 'translate-x-6' : 'translate-x-1',
        )}
      />
    </button>
  );
}
