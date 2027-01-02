import type { ComponentType } from 'react';
import {
  Wrench,
  Thermometer,
  Droplets,
  Droplet,
  Zap,
  Tv,
  Sofa,
  Armchair,
  BedDouble,
  DoorClosed,
  KeyRound,
  Snowflake,
  Power,
  Volume2,
  Flame,
  Filter,
  RotateCcw,
  Lightbulb,
  Plug,
  WifiOff,
  Radio,
} from 'lucide-react';

export interface MaintenanceSubcategory {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

export interface MaintenanceCategory {
  id: string;
  name: string;
  icon: ComponentType<{ className?: string }>;
  image: string;
  subcategories: MaintenanceSubcategory[];
}

export const MAINTENANCE_CATEGORIES: MaintenanceCategory[] = [
  {
    id: 'mc1',
    name: 'AC',
    icon: Thermometer,
    image: '',
    subcategories: [
      { id: 'ac-not-cooling', label: 'Not cooling', icon: Snowflake },
      { id: 'ac-not-switching-on', label: 'Not switching on', icon: Power },
      { id: 'ac-remote-issue', label: 'Remote issue', icon: Tv },
      { id: 'ac-unusual-noise', label: 'Unusual noise', icon: Volume2 },
      { id: 'ac-water-leakage', label: 'Water leakage', icon: Droplets },
    ],
  },
  {
    id: 'mc2',
    name: 'Plumbing',
    icon: Droplets,
    image: '',
    subcategories: [
      { id: 'plumb-tap-leakage', label: 'Tap leakage', icon: Droplets },
      { id: 'plumb-shower-issue', label: 'Shower issue', icon: Droplet },
      { id: 'plumb-drain-blockage', label: 'Drain blockage', icon: Filter },
      { id: 'plumb-no-hot-water', label: 'No hot water', icon: Flame },
      { id: 'plumb-toilet-issue', label: 'Toilet issue', icon: RotateCcw },
    ],
  },
  {
    id: 'mc3',
    name: 'Electrical',
    icon: Zap,
    image: '',
    subcategories: [
      { id: 'elec-light', label: 'Light not working', icon: Lightbulb },
      { id: 'elec-power', label: 'Power issue', icon: Zap },
      { id: 'elec-socket', label: 'Switch/socket issue', icon: Plug },
    ],
  },
  {
    id: 'mc4',
    name: 'TV',
    icon: Tv,
    image: '',
    subcategories: [
      { id: 'tv-not-working', label: 'TV not working', icon: Tv },
      { id: 'tv-remote', label: 'Remote issue', icon: Radio },
      { id: 'tv-no-signal', label: 'No signal', icon: WifiOff },
    ],
  },
  {
    id: 'mc5',
    name: 'Furniture',
    icon: Sofa,
    image: '',
    subcategories: [
      { id: 'furn-broken-chair', label: 'Broken chair', icon: Armchair },
      { id: 'furn-bed-issue', label: 'Bed issue', icon: BedDouble },
      { id: 'furn-wardrobe-issue', label: 'Wardrobe issue', icon: DoorClosed },
      { id: 'furn-door-lock-issue', label: 'Door/lock issue', icon: KeyRound },
    ],
  },
  {
    id: 'mc6',
    name: 'Others',
    icon: Wrench,
    image: '',
    subcategories: [],
  },
];

export type MaintenancePriority = 'normal' | 'urgent';
export type MaintenanceVisitType = 'asap' | 'scheduled';
export type MaintenanceRoomAccess = 'yes' | 'no' | null;

export interface MaintenanceTaskFormValue {
  categoryId: string | null;
  subcategory: string | null;
  description: string;
  priority: MaintenancePriority;
  photos: string[];
  visitType: MaintenanceVisitType;
  scheduledDateStr: string;
  scheduledTimeStr: string;
  roomAccess: MaintenanceRoomAccess;
}

export function toDateInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toTimeInputValue(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function parseCheckoutBound(raw?: string | null): { dateStr: string; timeStr: string } | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})(?:[T\s](\d{2}:\d{2}))?/);
  if (isoMatch) {
    return { dateStr: isoMatch[1], timeStr: isoMatch[2] || '11:00' };
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  const hasTime = /\d{1,2}:\d{2}/.test(trimmed);
  return {
    dateStr: toDateInputValue(parsed),
    timeStr: hasTime ? toTimeInputValue(parsed) : '11:00',
  };
}

export function formatScheduledLabel(dateStr: string, timeStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if (!y || !m || !d || Number.isNaN(hh) || Number.isNaN(mm)) {
    return `${dateStr} ${timeStr}`;
  }
  const dt = new Date(y, m - 1, d, hh, mm);
  const datePart = dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const timePart = dt.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${datePart}, ${timePart}`;
}

export function createInitialMaintenanceFormValue(initialDescription = '', initialPriority: MaintenancePriority = 'normal'): MaintenanceTaskFormValue {
  const soon = new Date(Date.now() + 30 * 60 * 1000);
  return {
    categoryId: null,
    subcategory: null,
    description: initialDescription.slice(0, 500),
    priority: initialPriority,
    photos: [],
    visitType: 'asap',
    scheduledDateStr: toDateInputValue(soon),
    scheduledTimeStr: toTimeInputValue(soon),
    roomAccess: null,
  };
}

export function getMaintenanceVisitTimeDisplay(value: MaintenanceTaskFormValue): string {
  return value.visitType === 'asap'
    ? 'As soon as possible'
    : formatScheduledLabel(value.scheduledDateStr, value.scheduledTimeStr);
}

export function getMaintenanceRoomAccessDisplay(roomAccess: MaintenanceRoomAccess): string {
  return roomAccess === 'yes'
    ? 'Yes, authorized team may enter with master key if guest is away'
    : roomAccess === 'no'
      ? 'No, staff must contact guest before entering room'
      : 'Not specified';
}

export function buildMaintenanceTitle(value: MaintenanceTaskFormValue): string {
  const selectedCategory = MAINTENANCE_CATEGORIES.find((c) => c.id === value.categoryId);
  if (!selectedCategory) return 'Maintenance issue';
  if (selectedCategory.id === 'mc6') {
    return `Others · ${value.description.trim().slice(0, 35)}`;
  }
  if (value.subcategory) {
    return `${selectedCategory.name} · ${value.subcategory}`;
  }
  return `${selectedCategory.name} issue`;
}

export function buildMaintenanceDescription(value: MaintenanceTaskFormValue): string {
  const sections = [
    `Issue: ${value.description.trim()}`,
    `Preferred Visit Time: ${getMaintenanceVisitTimeDisplay(value)}`,
    `Room Access Permission: ${getMaintenanceRoomAccessDisplay(value.roomAccess)}`,
    value.photos.length > 0 ? `Attached Evidence: ${value.photos.length} photo(s) attached` : '',
  ].filter(Boolean);
  return sections.join('\n\n');
}

export function validateMaintenanceFormValue(value: MaintenanceTaskFormValue): string | null {
  if (!value.categoryId) {
    return 'Please select what needs attention.';
  }
  const len = value.description.trim().length;
  if (len < 5) {
    return 'Please describe the issue (minimum 5 characters).';
  }
  if (value.description.length > 500) {
    return 'Issue description must be 500 characters or fewer.';
  }
  if (value.roomAccess === null) {
    return 'Please select your room access preference.';
  }
  return null;
}

export function getMaintenanceCategoryById(id: string | null): MaintenanceCategory | undefined {
  return MAINTENANCE_CATEGORIES.find((c) => c.id === id);
}
