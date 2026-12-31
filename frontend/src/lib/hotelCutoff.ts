import { ROOM_TYPES } from '@/lib/hotelCatalog';
import type { DemoState, StayRecord } from '@/types/demo';

export const DEFAULT_CUTOFF_TIME_24 = '10:00';
const STORAGE_PREFIX = 'hr_hotel_cutoff_time_v1:';
const CUTOFF_EVENT = 'hr-cutoff-updated';

function normalizeSlug(slug?: string | null): string {
  const clean = (slug || '').trim().toLowerCase();
  return clean || 'default';
}

export function isValidTime24(value?: string | null): boolean {
  if (!value) return false;
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(value.trim());
}

export function loadHotelCutoffTime(slug?: string | null): string {
  if (typeof window === 'undefined') return DEFAULT_CUTOFF_TIME_24;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${normalizeSlug(slug)}`);
    if (raw && isValidTime24(raw)) return raw.trim();
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_CUTOFF_TIME_24;
}

export function saveHotelCutoffTime(slug: string | null | undefined, time24: string): string {
  const safe = isValidTime24(time24) ? time24.trim() : DEFAULT_CUTOFF_TIME_24;
  const key = normalizeSlug(slug);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, safe);
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new CustomEvent(CUTOFF_EVENT, { detail: { slug: key, time24: safe } }));
  }
  return safe;
}

export function subscribeHotelCutoffTime(
  slug: string | null | undefined,
  onChange: (time24: string) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const targetSlug = normalizeSlug(slug);
  const storageKey = `${STORAGE_PREFIX}${targetSlug}`;

  const onCustom = (e: Event) => {
    const detail = (e as CustomEvent<{ slug?: string; time24?: string }>).detail;
    if (detail?.slug === targetSlug && detail.time24 && isValidTime24(detail.time24)) {
      onChange(detail.time24);
    }
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === storageKey && e.newValue && isValidTime24(e.newValue)) {
      onChange(e.newValue.trim());
    }
  };

  window.addEventListener(CUTOFF_EVENT, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CUTOFF_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

export function formatTime24To12(time24?: string | null): string {
  const safe = isValidTime24(time24) ? time24!.trim() : DEFAULT_CUTOFF_TIME_24;
  const [hStr, mStr] = safe.split(':');
  const h24 = Number(hStr);
  const m = Number(mStr);
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

export function addDaysToIso(isoDate: string, days: number): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return isoDate;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatIsoToShortDate(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return isoDate;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * Returns true when `now` has passed the stay's scheduled `departureDate` at `cutoff24`.
 */
export function isPastCheckoutCutoff(
  departureIso: string | undefined,
  cutoff24: string,
  now = new Date(),
): boolean {
  if (!departureIso || !/^\d{4}-\d{2}-\d{2}$/.test(departureIso)) return false;
  const safeCutoff = isValidTime24(cutoff24) ? cutoff24.trim() : DEFAULT_CUTOFF_TIME_24;
  const [y, m, d] = departureIso.split('-').map(Number);
  const [hh, mm] = safeCutoff.split(':').map(Number);
  const cutoffDate = new Date(y, m - 1, d, hh, mm, 0, 0);
  return now.getTime() >= cutoffDate.getTime();
}

/**
 * Finds another active/expected booking on the same room whose arrival blocks extending `stay`
 * past its scheduled checkout date (same-day turnover or next-day arrival).
 */
export function findConflictingNextBooking(
  stays: StayRecord[],
  stay: StayRecord,
): StayRecord | null {
  if (!stay.departureDate) return null;
  const extendedDay = addDaysToIso(stay.departureDate, 1);
  for (const other of stays) {
    if (other.id === stay.id) continue;
    if (other.room !== stay.room) continue;
    if (other.status === 'checked_out') continue;
    if (!other.arrivalDate) continue;
    // Same-day turnover (arrival == departure) or next-day booking (arrival <= departure + 1)
    if (other.arrivalDate <= extendedDay) {
      return other;
    }
  }
  return null;
}

/**
 * Returns the conflicting next booking if `stay` is currently in-house past checkout cutoff
 * AND another reservation is waiting for the same room.
 */
export function getOverdueCheckoutConflict(
  stays: StayRecord[],
  stay: StayRecord | undefined,
  cutoff24: string,
  now = new Date(),
): StayRecord | null {
  if (!stay || stay.status !== 'in_house' || !stay.departureDate) return null;
  if (!isPastCheckoutCutoff(stay.departureDate, cutoff24, now)) return null;
  return findConflictingNextBooking(stays, stay);
}

/**
 * Estimates 1-night room rate for auto-extension folio charges.
 */
export function estimateNightlyRoomRate(state: DemoState, stay: StayRecord): number {
  const roomTypeMatch = ROOM_TYPES.find(
    (rt) => rt.name.toLowerCase() === (stay.roomType || '').toLowerCase(),
  );
  if (roomTypeMatch && typeof roomTypeMatch.rate === 'number' && roomTypeMatch.rate > 0) {
    return roomTypeMatch.rate;
  }
  const lines = state.folios?.[stay.room] ?? [];
  const roomLine = lines.find((l) => /room|stay|night/i.test(l.label) && !/overstay/i.test(l.label));
  if (roomLine && roomLine.amount > 0) {
    const nights = Math.max(1, stay.nights || 1);
    return Math.round((roomLine.amount / nights) * 100) / 100;
  }
  return 0;
}
