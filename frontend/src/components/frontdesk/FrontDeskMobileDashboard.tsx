'use client';

import { useState, type CSSProperties } from 'react';
import {
  LogIn,
  LogOut,
  KeyRound,
  BedDouble,
  Landmark,
  UserCheck,
  Crown,
  Inbox,
  PackageSearch,
  Bell,
  ShieldAlert,
  BellRing,
  ChevronRight,
  Activity,
  ArrowRight,
  CircleAlert,
  Sparkles,
  BookOpen,
  User,
  type LucideIcon,
} from 'lucide-react';
import { CountUp, spotlight } from '@/lib/gestures';
import { cn } from '@/lib/utils';
import { parseStayDateIso } from '@/lib/frontDesk';
import type { StayRecord, DemoState } from '@/types/demo';
import type { RoomTileData } from '@/lib/inventoryRooms';
import type { TabId } from './FrontDeskConsole';
import type { RequestSourceTab } from './RequestsPanel';

export interface FrontDeskMobileDashboardProps {
  stays: StayRecord[];
  rooms: RoomTileData[];
  queue: DemoState['items']['front_desk_coordinator'];
  disputeCount?: number;
  complaints: DemoState['frontDesk']['complaints'];
  guestReminders: DemoState['guestReminders'];
  kpis: Array<{
    label: string;
    value: number;
    note: string;
    icon: LucideIcon;
    tab?: TabId;
    options?: {
      staysFilter?: 'all' | 'arrivals' | 'inhouse' | 'departures';
      reqSourceTab?: RequestSourceTab;
    };
  }>;
  enabledModules?: { requests: boolean; lostfound: boolean; reminders: boolean };
  onNavigate: (
    newTab: TabId,
    options?: {
      staysFilter?: 'all' | 'arrivals' | 'inhouse' | 'departures';
      reqSourceTab?: RequestSourceTab;
    }
  ) => void;
  onOpenLiveActivity: () => void;
  onAddStay: () => void;
}

