'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  fetchGuestDndState,
  updateGuestDndState,
  type DndLogDto,
} from '@/lib/dndApi';
import { subscribeGuestFrontDeskStream } from '@/lib/frontDeskRequestsApi';
import { useDemo } from '@/lib/store';

export const GUEST_DND_SYNC_EVENT = 'guest-dnd-sync';

export interface GuestDndHookState {
  isDndActive: boolean;
  dbLoaded: boolean;
  duration: string;
  instructions: string;
  history: DndLogDto[];
  isUpdating: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  setDnd: (enable: boolean, durationVal?: string, notesVal?: string) => Promise<boolean>;
}

/**
 * Shared Guest Portal hook syncing room DND state with /api/guest-auth/dnd + SSE + local fallback.
 * Keeps HomeDashboard, AllServicesSection, HomeTab, and DndSubtab consistent across tabs and browsers.
 */
export function useGuestDndSync(
  room: string,
  defaultDuration = 'Until I Turn It Off',
  options?: { enabled?: boolean },
): GuestDndHookState {
  const enabled = options?.enabled ?? true;
  const { state, updateDndStatus } = useDemo();
  const roomRecord = (state.frontDesk?.rooms ?? []).find((r) => r.no === room);
  const prefs = state.guestPreferences?.[room];

  const [dbLoaded, setDbLoaded] = useState(false);
  const [dbDndActive, setDbDndActive] = useState(false);
  const [duration, setDuration] = useState<string>(defaultDuration);
  const [instructions, setInstructions] = useState<string>(prefs?.personalInstructions ?? '');
  const [history, setHistory] = useState<DndLogDto[]>([]);
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const syncFromBackend = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await fetchGuestDndState();
      setDbLoaded(true);
      setDbDndActive(Boolean(res.dnd));
      if (res.duration) setDuration(res.duration);
      setInstructions(res.instructions || '');
      setHistory(res.history || []);
      setError(null);
    } catch {
      // Unauthenticated preview mode or transient fetch failure falls back cleanly
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void syncFromBackend();
    const unsub = subscribeGuestFrontDeskStream(() => {
      void syncFromBackend();
    });
    const onSyncEvent = () => {
      void syncFromBackend();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener(GUEST_DND_SYNC_EVENT, onSyncEvent);
    }
    const timer = window.setInterval(() => {
      void syncFromBackend();
    }, 5000);
    return () => {
      unsub();
      if (typeof window !== 'undefined') {
        window.removeEventListener(GUEST_DND_SYNC_EVENT, onSyncEvent);
      }
      window.clearInterval(timer);
    };
  }, [enabled, syncFromBackend, room]);

  const setDnd = useCallback(
    async (enable: boolean, durationVal?: string, notesVal?: string): Promise<boolean> => {
      setIsUpdating(true);
      setError(null);
      try {
        const res = await updateGuestDndState({
          active: enable,
          duration: durationVal ?? (enable ? duration : 'Manual release'),
          instructions: notesVal !== undefined ? notesVal : instructions.trim(),
        });
        setDbLoaded(true);
        setDbDndActive(Boolean(res.dnd));
        if (res.duration) setDuration(res.duration);
        setInstructions(res.instructions || '');
        setHistory(res.history || []);
        updateDndStatus(room, Boolean(res.dnd), res.duration, res.instructions || '');
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent(GUEST_DND_SYNC_EVENT));
          window.dispatchEvent(new CustomEvent('fd-rooms-sync'));
        }
        return true;
      } catch (err) {
        if (!dbLoaded) {
          updateDndStatus(room, enable, durationVal ?? duration, notesVal ?? instructions.trim());
          return true;
        }
        setError(err instanceof Error ? err.message : 'Unable to update Do Not Disturb.');
        return false;
      } finally {
        setIsUpdating(false);
      }
    },
    [dbLoaded, duration, instructions, room, updateDndStatus],
  );

  const isDndActive = dbLoaded
    ? dbDndActive
    : Boolean(prefs?.dnd ?? roomRecord?.dnd ?? false);

  return {
    isDndActive,
    dbLoaded,
    duration,
    instructions,
    history,
    isUpdating,
    error,
    refresh: syncFromBackend,
    setDnd,
  };
}
