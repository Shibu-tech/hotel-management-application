/**
 * Safe Tauri v2 desktop updater helper for HelloReception.
 *
 * Guarantees:
 * - Complete no-op on web browsers and Capacitor Android (`isTauriApp() === false`).
 * - Never throws unhandled errors or interrupts active hotel workflows.
 * - Never auto-downloads or auto-restarts without explicit user action.
 * - Updates only replace the desktop shell; HttpOnly cookies, user sessions, and backend data
 *   are unaffected.
 */

import { isTauriApp } from '@/lib/desktopNotifications';

export interface AvailableDesktopUpdate {
  version: string;
  currentVersion: string;
  date?: string;
  body?: string;
  /** Downloads, verifies the cryptographic signature, installs, and restarts the app. */
  downloadAndInstall: (onProgress?: (downloadedBytes: number, totalBytes?: number) => void) => Promise<void>;
}

/**
 * Checks the configured GitHub Releases `latest.json` endpoint for a newer signed release.
 * Returns `null` when running outside Tauri, up to date, offline, or not yet configured.
 */
export async function checkForDesktopUpdate(): Promise<AvailableDesktopUpdate | null> {
  if (!isTauriApp()) {
    return null;
  }

  try {
    const { check } = await import('@tauri-apps/plugin-updater');
    const update = await check();
    if (!update) {
      return null;
    }

    return {
      version: update.version,
      currentVersion: update.currentVersion,
      date: update.date,
      body: update.body,
      downloadAndInstall: async (onProgress) => {
        let downloaded = 0;
        let total: number | undefined;

        await update.downloadAndInstall((event) => {
          if (event.event === 'Started') {
            total = event.data.contentLength;
            onProgress?.(0, total);
          } else if (event.event === 'Progress') {
            downloaded += event.data.chunkLength;
            onProgress?.(downloaded, total);
          } else if (event.event === 'Finished') {
            onProgress?.(downloaded, total);
          }
        });

        const { relaunch } = await import('@tauri-apps/plugin-process');
        await relaunch();
      },
    };
  } catch (err) {
    // Gracefully stay silent on offline networks, unpublished releases, or unconfigured pubkey.
    console.info('[HelloReception Desktop] Update check skipped or failed:', err);
    return null;
  }
}
