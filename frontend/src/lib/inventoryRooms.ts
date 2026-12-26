import type { DemoState, MaintenanceReadiness, Readiness, RoomRecord, StayRecord } from '@/types/demo';

export interface RoomTileData {
  no: string;
  floor: number;
  readiness: Readiness;
  maintenanceReadiness?: MaintenanceReadiness;
  occupied: boolean;
  dnd: boolean;
  dndDuration?: string;
  dndInstructions?: string;
  typeTag: string;
  typeFull: string;
  statusLabel: string;
  statusKind: 'ready' | 'occupied' | 'dirty' | 'cleaning' | 'dnd' | 'checkin' | 'checkout' | 'inspection_pending' | 'out_of_order';
  badgeStatus: 'READY' | 'OCCUPIED' | 'BOOKED' | 'REQUIRED INSPECTION' | 'INSPECTION PENDING' | 'CLEANING' | 'OUT_OF_ORDER' | 'DND';
  guestName?: string;
  guestPhone?: string;
  guestEmail?: string;
  bookingRef?: string;
  checkInDate?: string;
  checkOutDate?: string;
  duration?: string;
  guestsCount?: number;
  vipTier?: string;
  folioBalance?: string;
  preferences?: string;
  previousGuest?: string;
  checkoutTime?: string;
  cleanerAssigned?: string;
  cleaningCategory?: 'guest_request' | 'cycle' | 'checkout';
  cycleInfo?: { dueDay: string; cycleDays: number; isOverdue: boolean; nextScheduled: string };
  vip?: boolean;
  stay?: StayRecord;
  pin: string;
  idDocType?: string;
  idDocNumber?: string;
  idVerified?: boolean;
  earlyCheckIn?: boolean;
  earlyCheckInFee?: number;
}

export interface RoomInventorySeed {
  no: string;
  floor: number;
  typeTag: string;
  typeFull: string;
  readiness: Readiness;
  occupied: boolean;
  dnd?: boolean;
  dndDuration?: string;
  dndInstructions?: string;
  badgeStatus: 'READY' | 'OCCUPIED' | 'BOOKED' | 'REQUIRED INSPECTION' | 'INSPECTION PENDING' | 'CLEANING' | 'OUT_OF_ORDER' | 'DND';
  guestName?: string;
  guestPhone?: string;
  guestEmail?: string;
  bookingRef?: string;
  checkInDate?: string;
  checkOutDate?: string;
  duration?: string;
  guestsCount?: number;
  vipTier?: string;
  folioBalance?: string;
  preferences?: string;
  cleanerAssigned?: string;
  cleaningCategory?: 'guest_request' | 'cycle' | 'checkout';
  maintenanceReadiness?: MaintenanceReadiness;
  vip?: boolean;
}

/**
 * Checks whether a stay date string (e.g. "2026-12-15", "Dec 15, 2026 · 14:00", or "Today")
 * falls on today's local calendar date.
 */
export function isScheduledForToday(raw?: string | null): boolean {
  if (!raw) return false;
  const clean = raw.trim();
  if (!clean) return false;
  if (/^today\b/i.test(clean)) return true;
  if (/^(tomorrow|yesterday)\b/i.test(clean)) return false;

  const now = new Date();
  const isoMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  let parsed: Date | null = null;
  if (isoMatch) {
    parsed = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  } else {
    const normalized = clean.split('·')[0].trim();
    const d = new Date(normalized);
    if (!Number.isNaN(d.getTime())) parsed = d;
  }
  if (!parsed || Number.isNaN(parsed.getTime())) return false;
  return (
    parsed.getFullYear() === now.getFullYear() &&
    parsed.getMonth() === now.getMonth() &&
    parsed.getDate() === now.getDate()
  );
}

export const DEFAULT_FLOOR_INFO: Record<number, { name: string; wing: string }> = {
  1: { name: 'FLOOR 1', wing: 'North Garden Wing' },
  2: { name: 'FLOOR 2', wing: 'Central Atrium Wing' },
  3: { name: 'FLOOR 3', wing: 'East Garden Wing' },
  4: { name: 'FLOOR 4', wing: 'Executive Suites Wing' },
  5: { name: 'FLOOR 5', wing: 'Penthouse & Presidential Suites' },
};

