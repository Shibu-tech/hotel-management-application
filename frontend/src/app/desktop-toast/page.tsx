'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ToastCardContent,
  type FloatingToastKind,
} from '@/components/shared/DesktopFloatingToast';

interface DesktopToastPayload {
  title: string;
  body: string;
  kind?: FloatingToastKind;
  badge?: string;
  timestamp?: string;
  hotelLogo?: string | null;
  hotelName?: string | null;
  theme?: 'light' | 'dark';
  autoHideMs?: number;
  actionPayload?: string | null;
}

const DEFAULT_AUTO_HIDE_MS = 6000;

export default function DesktopToastPage() {
  const [payload, setPayload] = useState<DesktopToastPayload | null>(null);
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [progress, setProgress] = useState(1);

  const remainingRef = useRef<number>(DEFAULT_AUTO_HIDE_MS);
  const lastTickRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const seqRef = useRef<number>(0);

  // Force completely transparent background so rounded card floats natively on Windows desktop
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlBg = html.style.background;
    const prevBodyBg = body.style.background;
    const prevBodyBgColor = body.style.backgroundColor;
    const prevOverflow = body.style.overflow;

    html.style.background = 'transparent';
    html.style.backgroundColor = 'transparent';
    body.style.background = 'transparent';
    body.style.backgroundColor = 'transparent';
    body.style.overflow = 'hidden';

    return () => {
      html.style.background = prevHtmlBg;
      body.style.background = prevBodyBg;
      body.style.backgroundColor = prevBodyBgColor;
      body.style.overflow = prevOverflow;
    };
  }, []);

  const hideToastWindow = async () => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setVisible(false);
    hideTimerRef.current = window.setTimeout(async () => {
      setPayload(null);
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('hide_desktop_toast');
      } catch {
        // Safe no-op outside Tauri
      }
    }, 200);
  };

  const applyPayload = (raw: unknown) => {
    if (!raw) return;
    let parsed: DesktopToastPayload | null = null;
    if (typeof raw === 'string') {
      try {
        parsed = JSON.parse(raw) as DesktopToastPayload;
      } catch {
        return;
      }
    } else if (typeof raw === 'object') {
      parsed = raw as DesktopToastPayload;
    }
    if (!parsed || !parsed.title) return;

    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }

    seqRef.current += 1;
    const duration =
      parsed.autoHideMs && parsed.autoHideMs > 1000
        ? parsed.autoHideMs
        : DEFAULT_AUTO_HIDE_MS;
    remainingRef.current = duration;
    setProgress(1);
    setHovered(false);
    setPayload(parsed);
    setVisible(false);
    window.requestAnimationFrame(() => {
      setVisible(true);
    });
  };

  useEffect(() => {
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) {
      return;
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

        unlisten = await listen<string>('desktop-toast-data', (event) => {
          if (!disposed) applyPayload(event.payload);
        });

        await invoke('mark_desktop_toast_ready');
        const pending = await invoke<string | null>('take_pending_toast_data');
        if (!disposed && pending) {
          applyPayload(pending);
        }
      } catch (err) {
        console.warn('[HelloReception Toast] Failed to initialize toast listener:', err);
      }
    })();

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // Auto-dismiss progress ticker (pauses while mouse hovers)
  useEffect(() => {
    if (!payload || !visible || hovered) {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const total =
      payload.autoHideMs && payload.autoHideMs > 1000
        ? payload.autoHideMs
        : DEFAULT_AUTO_HIDE_MS;

    lastTickRef.current = performance.now();
    const tick = (now: number) => {
      const elapsed = now - lastTickRef.current;
      lastTickRef.current = now;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
      setProgress(remainingRef.current / total);

      if (remainingRef.current <= 0) {
        void hideToastWindow();
        return;
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [payload, visible, hovered]);

  const handleClick = async () => {
    const actionPayload = payload?.actionPayload ?? null;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setVisible(false);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('click_desktop_toast', { actionPayload });
    } catch {
      // Safe no-op outside Tauri
    }
    setPayload(null);
  };

  if (!payload) {
    return <div className="w-screen h-screen bg-transparent" />;
  }

  const isLight = payload.theme !== 'dark';

  return (
    <div className="w-screen h-screen bg-transparent flex items-end justify-end p-2.5 overflow-hidden">
      <style>{`html, body { background: transparent !important; background-color: transparent !important; overflow: hidden !important; margin: 0 !important; padding: 0 !important; } body::before, body::after { display: none !important; }`}</style>
      <div
        className="w-full"
        style={{
          transform: visible ? 'translate3d(0, 0, 0) scale(1)' : 'translate3d(20px, 14px, 0) scale(0.96)',
          opacity: visible ? 1 : 0,
          transition: 'transform 240ms cubic-bezier(0.16, 1, 0.3, 1), opacity 200ms ease',
        }}
      >
        <ToastCardContent
          title={payload.title}
          message={payload.body}
          kind={payload.kind}
          badge={payload.badge}
          timestamp={payload.timestamp}
          hotelLogo={payload.hotelLogo}
          hotelName={payload.hotelName}
          isLight={isLight}
          progress={progress}
          onClick={() => void handleClick()}
          onClose={() => void hideToastWindow()}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
        />
      </div>
    </div>
  );
}
