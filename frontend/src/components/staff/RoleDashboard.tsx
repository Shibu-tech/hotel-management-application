'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useEffect, useState, type ReactNode } from 'react';
import { ChevronRight, LayoutGrid, Activity } from 'lucide-react';
import { TONE_ICONS } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Panel';
import { FeedList } from '@/components/shared/FeedList';
import { StatCard } from '@/components/shared/StatCard';
import { TopBar } from '@/components/shared/TopBar';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import type { BackendRole } from '@/lib/authApi';
import { FrontDeskConsole } from '@/components/frontdesk/FrontDeskConsole';
import { DispatcherSupervisorConsole } from '@/components/dispatcher-supervisor/DispatcherSupervisorConsole';
import { DispatcherConsole } from '@/components/dispatcher/DispatcherConsole';
import { FulfillerApp } from '@/components/staff/fulfiller/FulfillerApp';
import { GmNavigation } from '@/components/executive/GmNavigation';
import { ExecutiveConsole } from '@/components/executive/ExecutiveConsole';
import { SupervisorConsole } from '@/components/supervisor/SupervisorConsole';
import { SideWidgetView } from '@/components/staff/SideWidgets';
import { WorkList } from '@/components/staff/WorkList';
import { dashboards } from '@/lib/dashboards';
import { roleById } from '@/lib/roles';
import { useDemo } from '@/lib/store';
import { accentVars, cn } from '@/lib/utils';
import type { RoleId, Tone, WorkItem } from '@/types/demo';

const BANNER_TONE: Record<Tone, string> = {
  neutral: 'border-white/10 bg-white/5 text-mist-200',
  info: 'border-sky-400/25 bg-sky-400/[0.07] text-sky-200',
  success: 'border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-200',
  warning: 'border-amber-300/25 bg-amber-300/[0.07] text-amber-100',
  danger: 'border-rose-400/30 bg-rose-500/[0.08] text-rose-100',
  accent: 'border-white/10 bg-white/5 text-mist-200',
};

function allowedBackendRolesFor(roleId: RoleId): BackendRole[] {
  if (roleId === 'general_manager' || roleId === 'executive_viewer') {
    return ['GENERAL_MANAGER'];
  }
  if (
    roleId === 'department_dispatcher_supervisor' ||
    roleId === 'department_dispatcher' ||
    roleId === 'department_supervisor'
  ) {
    return ['SUPERVISOR'];
  }
  if (roleId === 'front_desk_coordinator') {
    return ['FRONT_DESK'];
  }
  if (roleId === 'task_fulfiller') {
    return ['FULFILLER'];
  }
  return ['GENERAL_MANAGER'];
}

export function RoleDashboard({ roleId, hotelSlug }: { roleId: RoleId; hotelSlug?: string }) {
  return (
    <ProtectedRoute allowedRoles={allowedBackendRolesFor(roleId)} requiredHotelSlug={hotelSlug}>
      <RoleDashboardInner roleId={roleId} hotelSlug={hotelSlug} />
    </ProtectedRoute>
  );
}

