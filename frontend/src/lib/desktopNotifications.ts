/**
 * Reusable native desktop notification helper for HelloReception (Tauri v2).
 *
 * Safe on all platforms:
 * - Web browsers and Capacitor Android immediately short-circuit (`isTauriApp() === false`).
 * - Dynamic import avoids bundling/executing Tauri IPC code on non-desktop clients.
 * - Deduplicates repeated event keys in memory so duplicate alerts cannot spam the OS tray.
 * - Uses HelloReception's registered Windows AppUserModelID (`com.helloreception.desktop`) via
 *   `send_windows_toast` on Windows so notifications appear reliably in BOTH `tauri dev` and
 *   installed builds with native sound (avoiding `tauri-plugin-notification`'s silent PowerShell
 *   dev fallback), and falls back to `@tauri-apps/plugin-notification` on macOS/Linux.
 * - Keep notification `title` and `body` free of sensitive PII (no guest names, emails, phones,
 *   room tokens, passwords, or payment details).
 */

export interface DesktopNotificationOptions {
  /** Short, non-sensitive notification heading (e.g. "New Guest Request"). */
  title: string;
  /** Short, non-sensitive operational summary shown on the OS toast. */
  body: string;
  /** Optional stable key used to suppress duplicate native notifications. */
  dedupeKey?: string;
  /** When true, displays the native toast without an OS sound (e.g. muted or app played chime). */
  silent?: boolean;
}

const DEDUPE_TTL_MS = 5 * 60_000;
const MAX_DEDUPE_ENTRIES = 200;

const sentKeys = new Map<string, number>();
let permissionDeniedInSession = false;

export function isTauriApp(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function isWindowsDesktop(): boolean {
  return typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent);
}

/**
 * Allows live SSE/polling updates to continue when the Tauri desktop window is minimized,
 * while keeping normal web browsers and Capacitor Android paused when hidden.
 */
export function shouldRunRealtimeWhileHidden(): boolean {
  return isTauriApp();
}

function pruneDedupeCache(now: number): void {
  if (sentKeys.size <= MAX_DEDUPE_ENTRIES) return;
  for (const [key, timestamp] of sentKeys.entries()) {
    if (now - timestamp > DEDUPE_TTL_MS) {
      sentKeys.delete(key);
    }
  }
  while (sentKeys.size > MAX_DEDUPE_ENTRIES) {
    const oldestKey = sentKeys.keys().next().value;
    if (!oldestKey) break;
    sentKeys.delete(oldestKey);
  }
}

function wasRecentlySent(dedupeKey: string): boolean {
  const now = Date.now();
  const prev = sentKeys.get(dedupeKey);
  return prev !== undefined && now - prev < DEDUPE_TTL_MS;
}

function markSent(dedupeKey: string): void {
  const now = Date.now();
  sentKeys.set(dedupeKey, now);
  pruneDedupeCache(now);
}

/**
 * Checks OS notification permission inside Tauri and requests it only when not yet granted.
 * Returns `false` outside Tauri, if permission is denied, or if the plugin call fails.
 */
export async function ensureDesktopNotificationPermission(): Promise<boolean> {
  if (!isTauriApp() || permissionDeniedInSession) {
    return false;
  }

  try {
    const { isPermissionGranted, requestPermission } = await import(
      '@tauri-apps/plugin-notification'
    );

    const granted = await isPermissionGranted();
    if (granted) {
      return true;
    }

    const result = await requestPermission();
    if (result === 'granted') {
      return true;
    }

    if (result === 'denied') {
      permissionDeniedInSession = true;
    }
    return false;
  } catch (err) {
    console.warn('[HelloReception Desktop] Notification permission check failed:', err);
    return false;
  }
}

/**
 * Sends a native OS notification when running inside the Tauri desktop wrapper.
 */
export async function sendDesktopNotification(
  options: DesktopNotificationOptions,
): Promise<boolean> {
  if (!isTauriApp()) {
    return false;
  }

  const key = options.dedupeKey?.trim();
  if (key && wasRecentlySent(key)) {
    return false;
  }

  const hasPermission = await ensureDesktopNotificationPermission();
  if (!hasPermission) {
    return false;
  }

  // Re-check after awaiting permission in case a concurrent call already sent the same key.
  if (key && wasRecentlySent(key)) {
    return false;
  }

  const silent = Boolean(options.silent);

  if (isWindowsDesktop()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('send_windows_toast', {
        title: options.title,
        body: options.body,
        silent,
      });
      if (key) {
        markSent(key);
      }
      return true;
    } catch (err) {
      console.warn(
        '[HelloReception Desktop] send_windows_toast failed, falling back to notification plugin:',
        err,
      );
    }
  }

  try {
    const { sendNotification } = await import('@tauri-apps/plugin-notification');
    sendNotification({
      title: options.title,
      body: options.body,
      sound: silent ? undefined : 'Default',
    });
    if (key) {
      markSent(key);
    }
    return true;
  } catch (err) {
    console.warn('[HelloReception Desktop] sendNotification failed:', err);
    return false;
  }
}
