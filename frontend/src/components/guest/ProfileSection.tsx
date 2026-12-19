'use client';

import { GuestProfileSubtab } from './GuestProfileSubtab';
import type { GuestTabProps } from '@/components/guest/types';

export function ProfileSection({ room, guestName, guestEmail, guestPhone, onNavigate, onLogout }: GuestTabProps) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col">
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