export function FrontDeskMobileDashboard({
  stays = [],
  rooms = [],
  queue = [],
  disputeCount = 0,
  complaints = [],
  guestReminders = [],
  kpis = [],
  enabledModules = { requests: true, lostfound: true, reminders: true },
  onNavigate,
  onOpenLiveActivity,
  onAddStay,
}: FrontDeskMobileDashboardProps) {
  const [feedCollapsed, setFeedCollapsed] = useState(false);

  // Computed overview metrics
  const arrivals = stays.filter((st) => st.status === 'expected');
  const arrivalsNeedingId = arrivals.filter((a) => !a.idChecked);
  const inHouse = stays.filter((st) => st.status === 'in_house');
  const departing = inHouse.filter((st) => st.departsToday);
  const vipCount = stays.filter((s) => s.vip).length;

  const totalRooms = rooms.length;
  const todayIsoLocal = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  const readyRooms = rooms.filter((r) => {
    if (r.occupied || r.dnd || r.readiness !== 'ready') return false;
    if (!r.stay) return true;
    if (r.stay.status !== 'expected') return false;
    const arrIso = parseStayDateIso(r.stay.arrivalDate ?? r.stay.arrival ?? r.checkInDate);
    return Boolean(arrIso && arrIso > todayIsoLocal);
  });
  const occupiedRooms = rooms.filter((r) => r.occupied || r.stay?.status === 'in_house');
  const dirtyRooms = rooms.filter(
    (r) =>
      r.readiness === 'dirty' ||
      r.readiness === 'cleaning' ||
      r.readiness === 'inspection_pending' ||
      r.readiness === 'inspection_failed'
  );
  const maintenanceRooms = rooms.filter((r) => r.readiness === 'out_of_order' || r.maintenanceReadiness === 'need_to_repair' || r.maintenanceReadiness === 'repairing');
  const occupancyPercent = totalRooms > 0 ? Math.round((occupiedRooms.length / totalRooms) * 100) : 0;
  const pct = (count: number) => (totalRooms > 0 ? `${(count / totalRooms) * 100}%` : '0%');

  const actionableRequests = queue.filter((item) => item.status !== 'completed' && item.status !== 'dismissed');
  const pendingReminders = guestReminders.filter((r) => r.status === 'pending');
  const lostFoundClaims = queue.filter((i) => i.category === 'lost_found' && i.status !== 'completed');

  return (
    <div className="space-y-4 pb-6 animate-fade-in">
      {/* 1. Hotel Key Statistics (Dynamic 2-Column KPIs Grid) */}
      <div>
        <div className="flex items-center justify-between mb-2 px-1">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-mist-400">
            Hotel Key Statistics
          </h3>

        </div>
        <div className="grid grid-cols-2 gap-2">
          {kpis.map((k, i) => {
            const Icon = k.icon;
            const handleKpiClick = () => {
              if (k.tab) {
                onNavigate(k.tab, k.options);
                return;
              }
              if (i === 0) onNavigate('stays', { staysFilter: 'arrivals' });
              else if (i === 1) onNavigate('stays', { staysFilter: 'inhouse' });
              else if (i === 2) onNavigate('stays', { staysFilter: 'departures' });
              else if (i === 3) onNavigate('rooms');
              else onNavigate('requests');
            };

            return (
              <button
                key={k.label}
                type="button"
                onClick={handleKpiClick}
                style={{ '--i': i } as CSSProperties}
                className="panel fd-spot p-3 text-left transition active:scale-[0.98] hover:border-cyan-400/40 relative group last:odd:col-span-2"
                {...spotlight}
              >
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-medium text-mist-300 truncate mr-2">{k.label}</p>
                  <span className="accent-soft grid h-6 w-6 place-items-center rounded-md shrink-0 group-hover:scale-110 transition">
                    <Icon className="h-3.5 w-3.5 text-cyan-300" aria-hidden />
                  </span>
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <p className="text-xl font-bold tabular-nums text-white leading-tight">
                    <CountUp value={k.value} />
                  </p>
                  <ChevronRight className="h-3.5 w-3.5 text-mist-400 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition" />
                </div>
                <p className="mt-0.5 text-[10px] text-mist-400 truncate">{k.note}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Guest Operations Overview Card */}
      <div className="p-3.5 rounded-2xl border border-white/10 bg-ink-900/80 shadow-md space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-cyan-500/15 text-cyan-300">
              <UserCheck className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-xs font-bold text-white leading-none">Guest Operations Overview</h3>
              <p className="text-[10px] text-mist-400 mt-0.5">Arrivals, in-house guests &amp; departures</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('stays', { staysFilter: 'all' })}
            className="text-[11px] font-bold text-cyan-300 hover:text-cyan-200 flex items-center gap-0.5"
          >
            <span>All Stays</span>
            <ChevronRight className="h-3 w-3" />
          </button>
        </div>

        {/* 3 Metrics Row */}
        <div className="grid grid-cols-3 gap-2 pt-1 text-center">
          <button
            type="button"
            onClick={() => onNavigate('stays', { staysFilter: 'arrivals' })}
            className="p-2 rounded-xl bg-white/[0.03] border border-white/5 hover:border-cyan-400/30 transition text-left"
          >
            <div className="flex items-center gap-1 text-[10px] text-mist-300 font-medium">
              <LogIn className="h-3 w-3 text-cyan-400 shrink-0" />
              <span>Arrivals</span>
            </div>
            <p className="text-base font-bold text-white mt-0.5">{arrivals.length}</p>
            <p className="text-[9px] text-cyan-300 truncate">
              {arrivalsNeedingId.length > 0 ? `${arrivalsNeedingId.length} need ID` : 'All verified'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('stays', { staysFilter: 'inhouse' })}
            className="p-2 rounded-xl bg-white/[0.03] border border-white/5 hover:border-cyan-400/30 transition text-left"
          >
            <div className="flex items-center gap-1 text-[10px] text-mist-300 font-medium">
              <KeyRound className="h-3 w-3 text-emerald-400 shrink-0" />
              <span>In-House</span>
            </div>
            <p className="text-base font-bold text-white mt-0.5">{inHouse.length}</p>
            <p className="text-[9px] text-emerald-400 truncate">Active stays</p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('stays', { staysFilter: 'departures' })}
            className="p-2 rounded-xl bg-white/[0.03] border border-white/5 hover:border-cyan-400/30 transition text-left"
          >
            <div className="flex items-center gap-1 text-[10px] text-mist-300 font-medium">
              <LogOut className="h-3 w-3 text-amber-400 shrink-0" />
              <span>Departures</span>
            </div>
            <p className="text-base font-bold text-white mt-0.5">{departing.length}</p>
            <p className="text-[9px] text-amber-300 truncate">Checkouts today</p>
          </button>
        </div>

        {/* Quick Action Buttons for Stays */}
        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-white/5">
          <button
            type="button"
            onClick={onAddStay}
            className="py-2 px-3 rounded-xl bg-cyan-500/10 border border-cyan-400/30 text-cyan-200 text-xs font-bold hover:bg-cyan-500/20 active:scale-95 transition flex items-center justify-center gap-1.5"
          >
            <UserCheck className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
            <span>Add Stay</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('vip')}
            className="py-2 px-3 rounded-xl bg-amber-500/10 border border-amber-400/30 text-amber-200 text-xs font-bold hover:bg-amber-500/20 active:scale-95 transition flex items-center justify-center gap-1.5"
          >
            <Crown className="h-3.5 w-3.5 text-amber-300" />
            <span>VIP Guests ({vipCount})</span>
          </button>
        </div>
      </div>

      {/* 4. Room Status & Readiness Overview Card */}
      <div className="p-3.5 rounded-2xl border border-white/10 bg-ink-900/80 shadow-md space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-sky-500/15 text-sky-300">
              <BedDouble className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-xs font-bold text-white leading-none">Room Inventory &amp; Status</h3>
              <p className="text-[10px] text-mist-400 mt-0.5">
                {occupiedRooms.length} of {totalRooms} rooms occupied ({occupancyPercent}%)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('rooms')}
            className="text-[11px] font-bold text-cyan-300 hover:text-cyan-200 flex items-center gap-0.5"
          >
            <span>Rooms Board</span>
            <ChevronRight className="h-3 w-3" />
          </button>
        </div>

        {/* Segmented Occupancy Bar */}
        <div className="space-y-1.5">
          <div className="h-2.5 w-full bg-white/5 rounded-full overflow-hidden flex">
            <div
              style={{ width: pct(occupiedRooms.length) }}
              className="bg-cyan-400 h-full"
              title="Occupied"
            />
            <div
              style={{ width: pct(readyRooms.length) }}
              className="bg-emerald-400 h-full"
              title="Ready"
            />
            <div
              style={{ width: pct(dirtyRooms.length) }}
              className="bg-amber-400 h-full"
              title="Dirty / Cleaning"
            />
            <div
              style={{ width: pct(maintenanceRooms.length) }}
              className="bg-rose-500 h-full"
              title="Maintenance"
            />
          </div>

          {/* Room Status Chips Grid */}
          <div className="grid grid-cols-2 min-[390px]:grid-cols-4 gap-1.5 pt-1 text-center">
            <button
              type="button"
              onClick={() => onNavigate('rooms')}
              className="p-1.5 rounded-lg bg-white/[0.02] border border-white/5 hover:border-emerald-400/30 transition"
            >
              <div className="flex items-center justify-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span className="text-[9px] text-mist-300">Ready</span>
              </div>
              <p className="text-xs font-bold text-emerald-300 mt-0.5">{readyRooms.length}</p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('rooms')}
              className="p-1.5 rounded-lg bg-white/[0.02] border border-white/5 hover:border-cyan-400/30 transition"
            >
              <div className="flex items-center justify-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
                <span className="text-[9px] text-mist-300">Occupied</span>
              </div>
              <p className="text-xs font-bold text-cyan-300 mt-0.5">{occupiedRooms.length}</p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('rooms')}
              className="p-1.5 rounded-lg bg-white/[0.02] border border-white/5 hover:border-amber-400/30 transition"
            >
              <div className="flex items-center justify-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                <span className="text-[9px] text-mist-300">Dirty</span>
              </div>
              <p className="text-xs font-bold text-amber-300 mt-0.5">{dirtyRooms.length}</p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('rooms')}
              className="p-1.5 rounded-lg bg-white/[0.02] border border-white/5 hover:border-rose-500/30 transition"
            >
              <div className="flex items-center justify-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                <span className="text-[9px] text-mist-300">Maintenance</span>
              </div>
              <p className="text-xs font-bold text-rose-300 mt-0.5">{maintenanceRooms.length}</p>
            </button>
          </div>
        </div>
      </div>

      {/* 5. Front Desk Services & Operational Actions */}
      {(enabledModules.requests || enabledModules.lostfound || enabledModules.reminders) && (
        <div>
          <div className="flex items-center justify-between mb-2 px-1">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-mist-400">
              Front Desk Modules
            </h3>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {/* Requests */}
            {enabledModules.requests && (
              <button
                type="button"
                onClick={() => onNavigate('requests', { reqSourceTab: 'guest_requests' })}
                className="p-3 rounded-2xl border border-white/10 bg-ink-900/80 hover:border-cyan-400/40 text-left transition active:scale-[0.98] group last:odd:col-span-2"
              >
                <div className="flex items-center justify-between">
                  <span className="h-7 w-7 rounded-lg bg-cyan-500/15 border border-cyan-400/25 flex items-center justify-center text-cyan-300 group-hover:scale-105 transition">
                    <Inbox className="h-3.5 w-3.5" />
                  </span>
                  {actionableRequests.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-cyan-400 text-ink-950">
                      {actionableRequests.length}
                    </span>
                  )}
                </div>
                <h4 className="text-xs font-bold text-white mt-2 group-hover:text-cyan-200 transition">
                  Requests
                </h4>
                <p className="text-[10px] text-mist-400 mt-0.5">Guest service tickets</p>
              </button>
            )}

            {/* Lost & Found */}
            {enabledModules.lostfound && (
              <button
                type="button"
                onClick={() => onNavigate('lostfound')}
                className="p-3 rounded-2xl border border-white/10 bg-ink-900/80 hover:border-cyan-400/40 text-left transition active:scale-[0.98] group last:odd:col-span-2"
              >
                <div className="flex items-center justify-between">
                  <span className="h-7 w-7 rounded-lg bg-amber-500/15 border border-amber-400/25 flex items-center justify-center text-amber-300 group-hover:scale-105 transition">
                    <PackageSearch className="h-3.5 w-3.5" />
                  </span>
                  {lostFoundClaims.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-300">
                      {lostFoundClaims.length}
                    </span>
                  )}
                </div>
                <h4 className="text-xs font-bold text-white mt-2 group-hover:text-amber-200 transition">
                  Lost &amp; Found
                </h4>
                <p className="text-[10px] text-mist-400 mt-0.5">Claims &amp; logs</p>
              </button>
            )}

            {/* Guest Reminders */}
            {enabledModules.reminders && (
              <button
                type="button"
                onClick={() => onNavigate('reminders')}
                className="p-3 rounded-2xl border border-white/10 bg-ink-900/80 hover:border-cyan-400/40 text-left transition active:scale-[0.98] group last:odd:col-span-2"
              >
                <div className="flex items-center justify-between">
                  <span className="h-7 w-7 rounded-lg bg-sky-500/15 border border-sky-400/25 flex items-center justify-center text-sky-300 group-hover:scale-105 transition">
                    <Bell className="h-3.5 w-3.5" />
                  </span>
                  {pendingReminders.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-white/10 text-mist-300">
                      {pendingReminders.length}
                    </span>
                  )}
                </div>
                <h4 className="text-xs font-bold text-white mt-2 group-hover:text-sky-200 transition">
                  Reminders
                </h4>
                <p className="text-[10px] text-mist-400 mt-0.5">Wake-up &amp; followups</p>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

