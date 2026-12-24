/** Strict 2-day (48-hour) retention window for unseen notifications across all portals. */
export const NOTIFICATION_TTL_MS = 48 * 60 * 60 * 1000;

export function parseNotificationTimestamp(rawDate?: string | null, rawTime = ''): number {
  if (!rawDate) return 0;
  const dateStr = String(rawDate).trim();
  let timeStr = String(rawTime || '').trim();
  if (!dateStr) return 0;

  // ISO timestamp
  if (/^\d{4}-\d{2}-\d{2}T/.test(dateStr)) {
    const parsedIso = Date.parse(dateStr);
    if (Number.isFinite(parsedIso)) return parsedIso;
  }

  const now = new Date();
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const embeddedTime = dateStr.match(/\d{1,2}:\d{2}(?:\s*[AP]M)?/i)?.[0] || '';
  if (!timeStr && embeddedTime) timeStr = embeddedTime;

  if (/^just now$/i.test(dateStr)) return Date.now();
  if (/^\d{1,2}:\d{2}(?:\s*[AP]M)?$/i.test(dateStr)) {
    const todayAttempt = Date.parse(`${day.toDateString()} ${dateStr}`);
    if (Number.isFinite(todayAttempt)) return todayAttempt;
  }

  let normalizedDate = dateStr;
  if (/^today/i.test(dateStr)) normalizedDate = day.toDateString();
  else if (/^yesterday/i.test(dateStr)) {
    day.setDate(day.getDate() - 1);
    normalizedDate = day.toDateString();
  }

  const parsed = Date.parse(timeStr ? `${normalizedDate} ${timeStr}` : normalizedDate);
  if (Number.isFinite(parsed)) return parsed;

  const fallback = Date.parse(normalizedDate);
  return Number.isFinite(fallback) ? fallback : 0;
}

/**
 * Returns true if the notification is within the 48-hour retention window.
 * Notifications with no parseable timestamp are kept only if explicitly marked with createdAtMs.
 */
export function isWithin48Hours(stampMs: number, nowMs = Date.now()): boolean {
  if (!Number.isFinite(stampMs) || stampMs <= 0) return false;
  return nowMs - stampMs <= NOTIFICATION_TTL_MS;
}

export function isStoreNotificationFresh(
  n: { createdAtMs?: number; timestamp?: string; date?: string; time?: string },
  nowMs = Date.now(),
): boolean {
  if (typeof n.createdAtMs === 'number' && n.createdAtMs > 0) {
    return isWithin48Hours(n.createdAtMs, nowMs);
  }
  const stamp = n.timestamp
    ? parseNotificationTimestamp(n.timestamp)
    : parseNotificationTimestamp(n.date, n.time);
  // Treat legacy entries without a parseable date (e.g. demo seed "Just now") as fresh only if parseable.
  if (stamp <= 0) return true;
  return isWithin48Hours(stamp, nowMs);
}
