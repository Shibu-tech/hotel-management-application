'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  X,
  Layers,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Search,
  BedDouble,
  Tag,
} from 'lucide-react';
import { useDemo } from '@/lib/store';
import { getComputedRoomsAndFloors } from '@/lib/inventoryRooms';
import {
  addHotelRoomType,
  deleteHotelRoomType,
  fetchHotelRoomTypes,
  updateHotelRoomType,
  type RoomTypeDto,
} from '@/lib/hotelRoomTypesApi';
import type { CustomRoomSpec } from '@/types/demo';

interface ManageRoomsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isLight?: boolean;
}

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const errMsg = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Please try again.');

/** Suggest a short room type code from its name, e.g. "Grand Deluxe King" -> "GDK". */
function suggestCode(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const code = words.length === 1 ? words[0].slice(0, 3) : words.map((w) => w[0]).join('').slice(0, 4);
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function ManageRoomsModal({ isOpen, onClose, isLight: isLightProp }: ManageRoomsModalProps) {
  const { state, currentHotelSlug, addFloor, removeFloor, addRoom, removeRoom } = useDemo();
  const isLight = isLightProp !== undefined ? isLightProp : state.theme === 'light';

  const [activeTab, setActiveTab] = useState<'rooms' | 'floors' | 'types'>('rooms');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Add Floor form state
  const [newFloorNumber, setNewFloorNumber] = useState('');
  const [newFloorName, setNewFloorName] = useState('');
  const [floorError, setFloorError] = useState<string | null>(null);

  // Add Room form state
  const [newRoomNo, setNewRoomNo] = useState('');
  const [newRoomFloor, setNewRoomFloor] = useState<string>('');
  const [newRoomTypeTag, setNewRoomTypeTag] = useState('');
  const [roomError, setRoomError] = useState<string | null>(null);
  const [roomBusy, setRoomBusy] = useState(false);

  // Room types (fixed price per type) — stored on the backend per hotel
  const [roomTypes, setRoomTypes] = useState<RoomTypeDto[]>([]);
  const [typesLoading, setTypesLoading] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeCode, setNewTypeCode] = useState('');
  const [newTypePrice, setNewTypePrice] = useState('');
  const [newTypeLimitMode, setNewTypeLimitMode] = useState<'unlimited' | 'fixed'>('unlimited');
  const [newTypeMaxGuests, setNewTypeMaxGuests] = useState('');
  const [typeError, setTypeError] = useState<string | null>(null);
  const [typeBusy, setTypeBusy] = useState(false);
  const [confirmDeleteType, setConfirmDeleteType] = useState<string | null>(null);
  const [priceEdits, setPriceEdits] = useState<Record<string, string>>({});
  const [maxGuestsEdits, setMaxGuestsEdits] = useState<Record<string, string>>({});

  // Room search / filter in modal
  const [searchFilter, setSearchFilter] = useState('');
  const [floorFilter, setFloorFilter] = useState<string>('all');

  // Confirmation state for deleting
  const [confirmDeleteFloor, setConfirmDeleteFloor] = useState<number | null>(null);
  const [confirmDeleteRoom, setConfirmDeleteRoom] = useState<string | null>(null);

  const { allRooms, floors, floorInfo } = useMemo(() => {
    return getComputedRoomsAndFloors(state, undefined, currentHotelSlug);
  }, [state, currentHotelSlug]);

  const loadRoomTypes = useCallback(async () => {
    if (!currentHotelSlug) {
      setRoomTypes([]);
      return;
    }
    setTypesLoading(true);
    try {
      setRoomTypes(await fetchHotelRoomTypes(currentHotelSlug));
    } catch (err) {
      setTypeError(errMsg(err));
    } finally {
      setTypesLoading(false);
    }
  }, [currentHotelSlug]);

  // Load when opened, and refresh the per-type room counts whenever rooms are added or removed
  useEffect(() => {
    if (isOpen) void loadRoomTypes();
  }, [isOpen, loadRoomTypes, allRooms.length]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  const typeByTag = useMemo(() => {
    const map = new Map<string, RoomTypeDto>();
    roomTypes.forEach((t) => map.set(t.tag.toUpperCase(), t));
    return map;
  }, [roomTypes]);

  const selectedType = roomTypes.find((t) => t.tag === newRoomTypeTag) ?? roomTypes[0];

  if (!isOpen) return null;

  const fieldCls = `w-full px-3 py-2 text-xs rounded-xl border focus:outline-none focus:ring-1 focus:ring-amber-400 ${
    isLight ? 'bg-[#ffffff] border-slate-200 text-slate-900 placeholder:text-slate-400' : 'bg-[#080e1b] border-white/10 text-[#ffffff]'
  }`;
  const selectCls = `px-2.5 py-2 text-xs rounded-xl border focus:outline-none focus:ring-1 focus:ring-amber-400 ${
    isLight ? 'bg-[#ffffff] border-slate-200 text-slate-900' : 'bg-[#080e1b] border-white/10 text-[#ffffff]'
  }`;
  const labelCls = `block text-[11px] font-semibold uppercase mb-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`;
  const mutedTextCls = isLight ? 'text-slate-500' : 'text-slate-400';
  const errorBannerCls = `mb-3 p-2.5 rounded-lg border text-xs flex items-center gap-2 ${
    isLight ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-rose-500/10 border-rose-500/20 text-rose-400'
  }`;
  const cancelBtnCls = `px-2 py-1 rounded-lg text-xs cursor-pointer ${
    isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-[#ffffff]'
  }`;

  // Handle Add Floor
  const handleAddFloor = (e: React.FormEvent) => {
    e.preventDefault();
    setFloorError(null);
    const fNum = parseInt(newFloorNumber.trim(), 10);
    if (isNaN(fNum) || fNum <= 0) {
      setFloorError('Please enter a valid positive floor number.');
      return;
    }
    if (floors.includes(fNum)) {
      setFloorError(`Floor ${fNum} already exists in the inventory.`);
      return;
    }

    const name = newFloorName.trim() || `FLOOR ${fNum}`;
    addFloor(fNum, name);
    showToast(`Floor ${fNum} added successfully.`);
    setNewFloorNumber('');
    setNewFloorName('');
  };

  // Handle Delete Floor
  const handleDeleteFloor = (fNum: number) => {
    removeFloor(fNum);
    setConfirmDeleteFloor(null);
    showToast(`Floor ${fNum} removed.`);
  };

  // Handle Add Room
  const handleAddRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (roomBusy) return;
    setRoomError(null);
    const cleanNo = newRoomNo.trim();
    if (!cleanNo) {
      setRoomError('Room number is required.');
      return;
    }

    if (allRooms.some((r) => r.no.toLowerCase() === cleanNo.toLowerCase())) {
      setRoomError(`Room ${cleanNo} already exists in the inventory.`);
      return;
    }

    if (!selectedType) {
      setRoomError('Add a room type first (Room Types tab).');
      return;
    }

    const selectedFloorNum = newRoomFloor ? parseInt(newRoomFloor, 10) : (floors[0] || 1);

    const roomPayload: CustomRoomSpec = {
      no: cleanNo,
      floor: selectedFloorNum,
      typeTag: selectedType.tag,
      typeFull: selectedType.name,
      readiness: 'ready',
      occupied: false,
      dnd: false,
      badgeStatus: 'READY',
    };

    setRoomBusy(true);
    try {
      const res = await addRoom(roomPayload);
      if (!res.ok) {
        setRoomError(res.error || 'Failed to save room on backend.');
        return;
      }
      showToast(`Room ${cleanNo} (${selectedType.name}) added to Floor ${selectedFloorNum}.`);
      setNewRoomNo('');
      await loadRoomTypes();
    } finally {
      setRoomBusy(false);
    }
  };

  // Handle Delete Room
  const handleDeleteRoom = async (no: string) => {
    if (roomBusy) return;
    setRoomBusy(true);
    try {
      await removeRoom(no);
      setConfirmDeleteRoom(null);
      showToast(`Room ${no} removed from inventory.`);
      await loadRoomTypes();
    } finally {
      setRoomBusy(false);
    }
  };

  // Handle Add Room Type
  const handleAddType = async (e: React.FormEvent) => {
    e.preventDefault();
    setTypeError(null);
    if (!currentHotelSlug) {
      setTypeError('Open a hotel workspace to manage room types.');
      return;
    }
    const name = newTypeName.trim();
    const code = (newTypeCode.trim() || suggestCode(name)).toUpperCase();
    const price = Number(newTypePrice);
    if (name.length < 2) {
      setTypeError('Enter the room type name.');
      return;
    }
    if (!/^[A-Z0-9]{2,10}$/.test(code)) {
      setTypeError('Code must be 2-10 letters or digits (e.g. KNG).');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setTypeError('Enter a price greater than 0.');
      return;
    }

    let maxGuests: number | null = null;
    if (newTypeLimitMode === 'fixed') {
      const parsedMax = Number(newTypeMaxGuests);
      if (!Number.isInteger(parsedMax) || parsedMax < 1 || parsedMax > 100) {
        setTypeError('Max number of persons must be a whole number between 1 and 100.');
        return;
      }
      maxGuests = parsedMax;
    }

    setTypeBusy(true);
    try {
      await addHotelRoomType(currentHotelSlug, { name, tag: code, price, maxGuests });
      showToast(
        maxGuests
          ? `Room type "${name}" added at ${inr(price)} / night (max ${maxGuests} persons).`
          : `Room type "${name}" added at ${inr(price)} / night (unlimited capacity).`,
      );
      setNewTypeName('');
      setNewTypeCode('');
      setNewTypePrice('');
      setNewTypeLimitMode('unlimited');
      setNewTypeMaxGuests('');
      await loadRoomTypes();
    } catch (err) {
      setTypeError(errMsg(err));
    } finally {
      setTypeBusy(false);
    }
  };

  // Handle Delete Room Type
  const handleDeleteType = async (t: RoomTypeDto) => {
    if (!currentHotelSlug) return;
    setTypeError(null);
    setTypeBusy(true);
    try {
      await deleteHotelRoomType(currentHotelSlug, t.tag);
      setConfirmDeleteType(null);
      showToast(`Room type "${t.name}" deleted.`);
      await loadRoomTypes();
    } catch (err) {
      setConfirmDeleteType(null);
      setTypeError(errMsg(err));
    } finally {
      setTypeBusy(false);
    }
  };

  // Handle Save Price / Occupancy Limit of a Room Type
  const handleSavePrice = async (t: RoomTypeDto) => {
    if (!currentHotelSlug) return;
    setTypeError(null);
    const editedPriceStr = priceEdits[t.tag];
    const price = editedPriceStr !== undefined ? Number(editedPriceStr) : t.price;
    if (!Number.isFinite(price) || price <= 0) {
      setTypeError('Enter a price greater than 0.');
      return;
    }

    const editedMaxStr = maxGuestsEdits[t.tag];
    let payload: { price: number; maxGuests?: number | null; clearMaxGuests?: boolean } = { price };
    if (editedMaxStr !== undefined) {
      const trimmed = editedMaxStr.trim();
      if (!trimmed) {
        payload = { price, clearMaxGuests: true };
      } else {
        const parsedMax = Number(trimmed);
        if (!Number.isInteger(parsedMax) || parsedMax < 1 || parsedMax > 100) {
          setTypeError('Max number of persons must be a whole number between 1 and 100 (or blank for unlimited).');
          return;
        }
        payload = { price, maxGuests: parsedMax };
      }
    }

    setTypeBusy(true);
    try {
      await updateHotelRoomType(currentHotelSlug, t.tag, payload);
      setPriceEdits((prev) => {
        const next = { ...prev };
        delete next[t.tag];
        return next;
      });
      setMaxGuestsEdits((prev) => {
        const next = { ...prev };
        delete next[t.tag];
        return next;
      });
      showToast(`"${t.name}" updated.`);
      await loadRoomTypes();
    } catch (err) {
      setTypeError(errMsg(err));
    } finally {
      setTypeBusy(false);
    }
  };

  // Filtered rooms in the management list
  const filteredRooms = allRooms.filter((r) => {
    const matchesSearch = r.no.toLowerCase().includes(searchFilter.toLowerCase()) || r.typeFull.toLowerCase().includes(searchFilter.toLowerCase());
    const matchesFloor = floorFilter === 'all' || r.floor.toString() === floorFilter;
    return matchesSearch && matchesFloor;
  });

  const tabBtn = (id: 'rooms' | 'floors' | 'types', label: string) => (
    <button
      type="button"
      onClick={() => setActiveTab(id)}
      className={`px-4 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
        activeTab === id
          ? 'bg-amber-500 text-[#ffffff] shadow-xs'
          : isLight
          ? 'text-slate-600 hover:bg-slate-100'
          : 'text-slate-400 hover:bg-white/5'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div onClick={e => { if (e.target === e.currentTarget) onClose(); }} className="fixed inset-0 z-[100] flex min-h-[100dvh] items-center justify-center bg-black/70 p-2 backdrop-blur-md animate-in fade-in duration-200 sm:p-5 overflow-hidden">
      <div
        className={`w-full max-w-3xl rounded-xl sm:rounded-2xl border shadow-2xl transition-all relative flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] overflow-hidden ${
          isLight
            ? 'bg-[#ffffff] border-slate-200 text-slate-900'
            : 'bg-[#0b1426] border-white/10 text-slate-100'
        }`}
      >
        {/* Header */}
        <div className={`px-3.5 py-3 sm:px-5 sm:py-4 border-b flex items-center justify-between gap-2 shrink-0 ${isLight ? 'border-slate-200 bg-slate-50/70' : 'border-white/10 bg-white/[0.02]'}`}>
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center font-bold shrink-0">
              <Layers className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold tracking-tight truncate">Room &amp; Floor Inventory Manager</h2>
              <p className={`text-[11px] sm:text-xs truncate ${mutedTextCls}`}>Add, configure, or remove hotel floors, room types and guest rooms.</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
              isLight ? 'text-slate-500 hover:text-slate-800 hover:bg-slate-100' : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selector */}
        <div className={`px-3.5 sm:px-5 pt-2.5 pb-2 border-b flex items-center justify-between gap-2 shrink-0 overflow-x-auto no-scrollbar ${isLight ? 'border-slate-200 bg-[#ffffff]' : 'border-white/5'}`}>
          <div className="flex items-center gap-1.5 sm:gap-2 flex-nowrap shrink-0">
            {tabBtn('rooms', `Rooms (${allRooms.length})`)}
            {tabBtn('floors', `Floors (${floors.length})`)}
            {tabBtn('types', `Room Types (${roomTypes.length})`)}
          </div>

          <span className={`text-[11px] font-mono hidden sm:inline shrink-0 ${mutedTextCls}`}>
            Active Tenant &middot; Synchronized State
          </span>
        </div>

        {/* Body (Scrollable) */}
        <div className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden p-3 sm:p-5 space-y-5 sm:space-y-6">
          {/* ========================================================= */}
          {/* TAB: FLOORS MANAGEMENT                                    */}
          {/* ========================================================= */}
          {activeTab === 'floors' && (
            <div className="space-y-6">
              {/* Add Floor Form */}
              <div
                className={`p-4 rounded-xl border ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.03] border-white/10'
                }`}
              >
                <div className="flex items-center gap-2 mb-3">
                  <Plus className="w-4 h-4 text-amber-500" />
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-500">
                    Add New Floor
                  </span>
                </div>

                {floorError && (
                  <div className={errorBannerCls}>
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{floorError}</span>
                  </div>
                )}

                <form onSubmit={handleAddFloor} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-3">
                    <label className={labelCls}>
                      Floor Number *
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      required
                      placeholder="e.g. 6"
                      value={newFloorNumber}
                      onChange={(e) => setNewFloorNumber(e.target.value)}
                      className={fieldCls}
                    />
                  </div>

                  <div className="sm:col-span-7">
                    <label className={labelCls}>
                      Floor Display Name
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. FLOOR 6 or Penthouse"
                      value={newFloorName}
                      onChange={(e) => setNewFloorName(e.target.value)}
                      className={fieldCls}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      className="w-full py-2 px-3 rounded-xl text-xs font-semibold text-slate-950 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 shadow-sm transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Active Floors Directory */}
              <div>
                <h3 className={`text-xs font-bold uppercase tracking-wider mb-3 ${mutedTextCls}`}>
                  Current Hotel Floors ({floors.length})
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {floors.map((fNum) => {
                    const info = floorInfo[fNum] || { name: `FLOOR ${fNum}` };
                    const roomCount = allRooms.filter((r) => r.floor === fNum).length;
                    const isConfirming = confirmDeleteFloor === fNum;

                    return (
                      <div
                        key={fNum}
                        className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 transition-all ${
                          isLight ? 'bg-[#ffffff] border-slate-200' : 'bg-white/[0.02] border-white/10'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center font-bold text-sm shrink-0">
                            {fNum}
                          </div>
                          <div className="truncate">
                            <span className="font-semibold text-xs sm:text-sm block truncate">
                              {info.name}
                            </span>
                            <span className="text-[11px] text-slate-400 block truncate">
                              <strong className="text-amber-500">{roomCount}</strong> rooms
                            </span>
                          </div>
                        </div>

                        {isConfirming ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleDeleteFloor(fNum)}
                              className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-600 text-[#ffffff] hover:bg-rose-700 cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteFloor(null)}
                              className={cancelBtnCls}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFloor(fNum)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                            title={`Delete Floor ${fNum}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* TAB: ROOM TYPES (fixed price per type)                    */}
          {/* ========================================================= */}
          {activeTab === 'types' && (
            <div className="space-y-6">
              <div
                className={`p-4 rounded-xl border ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.03] border-white/10'
                }`}
              >
                <div className="flex items-center gap-2 mb-3">
                  <Tag className="w-4 h-4 text-amber-500" />
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-500">
                    Add New Room Type
                  </span>
                </div>

                {typeError && (
                  <div className={errorBannerCls}>
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{typeError}</span>
                  </div>
                )}

                <form onSubmit={handleAddType} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-5">
                      <label className={labelCls}>
                        Type Name *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Deluxe King"
                        value={newTypeName}
                        onChange={(e) => setNewTypeName(e.target.value)}
                        className={fieldCls}
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className={labelCls}>
                        Code
                      </label>
                      <input
                        type="text"
                        maxLength={10}
                        placeholder={suggestCode(newTypeName) || 'e.g. DLK'}
                        value={newTypeCode}
                        onChange={(e) => setNewTypeCode(e.target.value.toUpperCase())}
                        className={`${fieldCls} font-mono`}
                      />
                    </div>

                    <div className="sm:col-span-4">
                      <label className={labelCls}>
                        Price / Night (₹) *
                      </label>
                      <input
                        type="number"
                        min={1}
                        step="1"
                        required
                        placeholder="e.g. 7500"
                        value={newTypePrice}
                        onChange={(e) => setNewTypePrice(e.target.value)}
                        className={fieldCls}
                      />
                    </div>
                  </div>

                  {/* Optional Occupancy Limit Row */}
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-1">
                    <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
                      <div>
                        <label className={labelCls}>
                          Occupancy Limit (Optional)
                        </label>
                        <div
                          className={`inline-flex rounded-xl border p-0.5 text-[11px] font-semibold ${
                            isLight
                              ? 'border-slate-300 bg-slate-100'
                              : 'border-white/10 bg-[#080e1b]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setNewTypeLimitMode('unlimited');
                              setNewTypeMaxGuests('');
                            }}
                            className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                              newTypeLimitMode === 'unlimited'
                                ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                                : isLight
                                  ? 'text-slate-700 hover:bg-[#ffffff] hover:text-slate-900'
                                  : 'text-slate-400 hover:bg-white/5 hover:text-white'
                            }`}
                          >
                            Unlimited
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setNewTypeLimitMode('fixed');
                              if (!newTypeMaxGuests) setNewTypeMaxGuests('2');
                            }}
                            className={`px-3 py-1.5 rounded-lg transition cursor-pointer whitespace-nowrap ${
                              newTypeLimitMode === 'fixed'
                                ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                                : isLight
                                  ? 'text-slate-700 hover:bg-[#ffffff] hover:text-slate-900'
                                  : 'text-slate-400 hover:bg-white/5 hover:text-white'
                            }`}
                          >
                            Fixed Max
                          </button>
                        </div>
                      </div>

                      {newTypeLimitMode === 'fixed' && (
                        <div className="w-full sm:w-36">
                          <label className={labelCls}>
                            Max Persons *
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={100}
                            step="1"
                            required
                            placeholder="e.g. 5"
                            value={newTypeMaxGuests}
                            onChange={(e) => setNewTypeMaxGuests(e.target.value)}
                            className={fieldCls}
                          />
                        </div>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={typeBusy}
                      className="sm:w-40 py-2 px-4 rounded-xl text-xs font-semibold text-slate-950 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 shadow-sm transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Type</span>
                    </button>
                  </div>
                </form>
                <p className={`mt-2 text-[11px] ${mutedTextCls}`}>
                  Each room type has one fixed price. When a guest is added to a room, that room&apos;s folio starts with its type price.
                </p>
              </div>

              <div>
                <h3 className={`text-xs font-bold uppercase tracking-wider mb-3 ${mutedTextCls}`}>
                  Current Room Types ({roomTypes.length})
                </h3>

                {!currentHotelSlug ? (
                  <p className={`text-xs py-6 text-center ${mutedTextCls}`}>Open a hotel workspace to manage its room types.</p>
                ) : typesLoading && roomTypes.length === 0 ? (
                  <p className={`text-xs py-6 text-center ${mutedTextCls}`}>Loading room types...</p>
                ) : roomTypes.length === 0 ? (
                  <p className={`text-xs py-6 text-center ${mutedTextCls}`}>No room types yet. Add your first one above.</p>
                ) : (
                  <div className="space-y-2.5">
                    {roomTypes.map((t) => {
                      const isConfirming = confirmDeleteType === t.tag;
                      const edited = priceEdits[t.tag];
                      const editedMax = maxGuestsEdits[t.tag];
                      const priceDirty = edited !== undefined && Number(edited) !== t.price;
                      const currentMaxStr = t.maxGuests != null ? String(t.maxGuests) : '';
                      const maxDirty = editedMax !== undefined && editedMax.trim() !== currentMaxStr;
                      const dirty = priceDirty || maxDirty;
                      const priceNotSet = t.price <= 0;

                      return (
                        <div
                          key={t.tag}
                          className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            isLight ? 'bg-[#ffffff] border-slate-200' : 'bg-white/[0.02] border-white/10'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center flex-wrap gap-2">
                              <span className="font-semibold text-xs sm:text-sm truncate">{t.name}</span>
                              <span
                                className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                                  isLight ? 'bg-slate-100 text-slate-600 border-slate-200' : 'bg-white/5 text-slate-400 border-white/5'
                                }`}
                              >
                                {t.tag}
                              </span>
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                                  t.maxGuests != null
                                    ? isLight
                                      ? 'bg-sky-50 text-sky-700 border-sky-200'
                                      : 'bg-sky-500/15 text-sky-300 border-sky-500/25'
                                    : isLight
                                      ? 'bg-slate-50 text-slate-600 border-slate-200'
                                      : 'bg-white/5 text-slate-400 border-white/10'
                                }`}
                              >
                                {t.maxGuests != null ? `Max ${t.maxGuests} person${t.maxGuests === 1 ? '' : 's'}` : 'Unlimited capacity'}
                              </span>
                              {priceNotSet && (
                                <span
                                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                                    isLight ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-amber-500/15 text-amber-400 border-amber-500/20'
                                  }`}
                                >
                                  Price not set
                                </span>
                              )}
                            </div>
                            <span className={`text-[11px] ${mutedTextCls}`}>
                              <strong className="text-amber-500">{t.roomCount}</strong> room{t.roomCount === 1 ? '' : 's'} use this type
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <div className="flex items-center gap-1.5">
                              <span className={`text-[11px] ${mutedTextCls}`}>Max</span>
                              <input
                                type="number"
                                min={1}
                                max={100}
                                step="1"
                                aria-label={`Max persons for ${t.name}`}
                                value={editedMax ?? currentMaxStr}
                                placeholder="∞"
                                title="Leave blank for unlimited occupancy"
                                onChange={(e) => setMaxGuestsEdits((prev) => ({ ...prev, [t.tag]: e.target.value }))}
                                className={`w-16 px-2 py-1.5 text-xs text-center rounded-lg border focus:outline-none focus:ring-1 focus:ring-amber-400 ${
                                  isLight ? 'bg-[#ffffff] border-slate-200 text-slate-900 placeholder:text-slate-400' : 'bg-[#080e1b] border-white/10 text-[#ffffff]'
                                }`}
                              />
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className={`text-xs ${mutedTextCls}`}>₹</span>
                              <input
                                type="number"
                                min={1}
                                step="1"
                                aria-label={`Price per night for ${t.name}`}
                                value={edited ?? (priceNotSet ? '' : String(t.price))}
                                placeholder="Set price"
                                onChange={(e) => setPriceEdits((prev) => ({ ...prev, [t.tag]: e.target.value }))}
                                className={`w-24 px-2.5 py-1.5 text-xs rounded-lg border focus:outline-none focus:ring-1 focus:ring-amber-400 ${
                                  isLight ? 'bg-[#ffffff] border-slate-200 text-slate-900 placeholder:text-slate-400' : 'bg-[#080e1b] border-white/10 text-[#ffffff]'
                                }`}
                              />
                              <span className={`text-[11px] ${mutedTextCls}`}>/ night</span>
                              {dirty && (
                                <button
                                  type="button"
                                  disabled={typeBusy}
                                  onClick={() => handleSavePrice(t)}
                                  className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer disabled:opacity-60"
                                >
                                  Save
                                </button>
                              )}
                            </div>

                            {isConfirming ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={typeBusy}
                                  onClick={() => handleDeleteType(t)}
                                  className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-600 text-[#ffffff] hover:bg-rose-700 cursor-pointer disabled:opacity-60"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteType(null)}
                                  className={cancelBtnCls}
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteType(t.tag)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                title={`Delete room type ${t.name}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* TAB: ROOMS MANAGEMENT                                     */}
          {/* ========================================================= */}
          {activeTab === 'rooms' && (
            <div className="space-y-6">
              {/* Add Room Form */}
              <div
                className={`p-4 rounded-xl border ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.03] border-white/10'
                }`}
              >
                <div className="flex items-center gap-2 mb-3">
                  <BedDouble className="w-4 h-4 text-amber-500" />
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-500">
                    Add New Room to Inventory
                  </span>
                </div>

                {roomError && (
                  <div className={errorBannerCls}>
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{roomError}</span>
                  </div>
                )}

                {roomTypes.length === 0 && !typesLoading && (
                  <div
                    className={`mb-3 p-2.5 rounded-lg border text-xs flex items-center gap-2 ${
                      isLight ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-amber-500/10 border-amber-500/20 text-amber-300'
                    }`}
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>
                      No room types yet.{' '}
                      <button type="button" onClick={() => setActiveTab('types')} className="underline font-semibold cursor-pointer">
                        Add a room type
                      </button>{' '}
                      (with its price) before adding rooms.
                    </span>
                  </div>
                )}

                <form onSubmit={handleAddRoom} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  {/* Floor Selector */}
                  <div className="sm:col-span-3">
                    <label className={labelCls}>
                      Floor *
                    </label>
                    <select
                      value={newRoomFloor || (floors[0]?.toString() ?? '1')}
                      onChange={(e) => setNewRoomFloor(e.target.value)}
                      className={`w-full ${selectCls}`}
                    >
                      {floors.map((fl) => (
                        <option key={fl} value={fl}>
                          Floor {fl}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Room Number */}
                  <div className="sm:col-span-3">
                    <label className={labelCls}>
                      Room # *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. 601"
                      value={newRoomNo}
                      onChange={(e) => setNewRoomNo(e.target.value)}
                      className={`${fieldCls} font-mono`}
                    />
                  </div>

                  {/* Room Type */}
                  <div className="sm:col-span-5">
                    <label className={labelCls}>
                      Room Type *
                    </label>
                    <select
                      value={selectedType?.tag ?? ''}
                      onChange={(e) => setNewRoomTypeTag(e.target.value)}
                      disabled={roomTypes.length === 0}
                      className={`w-full ${selectCls} disabled:opacity-60`}
                    >
                      {roomTypes.length === 0 && <option value="">No room types</option>}
                      {roomTypes.map((opt) => (
                        <option key={opt.tag} value={opt.tag}>
                          {opt.name} ({opt.tag}) · {opt.price > 0 ? `${inr(opt.price)}` : 'price not set'}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Submit Button */}
                  <div className="sm:col-span-1">
                    <button
                      type="submit"
                      disabled={roomTypes.length === 0 || roomBusy}
                      className="w-full py-2 px-3 rounded-xl text-xs font-semibold text-slate-950 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 shadow-sm transition-all cursor-pointer flex items-center justify-center disabled:opacity-60 disabled:cursor-not-allowed"
                      title="Add Room"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </form>

                {selectedType && (
                  <p className={`mt-2 text-[11px] ${mutedTextCls}`}>
                    {selectedType.name} price: <strong className="text-amber-500">{selectedType.price > 0 ? `${inr(selectedType.price)} / night` : 'not set yet'}</strong> (fixed for every room of this type)
                  </p>
                )}
              </div>

              {/* Rooms List Filter Controls */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <div className="relative w-full sm:w-56">
                    <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${mutedTextCls}`} />
                    <input
                      type="text"
                      placeholder="Search room no. or type..."
                      value={searchFilter}
                      onChange={(e) => setSearchFilter(e.target.value)}
                      className={`w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border focus:outline-none focus:ring-1 focus:ring-amber-400 ${
                        isLight ? 'bg-[#ffffff] border-slate-200 text-slate-900 placeholder:text-slate-400' : 'bg-[#080e1b] border-white/10 text-[#ffffff]'
                      }`}
                    />
                  </div>

                  <select
                    value={floorFilter}
                    onChange={(e) => setFloorFilter(e.target.value)}
                    className={`px-3 py-1.5 text-xs rounded-xl border focus:outline-none focus:ring-1 focus:ring-amber-400 ${
                      isLight ? 'bg-[#ffffff] border-slate-200 text-slate-900' : 'bg-[#080e1b] border-white/10 text-[#ffffff]'
                    }`}
                  >
                    <option value="all">All Floors</option>
                    {floors.map((fl) => (
                      <option key={fl} value={fl}>
                        Floor {fl}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={`text-xs self-end sm:self-center ${mutedTextCls}`}>
                  Showing <strong>{filteredRooms.length}</strong> of {allRooms.length} rooms
                </div>
              </div>

              {/* Rooms Table */}
              <div
                className={`rounded-xl border overflow-hidden ${
                  isLight ? 'border-slate-200 bg-[#ffffff]' : 'border-white/10 bg-[#080e1b]'
                }`}
              >
                <div className="overflow-x-auto max-h-80">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 z-10">
                      <tr
                        className={`border-b text-[10px] font-semibold uppercase tracking-wider ${
                          isLight ? 'bg-slate-100 text-slate-600 border-slate-200' : 'bg-white/5 text-slate-400 border-white/10'
                        }`}
                      >
                        <th className="py-2.5 px-4">Room #</th>
                        <th className="py-2.5 px-4">Floor</th>
                        <th className="py-2.5 px-4">Type</th>
                        <th className="py-2.5 px-4">Price / Night</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-white/5'}`}>
                      {filteredRooms.length === 0 ? (
                        <tr>
                          <td colSpan={6} className={`py-8 text-center ${mutedTextCls}`}>
                            No rooms found.
                          </td>
                        </tr>
                      ) : (
                        filteredRooms.map((room) => {
                          const isConfirming = confirmDeleteRoom === room.no;
                          const typePrice = typeByTag.get((room.typeTag || '').toUpperCase())?.price;

                          return (
                            <tr
                              key={room.no}
                              className={`transition-colors ${
                                isLight ? 'hover:bg-slate-50' : 'hover:bg-white/[0.02]'
                              }`}
                            >
                              <td className="py-2.5 px-4 font-mono font-bold text-amber-500">
                                {room.no}
                              </td>

                              <td className={`py-2.5 px-4 ${mutedTextCls}`}>
                                Floor {room.floor}
                              </td>

                              <td className="py-2.5 px-4 font-medium">
                                <span>{room.typeFull}</span>
                                <span
                                  className={`ml-1.5 text-[10px] font-mono px-1 py-0.2 rounded border ${
                                    isLight ? 'bg-slate-100 text-slate-600 border-slate-200' : 'bg-white/5 text-slate-400 border-white/5'
                                  }`}
                                >
                                  {room.typeTag}
                                </span>
                              </td>

                              <td className={`py-2.5 px-4 tabular-nums ${isLight ? 'text-slate-800' : 'text-slate-300'}`}>
                                {typePrice !== undefined && typePrice > 0 ? inr(typePrice) : <span className={mutedTextCls}>—</span>}
                              </td>

                              <td className="py-2.5 px-4">
                                <div className="flex flex-wrap items-center gap-1">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${
                                      room.readiness === 'ready'
                                        ? isLight
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20'
                                        : room.readiness === 'cleaning'
                                        ? isLight
                                          ? 'bg-sky-50 text-sky-700 border-sky-200'
                                          : 'bg-sky-500/15 text-sky-400 border-sky-500/20'
                                        : room.readiness === 'inspection_pending'
                                        ? isLight
                                          ? 'bg-purple-50 text-purple-700 border-purple-200'
                                          : 'bg-purple-500/15 text-purple-400 border-purple-500/20'
                                        : room.readiness === 'dirty'
                                        ? isLight
                                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                                          : 'bg-amber-500/15 text-amber-400 border-amber-500/20'
                                        : isLight
                                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                                        : 'bg-rose-500/15 text-rose-400 border-rose-500/20'
                                    }`}
                                  >
                                    {room.readiness === 'cleaning'
                                      ? 'DIRTY / CLEANING'
                                      : room.readiness === 'inspection_pending'
                                      ? 'REQUIRED INSPECTION'
                                      : room.readiness.replace(/_/g, ' ').toUpperCase()}
                                  </span>
                                  {(room as { dnd?: boolean }).dnd && (
                                    <span
                                      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${
                                        isLight
                                          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                          : 'bg-indigo-500/15 text-indigo-400 border-indigo-500/20'
                                      }`}
                                    >
                                      DND
                                    </span>
                                  )}
                                </div>
                              </td>

                              <td className="py-2.5 px-4 text-right">
                                {isConfirming ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteRoom(room.no)}
                                      className="px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-600 text-[#ffffff] hover:bg-rose-700 cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteRoom(null)}
                                      className={`px-1.5 py-0.5 rounded text-[11px] cursor-pointer ${
                                        isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-[#ffffff]'
                                      }`}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteRoom(room.no)}
                                    className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                    title={`Delete Room ${room.no}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className={`px-5 py-3 border-t flex items-center justify-between shrink-0 text-xs ${
            isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-white/[0.02]'
          }`}
        >
          <div className={`flex items-center gap-2 ${mutedTextCls}`}>
            <span>
              Total: <strong>{floors.length}</strong> Floors &middot; <strong>{allRooms.length}</strong> Rooms &middot; <strong>{roomTypes.length}</strong> Room Types
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl font-semibold text-xs text-slate-950 bg-amber-500 hover:bg-amber-400 transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>

        {/* Toast */}
        {toastMessage && (
          <div className="absolute bottom-16 right-5 z-50 animate-in fade-in slide-in-from-bottom-2 duration-150 pointer-events-none">
            <div className="bg-slate-900 text-[#ffffff] text-xs px-3.5 py-2 rounded-xl shadow-lg border border-white/10 flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>{toastMessage}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
