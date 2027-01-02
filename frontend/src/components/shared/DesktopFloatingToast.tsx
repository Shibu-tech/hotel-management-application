'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowRightLeft,
  Bell,
  Clock,
  ListChecks,
  MessageSquare,
  ShieldAlert,
  X,
} from 'lucide-react';
import { isTauriApp } from '@/lib/desktopNotifications';
import type { HeadsUpNotification } from '@/components/shared/MobileHeadsUpBanner';
import { isCustomImageLogo } from '@/components/shared/HotelLogo';

export type FloatingToastKind = NonNullable<HeadsUpNotification['kind']>;

export function formatToastTimestamp(raw?: string | number | Date | null): string {
  if (!raw) {
    return new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  const d = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(d.getTime())) {
    return typeof raw === 'string' && raw.trim() ? raw.trim() : 'Just now';
  }
  const diffMs = Date.now() - d.getTime();
  if (diffMs >= 0 && diffMs < 45_000) {
    return 'Just now';
  }
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

interface ToastAccentTokens {
  label: string;
  barColor: string;
  badgeBgLight: string;
  badgeTextLight: string;
  badgeBorderLight: string;
  badgeBgDark: string;
  badgeTextDark: string;
  badgeBorderDark: string;
  iconBgLight: string;
  iconColorLight: string;
  iconBgDark: string;
  iconColorDark: string;
}

function getAccentTokens(kind: FloatingToastKind): ToastAccentTokens {
  switch (kind) {
    case 'escalation':
    case 'alert':
      return {
        label: kind === 'escalation' ? 'Escalation' : 'Urgent Alert',
        barColor: '#ef4444',
        badgeBgLight: '#fef2f2',
        badgeTextLight: '#dc2626',
        badgeBorderLight: '#fecaca',
        badgeBgDark: 'rgba(239, 68, 68, 0.16)',
        badgeTextDark: '#fca5a5',
        badgeBorderDark: 'rgba(248, 113, 113, 0.35)',
        iconBgLight: '#fef2f2',
        iconColorLight: '#dc2626',
        iconBgDark: 'rgba(239, 68, 68, 0.2)',
        iconColorDark: '#fca5a5',
      };
    case 'message':
      return {
        label: 'Guest Message',
        barColor: '#0b57d0',
        badgeBgLight: '#eff6ff',
        badgeTextLight: '#1d4ed8',
        badgeBorderLight: '#bfdbfe',
        badgeBgDark: 'rgba(59, 130, 246, 0.16)',
        badgeTextDark: '#8ab4f8',
        badgeBorderDark: 'rgba(96, 165, 250, 0.3)',
        iconBgLight: '#eff6ff',
        iconColorLight: '#0b57d0',
        iconBgDark: 'rgba(11, 87, 208, 0.25)',
        iconColorDark: '#8ab4f8',
      };
    case 'routing':
      return {
        label: 'Routed Task',
        barColor: '#059669',
        badgeBgLight: '#ecfdf5',
        badgeTextLight: '#047857',
        badgeBorderLight: '#a7f3d0',
        badgeBgDark: 'rgba(16, 185, 129, 0.16)',
        badgeTextDark: '#6ee7b7',
        badgeBorderDark: 'rgba(52, 211, 153, 0.32)',
        iconBgLight: '#ecfdf5',
        iconColorLight: '#059669',
        iconBgDark: 'rgba(16, 185, 129, 0.2)',
        iconColorDark: '#6ee7b7',
      };
    case 'task':
      return {
        label: 'Task Update',
        barColor: '#0b57d0',
        badgeBgLight: '#eff6ff',
        badgeTextLight: '#1d4ed8',
        badgeBorderLight: '#bfdbfe',
        badgeBgDark: 'rgba(59, 130, 246, 0.16)',
        badgeTextDark: '#8ab4f8',
        badgeBorderDark: 'rgba(96, 165, 250, 0.3)',
        iconBgLight: '#eff6ff',
        iconColorLight: '#0b57d0',
        iconBgDark: 'rgba(11, 87, 208, 0.25)',
        iconColorDark: '#8ab4f8',
      };
    case 'reminder':
      return {
        label: 'Reminder',
        barColor: '#f59e0b',
        badgeBgLight: '#fffbeb',
        badgeTextLight: '#b45309',
        badgeBorderLight: '#fde68a',
        badgeBgDark: 'rgba(245, 158, 11, 0.16)',
        badgeTextDark: '#fcd34d',
        badgeBorderDark: 'rgba(251, 191, 36, 0.32)',
        iconBgLight: '#fffbeb',
        iconColorLight: '#d97706',
        iconBgDark: 'rgba(245, 158, 11, 0.2)',
        iconColorDark: '#fbbf24',
      };
    case 'request':
    default:
      return {
        label: 'Front Desk',
        barColor: '#f59e0b',
        badgeBgLight: '#fffbeb',
        badgeTextLight: '#b45309',
        badgeBorderLight: '#fde68a',
        badgeBgDark: 'rgba(245, 158, 11, 0.16)',
        badgeTextDark: '#fcd34d',
        badgeBorderDark: 'rgba(251, 191, 36, 0.32)',
        iconBgLight: '#fffbeb',
        iconColorLight: '#d97706',
        iconBgDark: 'rgba(245, 158, 11, 0.2)',
        iconColorDark: '#fbbf24',
      };
  }
}

function renderKindIcon(kind: FloatingToastKind) {
  switch (kind) {
    case 'message':
      return <MessageSquare className="w-[18px] h-[18px]" aria-hidden />;
    case 'escalation':
      return <AlertTriangle className="w-[18px] h-[18px]" aria-hidden />;
    case 'alert':
      return <ShieldAlert className="w-[18px] h-[18px]" aria-hidden />;
    case 'routing':
      return <ArrowRightLeft className="w-[18px] h-[18px]" aria-hidden />;
    case 'task':
      return <ListChecks className="w-[18px] h-[18px]" aria-hidden />;
    case 'reminder':
      return <Clock className="w-[18px] h-[18px]" aria-hidden />;
    case 'request':
    default:
      return <Bell className="w-[18px] h-[18px]" aria-hidden />;
  }
}

export interface ToastCardContentProps {
  title: string;
  message: string;
  kind?: FloatingToastKind;
  badge?: string;
  timestamp?: string;
  hotelLogo?: string | null;
  hotelName?: string | null;
  icon?: ReactNode;
  isLight: boolean;
  progress?: number; // 0..1 remaining ratio for subtle auto-dismiss bar
  onClick: () => void;
  onClose: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  className?: string;
}

/**
 * Shared floating toast card styled identically to our custom Date/Time Picker UI
 * (`PastDatePicker` & `MaterialTimePickerModal`). Reused by both the desktop web
 * dashboard (`DesktopFloatingToast`) and the Tauri v2 floating window (`/desktop-toast`).
 */
export function ToastCardContent({
  title,
  message,
  kind = 'request',
  badge,
  timestamp,
  hotelLogo,
  hotelName,
  icon,
  isLight,
  progress,
  onClick,
  onClose,
  onMouseEnter,
  onMouseLeave,
  className = '',
}: ToastCardContentProps) {
  const tokens = getAccentTokens(kind);
  const badgeText = badge?.trim() || tokens.label;
  const timeText = timestamp?.trim() || formatToastTimestamp();
  const hasImageLogo = isCustomImageLogo(hotelLogo);
  const clampedProgress =
    typeof progress === 'number' && Number.isFinite(progress)
      ? Math.max(0, Math.min(1, progress))
      : null;

  return (
    <div
      role="alert"
      aria-live="polite"
      tabIndex={0}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
      className={`relative overflow-hidden rounded-3xl border p-4 cursor-pointer select-none transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0 focus:outline-none ${className}`}
      style={{
        background: isLight ? '#ffffff' : '#1e1f25',
        borderColor: isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.1)',
        color: isLight ? '#0f172a' : '#ffffff',
        boxShadow: isLight
          ? '0 25px 50px -12px rgba(15, 23, 42, 0.25), 0 0 0 1px rgba(226, 232, 240, 0.8)'
          : '0 25px 50px -12px rgba(0, 0, 0, 0.75)',
      }}
    >
      {/* Top row: Hotel logo/icon + Badge + Timestamp + Close X */}
      <div
        className="flex items-center justify-between gap-2 pb-2.5 border-b"
        style={{ borderColor: isLight ? '#f1f5f9' : 'rgba(255, 255, 255, 0.08)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[10.5px] font-bold tracking-wide uppercase border shrink-0"
            style={{
              background: isLight ? tokens.badgeBgLight : tokens.badgeBgDark,
              borderColor: isLight ? tokens.badgeBorderLight : tokens.badgeBorderDark,
              color: isLight ? tokens.badgeTextLight : tokens.badgeTextDark,
            }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ background: tokens.barColor }}
              aria-hidden
            />
            <span className="truncate">{badgeText}</span>
          </span>
          {hotelName && (
            <span
              className="text-[11px] font-medium truncate"
              style={{ color: isLight ? '#64748b' : '#94a4bf' }}
            >
              {hotelName}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className="text-[10.5px] font-mono font-medium"
            style={{ color: isLight ? '#64748b' : '#94a4bf' }}
          >
            {timeText}
          </span>
          <button
            type="button"
            aria-label="Close notification"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="p-1 rounded-full transition cursor-pointer"
            style={{ color: isLight ? '#64748b' : '#94a4bf' }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = isLight ? '#fee2e2' : 'rgba(239, 68, 68, 0.2)';
              e.currentTarget.style.color = isLight ? '#dc2626' : '#f87171';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'transparent';
              e.currentTarget.style.color = isLight ? '#64748b' : '#94a4bf';
            }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main row: Logo / Category Icon + Bold Title + 1-2 line Preview */}
      <div className="flex items-start gap-3 pt-3">
        <div
          className="relative grid h-10 w-10 shrink-0 place-items-center rounded-2xl border overflow-hidden"
          style={{
            background: hasImageLogo
              ? isLight
                ? '#f8fafc'
                : 'rgba(255, 255, 255, 0.06)'
              : isLight
                ? tokens.iconBgLight
                : tokens.iconBgDark,
            borderColor: isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.1)',
            color: isLight ? tokens.iconColorLight : tokens.iconColorDark,
          }}
        >
          {hasImageLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={hotelLogo || ''}
              alt={hotelName || 'Hotel logo'}
              className="h-full w-full object-contain p-1"
            />
          ) : (
            icon ?? renderKindIcon(kind)
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p
            className="text-[13px] font-bold leading-snug line-clamp-1"
            style={{ color: isLight ? '#0f172a' : '#ffffff' }}
          >
            {title}
          </p>
          <p
            className="text-[12px] leading-relaxed mt-0.5 line-clamp-2"
            style={{ color: isLight ? '#475569' : '#cbd5e1' }}
          >
            {message}
          </p>
        </div>
      </div>

      {/* Subtle auto-dismiss progress bar along the bottom edge */}
      {clampedProgress !== null && (
        <div
          className="absolute inset-x-0 bottom-0 h-[3px]"
          style={{
            background: isLight ? 'rgba(226, 232, 240, 0.6)' : 'rgba(255, 255, 255, 0.06)',
          }}
          aria-hidden
        >
          <div
            className="h-full transition-none"
            style={{
              width: `${clampedProgress * 100}%`,
              background: tokens.barColor,
              opacity: 0.85,
            }}
          />
        </div>
      )}
    </div>
  );
}

interface DesktopFloatingToastProps {
  notification: HeadsUpNotification | null;
  isLight: boolean;
  /** Auto-hide duration in milliseconds (default: 6000ms). */
  autoHideMs?: number;
}

/**
 * Custom-branded bottom-right floating notification toast for Desktop Web dashboards
 * (`hidden lg:block`). Auto-dismisses the visual toast after ~6 seconds while keeping
 * the notification unread in the bell tray unless clicked or explicitly closed.
 */
export function DesktopFloatingToast({
  notification,
  isLight,
  autoHideMs = 6000,
}: DesktopFloatingToastProps) {
  const [rendered, setRendered] = useState<HeadsUpNotification | null>(null);
  const [phase, setPhase] = useState<'entering' | 'visible' | 'exiting'>('entering');
  const [hovered, setHovered] = useState(false);
  const [progress, setProgress] = useState(1);

  const exitTimerRef = useRef<number | null>(null);
  const remainingRef = useRef<number>(autoHideMs);
  const lastTickRef = useRef<number>(0);
  const rafProgressRef = useRef<number | null>(null);
  const activeNotifRef = useRef<HeadsUpNotification | null>(null);

  activeNotifRef.current = rendered;

  const clearTimers = () => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (rafProgressRef.current !== null) {
      window.cancelAnimationFrame(rafProgressRef.current);
      rafProgressRef.current = null;
    }
  };

  const triggerExit = (callback: () => void) => {
    clearTimers();
    setPhase('exiting');
    exitTimerRef.current = window.setTimeout(() => {
      setRendered(null);
      callback();
    }, 220);
  };

  useEffect(() => {
    clearTimers();
    if (!notification) {
      setRendered(null);
      setHovered(false);
      setProgress(1);
      remainingRef.current = autoHideMs;
      return;
    }
    setRendered(notification);
    setHovered(false);
    remainingRef.current = autoHideMs;
    setProgress(1);
    setPhase('entering');

    const enterRaf = window.requestAnimationFrame(() => {
      setPhase('visible');
    });
    return () => {
      window.cancelAnimationFrame(enterRaf);
      clearTimers();
    };
  }, [notification?.id, autoHideMs]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!rendered || phase !== 'visible' || hovered) {
      if (rafProgressRef.current !== null) {
        window.cancelAnimationFrame(rafProgressRef.current);
        rafProgressRef.current = null;
      }
      return;
    }

    lastTickRef.current = performance.now();
    const step = (now: number) => {
      const elapsed = now - lastTickRef.current;
      lastTickRef.current = now;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
      setProgress(remainingRef.current / autoHideMs);

      if (remainingRef.current <= 0) {
        const current = activeNotifRef.current;
        if (current) {
          triggerExit(current.onMinimize);
        }
        return;
      }
      rafProgressRef.current = window.requestAnimationFrame(step);
    };

    rafProgressRef.current = window.requestAnimationFrame(step);
    return () => {
      if (rafProgressRef.current !== null) {
        window.cancelAnimationFrame(rafProgressRef.current);
        rafProgressRef.current = null;
      }
    };
  }, [rendered, phase, hovered, autoHideMs]); // eslint-disable-line react-hooks/exhaustive-deps

  // Inside the Tauri desktop app, suppress in-page HTML toasts completely so ONLY
  // the single custom-branded bottom-right Tauri floating toast window appears.
  if (typeof document === 'undefined' || !rendered || isTauriApp()) return null;

  const isVisible = phase === 'visible';

  return createPortal(
    <div
      className="fixed bottom-5 right-5 z-[1250] hidden lg:block pointer-events-none"
      style={{ width: 'min(23.5rem, calc(100vw - 2.5rem))' }}
    >
      <div
        className="pointer-events-auto"
        style={{
          transform: isVisible ? 'translate3d(0, 0, 0) scale(1)' : 'translate3d(24px, 16px, 0) scale(0.97)',
          opacity: isVisible ? 1 : 0,
          transition: 'transform 260ms cubic-bezier(0.16, 1, 0.3, 1), opacity 220ms ease',
        }}
      >
        <ToastCardContent
          title={rendered.title}
          message={rendered.message}
          kind={rendered.kind}
          badge={rendered.badge}
          timestamp={rendered.timestamp}
          hotelLogo={rendered.hotelLogo}
          hotelName={rendered.hotelName}
          icon={rendered.icon}
          isLight={isLight}
          progress={progress}
          onClick={() => triggerExit(rendered.onTap)}
          onClose={() => triggerExit(rendered.onMinimize)}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
        />
      </div>
    </div>,
    document.body,
  );
}
