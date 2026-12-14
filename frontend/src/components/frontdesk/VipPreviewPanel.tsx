'use client';

import { VipGuestsBoard, type FocusedVipTarget } from '@/components/vip/VipGuestsBoard';

export function VipPreviewPanel({
  onSwitchTab: _onSwitchTab,
  initialFocusedVip,
  onClearFocusedVip,
}: {
  onSwitchTab?: (tab: string) => void;
  initialFocusedVip?: FocusedVipTarget | null;
  onClearFocusedVip?: () => void;
}) {
  return (
    <VipGuestsBoard
      roleMode="front_desk"
      initialFocusedVip={initialFocusedVip}
      onClearFocusedVip={onClearFocusedVip}
    />
  );
}
