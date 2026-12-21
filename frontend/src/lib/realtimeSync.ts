'use client';

import {
  matchesRealtimeEvent,
  subscribeGuestFrontDeskStream,
  subscribeHotelFrontDeskStream,
  type RealtimeEvent,
} from '@/lib/frontDeskRequestsApi';

/**
 * Registers an event-driven SSE listener + visibility/focus/online resume handler
 * with ZERO continuous background polling when idle or when the tab/screen is hidden.
 *
 * Optionally accepts `eventPrefixes` so unrelated DB mutations do not trigger extra refetches.
 */
export function attachRealtimeListeners(options: {
  scope: 'hotel' | 'guest';
  hotelSlug?: string | null;
  eventPrefixes?: string[];
  onSync: (event?: RealtimeEvent) => void;
}): () => void {
  const { scope, hotelSlug, eventPrefixes, onSync } = options;
  if (typeof window === 'undefined') return () => {};

  const safeRun = () => {
    if (document.visibilityState === 'visible') {
      onSync();
    }
  };

  const handleEvent = (event?: RealtimeEvent) => {
    if (eventPrefixes && eventPrefixes.length > 0 && !matchesRealtimeEvent(event, eventPrefixes)) {
      return;
    }
    if (document.visibilityState === 'visible') onSync(event);
  };

  let unsubscribeStream = () => {};
  if (scope === 'guest') {
    unsubscribeStream = subscribeGuestFrontDeskStream(handleEvent);
  } else if (hotelSlug) {
    unsubscribeStream = subscribeHotelFrontDeskStream(hotelSlug, handleEvent);
  }

  document.addEventListener('visibilitychange', safeRun);
  window.addEventListener('focus', safeRun);
  window.addEventListener('online', safeRun);

  return () => {
    unsubscribeStream();
    document.removeEventListener('visibilitychange', safeRun);
    window.removeEventListener('focus', safeRun);
    window.removeEventListener('online', safeRun);
  };
}
