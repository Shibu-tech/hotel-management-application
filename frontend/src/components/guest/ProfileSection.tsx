'use client';

import { GuestProfileSubtab } from './GuestProfileSubtab';
import type { GuestTabProps } from '@/components/guest/types';

export function ProfileSection({ room, guestName, guestEmail, guestPhone, onNavigate, onLogout }: GuestTabProps) {
  return (
    <div className="mx-auto w-full max-w-4xl">
      <GuestProfileSubtab
        room={room}
        guestName={guestName}
        guestEmail={guestEmail}
        guestPhone={guestPhone}
        onNavigate={onNavigate}
        onLogout={onLogout}
      />
    </div>
  );
}
