'use client';

import { useState, useMemo, useEffect } from 'react';
import {
  Sparkles,
  UtensilsCrossed,
  Wrench,
  Flower2,
  MessageSquare,
  Bell,
  MoonStar,
  HeartHandshake,
  PackageSearch,
  Search,
  CheckCircle2,
  Clock,
  ArrowRight,
  ShieldCheck,
  ChevronRight,
  Layers,
  PartyPopper,
  Scale,
} from 'lucide-react';
import { useDemo } from '@/lib/store';
import { GuestSectionHeader } from '@/components/guest/guestUi';
import type { GuestTabProps, GuestTabId, GuestServicesSubtab } from '@/components/guest/types';

// Specialized views for deep navigation when a service is opened
import { DiningSection } from './DiningSection';
import { RoomServiceTab } from './RoomServiceTab';
import { ComplaintsSection } from './ComplaintsSection';
import { LostFoundSection } from './LostFoundSection';
import { ToFrontDeskSubtab } from './ToFrontDeskSubtab';
import { RemindersSubtab } from './RemindersSubtab';
import { DndSubtab } from './DndSubtab';
import { useGuestDndSync } from '@/components/guest/useGuestDndSync';
import { BookServiceSubtab } from './BookServiceSubtab';
import { HousekeepingCatalogueSection } from './HousekeepingCatalogueSection';
import { MaintenanceTab } from './MaintenanceTab';
import { SpaConciergeTab } from './SpaConciergeTab';
import { EventsCelebrationsSection } from './EventsCelebrationsSection';
import { GUEST_SUBTAB_SERVICE_MAP, useGuestPortalServices } from '@/lib/useServiceVisibility';

