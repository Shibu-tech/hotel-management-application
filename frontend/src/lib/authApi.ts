/**
 * Centralized API client using HttpOnly cookie sessions + Double-Submit Cookie CSRF protection.
 * NEVER stores authentication tokens or passwords in localStorage or sessionStorage.
 */

export type BackendRole =
  | 'ADMIN'
  | 'GENERAL_MANAGER'
  | 'SUPERVISOR'
  | 'FRONT_DESK'
  | 'FULFILLER'
  | 'GUEST';

export interface AuthSessionUser {
  userId: number;
  email: string;
  fullName: string;
  role: BackendRole;
  employeeCode?: string | null;
  hotelId?: number | null;
  hotelName?: string | null;
  hotelSlug?: string | null;
  hotelLogo?: string | null;
  departmentId?: number | null;
  departmentName?: string | null;
  gender?: string | null;
  dutyStatus?: 'ON_DUTY' | 'ON_BREAK' | 'OFF_DUTY' | string | null;
  mustChangePassword: boolean;
  redirectUrl: string;
}

export class ApiError extends Error {
  status: number;
  fieldErrors?: Record<string, string>;

  constructor(status: number, message: string, fieldErrors?: Record<string, string>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

export function normalizeApiBaseUrl(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return 'http://localhost:8080/api';
  }
  if (/\/api$/i.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed}/api`;
}

export function getApiBaseUrl(): string {
  const configured = (process.env.NEXT_PUBLIC_API_URL || '').trim();
  const normalized = normalizeApiBaseUrl(configured);

  // Proxy cross-origin requests (both on Vercel HTTPS and local http://localhost:3000)
  // through Next.js same-origin `/api/*` rewrites so browser CORS preflights are avoided
  // and HttpOnly auth cookies + Double-Submit XSRF-TOKEN cookies stay first-party.
  if (
    configured &&
    typeof window !== 'undefined' &&
    /^https?:\/\//i.test(normalized)
  ) {
    try {
      const apiOrigin = new URL(normalized).origin;
      if (apiOrigin !== window.location.origin) {
        return '/api';
      }
    } catch {
      // Fall back to normalized URL if parsing fails
    }
  }

  return normalized;
}

/**
 * Testing/demo Quick Access autofill panel flag.
 * Enabled by default for local & staging/Vercel testing.
 * Set NEXT_PUBLIC_DEV_QUICK_ACCESS=false (or gate on NODE_ENV !== 'production') to hide on live rollout.
 * NOTE: Quick Access ONLY autofills email & password inputs — all logins still go through full backend auth.
 */
export function isDevQuickAccessEnabled(): boolean {
  return process.env.NEXT_PUBLIC_DEV_QUICK_ACCESS !== 'false';
}

export function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

let activeHealthPing: Promise<boolean> | null = null;

/**
 * Lightweight non-blocking backend wake-up ping (especially helpful for Render cold starts
 * on Tauri desktop launch). Deduplicates concurrent calls and aborts after timeoutMs.
 */
export function pingBackendHealth(timeoutMs = 10_000): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (activeHealthPing) return activeHealthPing;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : null;

  activeHealthPing = fetch(`${getApiBaseUrl()}/health`, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
    signal: controller?.signal,
  })
    .then((res) => res.ok)
    .catch(() => false)
    .finally(() => {
      if (timer !== null) window.clearTimeout(timer);
      activeHealthPing = null;
    });

