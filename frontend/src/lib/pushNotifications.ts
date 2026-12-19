import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { apiFetch } from '@/lib/authApi';

const FCM_TOKEN_STORAGE_KEY = 'grand_adp_fcm_token';

export interface PushNotificationCallbacks {
  onForegroundNotification?: (title: string, body: string) => void;
  onNotificationTap?: (data: Record<string, unknown>) => void;
}

export async function registerFulfillerPushNotifications(
  callbacks: PushNotificationCallbacks = {},
): Promise<() => void> {
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform()) {
    return () => {};
  }

  const handles: PluginListenerHandle[] = [];
  let disposed = false;

  try {
    let permStatus = await PushNotifications.checkPermissions();
    if (permStatus.receive === 'prompt') {
      permStatus = await PushNotifications.requestPermissions();
    }
    if (permStatus.receive !== 'granted' || disposed) {
      return () => {};
    }

    const regHandle = await PushNotifications.addListener('registration', async (token) => {
      if (disposed || !token?.value) return;
      try {
        window.localStorage.setItem(FCM_TOKEN_STORAGE_KEY, token.value);
      } catch {
        // Ignore storage restrictions
      }
      try {
        await apiFetch('/notifications/device-token', {
          method: 'POST',
          body: JSON.stringify({
            token: token.value,
            platform: Capacitor.getPlatform(),
          }),
        });
      } catch {
        // Retry on next app launch / mount
      }
    });
    handles.push(regHandle);

    const fgHandle = await PushNotifications.addListener('pushNotificationReceived', (notification) => {
      if (disposed) return;
      const title = notification.title || 'New Task Alert';
      const body = notification.body || '';
      callbacks.onForegroundNotification?.(title, body);
    });
    handles.push(fgHandle);

    const tapHandle = await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
      if (disposed) return;
      const data = (action.notification?.data as Record<string, unknown>) || {};
      callbacks.onNotificationTap?.(data);
    });
    handles.push(tapHandle);

    await PushNotifications.register();
  } catch {
    // Ignore on unsupported webviews
  }

  return () => {
    disposed = true;
    handles.forEach((h) => {
      void h.remove().catch(() => {});
    });
  };
}

export async function unregisterFulfillerPushNotifications(): Promise<void> {
  if (typeof window === 'undefined') return;
  let token: string | null = null;
  try {
    token = window.localStorage.getItem(FCM_TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(FCM_TOKEN_STORAGE_KEY);
  } catch {
    token = null;
  }
  if (!token) return;

  try {
    await apiFetch('/notifications/device-token', {
      method: 'DELETE',
      body: JSON.stringify({ token, platform: Capacitor.getPlatform() }),
      keepalive: true,
    });
  } catch {
    // Ignore cleanup network errors during logout
  }
}
