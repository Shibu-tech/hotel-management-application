/**
 * Reusable native desktop notification helper for HelloReception (Tauri v2).
 *
 * Safe on all platforms:
 * - Web browsers and Capacitor Android immediately short-circuit (`isTauriApp() === false`).
 * - Dynamic import avoids bundling/executing Tauri IPC code on non-desktop clients.
 * - Deduplicates repeated event keys in memory so duplicate alerts cannot spam the OS tray.
 * - Uses HelloReception's registered Windows AppUserModelID (`com.helloreception.desktop`) via
 *   `send_windows_toast` on Windows so notifications appear reliably when open, minimized, or
 *   hidden in the system tray, and emits click payloads for deep-link navigation.
 * - Keep notification `title` and `body` free of sensitive PII (no guest names, emails, phones,
 *   room tokens, passwords, or payment details).
 */

export interface DesktopNotificationAction {
  slug?: string;
  tab?: string;
  requestId?: number;
  kind?: string;
}

export interface DesktopNotificationOptions {
  /** Short, non-sensitive notification heading (e.g. "New Guest Request"). */
  title: string;
  /** Short, non-sensitive operational summary shown on the OS toast. */
  body: string;
  /** Optional stable key used to suppress duplicate native notifications. */
  dedupeKey?: string;
  /** When true, displays the native toast without an OS sound (e.g. muted or app played chime). */
  silent?: boolean;
  /** Optional in-app navigation metadata emitted when the user clicks the OS notification. */
  action?: DesktopNotificationAction;
}

const DEDUPE_TTL_MS = 5 * 60_000;
const MAX_DEDUPE_ENTRIES = 200;

const sentKeys = new Map<string, number>();
let permissionDeniedInSession = false;

let desktopNotificationsMuted = false;
let muteSyncStarted = false;
let muteEventSeq = 0;
const muteListeners = new Set<(muted: boolean) => void>();

function applyDesktopMuteState(muted: boolean): void {
  const next = Boolean(muted);
  if (desktopNotificationsMuted === next) return;
  desktopNotificationsMuted = next;
  muteListeners.forEach((listener) => {
    try {
      listener(next);
    } catch {
      // Ignore individual listener failures
    }
  });
}

function ensureDesktopMuteSync(): void {
  if (muteSyncStarted || !isTauriApp()) return;
  muteSyncStarted = true;

  void (async () => {
    try {
      const [{ listen }, { invoke }] = await Promise.all([
        import('@tauri-apps/api/event'),
        import('@tauri-apps/api/core'),
      ]);

      await listen<boolean>('desktop-notifications-muted-changed', (event) => {
        muteEventSeq += 1;
        applyDesktopMuteState(Boolean(event.payload));
      });

      const seqBeforeFetch = muteEventSeq;
      const initialMuted = await invoke<boolean>('get_desktop_notifications_muted');
      if (muteEventSeq === seqBeforeFetch) {
        applyDesktopMuteState(Boolean(initialMuted));
      }
    } catch (err) {
      muteSyncStarted = false;
      console.warn('[HelloReception Desktop] Failed to sync system tray mute state:', err);
    }
  })();
}

/**
 * Returns whether the user has enabled "Mute Notifications" in the Windows system tray.
 * Always returns `false` on web browsers and Capacitor Android.
 */
export function isDesktopNotificationsMuted(): boolean {
  if (!isTauriApp()) return false;
  ensureDesktopMuteSync();
  return desktopNotificationsMuted;
}

/**
 * Subscribes to Windows system tray mute/unmute changes inside Tauri.
 * Immediately invokes the listener with the current cached state.
 */
export function subscribeDesktopMuteChange(listener: (muted: boolean) => void): () => void {
  if (!isTauriApp()) {
    return () => {};
  }
  ensureDesktopMuteSync();
  muteListeners.add(listener);
  listener(desktopNotificationsMuted);
  return () => {
    muteListeners.delete(listener);
  };
}

export function isTauriApp(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function isWindowsDesktop(): boolean {
  return typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent);
}

/**
 * Allows live SSE/polling updates to continue when the Tauri desktop window is minimized
 * or hidden in the system tray, while keeping web browsers and Capacitor paused when hidden.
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
 * Checks OS notification permission inside Tauri (including Windows Settings opt-out)
 * and requests permission only when needed.
 */
export async function ensureDesktopNotificationPermission(): Promise<boolean> {
  if (!isTauriApp() || permissionDeniedInSession) {
    return false;
  }

  if (isWindowsDesktop()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const winStatus = await invoke<string>('get_windows_notification_status');
      if (winStatus === 'denied') {
        permissionDeniedInSession = true;
        return false;
      }
    } catch {
      // Fall back to plugin permission check below
    }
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

  const silent = Boolean(options.silent) || isDesktopNotificationsMuted();
  const actionPayload = options.action ? JSON.stringify(options.action) : null;

  if (isWindowsDesktop()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('send_windows_toast', {
        title: options.title,
        body: options.body,
        silent,
        actionPayload,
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

function parseActionPayload(raw: unknown): DesktopNotificationAction | null {
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as DesktopNotificationAction;
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }
  if (raw && typeof raw === 'object') {
    return raw as DesktopNotificationAction;
  }
  return null;
}

/**
 * Subscribes to native Windows toast click events inside Tauri and also consumes
 * any pending click action recorded while the window was restoring.
 */
export function subscribeDesktopNotificationClicks(
  onAction: (action: DesktopNotificationAction) => void,
): () => void {
  if (!isTauriApp()) {
    return () => {};
  }

  let disposed = false;
  let unlisten: (() => void) | undefined;

  void (async () => {
    try {
      const [{ listen }, { invoke }] = await Promise.all([
        import('@tauri-apps/api/event'),
        import('@tauri-apps/api/core'),
      ]);
      if (disposed) return;

      unlisten = await listen<string>('desktop-notification-clicked', (event) => {
        if (disposed) return;
        const parsed = parseActionPayload(event.payload);
        if (parsed) {
          onAction(parsed);
        }
      });

      const pending = await invoke<string | null>('take_pending_notification_action');
      if (!disposed && pending) {
        const parsed = parseActionPayload(pending);
        if (parsed) {
          onAction(parsed);
        }
      }
    } catch (err) {
      console.warn('[HelloReception Desktop] Failed to subscribe to notification clicks:', err);
    }
  })();

  return () => {
    disposed = true;
    unlisten?.();
  };
}
