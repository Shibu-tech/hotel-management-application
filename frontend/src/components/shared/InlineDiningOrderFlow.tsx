'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Flame,
  Info,
  Leaf,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { DiningAllergens } from '@/components/shared/DiningAllergens';
import { COMMON_ALLERGENS, INITIAL_DINING_CATEGORIES } from '@/components/guest/diningData';
import { fetchHotelDiningGst, fetchHotelDishes } from '@/lib/hotelDishesApi';
import { scheduledDiningTime } from '@/lib/department-insights';
import { displayTime } from '@/components/ui/TimePickerModal';
import { useDemo } from '@/lib/store';
import type {
  AllergenType,
  DietaryType,
  DiningMenuItem,
  MenuItemAddon,
  PortionOption,
} from '@/types/demo';
import { cn } from '@/lib/utils';

export type DiningFlowStep = 1 | 2 | 3;

export interface DiningCartLine {
  id: string;
  dishId: string;
  name: string;
  category: string;
  unitPrice: number;
  qty: number;
  portion?: PortionOption;
  spiceLevel?: string;
  addons: MenuItemAddon[];
  specialNote?: string;
  image: string;
  dietary: DietaryType;
}

export interface DiningOrderSubmission {
  items: { dishId?: string; name: string; qty: number; price: number }[];
  subtotalAmount: number;
  taxAmount: number;
  finalAmount: number;
  gstPercent: number;
  notes: string;
  requestedServiceAt?: string;
  scheduleDisplay: string;
  totalQty: number;
}

export interface DiningOrderDraftState {
  step: DiningFlowStep;
  cartLines: DiningCartLine[];
  scheduleType: 'asap' | 'slot';
  deliveryDate: 'today' | 'tomorrow';
  selectedSlot: string;
  kitchenInstructions: string;
}

export function createInitialDiningOrderDraft(initialNotes = ''): DiningOrderDraftState {
  return {
    step: 1,
    cartLines: [],
    scheduleType: 'asap',
    deliveryDate: 'today',
    selectedSlot: '20:00',
    kitchenInstructions: initialNotes,
  };
}

export function computeDiningTotals(cartLines: DiningCartLine[], gstPercent: number) {
  const totalQty = cartLines.reduce((sum, l) => sum + l.qty, 0);
  const subtotalAmount = cartLines.reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
  const taxAmount = Math.round(subtotalAmount * (gstPercent / 100));
  const finalAmount = subtotalAmount + taxAmount;
  return { totalQty, subtotalAmount, taxAmount, finalAmount };
}

export function buildDiningScheduleDisplay(draft: DiningOrderDraftState): string {
  if (draft.scheduleType === 'asap') {
    return 'As soon as possible (~30 mins kitchen preparation)';
  }
  const dayStr = draft.deliveryDate === 'today' ? 'Today' : 'Tomorrow';
  return `${dayStr} at ${displayTime(draft.selectedSlot)}`;
}

export function buildDiningOrderSubmission(
  draft: DiningOrderDraftState,
  roomNumber: string,
  guestName: string,
  gstPercent: number,
): { submission: DiningOrderSubmission | null; error: string | null } {
  if (draft.cartLines.length === 0) {
    return { submission: null, error: 'Please add at least one dish to place the dining order.' };
  }
  const requestedServiceAt =
    draft.scheduleType === 'slot'
      ? scheduledDiningTime(draft.deliveryDate, draft.selectedSlot)
      : undefined;
  if (requestedServiceAt && Date.parse(requestedServiceAt) <= Date.now()) {
    return { submission: null, error: 'Please choose a future delivery time.' };
  }

  const items = draft.cartLines.map((l) => {
    const extras: string[] = [];
    if (l.portion && l.portion.name !== 'Standard') extras.push(l.portion.name);
    if (l.spiceLevel) extras.push(`${l.spiceLevel} spice`);
    if (l.addons.length > 0) extras.push(`Add-ons: ${l.addons.map((a) => a.name).join(', ')}`);
    if (l.specialNote) extras.push(`"${l.specialNote}"`);
    return {
      dishId: l.dishId,
      name: extras.length > 0 ? `${l.name} (${extras.join(' · ')})` : l.name,
      qty: l.qty,
      price: l.unitPrice,
    };
  });

  const scheduleDisplay = buildDiningScheduleDisplay(draft);
  const totals = computeDiningTotals(draft.cartLines, gstPercent);
  const notesParts = [
    `Schedule: ${scheduleDisplay}`,
    draft.kitchenInstructions.trim()
      ? `Kitchen Instructions: "${draft.kitchenInstructions.trim()}"`
      : '',
    roomNumber
      ? `Room Folio Billing: Room ${roomNumber}${guestName ? ` (${guestName})` : ''}`
      : '',
  ].filter(Boolean);

  return {
    submission: {
      items,
      subtotalAmount: totals.subtotalAmount,
      taxAmount: totals.taxAmount,
      finalAmount: totals.finalAmount,
      gstPercent,
      notes: notesParts.join('\n\n'),
      requestedServiceAt,
      scheduleDisplay,
      totalQty: totals.totalQty,
    },
    error: null,
  };
}