export function AllServicesSection({
  room,
  roomType,
  hotelSlug,
  isAuthenticatedGuest,
  guestName,
  onNavigate,
  initialSubtab,
}: GuestTabProps) {
  const { state } = useDemo();
  const { isServiceEnabled } = useGuestPortalServices();
  const dndEnabled = isServiceEnabled('DND');
  const { isDndActive } = useGuestDndSync(room, undefined, { enabled: dndEnabled });

  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | 'room' | 'dining' | 'desk'>('all');
  const [activeSubView, setActiveSubView] = useState<GuestServicesSubtab | null>(
    (initialSubtab as GuestServicesSubtab) && initialSubtab !== 'all' ? (initialSubtab as GuestServicesSubtab) : null,
  );

  useEffect(() => {
    setActiveSubView(
      initialSubtab && initialSubtab !== 'all' ? (initialSubtab as GuestServicesSubtab) : null
    );
  }, [initialSubtab]);

  useEffect(() => {
    if (!activeSubView) return;
    const mapped = GUEST_SUBTAB_SERVICE_MAP[activeSubView];
    if (mapped && !isServiceEnabled(mapped)) {
      setActiveSubView(null);
    }
  }, [activeSubView, isServiceEnabled]);

  const isEventsEnabled = isServiceEnabled('EVENT_CELEBRATION') && state.eventsConfig?.enabled !== false;
  const eventsSubtitle = state.eventsConfig?.subtitle || 'Plan your special moments with us.';

  const SERVICES = [
    ...(isEventsEnabled
      ? [
          {
            id: 'events_celebrations' as const,
            name: 'Events & Celebrations 🎉',
            category: 'dining' as const,
            categoryBadge: 'Banquets & Celebrations',
            icon: PartyPopper,
            color: 'bg-amber-400/15 text-amber-300 border-amber-400/30',
            tagline: eventsSubtitle,
            highlights: ['Weddings & Galas', 'Birthday & Anniversaries', 'Theme Decor & Catering', 'Dedicated Event Butler'],
            actionText: 'Plan an Event 🎉',
          },
        ]
      : []),
    {
      id: 'room_service' as const,
      name: 'Room Service',
      category: 'room',
      categoryBadge: 'Housekeeping & Care',
      icon: Sparkles,
      color: 'bg-cyan-400/15 text-cyan-300 border-cyan-400/30',
      tagline: 'Towels, bed linen, room refresh & luxury toiletries',
      highlights: ['Extra towels & pillows', 'Turndown service', 'Hygiene refills', 'Full room refresh'],
      actionText: 'Request Room Service',
    },
    {
      id: 'dining' as const,
      name: 'Dining',
      category: 'dining',
      categoryBadge: 'Gourmet Culinary',
      icon: UtensilsCrossed,
      color: 'bg-amber-400/15 text-amber-300 border-amber-400/30',
      tagline: 'Gourmet cuisine, chef specials, beverages & desserts',
      highlights: ['Artisan burgers & mains', 'Indian & Continental specials', 'Fine beverages & desserts', 'Live kitchen status'],
      actionText: 'Browse Dining Menu',
    },
    {
      id: 'maintenance' as const,
      name: 'Maintenance & Technical Support',
      category: 'room',
      categoryBadge: 'Engineering & Repairs',
      icon: Wrench,
      color: 'bg-sky-400/15 text-sky-300 border-sky-400/30',
      tagline: 'AC temperature, plumbing, electrical & electronics',
      highlights: ['Climate control calibration', 'Plumbing & water', 'TV & audio connectivity', 'Rapid duty engineering'],
      actionText: 'Report an Issue',
    },
    {
      id: 'spa' as const,
      name: 'Spa, Concierge & Recreation',
      category: 'dining',
      categoryBadge: 'Wellness & Concierge',
      icon: Flower2,
      color: 'bg-purple-400/15 text-purple-300 border-purple-400/30',
      tagline: 'Holistic wellness treatments, airport transfers & leisure activities',
      highlights: ['Essential & luxury spa therapies', 'Chauffeur & airport transfers', 'Dining & ticket reservations', 'Fitness, sports & leisure activities'],
      actionText: 'Explore & Book Services',
    },
    {
      id: 'front_desk' as const,
      name: 'Front Desk Requests',
      category: 'desk' as const,
      categoryBadge: '24/7 Front Office',
      icon: MessageSquare,
      color: 'bg-indigo-400/15 text-indigo-300 border-indigo-400/30',
      tagline: 'Submit requests, special arrangements, wake-up help & attachments directly to Front Desk',
      highlights: ['Request categories', 'Preferred date & time', 'Special instructions', 'Photo & document attachments'],
      actionText: 'Open Front Desk Requests',
    },
    {
      id: 'reminders' as const,
      name: 'Reminders & Wake-up Calls',
      category: 'desk',
      categoryBadge: 'Guest Reminders',
      icon: Bell,
      color: 'bg-amber-400/15 text-amber-300 border-amber-400/30',
      tagline: 'Scheduled telephone wake-up calls & taxi transfers',
      highlights: ['Automated wake-up rings', 'Airport taxi pickups', 'Luggage collection times', 'Scheduled front desk alerts'],
      actionText: 'Schedule Reminder',
    },
    {
      id: 'dnd' as const,
      name: 'Do Not Disturb (DND)',
      category: 'room',
      categoryBadge: 'Suite Privacy',
      icon: MoonStar,
      color: isDndActive
        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
        : 'bg-white/10 text-mist-300 border-white/10',
      tagline: 'Communicate privacy preferences directly to all staff',
      highlights: ['Instant activation/deactivation', 'Custom duration schedule', 'Special delivery notes', 'Front Desk live sync'],
      actionText: isDndActive ? 'Manage DND (Active)' : 'Activate DND',
    },
    {
      id: 'lost_found' as const,
      name: 'Lost and Found',
      category: 'desk',
      categoryBadge: 'Concierge Custody',
      icon: PackageSearch,
      color: 'bg-teal-400/15 text-teal-300 border-teal-400/30',
      tagline: 'Lodge missing items or enquire about property turned in',
      highlights: ['Search cataloged turn-ins', 'Ownership verification', 'File lost report', 'Security vault protection'],
      actionText: 'Open Lost & Found',
    },
  ];

  const filteredServices = useMemo(() => {
    return SERVICES.filter((s) => {
      const mappedKey = GUEST_SUBTAB_SERVICE_MAP[s.id];
      if (mappedKey && !isServiceEnabled(mappedKey)) return false;
      const matchCat = activeCategory === 'all' || s.category === activeCategory;
      const matchSearch =
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (s.tagline || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.highlights.some((h) => h.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchCat && matchSearch;
    });
  }, [SERVICES, activeCategory, searchQuery, isServiceEnabled]);

  // If a subview is currently open, render it with a back button
  if (activeSubView) {
    // Events & Celebrations renders cleanly without duplicated back banner
    if (activeSubView === 'events_celebrations') {
      return (
        <EventsCelebrationsSection room={room} guestName={guestName} onNavigate={onNavigate} />
      );
    }

    return (
      <div className="space-y-4">
        {/* Sub-view rendered without top pill bar per specification */}

        {/* Render specific service component */}
        {activeSubView === 'dining' && (
          <DiningSection room={room} guestName={guestName} onNavigate={onNavigate} />
        )}
        {(activeSubView === 'room_service' || activeSubView === 'housekeeping') && (
          <HousekeepingCatalogueSection room={room} guestName={guestName} onNavigate={onNavigate} />
        )}
        {activeSubView === 'lost_found' && (
          <LostFoundSection room={room} guestName={guestName} onNavigate={onNavigate} />
        )}
        {(activeSubView === 'front_desk' || activeSubView === 'compensation' || activeSubView === 'complaints') && (
          <ToFrontDeskSubtab
            room={room}
            guestName={guestName}
            onNavigate={onNavigate}
            initialSubtab={activeSubView}
          />
        )}
        {activeSubView === 'reminders' && (
          <RemindersSubtab room={room} guestName={guestName} onNavigate={onNavigate} />
        )}
        {activeSubView === 'dnd' && (
          <DndSubtab room={room} guestName={guestName} onNavigate={onNavigate} />
        )}
        {activeSubView === 'maintenance' && (
          <MaintenanceTab
            room={room}
            guestName={guestName}
            onNavigate={onNavigate}
          />
        )}
        {(activeSubView === 'spa' || activeSubView === 'concierge' || activeSubView === 'recreation') && (
          <SpaConciergeTab
            room={room}
            roomType={roomType}
            hotelSlug={hotelSlug}
            isAuthenticatedGuest={isAuthenticatedGuest}
            guestName={guestName}
            onNavigate={onNavigate}
            initialSubtab={activeSubView}
          />
        )}
        {activeSubView === 'book' && (
          <BookServiceSubtab
            room={room}
            guestName={guestName}
            onNavigate={onNavigate}
            initialSubtab={activeSubView}
          />
        )}
      </div>
    );
  }

  return (
    <div data-guest-section="services-tab" className="space-y-6 sm:space-y-8 pb-12 max-w-7xl mx-auto w-full">
      {/* Header & Search */}
      <div className="guest-card p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Layers className="h-4 w-4 text-amber-400" />
              <span>All Hotel Services &amp; Amenities</span>
            </h2>
          </div>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-mist-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search towels, dining, AC repair, wake-up call, taxi, folio..."
            className="guest-field w-full pl-10 pr-4 py-2 text-xs text-white"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-2 text-xs text-mist-400 hover:text-white"
            >
              Clear
            </button>
          )}
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none text-xs">
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-all ${
              activeCategory === 'all'
                ? 'bg-amber-400 text-ink-950 font-bold shadow-sm'
                : 'bg-white/5 text-mist-300 hover:text-white hover:bg-white/10'
            }`}
          >
            All Services ({SERVICES.filter((s) => !GUEST_SUBTAB_SERVICE_MAP[s.id] || isServiceEnabled(GUEST_SUBTAB_SERVICE_MAP[s.id])).length})
          </button>
          <button
            type="button"
            onClick={() => setActiveCategory('room')}
            className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-all ${
              activeCategory === 'room'
                ? 'bg-amber-400 text-ink-950 font-bold shadow-sm'
                : 'bg-white/5 text-mist-300 hover:text-white hover:bg-white/10'
            }`}
          >
            Room Comfort ({SERVICES.filter((s) => s.category === 'room' && (!GUEST_SUBTAB_SERVICE_MAP[s.id] || isServiceEnabled(GUEST_SUBTAB_SERVICE_MAP[s.id]))).length})
          </button>
          <button
            type="button"
            onClick={() => setActiveCategory('dining')}
            className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-all ${
              activeCategory === 'dining'
                ? 'bg-amber-400 text-ink-950 font-bold shadow-sm'
                : 'bg-white/5 text-mist-300 hover:text-white hover:bg-white/10'
            }`}
          >
            Dining &amp; Celebrations ({SERVICES.filter((s) => s.category === 'dining' && (!GUEST_SUBTAB_SERVICE_MAP[s.id] || isServiceEnabled(GUEST_SUBTAB_SERVICE_MAP[s.id]))).length})
          </button>
          <button
            type="button"
            onClick={() => setActiveCategory('desk')}
            className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-all ${
              activeCategory === 'desk'
                ? 'bg-amber-400 text-ink-950 font-bold shadow-sm'
                : 'bg-white/5 text-mist-300 hover:text-white hover:bg-white/10'
            }`}
          >
            Front Desk &amp; Care ({SERVICES.filter((s) => s.category === 'desk' && (!GUEST_SUBTAB_SERVICE_MAP[s.id] || isServiceEnabled(GUEST_SUBTAB_SERVICE_MAP[s.id]))).length})
          </button>
        </div>
      </div>

      {/* Services List / Cards */}
      <div className="space-y-4">
        <GuestSectionHeader
          title="Available Services Directory"
          hint={`${filteredServices.length} direct services ready for Room ${room}`}
        />

        {filteredServices.length === 0 ? (
          <div className="guest-card p-6 text-center text-xs text-mist-400">
            No services match &quot;{searchQuery}&quot;. Please try a different search keyword.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
            {filteredServices.map((svc) => {
              const Icon = svc.icon;

              return (
                <div
                  key={svc.id}
                  className="guest-card overflow-hidden flex flex-col justify-between hover:border-amber-400/40 transition-colors border border-white/10 group"
                >
                  {/* Card Content Body */}
                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg border ${svc.color}`}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-mist-400">
                          {svc.categoryBadge}
                        </p>
                        <h3 className="text-sm font-bold text-white group-hover:text-amber-300 transition-colors">
                          {svc.name}
                        </h3>
                        <p className="text-xs text-mist-300 mt-0.5 line-clamp-2">
                          {svc.tagline}
                        </p>
                        <p className="mt-1.5 text-[11px] text-mist-400 line-clamp-1">
                          {svc.highlights.join(' · ')}
                        </p>
                      </div>
                    </div>

                    {/* Card Footer with CTA */}
                    <div className="pt-3 border-t border-white/5 flex items-center justify-between gap-3">
                      {svc.id === 'dnd' && isDndActive && (
                        <span className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                          <MoonStar className="h-3.5 w-3.5 animate-pulse" />
                          <span>Active</span>
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setActiveSubView(svc.id);
                          onNavigate('services', svc.id);
                        }}
                        className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-400/40 text-amber-300 text-xs font-semibold hover:bg-amber-400 hover:text-ink-950 transition-colors"
                      >
                        <span>{svc.actionText}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
