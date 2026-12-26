import type { FeedEntry, StayRecord } from '@/types/demo';
import { parseNotificationTimestamp } from '@/lib/notificationExpiry';

/** Automatic 7-day rolling retention window for Front Desk Recent Activity. */
export const FRONT_DESK_ACTIVITY_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Automatic 30-day retention window for completed Check-Out stay history. */
export const CHECKED_OUT_STAY_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Parses display dates ("Today, 4:15 PM", "21 Dec", "2026-12-21", ISO) safely into epoch ms. */
export function parseActivityTimestamp(raw?: string | null): number {
  if (!raw) return 0;
  const s = String(raw).trim();
  if (!s) return 0;

  // Handle "21 Dec" / "5 Jan" without explicit year so cross-year dates aren't placed in the future.
  const dayMonthOnly = s.match(/^(\d{1,2})\s+([A-Za-z]{3,9})$/);
  if (dayMonthOnly) {
    const now = new Date();
    const year = now.getFullYear();
    let parsed = Date.parse(`${dayMonthOnly[1]} ${dayMonthOnly[2]} ${year}`);
    if (Number.isFinite(parsed) && parsed - now.getTime() > 30 * 24 * 60 * 60 * 1000) {
      parsed = Date.parse(`${dayMonthOnly[1]} ${dayMonthOnly[2]} ${year - 1}`);
    }
    if (Number.isFinite(parsed)) return parsed;
  }

  return parseNotificationTimestamp(s);
}

/** Returns true if an activity entry falls within the 7-day Front Desk rolling window. */
export function isFrontDeskActivityFresh(
  entry: { createdAtMs?: number; at?: string },
  nowMs = Date.now(),
): boolean {
  if (typeof entry.createdAtMs === 'number' && entry.createdAtMs > 0) {
    return nowMs - entry.createdAtMs <= FRONT_DESK_ACTIVITY_TTL_MS;
  }
  const stamp = parseActivityTimestamp(entry.at);
  if (stamp <= 0) return true;
  return nowMs - stamp <= FRONT_DESK_ACTIVITY_TTL_MS;
}

/** Deletes feed entries strictly older than 7 days. */
export function pruneFeedEntries<T extends { createdAtMs?: number; at?: string }>(
  entries: T[],
  nowMs = Date.now(),
): T[] {
  return (entries ?? []).filter((e) => isFrontDeskActivityFresh(e, nowMs));
}

/** Returns true if a checked-out stay is strictly older than 30 days. Active stays always return false. */
export function isCheckedOutStayExpired(
  stay: Pick<StayRecord, 'status' | 'checkedOutAtMs' | 'departureDate' | 'departure'>,
  nowMs = Date.now(),
): boolean {
  if (stay.status !== 'checked_out') return false;
  if (typeof stay.checkedOutAtMs === 'number' && stay.checkedOutAtMs > 0) {
    return nowMs - stay.checkedOutAtMs > CHECKED_OUT_STAY_TTL_MS;
  }
  const stamp =
    parseActivityTimestamp(stay.departureDate) ||
    parseActivityTimestamp(stay.departure);
  if (stamp <= 0) return false;
  return nowMs - stamp > CHECKED_OUT_STAY_TTL_MS;
}

/** Removes checked-out stays older than 30 days without touching active or upcoming stays. */
export function pruneExpiredCheckedOutStays(
  stays: StayRecord[],
  nowMs = Date.now(),
): StayRecord[] {
  return (stays ?? []).filter((st) => !isCheckedOutStayExpired(st, nowMs));
}

const EXCLUDED_ROLES = new Set([
  'f&b manager',
  'f&b supervisor',
  'f&b dispatcher',
  'kitchen expediter',
  'admin',
  'general manager',
  'department manager',
  'duty manager',
  'finance',
  'auto-router',
  'dispatcher',
  'fulfiller',
  'supervisor',
]);

const EXCLUDED_TEXT_RE =
  /\b(added dish|removed dish|updated dish|dish details|custom dish|menu item|menu updated|dining menu|new service added|service catalog|state set to|test request dispatched|routing rule|compensation claim|duty status|emergency shift relief|reassignment|escalation acknowledged|blocker on|claimed .+ from open queue|photo attached|availability updated|inspection directive|acted on escalated task|stood down|draft safety alert)\b/i;

const FD_EVENT_TEXT_RE =
  /\b(message|replied|responded|reply|add stay|checked in|check-in|arriving|checked out|check-out|moved from|move room|folio|early check-in|id verified|guest information permanently deleted|do not disturb|\bdnd\b|dirty|cleaning|ready|maintenance|repair|inspection|out of order|turnover|room status|request|routed|forwarded|submitted|placed|completed|resolved|acknowledged|lost|found|claim|reminder|wake-?up|alarm|complaint|incident|safety alert)\b/i;

/**
 * Allows ONLY Front Desk-relevant operations inside Front Desk "Recent Activity":
 * - Guest messages sent/received by Front Desk
 * - Guest stay events (Add Stay, Check-In, Check-Out, room move, folio settlement)
 * - Room status changes (Cleaning/Dirty, Maintenance, DND, Ready, Inspection)
 * - Guest requests received, routed, or completed
 * - Lost & Found reports or updates
 * - Reminders created or triggered
 *
 * Strictly excludes unrelated department actions (F&B menu edits, dish additions/removals, etc.).
 */
export function isFrontDeskActivityEntry(
  entry: Pick<FeedEntry, 'role' | 'text'>,
): boolean {
  const role = (entry.role || '').trim().toLowerCase();
  const text = (entry.text || '').trim();
  if (!text) return false;

  if (EXCLUDED_TEXT_RE.test(text)) return false;

  if (role === 'front desk' || role === 'guest communication') {
    return true;
  }

  if (role === 'guest portal') {
    return FD_EVENT_TEXT_RE.test(text);
  }

  if (EXCLUDED_ROLES.has(role)) {
    return false;
  }

  // Allow Housekeeping / Maintenance updates strictly when describing room status changes
  if (role === 'housekeeping' || role === 'maintenance' || role === 'maintenance & engineering') {
    return /\b(dnd|do not disturb|dirty|cleaning|ready|maintenance|repair|inspection|out of order|turnover|room status)\b/i.test(
      text,
    );
  }

  return false;
}
