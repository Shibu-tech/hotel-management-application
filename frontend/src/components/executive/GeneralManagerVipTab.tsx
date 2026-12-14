'use client';

import { VipGuestsBoard, type FocusedVipTarget } from '@/components/vip/VipGuestsBoard';

interface GeneralManagerVipTabProps {
  onNavigateTab?: (tabId: string, filter?: Record<string, string>) => void;
  initialFocusedVip?: FocusedVipTarget | null;
  onClearFocusedVip?: () => void;
}

export function GeneralManagerVipTab({
  onNavigateTab: _onNavigateTab,
  initialFocusedVip,
  onClearFocusedVip,
}: GeneralManagerVipTabProps) {
  return (
    <VipGuestsBoard
      roleMode="general_manager"
      initialFocusedVip={initialFocusedVip}
      onClearFocusedVip={onClearFocusedVip}
    />
  );
}
