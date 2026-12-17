'use client';

import { GuestProfileSubtab } from './GuestProfileSubtab';
import type { GuestTabProps } from '@/components/guest/types';

export function ProfileSection({ room, guestName, guestEmail, guestPhone, onNavigate }: GuestTabProps) {
  return (
    <div className="space-y-6 pb-12 max-w-4xl mx-auto w-full">
      <GuestProfileSubtab
        room={room}
        guestName={guestName}
        guestEmail={guestEmail}
        guestPhone={guestPhone}
        onNavigate={onNavigate}
      />
    </div>
  );
}
