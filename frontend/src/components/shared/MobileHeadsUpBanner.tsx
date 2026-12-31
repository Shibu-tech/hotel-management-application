'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Bell, MessageSquare, ListChecks, ShieldAlert } from 'lucide-react';
import { isTauriApp } from '@/lib/desktopNotifications';
import { cn } from '@/lib/utils';

export interface HeadsUpNotification {
  id: string;
  title: string;
  message: string;
  kind?: 'message' | 'request' | 'task' | 'alert' | 'escalation' | 'routing' | 'reminder' | 'default';
  badge?: string;
  timestamp?: string;
  hotelLogo?: string | null;
  hotelName?: string | null;
  icon?: ReactNode;
  onTap: () => void;
  onDismiss: () => void;
  onMinimize: () => void;
}

interface MobileHeadsUpBannerProps {
  notification: HeadsUpNotification | null;
  isLight: boolean;
  /** Auto-hide duration in milliseconds (default: 5000ms). */
  autoHideMs?: number;
}

function defaultIcon(kind: HeadsUpNotification['kind']) {
  switch (kind) {
    case 'message':
      return <MessageSquare className="h-4 w-4" aria-hidden />;
    case 'task':
    case 'routing':
      return <ListChecks className="h-4 w-4" aria-hidden />;
    case 'alert':
    case 'escalation':
      return <ShieldAlert className="h-4 w-4" aria-hidden />;
    case 'reminder':
    case 'request':
    default:
      return <Bell className="h-4 w-4" aria-hidden />;
  }
}

function iconAccentClass(kind: HeadsUpNotification['kind'], isLight: boolean) {
  switch (kind) {
    case 'alert':
    case 'escalation':
      return isLight
        ? 'bg-rose-50 text-rose-600 border-rose-200'
        : 'bg-rose-500/20 text-rose-300 border-rose-400/30';
    case 'message':
      return isLight
        ? 'bg-sky-50 text-sky-600 border-sky-200'
        : 'bg-sky-500/20 text-sky-300 border-sky-400/30';
    case 'task':
    case 'routing':
      return isLight
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30';
    default:
      return isLight
        ? 'bg-amber-50 text-amber-700 border-amber-200'
        : 'bg-amber-500/20 text-amber-300 border-amber-400/30';
  }
}

/**
 * Native mobile-style floating heads-up notification banner (mobile view only: `lg:hidden`).
 *
 * Gestures:
 * - Tap / Click: opens target detail screen & marks notification read (`onTap`)
 * - Swipe Left / Right: animates off-screen horizontally & dismisses/removes from bell tray (`onDismiss`)
 * - Swipe Up: animates off-screen upward & hides banner while keeping unread in bell tray (`onMinimize`)
 * - Auto-hide after ~5s: slides upward out of view while keeping unread in bell tray (`onMinimize`)
 */
