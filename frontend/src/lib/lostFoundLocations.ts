export const DEFAULT_LOST_FOUND_LOCATIONS: string[] = [
  'Hotel Lobby / Reception',
  'Grand Restaurant & Terrace',
  'Lapis Lounge & Bar',
  'Infinity Pool & Cabanas',
  'Fitness Center & Spa',
  'Guest Floor Corridors / Elevators',
  'In-room / Suite',
  'Valet / Parking Deck',
  'Conference & Banquet Halls',
  'Outside / Hotel Perimeter',
];

const STORAGE_PREFIX = 'lf_locations_v1:';
const UPDATE_EVENT = 'lf-locations-updated';

function storageKey(slug?: string | null): string {
  const clean = (slug || 'default').trim().toLowerCase();
  return `${STORAGE_PREFIX}${clean || 'default'}`;
}

export function loadLostFoundLocations(slug?: string | null): string[] {
  if (typeof window === 'undefined') return DEFAULT_LOST_FOUND_LOCATIONS;
  try {
    const raw = window.localStorage.getItem(storageKey(slug));
    if (!raw) return DEFAULT_LOST_FOUND_LOCATIONS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_LOST_FOUND_LOCATIONS;
    const clean = parsed
      .filter((v): v is string => typeof v === 'string')
      .map((v) => v.trim())
      .filter(Boolean);
    return clean.length > 0 ? clean : DEFAULT_LOST_FOUND_LOCATIONS;
  } catch {
    return DEFAULT_LOST_FOUND_LOCATIONS;
  }
}

export function saveLostFoundLocations(
  slug: string | null | undefined,
  locations: string[],
): string[] {
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const raw of locations) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    deduped.push(trimmed);
  }
  const next = deduped.length > 0 ? deduped : DEFAULT_LOST_FOUND_LOCATIONS;

  if (typeof window !== 'undefined') {
    const key = storageKey(slug);
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
    window.dispatchEvent(
      new CustomEvent(UPDATE_EVENT, { detail: { key, locations: next } }),
    );
  }

  return next;
}

export function subscribeLostFoundLocations(
  slug: string | null | undefined,
  onChange: (locations: string[]) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const key = storageKey(slug);

  const onCustom = (event: Event) => {
    const detail = (event as CustomEvent<{ key?: string; locations?: string[] }>).detail;
    if (detail?.key === key && Array.isArray(detail.locations)) {
      onChange(detail.locations);
    }
  };

  const onStorage = (event: StorageEvent) => {
    if (event.key === key) {
      onChange(loadLostFoundLocations(slug));
    }
  };

  window.addEventListener(UPDATE_EVENT, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(UPDATE_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}