  return activeHealthPing;
}

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const url = path.startsWith('http://') || path.startsWith('https://')
    ? path
    : `${getApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;

  const method = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers || {});

  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (init.body && !headers.has('Content-Type') && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  // Attach CSRF header for cookie-authenticated mutating requests (skip CSRF-exempt auth endpoints)
  const isCsrfExemptAuth =
    path === '/auth/login' ||
    path === '/auth/forgot-password' ||
    path === '/guest-auth/login';
  if (MUTATING_METHODS.has(method) && !isCsrfExemptAuth) {
    let xsrf = readCookie('XSRF-TOKEN');
    if (!xsrf && typeof window !== 'undefined') {
      try {
        await fetch(`${getApiBaseUrl()}/health`, {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
        });
        xsrf = readCookie('XSRF-TOKEN');
      } catch {
        // Ignore priming failure and proceed with request
      }
    }
    if (xsrf && !headers.has('X-XSRF-TOKEN')) {
      headers.set('X-XSRF-TOKEN', xsrf);
    }
  }

  let response = await fetch(url, {
    ...init,
    method,
    headers,
    credentials: 'include',
    cache: init.cache ?? 'no-store',
  });

  // Back off and retry on transient HTTP 429 (e.g. Render edge/cold-start throttling)
  if (response.status === 429 && typeof window !== 'undefined') {
    const maxRetries = method === 'GET' ? 3 : 2;
    const backoffMs = [3000, 6000, 10000];
    for (let attempt = 0; attempt < maxRetries && response.status === 429; attempt++) {
      let shouldRetry = method === 'GET';
      if (!shouldRetry) {
        try {
          const cloneText = await response.clone().text();
          shouldRetry = !/too many login attempts/i.test(cloneText);
        } catch {
          shouldRetry = true;
        }
      }
      if (!shouldRetry) break;

      const retryAfterSec = Number(response.headers.get('retry-after'));
      const waitMs =
        Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? Math.min(Math.max(retryAfterSec * 1000, 2000), 10000)
          : backoffMs[attempt] ?? 5000;
      await new Promise((r) => setTimeout(r, waitMs));
      response = await fetch(url, {
        ...init,
        method,
        headers,
        credentials: 'include',
        cache: init.cache ?? 'no-store',
      });
    }
  }

  // If a browser tab holds a stale XSRF-TOKEN cookie, refresh it once and retry
  if (response.status === 403 && MUTATING_METHODS.has(method) && typeof window !== 'undefined') {
    try {
      await fetch(`${getApiBaseUrl()}/health`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      const refreshedXsrf = readCookie('XSRF-TOKEN');
      if (refreshedXsrf && refreshedXsrf !== headers.get('X-XSRF-TOKEN')) {
        headers.set('X-XSRF-TOKEN', refreshedXsrf);
        return fetch(url, {
          ...init,
          method,
          headers,
          credentials: 'include',
          cache: init.cache ?? 'no-store',
        });
      }
    } catch {
      // Return original 403 response if CSRF refresh fails
    }
  }

  return response;
}

export async function parseApiJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const errObj = (parsed && typeof parsed === 'object') ? (parsed as Record<string, unknown>) : null;
    const message =
      (errObj && typeof errObj.message === 'string' && errObj.message) ||
      (res.status === 429
        ? 'Too many requests in a short time. Please wait 30 seconds and try again.'
        : `Request failed (HTTP ${res.status})`);
    const fieldErrors =
      errObj && errObj.fieldErrors && typeof errObj.fieldErrors === 'object'
        ? (errObj.fieldErrors as Record<string, string>)
        : undefined;
    throw new ApiError(res.status, message, fieldErrors);
  }

  return parsed as T;
}

export async function loginWithBackend(email: string, password: string): Promise<AuthSessionUser> {
  const res = await apiFetch('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      password,
    }),
  });
  return parseApiJson<AuthSessionUser>(res);
}

export async function fetchCurrentSessionStatus(): Promise<{
  user: AuthSessionUser | null;
  transientError: boolean;
}> {
  try {
    const res = await apiFetch('/auth/me', { method: 'GET' });
    if (res.status === 401 || res.status === 403) {
      return { user: null, transientError: false };
    }
    if (res.status >= 500) {
      return { user: null, transientError: true };
    }
    if (!res.ok) {
      return { user: null, transientError: false };
    }
    const user = await parseApiJson<AuthSessionUser>(res);
    return { user, transientError: false };
  } catch {
    return { user: null, transientError: true };
  }
}

export async function fetchCurrentSession(): Promise<AuthSessionUser | null> {
  const { user } = await fetchCurrentSessionStatus();
  return user;
}

export async function logoutFromBackend(): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      const { unregisterFulfillerPushNotifications } = await import('@/lib/pushNotifications');
      await unregisterFulfillerPushNotifications();
    } catch {
      // Ignore push token cleanup errors
    }
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 3000) : null;
  try {
    await apiFetch('/auth/logout', {
      method: 'POST',
      keepalive: true,
      signal: controller?.signal,
    });
  } catch {
    // Even if network fails or times out, client clears in-memory session state
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }
}

export async function changePasswordWithBackend(
  currentPassword: string,
  newPassword: string,
): Promise<AuthSessionUser> {
  const res = await apiFetch('/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  return parseApiJson<AuthSessionUser>(res);
}

export async function requestForgotPassword(email: string): Promise<{ message: string }> {
  const res = await apiFetch('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim().toLowerCase() }),
  });
  return parseApiJson<{ message: string }>(res);
}

export async function updateMyDutyStatusOnBackend(
  dutyStatus: 'ON_DUTY' | 'ON_BREAK' | 'OFF_DUTY',
): Promise<AuthSessionUser> {
  const res = await apiFetch('/auth/duty-status', {
    method: 'PATCH',
    body: JSON.stringify({ dutyStatus }),
  });
  return parseApiJson<AuthSessionUser>(res);
}