export function MobileHeadsUpBanner({
  notification,
  isLight,
  autoHideMs = 5000,
}: MobileHeadsUpBannerProps) {
  const [rendered, setRendered] = useState<HeadsUpNotification | null>(null);
  const [phase, setPhase] = useState<'entering' | 'visible' | 'exiting-up' | 'exiting-left' | 'exiting-right'>('entering');
  const [dragX, setDragX] = useState(0);
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const startRef = useRef<{ x: number; y: number } | null>(null);
  const axisRef = useRef<'x' | 'y' | null>(null);
  const swipedRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);
  const autoHideTimerRef = useRef<number | null>(null);
  const activeNotifRef = useRef<HeadsUpNotification | null>(null);

  activeNotifRef.current = rendered;

  const clearTimers = () => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (autoHideTimerRef.current !== null) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
  };

  const triggerExit = (direction: 'up' | 'left' | 'right', callback: () => void) => {
    clearTimers();
    setIsDragging(false);
    setDragX(0);
    setDragY(0);
    setPhase(direction === 'left' ? 'exiting-left' : direction === 'right' ? 'exiting-right' : 'exiting-up');
    exitTimerRef.current = window.setTimeout(() => {
      setRendered(null);
      callback();
    }, 220);
  };

  // Mount / transition whenever notification id changes
  useEffect(() => {
    clearTimers();
    if (!notification) {
      setRendered(null);
      setDragX(0);
      setDragY(0);
      setIsDragging(false);
      return;
    }
    setRendered(notification);
    setDragX(0);
    setDragY(0);
    setIsDragging(false);
    swipedRef.current = false;
    setPhase('entering');

    const raf = window.requestAnimationFrame(() => {
      setPhase('visible');
    });
    return () => {
      window.cancelAnimationFrame(raf);
      clearTimers();
    };
  }, [notification?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-hide after ~5s when visible and not actively dragging
  useEffect(() => {
    if (!rendered || phase !== 'visible' || isDragging) return;
    autoHideTimerRef.current = window.setTimeout(() => {
      const current = activeNotifRef.current;
      if (current) {
        triggerExit('up', current.onMinimize);
      }
    }, autoHideMs);
    return () => {
      if (autoHideTimerRef.current !== null) {
        window.clearTimeout(autoHideTimerRef.current);
        autoHideTimerRef.current = null;
      }
    };
  }, [rendered, phase, isDragging, autoHideMs]); // eslint-disable-line react-hooks/exhaustive-deps

  // Inside Tauri desktop, suppress in-page HTML heads-up banners to avoid duplicate pop-ups.
  if (typeof document === 'undefined' || !rendered || isTauriApp()) return null;

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    startRef.current = { x: touch.clientX, y: touch.clientY };
    axisRef.current = null;
    swipedRef.current = false;
    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!startRef.current || phase !== 'visible') return;
    const touch = e.touches[0];
    if (!touch) return;
    const dx = touch.clientX - startRef.current.x;
    const dy = touch.clientY - startRef.current.y;

    if (!axisRef.current && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      axisRef.current = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
    }

    if (axisRef.current === 'x') {
      setDragX(dx);
      setDragY(0);
    } else if (axisRef.current === 'y') {
      // Allow upward drag freely; dampen downward drag slightly
      setDragX(0);
      setDragY(dy < 0 ? dy : dy * 0.18);
    }
  };

  const handleTouchEnd = () => {
    if (!startRef.current || phase !== 'visible') return;
    const finalX = dragX;
    const finalY = dragY;
    startRef.current = null;
    axisRef.current = null;
    setIsDragging(false);

    if (Math.abs(finalX) > 60) {
      swipedRef.current = true;
      triggerExit(finalX < 0 ? 'left' : 'right', rendered.onDismiss);
      return;
    }

    if (finalY < -36) {
      swipedRef.current = true;
      triggerExit('up', rendered.onMinimize);
      return;
    }

    setDragX(0);
    setDragY(0);
  };

  const handleTouchCancel = () => {
    startRef.current = null;
    axisRef.current = null;
    setIsDragging(false);
    setDragX(0);
    setDragY(0);
  };

  const handleClick = () => {
    if (swipedRef.current || phase !== 'visible') {
      swipedRef.current = false;
      return;
    }
    triggerExit('up', rendered.onTap);
  };

  let transform = `translate3d(${dragX}px, ${dragY}px, 0)`;
  let opacity = 1;
  if (phase === 'entering' || phase === 'exiting-up') {
    transform = 'translate3d(0, -140%, 0)';
    opacity = 0;
  } else if (phase === 'exiting-left') {
    transform = 'translate3d(-115%, 0, 0)';
    opacity = 0;
  } else if (phase === 'exiting-right') {
    transform = 'translate3d(115%, 0, 0)';
    opacity = 0;
  } else if (isDragging) {
    const fadeFactor = Math.max(Math.abs(dragX) / 240, Math.abs(Math.min(0, dragY)) / 140);
    opacity = Math.max(0.25, 1 - fadeFactor);
  }

  return createPortal(
    <div
      className="fixed inset-x-3 z-[200] lg:hidden pointer-events-none flex justify-center"
      style={{ top: 'calc(0.65rem + env(safe-area-inset-top, 0px))' }}
      aria-live="polite"
      aria-atomic="true"
    >
      <div
        role="button"
        tabIndex={0}
        onClick={handleClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleClick();
          }
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        style={{
          transform,
          opacity,
          touchAction: 'none',
          transition: isDragging
            ? 'none'
            : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), opacity 200ms ease',
        }}
        className={cn(
          'pointer-events-auto w-full max-w-md rounded-2xl border px-3.5 pt-2.5 pb-1.5 shadow-2xl cursor-pointer select-none',
          isLight
            ? 'bg-[#ffffff] border-slate-200/90 text-slate-900 shadow-[0_14px_34px_-8px_rgba(15,23,42,0.22)]'
            : 'bg-[#0f172a] border-white/15 text-slate-100 shadow-[0_18px_40px_-8px_rgba(0,0,0,0.75)]',
        )}
      >
        <div className="flex items-center gap-3">
          <span
            className={cn(
              'grid h-9 w-9 shrink-0 place-items-center rounded-xl border',
              iconAccentClass(rendered.kind, isLight),
            )}
          >
            {rendered.icon ?? defaultIcon(rendered.kind)}
          </span>
          <div className="min-w-0 flex-1">
            <p
              className={cn(
                'truncate text-xs font-bold leading-snug',
                isLight ? 'text-slate-900' : 'text-slate-100',
              )}
            >
              {rendered.title}
            </p>
            <p
              className={cn(
                'truncate text-[11px] leading-snug mt-0.5',
                isLight ? 'text-slate-600' : 'text-slate-300',
              )}
            >
              {rendered.message}
            </p>
          </div>
        </div>
        {/* Subtle swipe handle */}
        <div className="mt-1.5 flex justify-center">
          <span
            aria-hidden
            className={cn(
              'h-1 w-8 rounded-full',
              isLight ? 'bg-slate-300/80' : 'bg-white/20',
            )}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
}
