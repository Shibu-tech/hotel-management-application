'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildAllEnabledServiceMap,
  EffectiveServicesResponse,
  fetchGuestEffectiveServices,
  fetchPublicEffectiveServices,
  fetchStaffEffectiveServices,
  HotelServiceControlDto,
  ServiceKey,
} from './serviceVisibilityApi';
import {
  subscribeGuestFrontDeskStream,
  subscribeHotelFrontDeskStream,
} from './frontDeskRequestsApi';

import { useDemo } from './store';

export type ServiceVisibilityScope = 'staff' | 'guest' | 'public';

export const GUEST_SUBTAB_SERVICE_MAP: Record<string, ServiceKey> = {
  events_celebrations: 'EVENT_CELEBRATION',
  room_service: 'ROOM_CELEBRATION',
  housekeeping: 'ROOM_CELEBRATION',
  dining: 'DINING',
  maintenance: 'MAINTENANCE',
  spa: 'SPA',
  concierge: 'SPA',
  recreation: 'SPA',
  front_desk: 'FRONT_DESK_REQUEST',
  complaints: 'FRONT_DESK_REQUEST',
  compensation: 'FRONT_DESK_REQUEST',
  reminders: 'REMINDER',
  lost_found: 'LOST_AND_FOUND',
};

export const BOOK_DEPT_SERVICE_MAP: Record<string, ServiceKey> = {
  Housekeeping: 'ROOM_CELEBRATION',
  Laundry: 'ROOM_CELEBRATION',
  'Food & Beverage': 'DINING',
  'Maintenance & Engineering': 'MAINTENANCE',
  'Front Desk': 'FRONT_DESK_REQUEST',
  Concierge: 'SPA',
};

interface CachedEntry {
  services: Record<string, boolean>;
  allowedModules: string[];
  hiddenModules: string[];
  matrix: HotelServiceControlDto[];
}

const memoryCache = new Map<string, CachedEntry>();

export interface UseServiceVisibilityResult {
  loaded: boolean;
  services: Record<string, boolean>;
  allowedModules: string[];
  hiddenModules: string[];
  matrix: HotelServiceControlDto[];
  isServiceEnabled: (key: ServiceKey) => boolean;
  isModuleEnabled: (moduleKey: string) => boolean;
  refresh: () => Promise<void>;
}

/**
 * Resolves live effective services for a hotel staff role or guest portal session.
 * Automatically re-syncs over SSE whenever Super Admin or GM updates a service flag.
 */
export function useServiceVisibility(options: {
  scope: ServiceVisibilityScope;
  hotelSlug?: string | null;
  enabled?: boolean;
  pollIntervalMs?: number;
}): UseServiceVisibilityResult {
  const { scope, hotelSlug, enabled = true, pollIntervalMs } = options;
  const cleanSlug = (hotelSlug || '').trim().toLowerCase();
  const cacheKey = `${scope}:${cleanSlug || 'guest'}`;

  const [state, setState] = useState<CachedEntry>(() => {
    const cached = memoryCache.get(cacheKey);
    if (cached) return cached;
    return {
      services: buildAllEnabledServiceMap(),
      allowedModules: [],
      hiddenModules: [],
      matrix: [],
    };
  });
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const currentKey = useRef(cacheKey);
  currentKey.current = cacheKey;

  const applyResponse = useCallback(
    (res: EffectiveServicesResponse) => {
      if (currentKey.current !== cacheKey) return;
      const entry: CachedEntry = {
        services: res.services || {},
        allowedModules: res.allowedModules || [],
        hiddenModules: res.hiddenModules || [],
        matrix: res.matrix || [],
      };
      memoryCache.set(cacheKey, entry);
      setState(entry);
      setLoadedKey(cacheKey);
    },
    [cacheKey],
  );

  const refresh = useCallback(async () => {
    if (!enabled) return;
    if ((scope === 'staff' || scope === 'public') && !cleanSlug) return;

    try {
      let res: EffectiveServicesResponse;
      if (scope === 'guest') {
        try {
          res = await fetchGuestEffectiveServices();
        } catch (guestErr) {
          if (cleanSlug) {
            res = await fetchPublicEffectiveServices(cleanSlug);
          } else {
            throw guestErr;
          }
        }
      } else if (scope === 'public') {
        res = await fetchPublicEffectiveServices(cleanSlug);
      } else {
        res = await fetchStaffEffectiveServices(cleanSlug);
      }
      applyResponse(res);
    } catch {
      // Preserve last verified state if network call fails momentarily
    }
  }, [enabled, scope, cleanSlug, applyResponse]);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    if (!pollIntervalMs) return;
    const poll = window.setInterval(() => void refresh(), pollIntervalMs);
    return () => window.clearInterval(poll);
  }, [enabled, refresh, pollIntervalMs]);

  useEffect(() => {
    if (!enabled) return;
    let unsubscribe = () => {};
    if (scope === 'guest') {
      unsubscribe = subscribeGuestFrontDeskStream(() => {
        void refresh();
      });
    } else if (cleanSlug) {
      unsubscribe = subscribeHotelFrontDeskStream(cleanSlug, () => {
        void refresh();
      });
    }
    return () => {
      unsubscribe();
    };
  }, [enabled, scope, cleanSlug, refresh]);

  const isServiceEnabled = useCallback(
    (key: ServiceKey): boolean => {
      if (key === 'DND') return loadedKey === cacheKey && state.services.DND === true;
      if (key in state.services) {
        return Boolean(state.services[key]);
      }
      return true;
    },
    [state.services, loadedKey, cacheKey],
  );

  const isModuleEnabled = useCallback(
    (moduleKey: string): boolean => {
      if (state.hiddenModules.includes(moduleKey)) {
        return false;
      }
      if (state.allowedModules.includes(moduleKey)) {
        return true;
      }
      return true;
    },
    [state.allowedModules, state.hiddenModules],
  );

  return {
    loaded: loadedKey === cacheKey,
    services: state.services,
    allowedModules: state.allowedModules,
    hiddenModules: state.hiddenModules,
    matrix: state.matrix,
    isServiceEnabled,
    isModuleEnabled,
    refresh,
  };
}

export function useGuestPortalServices(): UseServiceVisibilityResult {
  const { currentHotelSlug } = useDemo();
  const isDemoRoute =
    typeof window !== 'undefined' && window.location.pathname.startsWith('/demo');
  return useServiceVisibility({
    scope: isDemoRoute ? 'public' : 'guest',
    hotelSlug: currentHotelSlug || 'grand-adp',
  });
}
