'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AlertCircle, Download, RefreshCw, X } from 'lucide-react';
import { isTauriApp } from '@/lib/desktopNotifications';
import { checkForDesktopUpdate, type AvailableDesktopUpdate } from '@/lib/desktopUpdater';

function isGuestPath(pathname: string | null): boolean {
  if (!pathname) return false;
  if (pathname.startsWith('/desktop-toast')) return true;
  if (pathname.startsWith('/guest')) return true;
  if (/^\/hotel\/[^/]+\/guest(?:\/|$)/.test(pathname)) return true;
  if (/^\/\d+(?:\/|$)/.test(pathname)) return true;
  return false;
}

let hasCheckedForUpdate = false;

/**
 * Non-intrusive desktop update prompt shown ONLY inside the Tauri desktop app on non-guest routes.
 * Never blocks modals, check-ins, or active front desk operations, and never restarts automatically.
 */
export function DesktopUpdateBanner() {
  const pathname = usePathname();
  const [update, setUpdate] = useState<AvailableDesktopUpdate | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isTauriApp() || isGuestPath(pathname) || hasCheckedForUpdate) {
      return;
    }

    let cancelled = false;
    // Slight delay so initial login/dashboard rendering is never slowed down.
    const timer = window.setTimeout(() => {
      hasCheckedForUpdate = true;
      void checkForDesktopUpdate().then((result) => {
        if (!cancelled && result) {
          setUpdate(result);
        }
      });
    }, 5_000);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pathname]);

  if (!update || dismissed || isGuestPath(pathname)) {
    return null;
  }

  const handleInstall = async () => {
    setInstalling(true);
    setErrorMessage(null);
    setProgressLabel('Preparing download...');
    try {
      await update.downloadAndInstall((downloaded, total) => {
        if (total && total > 0) {
          const pct = Math.min(100, Math.round((downloaded / total) * 100));
          setProgressLabel(`Downloading update... ${pct}%`);
        } else {
          const mb = (downloaded / (1024 * 1024)).toFixed(1);
          setProgressLabel(`Downloading update... ${mb} MB`);
        }
      });
    } catch {
      setInstalling(false);
      setProgressLabel(null);
      setErrorMessage(
        'Could not install the update right now. You can continue working safely and try again later.',
      );
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm rounded-2xl border border-amber-500/35 bg-white/95 p-4 text-slate-900 shadow-2xl shadow-slate-900/20 backdrop-blur-xl dark:border-amber-300/30 dark:bg-ink-900/95 dark:text-white"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
            <Download className="h-3.5 w-3.5" aria-hidden />
            <span>Update Available</span>
          </div>
          <p className="text-sm font-semibold">
            HelloReception v{update.version} is ready
          </p>
          <p className="text-xs text-slate-600 dark:text-mist-300">
            {update.body
              ? update.body.slice(0, 140)
              : 'Install when convenient. Your login session and hotel data will remain safe.'}
          </p>
        </div>

        {!installing ? (
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss update notice"
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        ) : null}
      </div>

      {errorMessage ? (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-200">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      {progressLabel ? (
        <div className="mt-3 flex items-center gap-2 text-xs font-medium text-amber-700 dark:text-amber-200">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden />
          <span>{progressLabel}</span>
        </div>
      ) : null}

      <div className="mt-3.5 flex items-center justify-end gap-2">
        {!installing ? (
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 dark:border-white/15 dark:text-mist-300 dark:hover:bg-white/10"
          >
            Later
          </button>
        ) : null}

        <button
          type="button"
          disabled={installing}
          onClick={() => void handleInstall()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-3.5 py-1.5 text-xs font-bold text-slate-950 transition hover:from-amber-400 hover:to-amber-500 disabled:cursor-wait disabled:opacity-70"
        >
          {installing ? (
            <>
              <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden />
              <span>Updating...</span>
            </>
          ) : (
            <>
              <Download className="h-3.5 w-3.5" aria-hidden />
              <span>{errorMessage ? 'Retry Update' : 'Update & Restart'}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