export const BASE_ROOM_INVENTORY_27: RoomInventorySeed[] = [
  // Floor 1 (1 room)
  {
    no: '127',
    floor: 1,
    typeTag: 'TWN',
    typeFull: 'Deluxe Twin',
    readiness: 'ready',
    occupied: true,
    badgeStatus: 'READY',
    guestName: 'Hannah Weiss',
    guestPhone: '+1 (555) 349-8821',
    guestEmail: 'hannah.weiss@voyageur.com',
    bookingRef: 'BK-127-9481',
    checkInDate: 'Nov 05, 2026 · 14:00',
    checkOutDate: 'Nov 09, 2026 · 11:00',
    duration: '4 Nights · 2 Guests',
    guestsCount: 2,
    vipTier: 'Gold Member',
    folioBalance: '₹4,250.00',
    preferences: 'Extra feather pillows, quiet courtyard view',
  },
  // Floor 2 (1 room)
  {
    no: '210',
    floor: 2,
    typeTag: 'STE',
    typeFull: 'Suite',
    readiness: 'ready',
    occupied: true,
    badgeStatus: 'READY',
    guestName: 'Aarav Patel',
    guestPhone: '+91 98200 12345',
    guestEmail: 'aarav.patel@horizon-tech.in',
    bookingRef: 'BK-210-4412',
    checkInDate: 'Nov 06, 2026 · 15:30',
    checkOutDate: 'Nov 11, 2026 · 12:00',
    duration: '5 Nights · 1 Guest',
    guestsCount: 1,
    vipTier: 'Silver Member',
    folioBalance: '₹12,800.00',
    preferences: 'Sparkling mineral water upon arrival',
  },
  // Floor 3 (8 rooms)
  {
    no: '301',
    floor: 3,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'ready',
    occupied: true,
    badgeStatus: 'READY',
    guestName: 'Elena Rostova',
    guestPhone: '+44 7700 900123',
    guestEmail: 'elena.rostova@avalon.co.uk',
    bookingRef: 'BK-301-8820',
    checkInDate: 'Nov 04, 2026 · 13:00',
    checkOutDate: 'Nov 08, 2026 · 11:00',
    duration: '4 Nights · 2 Guests',
    guestsCount: 2,
    vipTier: 'Platinum VIP',
    vip: true,
    folioBalance: '₹18,450.00',
    preferences: 'High floor, firm mattress, morning newspaper',
  },
  {
    no: '302',
    floor: 3,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'ready',
    occupied: false,
    badgeStatus: 'READY',
  },
  {
    no: '303',
    floor: 3,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'ready',
    occupied: false,
    badgeStatus: 'READY',
  },
  {
    no: '304',
    floor: 3,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'out_of_order',
    occupied: false,
    badgeStatus: 'OUT_OF_ORDER',
  },
  {
    no: '305',
    floor: 3,
    typeTag: 'STE',
    typeFull: 'Suite',
    readiness: 'ready',
    occupied: true,
    badgeStatus: 'READY',
    guestName: 'Kavita Menon',
    guestPhone: '+91 97112 88491',
    guestEmail: 'kavita.m@apexventures.in',
    bookingRef: 'BK-305-6129',
    checkInDate: 'Nov 03, 2026 · 16:00',
    checkOutDate: 'Nov 07, 2026 · 11:00',
    duration: '4 Nights · 2 Guests',
    guestsCount: 2,
    vipTier: 'Gold Member',
    folioBalance: '₹6,100.00',
    preferences: 'Near elevator, extra bathrobes',
  },
  {
    no: '306',
    floor: 3,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'ready',
    occupied: true,
    badgeStatus: 'OCCUPIED',
    guestName: 'Marcus Vance',
    guestPhone: '+1 (415) 890-2341',
    guestEmail: 'm.vance@solaris-capital.com',
    bookingRef: 'BK-306-1184',
    checkInDate: 'Nov 06, 2026 · 12:00',
    checkOutDate: 'Nov 12, 2026 · 11:00',
    duration: '6 Nights · 1 Guest',
    guestsCount: 1,
    vipTier: 'Diamond Elite VIP',
    vip: true,
    folioBalance: '₹28,900.00',
    preferences: 'Fresh linen daily at 11 AM, green tea sachets',
  },
  {
    no: '307',
    floor: 3,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'inspection_pending',
    occupied: false,
    badgeStatus: 'INSPECTION PENDING',
    cleanerAssigned: 'Arun Patel (Supervisor)',
  },
  {
    no: '308',
    floor: 3,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'ready',
    occupied: false,
    badgeStatus: 'READY',
  },
  // Floor 4 (8 rooms)
  {
    no: '401',
    floor: 4,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'ready',
    occupied: true,
    badgeStatus: 'READY',
    guestName: 'Sarah Jenkins',
    guestPhone: '+61 412 345 678',
    guestEmail: 's.jenkins@pacific-design.au',
    bookingRef: 'BK-401-7731',
    checkInDate: 'Nov 02, 2026 · 15:00',
    checkOutDate: 'Nov 08, 2026 · 10:00',
    duration: '6 Nights · 2 Guests',
    guestsCount: 2,
    vipTier: 'Gold Member',
    folioBalance: '₹9,450.00',
    preferences: 'High floor corner view, soy milk',
  },
  {
    no: '402',
    floor: 4,
    typeTag: 'KNG',
    typeFull: 'Grand Deluxe Ocean King',
    readiness: 'ready',
    occupied: true,
    badgeStatus: 'READY',
    guestName: 'David Chen',
    guestPhone: '+65 9123 4567',
    guestEmail: 'david.chen@sing-ventures.sg',
    bookingRef: 'BK-402-0923',
    checkInDate: 'Nov 05, 2026 · 14:00',
    checkOutDate: 'Nov 10, 2026 · 12:00',
    duration: '5 Nights · 2 Guests',
    guestsCount: 2,
    vipTier: 'Platinum VIP',
    vip: true,
    folioBalance: '₹15,200.00',
    preferences: 'Ocean front view, extra large bath towels',
  },
  {
    no: '403',
    floor: 4,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'ready',
    occupied: true,
    badgeStatus: 'OCCUPIED',
    guestName: 'Rohan Deshmukh',
    guestPhone: '+91 99887 66554',
    guestEmail: 'r.deshmukh@mumbai-law.in',
    bookingRef: 'BK-403-4490',
    checkInDate: 'Nov 04, 2026 · 18:00',
    checkOutDate: 'Nov 09, 2026 · 11:00',
    duration: '5 Nights · 1 Guest',
    guestsCount: 1,
    vipTier: 'Silver Member',
    folioBalance: '₹8,700.00',
    preferences: 'Quiet room away from ice machine',
  },
  {
    no: '404',
    floor: 4,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'ready',
    occupied: false,
    badgeStatus: 'READY',
  },
  {
    no: '405',
    floor: 4,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'ready',
    occupied: false,
    badgeStatus: 'READY',
  },
  {
    no: '406',
    floor: 4,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'ready',
    occupied: false,
    badgeStatus: 'READY',
  },
  {
    no: '407',
    floor: 4,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'inspection_pending',
    occupied: false,
    badgeStatus: 'INSPECTION PENDING',
    cleanerAssigned: 'Arun Patel (Supervisor)',
  },
  {
    no: '408',
    floor: 4,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'ready',
    occupied: false,
    badgeStatus: 'READY',
  },
  // Floor 5 (9 rooms)
  {
    no: '501',
    floor: 5,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'ready',
    occupied: true,
    badgeStatus: 'READY',
    guestName: 'Vikram Malhotra',
    guestPhone: '+91 98199 55432',
    guestEmail: 'v.malhotra@malhotra-group.com',
    bookingRef: 'BK-501-1102',
    checkInDate: 'Nov 01, 2026 · 12:00',
    checkOutDate: 'Nov 08, 2026 · 12:00',
    duration: '7 Nights · 2 Guests',
    guestsCount: 2,
    vipTier: 'Ambassador VIP',
    vip: true,
    folioBalance: '₹42,000.00',
    preferences: 'VIP airport transfer, personal butler on call',
  },
  {
    no: '502',
    floor: 5,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'ready',
    occupied: true,
    badgeStatus: 'OCCUPIED',
    guestName: 'Ananya Roy',
    guestPhone: '+91 98300 22119',
    guestEmail: 'ananya.roy@calcutta-arts.org',
    bookingRef: 'BK-502-3981',
    checkInDate: 'Nov 06, 2026 · 14:00',
    checkOutDate: 'Nov 10, 2026 · 11:00',
    duration: '4 Nights · 1 Guest',
    guestsCount: 1,
    vipTier: 'Gold Member',
    folioBalance: '₹14,500.00',
    preferences: 'Hypoallergenic bedding, herbal tea selection',
  },
  {
    no: '503',
    floor: 5,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'ready',
    occupied: false,
    badgeStatus: 'READY',
  },
  {
    no: '504',
    floor: 5,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'ready',
    occupied: false,
    badgeStatus: 'READY',
  },
  {
    no: '505',
    floor: 5,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'ready',
    occupied: false,
    badgeStatus: 'READY',
  },
  {
    no: '506',
    floor: 5,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'inspection_pending',
    occupied: false,
    badgeStatus: 'INSPECTION PENDING',
    cleanerAssigned: 'Arun Patel (Supervisor)',
  },
  {
    no: '507',
    floor: 5,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'ready',
    occupied: false,
    badgeStatus: 'READY',
  },
  {
    no: '508',
    floor: 5,
    typeTag: 'STE',
    typeFull: 'Executive Suite',
    readiness: 'out_of_order',
    occupied: false,
    badgeStatus: 'OUT_OF_ORDER',
  },
  {
    no: '518',
    floor: 5,
    typeTag: 'PRS',
    typeFull: 'Penthouse Grand Suite',
    readiness: 'ready',
    occupied: true,
    badgeStatus: 'OCCUPIED',
    guestName: 'Priya Nair',
    guestPhone: '+91 98201 44921',
    guestEmail: 'priya.nair@nair-enterprises.in',
    bookingRef: 'BK-518-0001',
    checkInDate: 'Nov 02, 2026 · 12:00',
    checkOutDate: 'Nov 10, 2026 · 12:00',
    duration: '8 Nights · 2 Guests',
    guestsCount: 2,
    vipTier: 'Ambassador VIP',
    vip: true,
    folioBalance: '₹0.00 (House Account)',
    preferences: 'Aromatherapy lavender turn-down, organic coconut water',
  },
];

