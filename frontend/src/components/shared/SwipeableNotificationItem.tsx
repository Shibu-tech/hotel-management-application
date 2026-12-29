'use client';

import { useRef, useState, type ReactNode } from 'react';

/**
 * Lightweight touch swipe-to-dismiss wrapper matching the Guest Portal notification UX.
 * Swiping left or right beyond threshold smoothly dismisses/clears the notification row.
 */
export function SwipeableNotificationItem({
  onDismiss,
  children,
}: {
  onDismiss: () => void;
  children: ReactNode;
}) {
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const [offset, setOffset] = useState(0);
  const [dismissing, setDismissing] = useState(false);

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    startRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!startRef.current || dismissing) return;
    const touch = e.touches[0];
    if (!touch) return;
    const dx = touch.clientX - startRef.current.x;
    const dy = touch.clientY - startRef.current.y;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
      setOffset(dx);
    }
  };

  const handleTouchEnd = () => {
    if (!startRef.current || dismissing) return;
    if (Math.abs(offset) > 65) {
      const dir = offset > 0 ? 1 : -1;
      setDismissing(true);
      setOffset(dir * 320);
      window.setTimeout(() => {
        onDismiss();
      }, 170);
    } else {
      setOffset(0);
    }
    startRef.current = null;
  };

  const handleTouchCancel = () => {
    setOffset(0);
    startRef.current = null;
  };

  const opacity = Math.max(0.2, 1 - Math.abs(offset) / 260);

  return (
    <div
      className="overflow-hidden rounded-xl"
      style={{ touchAction: 'pan-y' }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
    >
      <div
        style={{
          transform: `translateX(${offset}px)`,
          opacity,
          transition: startRef.current
            ? 'none'
            : 'transform 180ms cubic-bezier(0.16,1,0.3,1), opacity 180ms ease',
        }}
      >
        {children}
      </div>
    </div>
  );
}
