'use client';

import {
  RoomsPanel,
  READINESS_TONE,
  type StatusFilterId,
  type CleaningSubfilter,
  type RoomTileData,
} from '@/components/frontdesk/RoomsPanel';

export { READINESS_TONE, type StatusFilterId, type CleaningSubfilter, type RoomTileData };

/**
 * Hotel-Wide Room Matrix inside the General Manager portal.
 * Directly reuses the Front Desk RoomsPanel so both dashboards stay 100% unified
 * with identical room filters, centered stay detail & itemized folio views, and room management controls.
 */
export function GeneralManagerRoomsTab() {
  return <RoomsPanel canManageInventory />;
}
