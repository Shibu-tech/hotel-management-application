'use client';

import { Modal } from '@/components/frontdesk/Modal';

export function ConfirmRemoval({ name, onClose, onConfirm }: { name: string; onClose: () => void; onConfirm: () => void }) {
  return (
    <Modal title="Confirm removal" onClose={onClose} footer={<>
      <button type="button" onClick={onClose}>Cancel</button>
      <button type="button" className="rounded-lg bg-rose-600 px-4 py-2 text-white"
        onClick={() => { onClose(); onConfirm(); }}>Remove</button>
    </>}>
      Remove “{name}” from the catalogue?
    </Modal>
  );
}
