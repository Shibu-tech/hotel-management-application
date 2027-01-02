'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, BedDouble, Lock, UtensilsCrossed, X } from 'lucide-react';
import { useDemo } from '@/lib/store';
import { useAuth } from '@/lib/authContext';
import { fetchHotelInventory } from '@/lib/hotelRoomsApi';
import { placeHotelRoomOrderWithResult } from '@/lib/guestOrdersApi';
import type { RoomTileData } from '@/lib/inventoryRooms';
import {
  InlineDiningOrderFlow,
  buildDiningOrderSubmission,
  computeDiningTotals,
  createInitialDiningOrderDraft,
  useDiningMenuData,
  type DiningOrderDraftState,
} from '@/components/shared/InlineDiningOrderFlow';
import type { StaffAccount } from '@/types/demo';
import { cn } from '@/lib/utils';

interface DiningCreateTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  staffList?: StaffAccount[];
  rooms?: RoomTileData[];
  onTaskCreated?: () => void;
}

interface OccupiedRoomOption {
  roomNumber: string;
  guestName: string;
}

function naturalCompareRoomNo(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

export function DiningCreateTaskModal({
  isOpen,
  onClose,
  rooms,
  onTaskCreated,
}: DiningCreateTaskModalProps) {
  const { state, currentHotelSlug: storeHotelSlug, notify } = useDemo();
  const { user } = useAuth();
  const currentHotelSlug = user?.hotelSlug || storeHotelSlug;
  const isLight = state.theme === 'light';

  const [mounted, setMounted] = useState(false);
  const [fetchedRooms, setFetchedRooms] = useState<RoomTileData[] | null>(null);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [selectedRoomNo, setSelectedRoomNo] = useState('');
  const [draft, setDraft] = useState<DiningOrderDraftState>(() => createInitialDiningOrderDraft());
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { menu, categories, gstPercent, loading: loadingMenu } = useDiningMenuData(
    currentHotelSlug || '',
    isOpen,
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setDraft(createInitialDiningOrderDraft());
    setError(null);
    setIsSubmitting(false);

    if (!currentHotelSlug) return;
    let active = true;
    setLoadingRooms(true);
    fetchHotelInventory(currentHotelSlug)
      .then((inv) => {
        if (active && inv?.allRooms) setFetchedRooms(inv.allRooms);
      })
      .finally(() => {
        if (active) setLoadingRooms(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, currentHotelSlug]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isSubmitting, onClose]);

  const occupiedRooms = useMemo<OccupiedRoomOption[]>(() => {
    const sourceRooms =
      fetchedRooms && fetchedRooms.length > 0
        ? fetchedRooms
        : rooms && rooms.length > 0
          ? rooms
          : [];
    const map = new Map<string, OccupiedRoomOption>();

    for (const r of sourceRooms) {
      const isOccupied = Boolean(r.occupied || r.stay?.status === 'in_house');
      if (!isOccupied || !r.no) continue;
      map.set(r.no, {
        roomNumber: r.no,
        guestName: r.guestName?.trim() || r.stay?.guest?.trim() || 'In-House Guest',
      });
    }

    if (map.size === 0) {
      for (const st of state.frontDesk?.stays ?? []) {
        if (st.status !== 'in_house' || !st.room) continue;
        if (!map.has(st.room)) {
          map.set(st.room, {
            roomNumber: st.room,
            guestName: st.guest?.trim() || 'In-House Guest',
          });
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => naturalCompareRoomNo(a.roomNumber, b.roomNumber));
  }, [fetchedRooms, rooms, state.frontDesk?.stays]);

  useEffect(() => {
    if (!isOpen) return;
    if (selectedRoomNo && occupiedRooms.some((r) => r.roomNumber === selectedRoomNo)) return;
    setSelectedRoomNo(occupiedRooms[0]?.roomNumber || '');
  }, [isOpen, occupiedRooms, selectedRoomNo]);

  const selectedRoomOption = useMemo(
    () => occupiedRooms.find((r) => r.roomNumber === selectedRoomNo) || null,
    [occupiedRooms, selectedRoomNo],
  );

  const totals = useMemo(
    () => computeDiningTotals(draft.cartLines, gstPercent),
    [draft.cartLines, gstPercent],
  );

  if (!isOpen || !mounted) return null;

  async function handleConfirmOrder() {
    if (isSubmitting) return;
    setError(null);
    if (!selectedRoomNo) {
      setError('Please select an occupied room.');
      return;
    }
    if (!currentHotelSlug) {
      setError('Hotel context is unavailable. Please refresh and try again.');
      return;
    }
    const { submission, error: buildError } = buildDiningOrderSubmission(
      draft,
      selectedRoomNo,
      selectedRoomOption?.guestName || '',
      gstPercent,
    );
    if (buildError || !submission) {
      setError(buildError || 'Please complete your dining order.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await placeHotelRoomOrderWithResult(currentHotelSlug, {
        roomNumber: selectedRoomNo,
        items: submission.items,
        taxAmount: submission.taxAmount,
        notes: submission.notes,
        requestedServiceAt: submission.requestedServiceAt,
      });
      if (!result.order) {
        setError(result.error || 'Failed to place dining order.');
        setIsSubmitting(false);
        return;
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fd-rooms-sync'));
      }
      onTaskCreated?.();
      notify(`Dining order ${result.order.orderRef} placed for Room ${selectedRoomNo}.`);
      setIsSubmitting(false);
      onClose();
    } catch {
      setError('Unable to reach server to place dining order.');
      setIsSubmitting(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[1100] h-screen w-screen flex items-center justify-center p-2.5 sm:p-5 bg-black/65 backdrop-blur-md"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Create Dining Order"
        className={cn(
          'w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden',
          isLight
            ? 'border-slate-200 bg-[#ffffff] text-slate-900'
            : 'border-white/15 bg-ink-900 text-[#ffffff]',
        )}
      >
        {/* Header */}
        <div
          className={cn(
            'flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b shrink-0',
            isLight ? 'border-slate-200 bg-slate-50/70' : 'border-white/10 bg-white/[0.02]',
          )}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={cn(
                'grid h-9 w-9 shrink-0 place-items-center rounded-xl border',
                isLight
                  ? 'border-amber-200 bg-amber-50 text-amber-700'
                  : 'border-amber-400/30 bg-amber-400/15 text-amber-300',
              )}
            >
              <UtensilsCrossed className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold truncate">Create Dining Order</h2>
                <span
                  className={cn(
                    'hidden sm:inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold shrink-0',
                    isLight
                      ? 'border-amber-200 bg-amber-50 text-amber-700'
                      : 'border-amber-400/30 bg-amber-400/10 text-amber-300',
                  )}
                >
                  <Lock className="h-2.5 w-2.5" />
                  <span>Dining / F&B</span>
                </span>
              </div>
              <p className={cn('text-[11px] truncate', isLight ? 'text-slate-500' : 'text-mist-400')}>
                Activates directly in the Dining Supervisor queue &amp; syncs live with Guest Portal
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close modal"
            className={cn(
              'grid h-8 w-8 shrink-0 place-items-center rounded-xl border transition cursor-pointer',
              isLight
                ? 'border-slate-200 bg-[#ffffff] text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                : 'border-white/10 bg-white/5 text-mist-300 hover:text-[#ffffff] hover:bg-white/10',
            )}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {/* Top Field: Occupied Room & Guest Selector */}
          <div className="space-y-1.5">
            <label
              htmlFor="dining-occupied-room"
              className={cn(
                'flex items-center gap-1.5 text-[11px] font-bold tracking-wide',
                isLight ? 'text-slate-700' : 'text-mist-200',
              )}
            >
              <BedDouble className={cn('h-3.5 w-3.5', isLight ? 'text-amber-600' : 'text-amber-400')} />
              <span>Occupied Room &amp; Guest</span>
            </label>
            {loadingRooms && occupiedRooms.length === 0 ? (
              <div
                className={cn(
                  'rounded-xl border px-3 py-2.5 text-xs',
                  isLight
                    ? 'border-slate-200 bg-slate-50 text-slate-500'
                    : 'border-white/10 bg-ink-950/60 text-mist-400',
                )}
              >
                Loading occupied rooms...
              </div>
            ) : occupiedRooms.length === 0 ? (
              <div
                className={cn(
                  'rounded-xl border px-3 py-2.5 text-xs font-medium',
                  isLight
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-amber-400/30 bg-amber-500/10 text-amber-200',
                )}
              >
                No occupied / in-house rooms found right now.
              </div>
            ) : (
              <select
                id="dining-occupied-room"
                value={selectedRoomNo}
                onChange={(e) => {
                  setSelectedRoomNo(e.target.value);
                  setError(null);
                }}
                className={cn(
                  'w-full rounded-xl border px-3 py-2.5 text-xs font-semibold focus:outline-none transition-colors cursor-pointer',
                  isLight
                    ? 'border-slate-300 bg-[#ffffff] text-slate-900 focus:border-amber-500'
                    : 'border-white/15 bg-ink-950 text-[#ffffff] focus:border-amber-400',
                )}
              >
                {occupiedRooms.map((r) => (
                  <option key={r.roomNumber} value={r.roomNumber}>
                    Room {r.roomNumber} ({r.guestName})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Single-Page Inline Dining Order Flow (NO Task Fulfiller selector) */}
          <InlineDiningOrderFlow
            draft={draft}
            onChange={setDraft}
            menu={menu}
            categories={categories}
            gstPercent={gstPercent}
            loadingMenu={loadingMenu}
            roomNumber={selectedRoomNo}
            guestName={selectedRoomOption?.guestName || ''}
            isLight={isLight}
            error={error}
            onClearError={() => setError(null)}
          />
        </div>

        {/* Footer */}
        <div
          className={cn(
            'flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-t shrink-0',
            isLight ? 'border-slate-200 bg-slate-50/70' : 'border-white/10 bg-white/[0.02]',
          )}
        >
          {draft.step === 1 ? (
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className={cn(
                'px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer',
                isLight
                  ? 'border-slate-300 bg-[#ffffff] text-slate-700 hover:bg-slate-100'
                  : 'border-white/10 bg-white/[0.04] text-mist-300 hover:text-[#ffffff]',
              )}
            >
              Cancel
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setDraft({ ...draft, step: (draft.step - 1) as 1 | 2 })}
              disabled={isSubmitting}
              className={cn(
                'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer',
                isLight
                  ? 'border-slate-300 bg-[#ffffff] text-slate-700 hover:bg-slate-100'
                  : 'border-white/10 bg-white/[0.04] text-mist-300 hover:text-[#ffffff]',
              )}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back</span>
            </button>
          )}

          {draft.step === 1 && (
            <button
              type="button"
              disabled={totals.totalQty === 0}
              onClick={() => setDraft({ ...draft, step: 2 })}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#040d1a] text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <span>Continue to Cart{totals.totalQty > 0 ? ` (${totals.totalQty})` : ''}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}

          {draft.step === 2 && (
            <button
              type="button"
              disabled={totals.totalQty === 0}
              onClick={() => {
                const { error: checkErr } = buildDiningOrderSubmission(
                  draft,
                  selectedRoomNo,
                  selectedRoomOption?.guestName || '',
                  gstPercent,
                );
                if (checkErr) {
                  setError(checkErr);
                  return;
                }
                setError(null);
                setDraft({ ...draft, step: 3 });
              }}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#040d1a] text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <span>Review Order · ₹{totals.finalAmount}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}

          {draft.step === 3 && (
            <button
              type="button"
              disabled={isSubmitting || occupiedRooms.length === 0 || totals.totalQty === 0}
              onClick={() => void handleConfirmOrder()}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-[#ffffff] text-xs font-bold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <UtensilsCrossed className="h-3.5 w-3.5" />
              <span>{isSubmitting ? 'Placing Order...' : `Place Dining Order · ₹${totals.finalAmount}`}</span>
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