function generateRoomPin(roomNo: string): string {
  const n = parseInt(roomNo.replace(/\D/g, '') || '101', 10);
  const code = ((n * 137 + 49) % 9000) + 1000;
  return `${code}#`;
}

/**
 * Computes the unified dynamic list of rooms, active floors, and floor metadata
 * based on state, custom rooms/floors added, and removed rooms/floors.
 */
export function getComputedRoomsAndFloors(
  state: DemoState,
  roomOverrides?: Record<string, Partial<RoomTileData>>,
  hotelSlug?: string
): {
  allRooms: RoomTileData[];
  floors: number[];
  floorInfo: Record<number, { name: string; wing: string }>;
} {
  const isDefaultDemoHotel = !hotelSlug || hotelSlug === 'grand-adp';
  const stateRooms: RoomRecord[] = state.frontDesk?.rooms ?? [];
  const stays: StayRecord[] = state.frontDesk?.stays ?? [];

  const removedRoomNos = new Set(state.removedRoomNos ?? []);
  const removedFloors = new Set(state.removedFloors ?? []);

  // 1. Merge Floor Information
  // Default template floors only apply to default grand-adp demo hotel
  const floorInfo: Record<number, { name: string; wing: string }> = isDefaultDemoHotel
    ? { ...DEFAULT_FLOOR_INFO }
    : {};

  (state.customFloors ?? []).forEach((cf) => {
    if (!removedFloors.has(cf.floor)) {
      floorInfo[cf.floor] = {
        name: cf.name || `FLOOR ${cf.floor}`,
        wing: cf.wing || `Floor ${cf.floor} Wing`,
      };
    }
  });

  // 2. Build Base Specs
  // For grand-adp default demo hotel, use baseline 27 rooms if not removed.
  // For newly created or other hotels, start with a completely empty list!
  const combinedSpecs: RoomInventorySeed[] = [];

  if (isDefaultDemoHotel) {
    BASE_ROOM_INVENTORY_27.forEach((base) => {
      if (!removedRoomNos.has(base.no) && !removedFloors.has(base.floor)) {
        combinedSpecs.push(base);
      }
    });
  }

  // Custom added rooms from user / backend DB (update or append matching room specs)
  (state.customRooms ?? []).forEach((cr) => {
    if (!removedRoomNos.has(cr.no) && !removedFloors.has(cr.floor)) {
      const idx = combinedSpecs.findIndex((s) => s.no === cr.no);
      const mapped: RoomInventorySeed = {
        no: cr.no,
        floor: cr.floor,
        typeTag: cr.typeTag || 'DLX',
        typeFull: cr.typeFull || 'Deluxe Room',
        readiness: cr.readiness || 'ready',
        occupied: cr.occupied || false,
        dnd: cr.dnd || false,
        dndDuration: cr.dndDuration,
        dndInstructions: cr.dndInstructions,
        badgeStatus: cr.badgeStatus || (cr.occupied ? 'OCCUPIED' : 'READY'),
        guestName: cr.guestName,
        guestPhone: cr.guestPhone,
        guestEmail: cr.guestEmail,
        bookingRef: cr.bookingRef,
        checkInDate: cr.checkInDate,
        checkOutDate: cr.checkOutDate,
        duration: cr.duration,
        guestsCount: cr.guestsCount,
        vip: cr.vip,
        vipTier: cr.vipTier,
        preferences: cr.preferences,
        cleanerAssigned: cr.cleanerAssigned,
        cleaningCategory: (cr.cleaningCategory as string) === 'post_departure' ? 'checkout' : cr.cleaningCategory,
        maintenanceReadiness: cr.maintenanceReadiness,
      };
      if (idx >= 0) {
        const prevSpec = combinedSpecs[idx];
        combinedSpecs[idx] = {
          ...prevSpec,
          ...mapped,
          // Never inherit stale demo cleaner/category when room comes from PostgreSQL
          cleanerAssigned: cr.cleanerAssigned,
          cleaningCategory: (cr.cleaningCategory as string) === 'post_departure' ? 'checkout' : cr.cleaningCategory,
          dnd: Boolean(cr.dnd),
          dndDuration: cr.dndDuration,
          dndInstructions: cr.dndInstructions,
          // Clear previous seed contact if backend room is vacant or updated with a new stay
          guestName: cr.occupied || String(cr.badgeStatus || '') === 'EXPECTED' || String(cr.badgeStatus || '') === 'BOOKED' ? (cr.guestName ?? prevSpec.guestName) : undefined,
          guestPhone: cr.occupied || String(cr.badgeStatus || '') === 'EXPECTED' || String(cr.badgeStatus || '') === 'BOOKED' ? cr.guestPhone : undefined,
          guestEmail: cr.occupied || String(cr.badgeStatus || '') === 'EXPECTED' || String(cr.badgeStatus || '') === 'BOOKED' ? cr.guestEmail : undefined,
          bookingRef: cr.occupied || String(cr.badgeStatus || '') === 'EXPECTED' || String(cr.badgeStatus || '') === 'BOOKED' ? cr.bookingRef : undefined,
          maintenanceReadiness: cr.maintenanceReadiness,
        };
      } else {
        combinedSpecs.push(mapped);
      }
    }
  });

  const backendRoomNoSet = new Set((state.customRooms ?? []).map((cr) => cr.no));

  // 3. Map into full RoomTileData objects with live state
  const allRooms: RoomTileData[] = combinedSpecs.map((spec) => {
    const no = spec.no;
    const floor = spec.floor;

    const existingStateRoom = stateRooms.find((r) => r.no === no);
    const override = roomOverrides ? roomOverrides[no] : undefined;
    const stay = stays.find((s) => s.room === no && s.status === 'in_house');
    const expectedStay = stays.find((s) => s.room === no && s.status === 'expected');
    const activeStay = stay ?? expectedStay;

    let readiness: Readiness = existingStateRoom?.readiness ?? spec.readiness;
    let occupied = existingStateRoom !== undefined ? existingStateRoom.occupied : spec.occupied;
    let dnd = backendRoomNoSet.has(no)
      ? Boolean(spec.dnd ?? existingStateRoom?.dnd)
      : Boolean(state.guestPreferences?.[no]?.dnd ?? existingStateRoom?.dnd ?? spec.dnd);
    let badgeStatus = spec.badgeStatus;
    let maintenanceReadiness: MaintenanceReadiness = spec.maintenanceReadiness ?? 'ready';
    let cleaningCategoryOverride: RoomTileData['cleaningCategory'] | null = null;

    if (override) {
      if (override.readiness !== undefined) readiness = override.readiness;
      if (override.occupied !== undefined) occupied = override.occupied;
      if (override.dnd !== undefined) dnd = override.dnd;
      if (override.maintenanceReadiness !== undefined) maintenanceReadiness = override.maintenanceReadiness;
      if ('cleaningCategory' in override) {
        cleaningCategoryOverride = override.cleaningCategory;
      }
    }

    let statusKind: RoomTileData['statusKind'] = 'ready';
    let statusLabel = 'Ready';
    const previousGuest = undefined;
    const checkoutTime = undefined;
    const cleanerAssigned = spec.cleanerAssigned;
    const normalizedCategory =
      cleaningCategoryOverride !== null
        ? cleaningCategoryOverride
        : (spec.cleaningCategory as string) === 'post_departure'
          ? 'checkout'
          : spec.cleaningCategory;
    const effectiveOccupied = Boolean(occupied || stay?.status === 'in_house');
    const cleaningCategory: RoomTileData['cleaningCategory'] =
      normalizedCategory === 'guest_request' && !effectiveOccupied
        ? undefined
        : readiness === 'ready' && !dnd && normalizedCategory !== 'guest_request'
          ? undefined
          : normalizedCategory;
    const cycleInfo: RoomTileData['cycleInfo'] = cleaningCategory === 'cycle' ? {
      dueDay: 'Due Today',
      cycleDays: 3,
      isOverdue: false,
      nextScheduled: 'Today 11:30 (Day 3 of 4)',
    } : undefined;

    if (dnd) {
      statusKind = 'dnd';
      statusLabel = 'DND';
      badgeStatus = 'DND';
    } else if (effectiveOccupied && cleaningCategory === 'guest_request') {
      statusKind = 'cleaning';
      statusLabel = 'Cleaning';
      badgeStatus = 'CLEANING';
    } else if (readiness === 'cleaning' || readiness === 'dirty' || (!effectiveOccupied && cleaningCategory === 'checkout')) {
      statusKind = readiness === 'cleaning' ? 'cleaning' : 'dirty';
      statusLabel = readiness === 'cleaning' ? 'Cleaning' : 'Dirty';
      badgeStatus = 'CLEANING';
    } else if (stay && stay.status === 'in_house') {
      occupied = true;
      badgeStatus = 'OCCUPIED';
      if (isScheduledForToday(stay.departureDate ?? stay.departure ?? spec.checkOutDate)) {
        statusKind = 'checkout';
        statusLabel = `Check-Out · ${stay.guest.split(' ')[0]}`;
      } else {
        statusKind = 'occupied';
        statusLabel = stay.guest.split(' ')[0];
      }
    } else if (expectedStay) {
      occupied = false;
      badgeStatus = 'BOOKED';
      if (isScheduledForToday(expectedStay.arrivalDate ?? expectedStay.arrival ?? spec.checkInDate)) {
        statusKind = 'checkin';
        statusLabel = `Check-In · ${expectedStay.guest.split(' ')[0]}`;
      } else {
        statusKind = 'occupied';
        statusLabel = `Booked · ${expectedStay.guest.split(' ')[0]}`;
      }
    } else if (occupied) {
      statusKind = 'occupied';
      statusLabel = spec.guestName ? spec.guestName.split(' ')[0] : 'Occupied';
      badgeStatus = 'OCCUPIED';
    } else if (readiness === 'out_of_order') {
      statusKind = 'out_of_order';
      statusLabel = 'Out of Order';
      badgeStatus = 'OUT_OF_ORDER';
    } else if (readiness === 'inspection_pending' || readiness === 'inspection_failed') {
      statusKind = 'inspection_pending';
      statusLabel = 'Required Inspection';
      badgeStatus = 'REQUIRED INSPECTION';
    } else {
      statusKind = 'ready';
      statusLabel = 'Ready';
      badgeStatus = 'READY';
    }

    const hasRegisteredGuest = Boolean(activeStay || occupied);
    const folioLines = state.folios?.[no] ?? [];
    const stayCharges = activeStay?.charges ?? [];
    const specNumeric = parseFloat(String(spec.folioBalance || '').replace(/[^0-9.]/g, ''));
    const liveFolioBalance = hasRegisteredGuest
      ? (() => {
          if (folioLines.length > 0) {
            const paidFromLines = folioLines.filter((l) => l.paid).reduce((s, l) => s + (Number.isFinite(l.amount) ? l.amount : 0), 0);
            const total = folioLines.reduce((s, l) => s + (Number.isFinite(l.amount) ? l.amount : 0), 0);
            const paid = Math.max(paidFromLines, activeStay?.paid ?? 0);
            const outstanding = Math.max(0, Math.round((total - paid) * 100) / 100);
            return outstanding === 0 ? '₹0.00 (Settled)' : `₹${outstanding.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
          }
          if (stayCharges.length > 0) {
            const total = stayCharges.reduce((s, c) => s + (Number.isFinite(c.amount) ? c.amount : 0), 0);
            const outstanding = Math.max(0, Math.round((total - (activeStay?.paid ?? 0)) * 100) / 100);
            return outstanding === 0 ? '₹0.00 (Settled)' : `₹${outstanding.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
          }
          if (spec.folioBalance) return spec.folioBalance;
          if (Number.isFinite(specNumeric) && specNumeric > 0) {
            const outstanding = Math.max(0, Math.round((specNumeric - (activeStay?.paid ?? 0)) * 100) / 100);
            return outstanding === 0 ? '₹0.00 (Settled)' : `₹${outstanding.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
          }
          return undefined;
        })()
      : undefined;

    return {
      no,
      floor,
      readiness,
      occupied,
      dnd,
      dndDuration: spec.dndDuration,
      dndInstructions: spec.dndInstructions,
      typeTag: spec.typeTag,
      typeFull: spec.typeFull,
      statusLabel,
      statusKind,
      badgeStatus,
      guestName: hasRegisteredGuest ? (activeStay?.guest ?? spec.guestName) : undefined,
      guestPhone: hasRegisteredGuest ? (activeStay ? activeStay.guestPhone : spec.guestPhone) : undefined,
      guestEmail: hasRegisteredGuest ? (activeStay ? activeStay.guestEmail : spec.guestEmail) : undefined,
      bookingRef: hasRegisteredGuest ? (activeStay ? (activeStay.bookingRef ?? activeStay.id) : spec.bookingRef) : undefined,
      checkInDate: hasRegisteredGuest ? (activeStay?.arrival ?? spec.checkInDate) : undefined,
      checkOutDate: hasRegisteredGuest ? (activeStay?.departure ?? spec.checkOutDate) : undefined,
      duration: hasRegisteredGuest
        ? (activeStay
            ? `${activeStay.nights} Night${activeStay.nights === 1 ? '' : 's'} · ${activeStay.guests ?? 1} Guest${(activeStay.guests ?? 1) === 1 ? '' : 's'}`
            : spec.duration)
        : undefined,
      guestsCount: hasRegisteredGuest ? (activeStay?.guests ?? spec.guestsCount ?? 1) : undefined,
      vipTier: hasRegisteredGuest ? (activeStay ? activeStay.vipTier : spec.vipTier) : undefined,
      folioBalance: liveFolioBalance,
      preferences: hasRegisteredGuest
        ? (state.guestPreferences?.[no]?.personalInstructions ||
            activeStay?.preferencesSummary ||
            activeStay?.dietarySummary ||
            (!activeStay ? spec.preferences : undefined))
        : undefined,
      previousGuest,
      checkoutTime,
      cleanerAssigned,
      cleaningCategory,
      cycleInfo,
      vip: hasRegisteredGuest ? Boolean(activeStay ? activeStay.vip : spec.vip) : false,
      stay: activeStay,
      pin: generateRoomPin(no),
      maintenanceReadiness,
    };
  });

  // Sort rooms by floor then room number
  allRooms.sort((a, b) => {
    if (a.floor !== b.floor) return a.floor - b.floor;
    return a.no.localeCompare(b.no, undefined, { numeric: true });
  });

  // 4. Compute unique floor list
  const floorSet = new Set<number>();
  allRooms.forEach((r) => floorSet.add(r.floor));
  Object.keys(floorInfo).forEach((fStr) => {
    const fNum = parseInt(fStr, 10);
    if (!removedFloors.has(fNum)) {
      floorSet.add(fNum);
    }
  });

  const floors = Array.from(floorSet).sort((a, b) => a - b);

  return { allRooms, floors, floorInfo };
}

export interface RoomActiveBadge {
  key: string;
  label: string;
  className: string;
}

/**
 * Returns ALL currently active status badges/flags for a room so occupancy/schedule
 * states and operational flags (Cleaning, Maintenance, Inspection, DND, Check-Out)
 * render together simultaneously instead of overwriting one another.
 */
export function getRoomActiveBadges(
  room: RoomTileData,
  opts?: {
    dndEnabled?: boolean;
    isReady?: boolean;
    isCheckInToday?: boolean;
    isCheckOutToday?: boolean;
  },
): RoomActiveBadge[] {
  const badges: RoomActiveBadge[] = [];
  const dndEnabled = opts?.dndEnabled ?? true;
  const isOccupied = Boolean(room.occupied || room.stay?.status === 'in_house');
  const isCleaning =
    (isOccupied && room.cleaningCategory === 'guest_request') ||
    room.readiness === 'dirty' ||
    room.readiness === 'cleaning';
  const isNeedRepair =
    room.maintenanceReadiness === 'need_to_repair' ||
    (room.readiness === 'out_of_order' && room.maintenanceReadiness !== 'repairing');
  const isRepairing = room.maintenanceReadiness === 'repairing';
  const isInspection =
    room.readiness === 'inspection_pending' || room.readiness === 'inspection_failed';
  const isDnd = Boolean(dndEnabled && room.dnd);

  // 1. Occupancy / Schedule Base Badge
  if (isOccupied) {
    badges.push({
      key: 'booked',
      label: 'BOOKED',
      className:
        'bg-[#ede9fe] text-[#6d28d9] border border-[#ddd6fe] dark:bg-indigo-500/20 dark:text-indigo-300 dark:border-indigo-500/30',
    });
  } else if (opts?.isCheckInToday) {
    badges.push({
      key: 'checkin',
      label: 'CHECK-IN',
      className:
        'bg-[#e0f2fe] text-[#0369a1] border border-[#bae6fd] dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/30',
    });
  } else if (
    opts?.isReady ||
    (!isCleaning && !isNeedRepair && !isRepairing && !isInspection && !isDnd && room.readiness === 'ready')
  ) {
    badges.push({
      key: 'ready',
      label: 'READY',
      className:
        'bg-[#dcfce7] text-[#15803d] border border-[#bbf7d0] dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30',
    });
  }

  // 2. Simultaneous Operational Flags
  if (opts?.isCheckOutToday) {
    badges.push({
      key: 'checkout',
      label: 'CHECK-OUT',
      className:
        'bg-[#ffedd5] text-[#c2410c] border border-[#fed7aa] dark:bg-orange-500/20 dark:text-orange-300 dark:border-orange-500/30',
    });
  }
  if (isCleaning) {
    badges.push({
      key: 'cleaning',
      label: 'CLEANING',
      className:
        'bg-[#fef3c7] text-[#b45309] border border-[#fde68a] dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30',
    });
  }
  if (isNeedRepair) {
    badges.push({
      key: 'need_to_repair',
      label: 'NEED TO REPAIR',
      className:
        'bg-rose-500/15 text-rose-600 border border-rose-500/30 dark:text-rose-300',
    });
  }
  if (isRepairing) {
    badges.push({
      key: 'repairing',
      label: 'REPAIRING',
      className:
        'bg-sky-500/15 text-sky-700 border border-sky-500/30 dark:text-sky-300',
    });
  }
  if (isInspection) {
    badges.push({
      key: 'inspection',
      label: 'REQUIRED INSPECTION',
      className:
        'bg-[#f1f5f9] text-[#334155] border border-[#e2e8f0] dark:bg-slate-700/40 dark:text-slate-300 dark:border-slate-600/40',
    });
  }
  if (isDnd) {
    badges.push({
      key: 'dnd',
      label: 'DND',
      className:
        'bg-[#ffe4e6] text-[#be123c] border border-[#fecdd3] dark:bg-rose-500/25 dark:text-rose-300 dark:border-rose-500/40',
    });
  }

  return badges;
}