function RoleDashboardInner({ roleId, hotelSlug }: { roleId: RoleId; hotelSlug?: string }) {
  const role = roleById[roleId];
  const cfg = dashboards[roleId];
  const { state, setPersona, setCurrentHotelSlug } = useDemo();
  const [frontDeskZoomed, setFrontDeskZoomed] = useState(false);
  const [frontDeskSidebarOpen, setFrontDeskSidebarOpen] = useState(false);
  const [supervisorSidebarOpen, setSupervisorSidebarOpen] = useState(false);
  const [gmSidebarOpen, setGmSidebarOpen] = useState(false);

  useEffect(() => {
    if (hotelSlug) {
      setCurrentHotelSlug(hotelSlug);
    }
    setPersona(roleId);
  }, [roleId, hotelSlug, setPersona, setCurrentHotelSlug]);

  // Mobile-first dedicated Fulfiller app for Task Fulfillers (Attendants, Runners, Technicians)
  if (roleId === 'task_fulfiller') {
    return <FulfillerApp />;
  }

  // Combined Department Dispatcher / Supervisor console
  if (
    roleId === 'department_dispatcher_supervisor' ||
    roleId === 'department_dispatcher' ||
    roleId === 'department_supervisor'
  ) {
    return (
      <div style={accentVars(role)} className="h-[100dvh] w-full overflow-hidden flex flex-col">
        <TopBar
          active={roleId}
          hideGestureButton
          onToggleSidebar={() => setSupervisorSidebarOpen((open) => !open)}
        />
        <main className="flex-1 min-h-0 w-full max-w-[1720px] mx-auto px-2 sm:px-4 lg:px-6 pt-2.5 sm:pt-3 pb-2 flex flex-col overflow-hidden">
          <DispatcherSupervisorConsole
            mobileSidebarOpen={supervisorSidebarOpen}
            onCloseMobileSidebar={() => setSupervisorSidebarOpen(false)}
          />
        </main>
      </div>
    );
  }

  // Front Desk Coordinator enterprise console (Fixed full-viewport application shell)
  if (roleId === 'front_desk_coordinator') {
    return (
      <div style={accentVars(role)} className="min-h-screen lg:h-screen w-full overflow-x-clip lg:overflow-hidden flex flex-col bg-ink-950">
        {!frontDeskZoomed && (
          <TopBar
            active={roleId}
            onToggleSidebar={() => setFrontDeskSidebarOpen((open) => !open)}
          />
        )}
        <main
          className={cn(
            'flex-1 min-h-0 w-full mx-auto overflow-x-clip lg:overflow-hidden flex flex-col',
            frontDeskZoomed
              ? 'max-w-none px-2 sm:px-4 lg:px-4 pt-2 pb-2'
              : 'max-w-[1720px] px-2 sm:px-4 lg:px-5 pt-2 pb-6 lg:pb-2'
          )}
        >
          <FrontDeskConsole
            isZoomed={frontDeskZoomed}
            onToggleZoom={() => setFrontDeskZoomed((z) => !z)}
            mobileSidebarOpen={frontDeskSidebarOpen}
            onCloseMobileSidebar={() => setFrontDeskSidebarOpen(false)}
          />
        </main>
      </div>
    );
  }

  // General Manager (replaces Executive Viewer / Approver) enterprise command center
  if (roleId === 'general_manager' || roleId === 'executive_viewer') {
    return (
      <GmNavigation key={hotelSlug}>
        <div style={accentVars(role)} className="h-[100dvh] w-full overflow-hidden flex flex-col">
          <TopBar
            active={roleId}
            onToggleSidebar={() => setGmSidebarOpen((open) => !open)}
          />
          <main className="flex-1 min-h-0 w-full max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8 pt-2.5 sm:pt-4 lg:pt-5 pb-3 lg:pb-5 flex flex-col overflow-hidden">
            <ExecutiveConsole
              mobileSidebarOpen={gmSidebarOpen}
              onCloseMobileSidebar={() => setGmSidebarOpen(false)}
            />
          </main>
        </div>
      </GmNavigation>
    );
  }

  const items = state.items[roleId] ?? [];
  const openCount = (items as WorkItem[]).filter((i) => (cfg?.transitions?.[i.status]?.length ?? 0) > 0).length;
  const BannerIcon = cfg?.banner ? TONE_ICONS[cfg.banner.tone] : null;
  // Hide a banner once nothing is left open, so it never contradicts the list.
  const showBanner = Boolean(cfg?.banner && openCount > 0);

  const wrap = (children: ReactNode) => (
    <div style={accentVars(role)} className="min-h-screen">
      <TopBar active={roleId} />
      <main className="mx-auto max-w-7xl px-4 pb-20 pt-6 sm:px-6">{children}</main>
    </div>
  );

  return wrap(
    <>
      {showBanner && cfg.banner && BannerIcon && (
        <div
          role="status"
          className={cn('mb-4 flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm', BANNER_TONE[cfg.banner.tone])}
        >
          <BannerIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p>{cfg.banner.text}</p>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cfg.kpis.map((kpi) => (
          <StatCard key={kpi.label} kpi={kpi} value={kpi.live === 'open' ? String(openCount) : undefined} />
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <WorkList
          roleId={roleId}
          title={cfg.listTitle}
          hint={cfg.listHint}
          icon={cfg.listIcon}
          items={items}
          transitions={cfg.transitions}
        />
        <div className="space-y-6">
          {cfg.side.map((widget) => (
            <SideWidgetView key={widget.title} widget={widget} />
          ))}
          <Panel title="Recent activity" hint="Property activity log" icon={Activity}>
            <FeedList limit={5} />
          </Panel>
        </div>
      </div>
      <footer className="mt-12 text-center text-[11px] text-mist-500 pb-8">
        The Grand ADP Hotel Management System · Verified Staff Operations
      </footer>
    </>,
  );
}
