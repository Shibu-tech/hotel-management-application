'use client';

import { useDemo } from '@/lib/store';
import { useAuth } from '@/lib/authContext';
import type { RoomTileData } from '@/lib/inventoryRooms';
import type { BackendMaintenanceIssueDto } from '@/lib/maintenanceIssuesApi';
import type { StaffAccount } from '@/types/demo';
import { MaintenanceCreateTaskModal } from '@/components/dispatcher/create-task/MaintenanceCreateTaskModal';
import { HousekeepingCreateTaskModal } from '@/components/dispatcher/create-task/HousekeepingCreateTaskModal';
import { DiningCreateTaskModal } from '@/components/dispatcher/create-task/DiningCreateTaskModal';
import { SpaCreateTaskModal } from '@/components/dispatcher/create-task/SpaCreateTaskModal';

interface CreateTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  lockedDepartment?: string;
  staffList?: StaffAccount[];
  rooms?: RoomTileData[];
  maintenanceIssues?: BackendMaintenanceIssueDto[];
  onTaskCreated?: () => void;
}

type IsolatedDeptKey = 'maintenance' | 'housekeeping' | 'dining' | 'spa';

function resolveIsolatedDepartment(raw?: string | null): IsolatedDeptKey {
  const s = (raw || '').toLowerCase();
  if (s.includes('maint') || s.includes('eng')) return 'maintenance';
  if (s.includes('food') || s.includes('bev') || s.includes('dining') || s.includes('f&b')) return 'dining';
  if (s.includes('well') || s.includes('spa')) return 'spa';
  return 'housekeeping';
}

/**
 * Thin department router so each department supervisor uses its own completely
 * isolated Create Task modal component and logic.
 */
export function CreateTaskModal({
  isOpen,
  onClose,
  lockedDepartment,
  staffList,
  rooms,
  maintenanceIssues,
  onTaskCreated,
}: CreateTaskModalProps) {
  const { state } = useDemo();
  const { user } = useAuth();

  if (!isOpen) return null;

  const deptKey = resolveIsolatedDepartment(
    lockedDepartment || user?.departmentName || state.activeDispatcherDept || 'Housekeeping',
  );

  switch (deptKey) {
    case 'maintenance':
      return (
        <MaintenanceCreateTaskModal
          isOpen={isOpen}
          onClose={onClose}
          staffList={staffList}
          rooms={rooms}
          maintenanceIssues={maintenanceIssues}
          onTaskCreated={onTaskCreated}
        />
      );
    case 'dining':
      return (
        <DiningCreateTaskModal
          isOpen={isOpen}
          onClose={onClose}
          staffList={staffList}
          onTaskCreated={onTaskCreated}
        />
      );
    case 'spa':
      return (
        <SpaCreateTaskModal
          isOpen={isOpen}
          onClose={onClose}
          staffList={staffList}
          onTaskCreated={onTaskCreated}
        />
      );
    case 'housekeeping':
    default:
      return (
        <HousekeepingCreateTaskModal
          isOpen={isOpen}
          onClose={onClose}
          staffList={staffList}
          onTaskCreated={onTaskCreated}
        />
      );
  }
}
