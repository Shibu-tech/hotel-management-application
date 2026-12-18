'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchGuestDndState, updateGuestDndState, type GuestDndStateResponse } from '@/lib/dndApi';
import { subscribeGuestFrontDeskStream } from '@/lib/frontDeskRequestsApi';

export function useGuestDndSync(room: string) {
  const [snapshot, setSnapshot] = useState<GuestDndStateResponse | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const revision = useRef(0);
  const updating = useRef(false);

  const refresh = useCallback(async () => {
    if (updating.current) return;
    const request = ++revision.current;
    try {
      const next = await fetchGuestDndState();
      if (request !== revision.current || next.roomNumber !== room) return;
      setSnapshot(next);
      setError(null);
    } catch {
      if (request === revision.current) setError('Could not load Do Not Disturb. Please try again.');
    }
  }, [room]);

  useEffect(() => {
    void refresh();
    const unsubscribe = subscribeGuestFrontDeskStream(() => void refresh());
    const poll = window.setInterval(() => void refresh(), 15000);
    return () => {
      revision.current++;
      unsubscribe();
      window.clearInterval(poll);
    };
  }, [refresh]);

  useEffect(() => {
    if (!snapshot?.dnd || !snapshot.dndUntil) return;
    const remaining = Date.parse(snapshot.dndUntil) - Date.now();
    if (!Number.isFinite(remaining)) return;
    if (remaining > 2147483000) return; // The periodic refresh handles longer stays.
    const timer = window.setTimeout(() => {
      setSnapshot((current) => current ? { ...current, dnd: false, dndUntil: null } : current);
      void refresh();
    }, Math.max(1000, Math.min(remaining + 100, 2147483647)));
    return () => window.clearTimeout(timer);
  }, [snapshot?.dnd, snapshot?.dndUntil, refresh]);

  const setDnd = useCallback(async (active: boolean, dndUntil: string | null = null) => {
    if (updating.current) return false;
    updating.current = true;
    revision.current++;
    setIsUpdating(true);
    setError(null);
    try {
      const next = await updateGuestDndState({
        active,
        dndUntil: active ? dndUntil : null,
        duration: active ? 'Until I turn off' : 'Manual release',
        instructions: '',
      });
      if (next.roomNumber !== room) throw new Error('Room changed. Please reload the portal.');
      setSnapshot(next);
      window.dispatchEvent(new CustomEvent('fd-rooms-sync'));
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update Do Not Disturb.');
      return false;
    } finally {
      revision.current++;
      updating.current = false;
      setIsUpdating(false);
    }
  }, [room]);

  return {
    isDndActive: Boolean(snapshot?.dnd),
    dndUntil: snapshot?.dndUntil ?? null,
    checkoutAt: snapshot?.checkoutAt ?? null,
    loaded: snapshot !== null,
    isUpdating,
    error,
    refresh,
    setDnd,
  };
}