export function useDiningMenuData(slug: string, active: boolean) {
  const { state } = useDemo();
  const [liveMenu, setLiveMenu] = useState<DiningMenuItem[] | null>(null);
  const [liveGst, setLiveGst] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!active || !slug) return;
    let mounted = true;
    setLoading(true);
    Promise.all([
      fetchHotelDishes(slug, true).catch(() => null),
      fetchHotelDiningGst(slug).catch(() => null),
    ])
      .then(([dishes, gst]) => {
        if (!mounted) return;
        if (Array.isArray(dishes)) setLiveMenu(dishes);
        if (typeof gst === 'number' && Number.isFinite(gst)) setLiveGst(gst);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [slug, active]);

  const menu = useMemo<DiningMenuItem[]>(() => {
    if (liveMenu !== null) return liveMenu;
    return state.diningMenu ?? [];
  }, [liveMenu, state.diningMenu]);

  const categories = useMemo<string[]>(() => {
    const base =
      state.diningCategories && state.diningCategories.length > 0
        ? state.diningCategories
        : INITIAL_DINING_CATEGORIES;
    const merged = [...base];
    for (const d of menu) {
      if (d.category && !merged.includes(d.category)) merged.push(d.category);
    }
    return merged;
  }, [state.diningCategories, menu]);

  const gstPercent =
    liveGst !== null
      ? liveGst
      : typeof state.diningGstPercent === 'number'
        ? state.diningGstPercent
        : 5;

  return { menu, categories, gstPercent, loading };
}

interface InlineDiningOrderFlowProps {
  draft: DiningOrderDraftState;
  onChange: (next: DiningOrderDraftState) => void;
  menu: DiningMenuItem[];
  categories: string[];
  gstPercent: number;
  loadingMenu?: boolean;
  roomNumber: string;
  guestName: string;
  isLight: boolean;
  error?: string | null;
  onClearError?: () => void;
}

