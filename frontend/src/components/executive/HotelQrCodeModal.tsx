'use client';

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { QrCode, X } from 'lucide-react';
import { GeneralManagerQrTab } from '@/components/executive/GeneralManagerQrTab';
import { useDemo } from '@/lib/store';

export interface HotelQrCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Full-screen blurred centered modal displaying the complete My Hotel QR Code view
 * with all existing details and actions (used from GM Desktop Profile & Mobile Settings).
 */
export function HotelQrCodeModal({ isOpen, onClose }: HotelQrCodeModalProps) {
  const { state } = useDemo();
  const isLight = state.theme === 'light';

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const modalNode = (
    <div
      className="fixed inset-0 w-screen h-screen z-[140] flex items-center justify-center p-4 animate-fade-in"
      style={{
        background: 'rgba(8, 14, 28, 0.72)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="My Hotel QR Code"
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: isLight ? '#ffffff' : '#0b1322',
          borderColor: isLight ? '#cbd5e1' : 'rgba(255, 255, 255, 0.14)',
          color: isLight ? '#0f172a' : '#f8fafc',
        }}
        className="w-full max-w-sm max-h-[92dvh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            backgroundColor: isLight ? '#f8fafc' : '#0d1628',
            borderColor: isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.1)',
          }}
          className="flex items-center justify-between gap-3 px-5 py-3.5 border-b shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <QrCode className="h-4 w-4 shrink-0 text-amber-500" />
            <h2
              className="text-sm font-bold truncate"
              style={{ color: isLight ? '#0f172a' : '#ffffff' }}
            >
              My Hotel QR Code
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close My Hotel QR Code"
            style={{ color: isLight ? '#64748b' : '#94a3b8' }}
            className="p-1.5 rounded-xl transition cursor-pointer hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5">
          <GeneralManagerQrTab compact />
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
}