export function InlineDiningOrderFlow({
  draft,
  onChange,
  menu,
  categories,
  gstPercent,
  loadingMenu = false,
  roomNumber,
  guestName,
  isLight,
  error,
  onClearError,
}: InlineDiningOrderFlowProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [dietaryFilter, setDietaryFilter] = useState<'all' | 'veg' | 'non_veg' | 'vegan'>('all');
  const [excludedAllergens, setExcludedAllergens] = useState<AllergenType[]>([]);
  const [allergensExpanded, setAllergensExpanded] = useState(false);

  // Inline dish info & centered customization pop-up (only on initial Add click)
  const [mounted, setMounted] = useState(false);
  const [expandedInfoDishId, setExpandedInfoDishId] = useState<string | null>(null);
  const [customizingDish, setCustomizingDish] = useState<DiningMenuItem | null>(null);
  const [selectedPortion, setSelectedPortion] = useState<PortionOption | undefined>(undefined);
  const [selectedSpice, setSelectedSpice] = useState<string>('Medium');
  const [selectedAddons, setSelectedAddons] = useState<MenuItemAddon[]>([]);
  const [prepNote, setPrepNote] = useState('');
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!customizingDish) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setCustomizingDish(null);
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [customizingDish]);

  const availableDishes = useMemo(() => menu.filter((d) => d.isAvailable), [menu]);

  const filteredDishes = useMemo(() => {
    return availableDishes.filter((dish) => {
      if (activeCategory !== 'all' && dish.category !== activeCategory) return false;
      if (dietaryFilter === 'veg' && dish.dietary !== 'veg' && dish.dietary !== 'vegan') return false;
      if (dietaryFilter === 'non_veg' && dish.dietary !== 'non_veg') return false;
      if (dietaryFilter === 'vegan' && dish.dietary !== 'vegan') return false;
      if (excludedAllergens.length > 0 && dish.allergens.some((a) => excludedAllergens.includes(a))) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hit =
          dish.name.toLowerCase().includes(q) ||
          (dish.desc?.toLowerCase().includes(q) ?? false) ||
          dish.category.toLowerCase().includes(q) ||
          dish.ingredients.some((i) => i.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [availableDishes, activeCategory, dietaryFilter, excludedAllergens, searchQuery]);

  const totals = useMemo(
    () => computeDiningTotals(draft.cartLines, gstPercent),
    [draft.cartLines, gstPercent],
  );
  const scheduleDisplay = useMemo(() => buildDiningScheduleDisplay(draft), [draft]);

  function getDishQtyInCart(dishId: string): number {
    return draft.cartLines.filter((l) => l.dishId === dishId).reduce((sum, l) => sum + l.qty, 0);
  }

  function isDishCustomizable(dish: DiningMenuItem): boolean {
    return Boolean(
      dish.supportsSpiceLevel ||
        dish.supportsPortionSize ||
        (dish.availableAddons && dish.availableAddons.length > 0) ||
        dish.prepNotesAllowed,
    );
  }

  function handleAddDish(dish: DiningMenuItem) {
    onClearError?.();
    if (isDishCustomizable(dish)) {
      setCustomizingDish(dish);
      setSelectedPortion(dish.portionOptions?.[0]);
      setSelectedSpice('Medium');
      setSelectedAddons([]);
      setPrepNote('');
      return;
    }
    const existingIdx = draft.cartLines.findIndex((l) => l.dishId === dish.id && l.id === `${dish.id}-std`);
    const nextCart =
      existingIdx >= 0
        ? draft.cartLines.map((l, idx) => (idx === existingIdx ? { ...l, qty: l.qty + 1 } : l))
        : [
            ...draft.cartLines,
            {
              id: `${dish.id}-std`,
              dishId: dish.id,
              name: dish.name,
              category: dish.category,
              unitPrice: dish.price,
              qty: 1,
              addons: [],
              image: dish.image,
              dietary: dish.dietary,
            },
          ];
    onChange({ ...draft, cartLines: nextCart });
  }

  function handleSaveCustomization() {
    if (!customizingDish) return;
    onClearError?.();
    const portionDelta = selectedPortion?.priceDelta ?? 0;
    const addonsTotal = selectedAddons.reduce((sum, a) => sum + a.price, 0);
    const unitPrice = customizingDish.price + portionDelta + addonsTotal;
    const customKey = `${customizingDish.id}-${selectedPortion?.name ?? 'std'}-${customizingDish.supportsSpiceLevel ? selectedSpice : 'nospice'}-${selectedAddons.map((a) => a.id).sort().join('-')}-${prepNote.trim()}`;

    const existingIdx = draft.cartLines.findIndex((l) => l.id === customKey);
    const nextCart =
      existingIdx >= 0
        ? draft.cartLines.map((l, idx) => (idx === existingIdx ? { ...l, qty: l.qty + 1 } : l))
        : [
            ...draft.cartLines,
            {
              id: customKey,
              dishId: customizingDish.id,
              name: customizingDish.name,
              category: customizingDish.category,
              unitPrice,
              qty: 1,
              portion: selectedPortion,
              spiceLevel: customizingDish.supportsSpiceLevel ? selectedSpice : undefined,
              addons: selectedAddons,
              specialNote: prepNote.trim() || undefined,
              image: customizingDish.image,
              dietary: customizingDish.dietary,
            },
          ];
    onChange({ ...draft, cartLines: nextCart });
    setCustomizingDish(null);
  }

  function handleIncrementDish(dish: DiningMenuItem) {
    const matching = draft.cartLines.filter((l) => l.dishId === dish.id);
    if (matching.length === 0) {
      handleAddDish(dish);
      return;
    }
    const targetId = matching[matching.length - 1].id;
    onChange({
      ...draft,
      cartLines: draft.cartLines.map((l) => (l.id === targetId ? { ...l, qty: l.qty + 1 } : l)),
    });
  }

  function handleDecrementDish(dish: DiningMenuItem) {
    const matching = draft.cartLines.filter((l) => l.dishId === dish.id);
    if (matching.length === 0) return;
    const target = matching[matching.length - 1];
    onChange({
      ...draft,
      cartLines:
        target.qty <= 1
          ? draft.cartLines.filter((l) => l.id !== target.id)
          : draft.cartLines.map((l) => (l.id === target.id ? { ...l, qty: l.qty - 1 } : l)),
    });
  }

  function handleCartLineQty(lineId: string, delta: number) {
    const nextCart = draft.cartLines
      .map((l) => (l.id === lineId ? (l.qty + delta > 0 ? { ...l, qty: l.qty + delta } : null) : l))
      .filter(Boolean) as DiningCartLine[];
    onChange({ ...draft, cartLines: nextCart });
    if (nextCart.length === 0 && draft.step > 1) {
      onChange({ ...draft, cartLines: nextCart, step: 1 });
    }
  }

  function goToStep(nextStep: DiningFlowStep) {
    if (nextStep > 1 && draft.cartLines.length === 0) return;
    if (nextStep === 3 && draft.scheduleType === 'slot') {
      const requestedAt = scheduledDiningTime(draft.deliveryDate, draft.selectedSlot);
      if (requestedAt && Date.parse(requestedAt) <= Date.now()) {
        setScheduleError('Please choose a future delivery time.');
        return;
      }
    }
    setScheduleError(null);
    onClearError?.();
    onChange({ ...draft, step: nextStep });
  }

  const renderDietaryIcon = (dietary: DietaryType) => {
    if (dietary === 'veg') {
      return (
        <span
          className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm border border-emerald-500 bg-emerald-500/10 p-0.5"
          title="Vegetarian"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        </span>
      );
    }
    if (dietary === 'vegan') {
      return (
        <span
          className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm border border-teal-500 bg-teal-500/10 p-0.5"
          title="Vegan"
        >
          <Leaf className="h-2.5 w-2.5 text-teal-500 dark:text-teal-400" />
        </span>
      );
    }
    return (
      <span
        className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm border border-rose-500 bg-rose-500/10 p-0.5"
        title="Non-Vegetarian"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
      </span>
    );
  };

  const cardSurface = isLight
    ? 'border-slate-200 bg-[#ffffff] text-slate-900'
    : 'border-white/10 bg-ink-950/70 text-[#ffffff]';
  const inputSurface = isLight
    ? 'border-slate-300 bg-[#ffffff] text-slate-900 placeholder:text-slate-400 focus:border-amber-500'
    : 'border-white/10 bg-ink-950/80 text-[#ffffff] placeholder:text-mist-500 focus:border-amber-400/60';
  const mutedText = isLight ? 'text-slate-500' : 'text-mist-400';

  const steps: { num: DiningFlowStep; label: string }[] = [
    { num: 1, label: 'Menu' },
    { num: 2, label: `Cart${totals.totalQty > 0 ? ` (${totals.totalQty})` : ''}` },
    { num: 3, label: 'Confirm' },
  ];

  return (
    <div className="space-y-3.5 text-xs">
      {/* Compact 3-Step Single-Page Indicator */}
      <div
        className={cn(
          'grid grid-cols-3 gap-1.5 rounded-xl border p-1',
          isLight ? 'border-slate-200 bg-slate-100/80' : 'border-white/10 bg-ink-950/70',
        )}
        role="tablist"
        aria-label="Dining order steps"
      >
        {steps.map((s) => {
          const isActive = draft.step === s.num;
          const isDone = draft.step > s.num;
          const isDisabled = s.num > 1 && draft.cartLines.length === 0;
          return (
            <button
              key={s.num}
              type="button"
              role="tab"
              aria-selected={isActive}
              disabled={isDisabled}
              onClick={() => goToStep(s.num)}
              className={cn(
                'flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-bold transition',
                isActive
                  ? isLight
                    ? 'bg-[#ffffff] text-amber-800 shadow-sm border border-amber-300 cursor-pointer'
                    : 'bg-amber-400/20 text-amber-200 border border-amber-400/40 cursor-pointer'
                  : isDone
                    ? isLight
                      ? 'text-emerald-700 hover:bg-[#ffffff]/70 cursor-pointer'
                      : 'text-emerald-300 hover:bg-white/5 cursor-pointer'
                    : isDisabled
                      ? cn('opacity-45 cursor-not-allowed', mutedText)
                      : cn('hover:bg-white/5 cursor-pointer', mutedText),
              )}
            >
              <span
                className={cn(
                  'grid h-4 w-4 place-items-center rounded-full text-[10px] font-black',
                  isActive
                    ? 'bg-amber-400 text-[#040d1a]'
                    : isDone
                      ? 'bg-emerald-500 text-[#ffffff]'
                      : isLight
                        ? 'bg-slate-200 text-slate-600'
                        : 'bg-white/10 text-mist-300',
                )}
              >
                {isDone ? <Check className="h-2.5 w-2.5 stroke-[3]" /> : s.num}
              </span>
              <span className="truncate">{s.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div
          className={cn(
            'flex items-start gap-2 rounded-xl border p-2.5 text-[11px] font-medium',
            isLight
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300',
          )}
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* ---------------- STEP 1: MENU & INLINE CUSTOMIZATION ---------------- */}
      {draft.step === 1 && (
        <div className="space-y-3">
          {/* Search + Allergen Trigger */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className={cn('pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5', mutedText)} />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search dishes, cuisines, or ingredients..."
                className={cn('w-full rounded-xl border pl-8 pr-8 py-2 text-xs focus:outline-none', inputSurface)}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear dish search"
                  className={cn('absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer', mutedText)}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setAllergensExpanded((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-bold shrink-0 transition cursor-pointer',
                excludedAllergens.length > 0 || allergensExpanded
                  ? isLight
                    ? 'border-amber-400 bg-amber-50 text-amber-800'
                    : 'border-amber-400/40 bg-amber-400/15 text-amber-200'
                  : isLight
                    ? 'border-slate-300 bg-[#ffffff] text-slate-700 hover:bg-slate-50'
                    : 'border-white/10 bg-white/5 text-mist-300 hover:text-[#ffffff]',
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Allergens</span>
              {excludedAllergens.length > 0 && (
                <span className="grid h-4 w-4 place-items-center rounded-full bg-amber-400 text-[#040d1a] font-mono text-[10px] font-black">
                  {excludedAllergens.length}
                </span>
              )}
            </button>
          </div>

          {/* Inline Allergen Exclusion Drawer (NO overlapping popup) */}
          {allergensExpanded && (
            <div
              className={cn(
                'rounded-xl border p-3 space-y-2',
                isLight ? 'border-amber-200 bg-amber-50/50' : 'border-amber-400/25 bg-amber-400/[0.06]',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={cn('text-[11px] font-bold', isLight ? 'text-slate-800' : 'text-[#ffffff]')}>
                  Exclude Allergens
                </span>
                <div className="flex items-center gap-2">
                  {excludedAllergens.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setExcludedAllergens([])}
                      className={cn('text-[10px] underline font-semibold cursor-pointer', isLight ? 'text-amber-700' : 'text-amber-300')}
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setAllergensExpanded(false)}
                    className={cn('text-[10px] font-semibold cursor-pointer', mutedText)}
                  >
                    Done
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {COMMON_ALLERGENS.map((a) => {
                  const active = excludedAllergens.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() =>
                        setExcludedAllergens((prev) =>
                          active ? prev.filter((id) => id !== a.id) : [...prev, a.id],
                        )
                      }
                      className={cn(
                        'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition cursor-pointer',
                        active
                          ? isLight
                            ? 'border-amber-500 bg-amber-100 text-amber-900 font-bold'
                            : 'border-amber-400 bg-amber-400/20 text-[#ffffff] font-bold'
                          : isLight
                            ? 'border-slate-200 bg-[#ffffff] text-slate-700'
                            : 'border-white/10 bg-white/5 text-mist-300',
                      )}
                    >
                      <span>{a.icon}</span>
                      <span>{a.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Active Allergen Summary Banner */}
          {excludedAllergens.length > 0 && !allergensExpanded && (
            <div
              className={cn(
                'flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-[11px]',
                isLight
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : 'border-amber-400/30 bg-amber-400/10 text-amber-200',
              )}
            >
              <span className="flex items-center gap-1.5 truncate">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Excluding: {excludedAllergens.join(', ')}</span>
              </span>
              <button
                type="button"
                onClick={() => setExcludedAllergens([])}
                className="text-[10px] underline font-bold shrink-0 cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}

          {/* Dietary Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'veg', label: 'Veg' },
                { id: 'non_veg', label: 'Non-Veg' },
                { id: 'vegan', label: 'Vegan' },
              ] as const
            ).map((chip) => {
              const active = dietaryFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setDietaryFilter(chip.id === dietaryFilter && chip.id !== 'all' ? 'all' : chip.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition cursor-pointer',
                    active
                      ? chip.id === 'veg'
                        ? isLight
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-800 font-bold'
                          : 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300 font-bold'
                        : chip.id === 'non_veg'
                          ? isLight
                            ? 'border-rose-500 bg-rose-50 text-rose-800 font-bold'
                            : 'border-rose-500/50 bg-rose-500/20 text-rose-300 font-bold'
                          : chip.id === 'vegan'
                            ? isLight
                              ? 'border-teal-500 bg-teal-50 text-teal-800 font-bold'
                              : 'border-teal-500/50 bg-teal-500/20 text-teal-300 font-bold'
                            : 'border-amber-400 bg-amber-400 text-[#040d1a] font-bold'
                      : isLight
                        ? 'border-slate-200 bg-[#ffffff] text-slate-600 hover:bg-slate-50'
                        : 'border-white/10 bg-white/5 text-mist-300 hover:text-[#ffffff]',
                  )}
                >
                  {chip.id === 'veg' && <span className="h-2 w-2 rounded-full bg-emerald-500" />}
                  {chip.id === 'non_veg' && <span className="h-2 w-2 rounded-full bg-rose-500" />}
                  {chip.id === 'vegan' && <Leaf className="h-3 w-3 text-teal-500" />}
                  <span>{chip.label}</span>
                </button>
              );
            })}
          </div>

          {/* Menu Categories Strip */}
          <div
            className={cn(
              'flex items-center gap-1.5 overflow-x-auto pb-1.5 no-scrollbar border-b',
              isLight ? 'border-slate-200' : 'border-white/10',
            )}
          >
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[11px] whitespace-nowrap transition cursor-pointer',
                activeCategory === 'all'
                  ? isLight
                    ? 'bg-amber-100 text-amber-900 font-bold border-b-2 border-amber-500'
                    : 'bg-white/15 text-[#ffffff] font-bold border-b-2 border-amber-400'
                  : mutedText,
              )}
            >
              All ({availableDishes.length})
            </button>
            {categories.map((cat) => {
              const count = availableDishes.filter((d) => d.category === cat).length;
              const isActive = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] whitespace-nowrap transition cursor-pointer',
                    isActive
                      ? isLight
                        ? 'bg-amber-100 text-amber-900 font-bold border-b-2 border-amber-500'
                        : 'bg-amber-400/15 text-amber-300 font-bold border-b-2 border-amber-400'
                      : mutedText,
                  )}
                >
                  {cat}
                  {count > 0 ? ` (${count})` : ''}
                </button>
              );
            })}
          </div>

          {/* Dishes Grid */}
          {loadingMenu && availableDishes.length === 0 ? (
            <div className={cn('rounded-2xl border p-6 text-center text-xs', cardSurface, mutedText)}>
              Loading live dining menu...
            </div>
          ) : filteredDishes.length === 0 ? (
            <div className={cn('rounded-2xl border p-6 text-center space-y-2', cardSurface)}>
              <UtensilsCrossed className={cn('mx-auto h-7 w-7', mutedText)} />
              <p className="text-xs font-bold">
                {availableDishes.length === 0 ? 'No active dishes in menu yet' : 'No dishes match your filters'}
              </p>
              <p className={cn('text-[11px]', mutedText)}>
                {availableDishes.length === 0
                  ? 'Add dishes from the Dining Menu Manager to place orders here.'
                  : 'Try adjusting your search, category, dietary, or allergen filters.'}
              </p>
              {(searchQuery || dietaryFilter !== 'all' || excludedAllergens.length > 0 || activeCategory !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setDietaryFilter('all');
                    setExcludedAllergens([]);
                    setActiveCategory('all');
                  }}
                  className="mt-1 rounded-xl bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-[#040d1a] cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredDishes.map((dish) => {
                const qty = getDishQtyInCart(dish.id);
                const customizable = isDishCustomizable(dish);
                const infoOpen = expandedInfoDishId === dish.id;

                return (
                  <div
                    key={dish.id}
                    className={cn(
                      'rounded-2xl border p-3 transition space-y-2',
                      cardSurface,
                      qty > 0 && (isLight ? 'border-emerald-400/70' : 'border-emerald-500/40'),
                    )}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5">
                          {renderDietaryIcon(dish.dietary)}
                          {dish.rating && (
                            <span className="text-[10px] font-bold text-amber-500">
                              ★ {dish.rating.toFixed(1)}
                            </span>
                          )}
                          <span className={cn('text-[10px] truncate', mutedText)}>{dish.category}</span>
                        </div>
                        <p className="text-xs font-bold leading-snug">{dish.name}</p>
                        <p className={cn('text-xs font-mono font-bold', isLight ? 'text-amber-700' : 'text-amber-300')}>
                          ₹{dish.price}
                        </p>
                        {dish.desc && (
                          <p className={cn('text-[11px] line-clamp-2', mutedText)}>{dish.desc}</p>
                        )}
                      </div>

                      <div className="flex flex-col items-center gap-1.5 shrink-0 w-20">
                        {dish.image && (
                          <img
                            src={dish.image}
                            alt={dish.name}
                            className={cn(
                              'h-16 w-20 rounded-xl object-cover border',
                              isLight ? 'border-slate-200' : 'border-white/10',
                            )}
                          />
                        )}
                        {qty === 0 ? (
                          <button
                            type="button"
                            onClick={() => handleAddDish(dish)}
                            className={cn(
                              'w-full rounded-xl border py-1 text-[11px] font-black transition cursor-pointer',
                              isLight
                                ? 'border-emerald-500 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25',
                            )}
                          >
                            {customizable ? 'ADD +' : 'ADD'}
                          </button>
                        ) : (
                          <div className="w-full flex items-center justify-between rounded-xl border border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-mono text-[11px] font-bold">
                            <button
                              type="button"
                              onClick={() => handleDecrementDish(dish)}
                              className="px-1.5 py-1 hover:bg-emerald-500/20 rounded-l-xl cursor-pointer"
                              aria-label={`Remove one ${dish.name}`}
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span>{qty}</span>
                            <button
                              type="button"
                              onClick={() => handleIncrementDish(dish)}
                              className="px-1.5 py-1 hover:bg-emerald-500/20 rounded-r-xl cursor-pointer"
                              aria-label={`Add one ${dish.name}`}
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Inline Ingredients & Allergens toggle */}
                    {(dish.ingredients.length > 0 || dish.allergens.length > 0) && (
                      <div className="pt-1 border-t border-slate-100 dark:border-white/5">
                        <button
                          type="button"
                          onClick={() => setExpandedInfoDishId(infoOpen ? null : dish.id)}
                          className={cn(
                            'inline-flex items-center gap-1 text-[10px] font-medium cursor-pointer',
                            isLight ? 'text-slate-500 hover:text-amber-700' : 'text-mist-400 hover:text-amber-300',
                          )}
                        >
                          <Info className="h-3 w-3" />
                          <span>{infoOpen ? 'Hide Ingredients & Allergens' : 'Ingredients & Allergens'}</span>
                        </button>
                        {infoOpen && (
                          <div className="mt-2 space-y-2">
                            {dish.ingredients.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1">
                                <Sparkles className="h-3 w-3 text-amber-500 shrink-0" />
                                {dish.ingredients.map((ing, idx) => (
                                  <span
                                    key={idx}
                                    className={cn(
                                      'rounded-md border px-1.5 py-0.5 text-[10px]',
                                      isLight ? 'border-slate-200 bg-slate-50 text-slate-700' : 'border-white/10 bg-white/5 text-mist-200',
                                    )}
                                  >
                                    {ing}
                                  </span>
                                ))}
                              </div>
                            )}
                            {dish.allergens.length > 0 && <DiningAllergens allergens={dish.allergens} />}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Inline Step 1 Cart Preview Bar */}
          {totals.totalQty > 0 && (
            <button
              type="button"
              onClick={() => goToStep(2)}
              className="w-full rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-[#ffffff] px-3.5 py-2.5 flex items-center justify-between text-xs font-bold shadow-md transition cursor-pointer"
            >
              <span>
                {totals.totalQty} {totals.totalQty === 1 ? 'Item' : 'Items'} · ₹{totals.finalAmount} (incl. GST)
              </span>
              <span className="inline-flex items-center gap-1">
                <span>View Cart</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>
          )}
        </div>
      )}

      {/* ---------------- STEP 2: CART, DELIVERY TIME & NOTES ---------------- */}
      {draft.step === 2 && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => goToStep(1)}
              className={cn(
                'inline-flex items-center gap-1 text-[11px] font-bold cursor-pointer',
                isLight ? 'text-amber-700 hover:text-amber-800' : 'text-amber-300 hover:text-amber-200',
              )}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Add more dishes</span>
            </button>
            <span className={cn('text-[11px] font-semibold', mutedText)}>
              {totals.totalQty} {totals.totalQty === 1 ? 'item' : 'items'} in cart
            </span>
          </div>

          <div className={cn('rounded-2xl border divide-y', cardSurface, isLight ? 'divide-slate-100' : 'divide-white/10')}>
            {draft.cartLines.map((line) => (
              <div key={line.id} className="p-3 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    {renderDietaryIcon(line.dietary)}
                    <p className="text-xs font-bold truncate">{line.name}</p>
                  </div>
                  <div className={cn('pl-5 text-[10px] space-y-0.5', mutedText)}>
                    {line.portion && line.portion.name !== 'Standard' && <p>• Portion: {line.portion.name}</p>}
                    {line.spiceLevel && <p>• Spice: {line.spiceLevel}</p>}
                    {line.addons.length > 0 && <p>• Add-ons: {line.addons.map((a) => a.name).join(', ')}</p>}
                    {line.specialNote && <p className="italic">• &ldquo;{line.specialNote}&rdquo;</p>}
                  </div>
                  <p className={cn('pl-5 text-xs font-mono font-bold', isLight ? 'text-amber-700' : 'text-amber-300')}>
                    ₹{line.unitPrice * line.qty}
                  </p>
                </div>

                <div
                  className={cn(
                    'flex items-center rounded-xl border font-mono text-[11px] font-bold shrink-0',
                    isLight ? 'border-slate-300 bg-slate-50 text-slate-900' : 'border-white/15 bg-ink-950 text-[#ffffff]',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => handleCartLineQty(line.id, -1)}
                    className="px-2 py-1 hover:bg-black/5 dark:hover:bg-white/10 rounded-l-xl cursor-pointer"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="px-1.5">{line.qty}</span>
                  <button
                    type="button"
                    onClick={() => handleCartLineQty(line.id, 1)}
                    className="px-2 py-1 hover:bg-black/5 dark:hover:bg-white/10 rounded-r-xl cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Delivery Time */}
          <div className="space-y-2">
            <span className={cn('flex items-center gap-1.5 text-[11px] font-bold', isLight ? 'text-slate-700' : 'text-mist-200')}>
              <Clock className="h-3.5 w-3.5 text-amber-500" />
              <span>Delivery Time</span>
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setScheduleError(null);
                  onChange({ ...draft, scheduleType: 'asap' });
                }}
                className={cn(
                  'rounded-xl border py-2 px-3 text-xs font-bold transition cursor-pointer',
                  draft.scheduleType === 'asap'
                    ? 'border-amber-400 bg-amber-400 text-[#040d1a]'
                    : cardSurface,
                )}
              >
                Deliver ASAP (~30m)
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...draft, scheduleType: 'slot' })}
                className={cn(
                  'rounded-xl border py-2 px-3 text-xs font-bold transition cursor-pointer',
                  draft.scheduleType === 'slot'
                    ? 'border-amber-400 bg-amber-400 text-[#040d1a]'
                    : cardSurface,
                )}
              >
                Schedule Later
              </button>
            </div>
            {draft.scheduleType === 'slot' && (
              <div className={cn('rounded-xl border p-3 space-y-2', cardSurface)}>
                <div className="flex items-center gap-2">
                  {(['today', 'tomorrow'] as const).map((day) => (
                    <button
                      key={day}
                      type="button"
                      onClick={() => {
                        setScheduleError(null);
                        onChange({ ...draft, deliveryDate: day });
                      }}
                      className={cn(
                        'rounded-lg border px-3 py-1 text-[11px] font-bold capitalize cursor-pointer',
                        draft.deliveryDate === day
                          ? isLight
                            ? 'border-amber-400 bg-amber-50 text-amber-800'
                            : 'border-amber-400/50 bg-amber-400/20 text-amber-200'
                          : isLight
                            ? 'border-slate-200 text-slate-500'
                            : 'border-white/10 text-mist-400',
                      )}
                    >
                      {day}
                    </button>
                  ))}
                </div>
                <input
                  type="time"
                  value={draft.selectedSlot}
                  onChange={(e) => {
                    setScheduleError(null);
                    onChange({ ...draft, selectedSlot: e.target.value });
                  }}
                  className={cn('w-full rounded-xl border px-3 py-2 text-xs font-mono focus:outline-none', inputSurface)}
                  style={{ colorScheme: isLight ? 'light' : 'dark' }}
                />
                <p className={cn('text-[10px]', mutedText)}>Scheduled delivery uses hotel time (IST).</p>
                {scheduleError && (
                  <p className="text-[11px] font-medium text-rose-500 dark:text-rose-400">{scheduleError}</p>
                )}
              </div>
            )}
          </div>

          {/* Special Kitchen Instructions */}
          <div className="space-y-1">
            <label className={cn('block text-[11px] font-bold', isLight ? 'text-slate-700' : 'text-mist-200')}>
              Special Kitchen / Dietary Instructions
            </label>
            <textarea
              rows={2}
              value={draft.kitchenInstructions}
              onChange={(e) => onChange({ ...draft, kitchenInstructions: e.target.value })}
              placeholder="e.g. Extra cutlery, no ice, allergies, leave tray on dining table..."
              className={cn('w-full rounded-xl border px-3 py-2 text-xs focus:outline-none resize-none', inputSurface)}
            />
          </div>

          {/* Bill Summary */}
          <div className={cn('rounded-2xl border p-3 space-y-1.5', isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-white/[0.03]')}>
            <div className="flex justify-between text-[11px]">
              <span className={mutedText}>Item Subtotal ({totals.totalQty} items)</span>
              <span className="font-mono font-semibold">₹{totals.subtotalAmount}</span>
            </div>
            <div className="flex justify-between text-[11px]">
              <span className={mutedText}>Restaurant GST ({gstPercent}%)</span>
              <span className="font-mono font-semibold">₹{totals.taxAmount}</span>
            </div>
            <div className="flex justify-between text-[11px]">
              <span className={mutedText}>Delivery / Tray Charge</span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">Complimentary</span>
            </div>
            <div className={cn('pt-1.5 border-t flex justify-between font-bold text-xs', isLight ? 'border-slate-200' : 'border-white/10')}>
              <span>Total Payable</span>
              <span className={cn('font-mono text-sm', isLight ? 'text-amber-700' : 'text-amber-300')}>
                ₹{totals.finalAmount}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- STEP 3: REVIEW & CONFIRM ---------------- */}
      {draft.step === 3 && (
        <div className="space-y-3.5">
          <div
            className={cn(
              'flex items-center justify-between gap-3 rounded-2xl border p-3',
              isLight ? 'border-amber-200 bg-amber-50/70' : 'border-amber-400/30 bg-amber-400/10',
            )}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <UtensilsCrossed className={cn('h-4 w-4 shrink-0', isLight ? 'text-amber-700' : 'text-amber-300')} />
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">
                  {roomNumber ? `Deliver to Room ${roomNumber}` : 'Room not selected'}
                </p>
                <p className={cn('text-[10px] truncate', mutedText)}>
                  {guestName ? `Guest: ${guestName}` : 'Folio Billing'}
                </p>
              </div>
            </div>
            <span
              className={cn(
                'rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider shrink-0',
                isLight ? 'bg-amber-200/70 text-amber-900' : 'bg-amber-400/20 text-amber-200',
              )}
            >
              Folio Billing
            </span>
          </div>

          <div className={cn('rounded-2xl border divide-y', cardSurface, isLight ? 'divide-slate-100' : 'divide-white/10')}>
            {draft.cartLines.map((line) => (
              <div key={line.id} className="px-3 py-2.5 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">
                    {line.qty}× {line.name}
                  </p>
                  <p className={cn('text-[10px] truncate', mutedText)}>
                    {[
                      line.portion && line.portion.name !== 'Standard' ? line.portion.name : '',
                      line.spiceLevel ? `${line.spiceLevel} spice` : '',
                      line.addons.length > 0 ? line.addons.map((a) => a.name).join(', ') : '',
                      line.specialNote ? `"${line.specialNote}"` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Standard preparation'}
                  </p>
                </div>
                <span className="font-mono text-xs font-bold shrink-0">
                  ₹{line.unitPrice * line.qty}
                </span>
              </div>
            ))}
          </div>

          <div className={cn('rounded-2xl border p-3 space-y-1.5 text-[11px]', cardSurface)}>
            <div className="flex justify-between gap-2">
              <span className={mutedText}>Delivery Schedule</span>
              <span className="font-semibold text-right">{scheduleDisplay}</span>
            </div>
            {draft.kitchenInstructions.trim() && (
              <div className="flex justify-between gap-2">
                <span className={mutedText}>Kitchen Instructions</span>
                <span className="font-medium text-right max-w-[60%] break-words">
                  {draft.kitchenInstructions.trim()}
                </span>
              </div>
            )}
            <div className={cn('pt-2 mt-1 border-t space-y-1', isLight ? 'border-slate-100' : 'border-white/10')}>
              <div className="flex justify-between">
                <span className={mutedText}>Subtotal</span>
                <span className="font-mono">₹{totals.subtotalAmount}</span>
              </div>
              <div className="flex justify-between">
                <span className={mutedText}>GST ({gstPercent}%)</span>
                <span className="font-mono">₹{totals.taxAmount}</span>
              </div>
              <div className="flex justify-between text-xs font-bold pt-1">
                <span>Total Payable</span>
                <span className={cn('font-mono text-sm', isLight ? 'text-amber-700' : 'text-amber-300')}>
                  ₹{totals.finalAmount}
                </span>
              </div>
            </div>
          </div>

          <p className={cn('text-[10px] text-center', mutedText)}>
            Activates directly in the Dining Supervisor queue and syncs live to the Guest Portal.
          </p>
        </div>
      )}

      {/* Centered Cooking Preference & Customisation Pop-Up (Initial Add Only) */}
      {mounted &&
        customizingDish &&
        createPortal(
          <div
            className="fixed inset-0 z-[1300] h-screen w-screen flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setCustomizingDish(null);
            }}
            role="presentation"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Customise ${customizingDish.name}`}
              className={cn(
                'w-full max-w-sm rounded-2xl border p-4 sm:p-5 shadow-2xl space-y-4 max-h-[85dvh] overflow-y-auto',
                isLight
                  ? 'border-slate-200 bg-[#ffffff] text-slate-900'
                  : 'border-white/15 bg-ink-900 text-[#ffffff]',
              )}
            >
              <div
                className={cn(
                  'flex items-start justify-between gap-2 pb-3 border-b',
                  isLight ? 'border-slate-200' : 'border-white/10',
                )}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {renderDietaryIcon(customizingDish.dietary)}
                    <h4 className="text-sm font-bold truncate">{customizingDish.name}</h4>
                  </div>
                  <p className={cn('mt-0.5 text-xs font-mono font-bold', isLight ? 'text-amber-700' : 'text-amber-300')}>
                    ₹{customizingDish.price}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCustomizingDish(null)}
                  aria-label="Close preference pop-up"
                  className={cn(
                    'grid h-7 w-7 shrink-0 place-items-center rounded-lg border cursor-pointer transition',
                    isLight
                      ? 'border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                      : 'border-white/10 text-mist-300 hover:bg-white/10 hover:text-[#ffffff]',
                  )}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {customizingDish.supportsPortionSize && customizingDish.portionOptions && customizingDish.portionOptions.length > 0 && (
                <div className="space-y-1.5">
                  <span className={cn('text-[11px] font-bold block', isLight ? 'text-slate-700' : 'text-mist-200')}>
                    Portion Size
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {customizingDish.portionOptions.map((opt) => {
                      const active = selectedPortion?.name === opt.name;
                      return (
                        <button
                          key={opt.name}
                          type="button"
                          onClick={() => setSelectedPortion(opt)}
                          className={cn(
                            'flex items-center justify-between rounded-xl border px-2.5 py-2 text-[11px] cursor-pointer transition',
                            active
                              ? isLight
                                ? 'border-amber-500 bg-amber-50 text-amber-900 font-bold'
                                : 'border-amber-400 bg-amber-400/20 text-[#ffffff] font-bold'
                              : cardSurface,
                          )}
                        >
                          <span>{opt.name}</span>
                          <span className="font-mono text-amber-600 dark:text-amber-300">
                            {opt.priceDelta > 0 ? `+₹${opt.priceDelta}` : 'Incl.'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {customizingDish.supportsSpiceLevel && (
                <div className="space-y-1.5">
                  <span className={cn('flex items-center gap-1.5 text-[11px] font-bold', isLight ? 'text-slate-700' : 'text-mist-200')}>
                    <Flame className="h-3.5 w-3.5 text-amber-500" />
                    <span>Spicy Level</span>
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {['Mild', 'Medium', 'Spicy'].map((level) => (
                      <button
                        key={level}
                        type="button"
                        aria-pressed={selectedSpice === level}
                        onClick={() => setSelectedSpice(level)}
                        className={cn(
                          'rounded-xl border py-2 text-[11px] font-bold cursor-pointer transition',
                          selectedSpice === level
                            ? 'border-amber-400 bg-amber-400 text-[#040d1a] shadow-sm'
                            : cardSurface,
                        )}
                      >
                        {level}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {customizingDish.availableAddons && customizingDish.availableAddons.length > 0 && (
                <div className="space-y-1.5">
                  <span className={cn('text-[11px] font-bold block', isLight ? 'text-slate-700' : 'text-mist-200')}>
                    Add-ons (Optional)
                  </span>
                  <div className="space-y-1.5">
                    {customizingDish.availableAddons.map((addon) => {
                      const active = selectedAddons.some((a) => a.id === addon.id);
                      return (
                        <button
                          key={addon.id}
                          type="button"
                          onClick={() =>
                            setSelectedAddons((prev) =>
                              active ? prev.filter((a) => a.id !== addon.id) : [...prev, addon],
                            )
                          }
                          className={cn(
                            'w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] cursor-pointer transition',
                            active
                              ? isLight
                                ? 'border-emerald-500 bg-emerald-50 text-emerald-900 font-semibold'
                                : 'border-emerald-400 bg-emerald-500/15 text-[#ffffff] font-semibold'
                              : cardSurface,
                          )}
                        >
                          <span className="truncate">{addon.name}</span>
                          <span className="font-mono font-bold text-amber-600 dark:text-amber-300 shrink-0">
                            +₹{addon.price}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {customizingDish.prepNotesAllowed && (
                <div className="space-y-1.5">
                  <label className={cn('text-[11px] font-bold block', isLight ? 'text-slate-700' : 'text-mist-200')}>
                    Cooking Preference Note
                  </label>
                  <textarea
                    rows={2}
                    value={prepNote}
                    onChange={(e) => setPrepNote(e.target.value)}
                    placeholder="e.g. Less oil, no onion, extra crispy..."
                    className={cn('w-full rounded-xl border px-3 py-2 text-xs focus:outline-none resize-none', inputSurface)}
                  />
                </div>
              )}

              <div className={cn('flex items-center justify-end gap-2 pt-3 border-t', isLight ? 'border-slate-200' : 'border-white/10')}>
                <button
                  type="button"
                  onClick={() => setCustomizingDish(null)}
                  className={cn(
                    'rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer transition',
                    isLight
                      ? 'border-slate-300 bg-[#ffffff] text-slate-600 hover:bg-slate-50'
                      : 'border-white/15 bg-white/[0.04] text-mist-300 hover:text-[#ffffff]',
                  )}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveCustomization}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-[#ffffff] shadow-sm cursor-pointer transition active:scale-[0.98]"
                >
                  Add to Cart · ₹
                  {customizingDish.price +
                    (selectedPortion?.priceDelta ?? 0) +
                    selectedAddons.reduce((sum, a) => sum + a.price, 0)}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
