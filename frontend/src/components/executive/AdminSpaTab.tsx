'use client';

import { ConfirmRemoval } from './ConfirmRemoval';
import { useGmPopup, dismissOutside } from './GmNavigation';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  BedDouble,
  CheckCircle2,
  Clock,
  Edit2,
  Eye,
  EyeOff,
  Flower2,
  Image as ImageIcon,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/authContext';
import { ApiError } from '@/lib/authApi';
import { fetchHotelRoomTypes } from '@/lib/hotelRoomTypesApi';
import { uploadImageWithDataUrlFallback } from '@/lib/imageUploadApi';
import { attachRealtimeListeners } from '@/lib/realtimeSync';
import { invalidatePendingDataRequests } from '@/lib/sharedDataRequest';
import { useDemo } from '@/lib/store';
import {
  addSpaCategory,
  createSpaService,
  deleteSpaCategory,
  deleteSpaService,
  fetchManagerSpaCatalog,
  resolveEffectiveSpaRates,
  toggleSpaServiceAvailability,
  updateSpaService,
  type SpaCatalogResponse,
  type SpaPricingMode,
  type SpaRoomTypePriceRecord,
  type SpaServiceRecord,
} from '@/lib/hotelSpaApi';
import { cn } from '@/lib/utils';

const PRESET_CATEGORIES = ['Essential Spa', 'Exotic & Luxury Experiences', 'Wellness'];

function mergeUniqueRoomTypes(...lists: Array<Array<string | null | undefined> | undefined>): string[] {
  const byNorm = new Map<string, string>();
  lists.forEach((list) => {
    list?.forEach((raw) => {
      const clean = (raw || '').trim().replace(/\s+/g, ' ');
      if (!clean) return;
      const norm = clean.toLowerCase();
      if (!byNorm.has(norm)) {
        byNorm.set(norm, clean);
      }
    });
  });
  return Array.from(byNorm.values());
}

const DEFAULT_SPA_IMAGE =
  'https://images.unsplash.com/photo-1544161515-4ab6ce6db874?auto=format&fit=crop&w=600&q=80';

export function AdminSpaTab({ permissionMode = 'approver' }: { permissionMode?: 'viewer' | 'approver' }) {
  const { user } = useAuth();
  const { currentHotelSlug, currentHotelName } = useDemo();
  const isReadOnly = permissionMode === 'viewer';

  const hotelSlug = (user?.role === 'ADMIN' ? currentHotelSlug : user?.hotelSlug) || currentHotelSlug || 'grand-adp';
  const hotelLabel = user?.hotelName || currentHotelName || hotelSlug;

  const [services, setServices] = useState<SpaServiceRecord[]>([]);
  const [categories, setCategories] = useState<string[]>(PRESET_CATEGORIES);
  const [availableRoomTypes, setAvailableRoomTypes] = useState<string[]>([]);
  const [catalogVersion, setCatalogVersion] = useState<number>(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Filters & Guest Portal Rate Preview Selector
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [modeFilter, setModeFilter] = useState<'all' | SpaPricingMode>('all');
  const [previewRoomType, setPreviewRoomType] = useState<string>('');

  // Category Editor Modal State
  const [categoryModalOpen, setCategoryModalOpen] = useGmPopup('spaCategoryModal', false, saving);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [pendingDeleteCategory, setPendingDeleteCategory] = useState<string | null>(null);
  const [reassignCategoryTarget, setReassignCategoryTarget] = useState<string>('');

  // Modal Form State
  const [uploadingImage, setUploadingImage] = useState(false);
  const [modalOpen, setModalOpen] = useGmPopup('modalOpen', false, saving || uploadingImage);
  const [deleting, setDeleting] = useGmPopup<SpaServiceRecord | null>('spaServiceDelete', null);
  const [editingService, setEditingService] = useState<SpaServiceRecord | null>(null);
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState(PRESET_CATEGORIES[0]);
  const [formDurationMins, setFormDurationMins] = useState<number>(60);
  const [formDesc, setFormDesc] = useState('');
  const [formImage, setFormImage] = useState(DEFAULT_SPA_IMAGE);
  const [formPricingMode, setFormPricingMode] = useState<SpaPricingMode>('UNIFORM');
  const [formUniformPrice, setFormUniformPrice] = useState<number>(2800);
  const [formAvailable, setFormAvailable] = useState(true);
  const [formRoomPrices, setFormRoomPrices] = useState<SpaRoomTypePriceRecord[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 4000);
  }, []);

  const applyCatalogSnapshot = useCallback(
    (
      res: SpaCatalogResponse,
      matrixResult?: { ok: boolean; roomTypes: string[] },
    ) => {
      const nextServices = res.services ?? [];
      setServices(nextServices);

      const nextCategories = Array.isArray(res.categories)
        ? res.categories.filter((c) => Boolean(c && c.trim()))
        : Array.from(
            new Set([
              ...PRESET_CATEGORIES,
              ...nextServices.map((s) => s.category?.trim()).filter(Boolean) as string[],
            ]),
          );
      setCategories(nextCategories);
      setCategoryFilter((prev) =>
        prev === 'all' || nextCategories.some((c) => c === prev) ? prev : 'all',
      );
      setFormCategory((prev) =>
        nextCategories.includes(prev) ? prev : nextCategories[0] || '',
      );

      const nextRoomTypes = matrixResult?.ok
        ? matrixResult.roomTypes
        : mergeUniqueRoomTypes(
            Array.isArray(res.availableRoomTypes) ? res.availableRoomTypes : [],
          );
      setAvailableRoomTypes(nextRoomTypes);
      setPreviewRoomType((prev) =>
        prev && nextRoomTypes.some((rt) => rt.toLowerCase() === prev.trim().toLowerCase())
          ? prev
          : '',
      );
      setCatalogVersion(res.catalogVersion ?? 1);
    },
    [],
  );

  const fetchHotelMatrixRoomTypes = useCallback(async (slug: string) => {
    if (!slug) return { ok: false, roomTypes: [] as string[] };
    try {
      const roomTypesRes = await fetchHotelRoomTypes(slug);
      return {
        ok: true,
        roomTypes: mergeUniqueRoomTypes(roomTypesRes.map((rt) => rt.name || rt.tag)),
      };
    } catch {
      return { ok: false, roomTypes: [] as string[] };
    }
  }, []);

  const loadCatalog = useCallback(
    async (silent = false) => {
      if (!hotelSlug) return;
      if (silent) {
        setRefreshing(true);
        invalidatePendingDataRequests([`manager-spa-catalog:${hotelSlug}`]);
      } else {
        setLoading(true);
        setAvailableRoomTypes([]);
      }
      setError(null);

      try {
        const [res, matrixResult] = await Promise.all([
          fetchManagerSpaCatalog(hotelSlug),
          fetchHotelMatrixRoomTypes(hotelSlug),
        ]);
        applyCatalogSnapshot(res, matrixResult);
      } catch (err) {
        const msg =
          err instanceof ApiError
            ? err.message
            : 'Unable to load Spa pricing catalog from backend. Please check your connection.';
        setError(msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [hotelSlug, applyCatalogSnapshot, fetchHotelMatrixRoomTypes],
  );

  useEffect(() => {
    void loadCatalog(false);
    return attachRealtimeListeners({
      scope: 'hotel',
      hotelSlug,
      eventPrefixes: ['SPA_', 'ROOM_'],
      onSync: () => { void loadCatalog(true); },
    });
  }, [hotelSlug, loadCatalog]);

  const categoryServiceCounts = useMemo(() => {
    const counts = new Map<string, number>();
    services.forEach((s) => {
      const key = (s.category || '').trim().toLowerCase();
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return counts;
  }, [services]);

  const filteredServices = useMemo(() => {
    return services.filter((svc) => {
      if (categoryFilter !== 'all' && svc.category !== categoryFilter) return false;
      if (modeFilter !== 'all' && svc.pricingMode !== modeFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          svc.name.toLowerCase().includes(q) ||
          svc.category.toLowerCase().includes(q) ||
          (svc.desc && svc.desc.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [services, categoryFilter, modeFilter, search]);

  const stats = useMemo(() => {
    const total = services.length;
    const active = services.filter((s) => s.available).length;
    const uniformCount = services.filter((s) => s.pricingMode === 'UNIFORM').length;
    const roomSpecificCount = services.filter((s) => s.pricingMode === 'ROOM_TYPE_SPECIFIC').length;
    return { total, active, uniformCount, roomSpecificCount };
  }, [services]);

  const buildInitialRoomRows = useCallback(
    (
      existingRows: SpaRoomTypePriceRecord[],
      fallbackSingle: number,
      roomTypesList: string[] = availableRoomTypes,
    ): SpaRoomTypePriceRecord[] => {
      const byNorm = new Map<string, SpaRoomTypePriceRecord>();
      existingRows.forEach((r) => {
        byNorm.set(r.roomType.trim().toLowerCase(), { ...r });
      });

      const rows: SpaRoomTypePriceRecord[] = [];
      const seen = new Set<string>();

      roomTypesList.forEach((rt, idx) => {
        const norm = rt.trim().toLowerCase();
        if (!norm || seen.has(norm)) return;
        seen.add(norm);

        const saved = byNorm.get(norm);
        if (saved) {
          rows.push(saved);
        } else {
          // Suggest clean stepped pricing for unconfigured room tiers until customized by GM
          const multiplier = idx === 0 ? 1 : idx === 1 ? 1.15 : idx === 2 ? 1.3 : 1.45;
          const suggestedSingle = Math.round((fallbackSingle * multiplier) / 50) * 50;
          rows.push({
            roomType: rt,
            singlePrice: suggestedSingle,
            couplePrice: suggestedSingle,
            active: existingRows.length === 0,
          });
        }
      });

      return rows;
    },
    [availableRoomTypes],
  );

  // Keep modal room-type price rows synced strictly with the current hotel room types
  useEffect(() => {
    if (!modalOpen) return;
    setFormRoomPrices((prev) => {
      const targetNorms = availableRoomTypes.map((rt) => rt.trim().toLowerCase());
      const prevNorms = prev.map((r) => r.roomType.trim().toLowerCase());
      const exactMatch =
        targetNorms.length === prevNorms.length &&
        targetNorms.every((norm, idx) => prevNorms[idx] === norm);
      if (exactMatch) return prev;
      return buildInitialRoomRows(prev, Number(formUniformPrice) || 2800, availableRoomTypes);
    });
  }, [modalOpen, availableRoomTypes, formUniformPrice, buildInitialRoomRows]);

  function handleOpenCategoryModal() {
    if (isReadOnly) return;
    setNewCategoryInput('');
    setCategoryError(null);
    setPendingDeleteCategory(null);
    setReassignCategoryTarget('');
    setCategoryModalOpen(true);
  }

  async function handleAddCategory(e?: React.FormEvent) {
    e?.preventDefault();
    if (isReadOnly || saving) return;
    const clean = newCategoryInput.trim().replace(/\s+/g, ' ');
    if (!clean) {
      setCategoryError('Enter a category name.');
      return;
    }
    if (categories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setCategoryError(`Category "${clean}" already exists.`);
      return;
    }
    setSaving(true);
    setCategoryError(null);
    try {
      const updated = await addSpaCategory(hotelSlug, clean);
      applyCatalogSnapshot(updated);
      setNewCategoryInput('');
      showToast(`Added category "${clean}". Synced to Add Spa Service & Guest Portal.`);
    } catch (err) {
      setCategoryError(err instanceof ApiError ? err.message : 'Unable to add category.');
    } finally {
      setSaving(false);
    }
  }

  async function executeDeleteCategory(
    categoryName: string,
    options?: { reassignTo?: string; deleteServices?: boolean },
  ) {
    if (isReadOnly || saving) return;
    setSaving(true);
    setCategoryError(null);
    try {
      const updated = await deleteSpaCategory(hotelSlug, categoryName, options);
      applyCatalogSnapshot(updated);
      setPendingDeleteCategory(null);
      setReassignCategoryTarget('');
      showToast(`Removed category "${categoryName}". Guest Portal & Add Spa Service updated.`);
    } catch (err) {
      setCategoryError(err instanceof ApiError ? err.message : 'Unable to remove category.');
    } finally {
      setSaving(false);
    }
  }

  function handleRequestDeleteCategory(categoryName: string) {
    if (isReadOnly || saving) return;
    const count = categoryServiceCounts.get(categoryName.trim().toLowerCase()) ?? 0;
    if (count === 0) {
      void executeDeleteCategory(categoryName);
      return;
    }
    const remaining = categories.filter((c) => c.toLowerCase() !== categoryName.trim().toLowerCase());
    setCategoryError(null);
    setPendingDeleteCategory(categoryName);
    setReassignCategoryTarget(remaining[0] || '');
  }

  function syncHotelRoomTypesNow() {
    if (!hotelSlug) return;
    void fetchHotelMatrixRoomTypes(hotelSlug).then((matrixResult) => {
      if (matrixResult.ok) {
        setAvailableRoomTypes(matrixResult.roomTypes);
      }
    });
  }

  function handleOpenCreate() {
    if (isReadOnly) return;
    setEditingService(null);
    setFormName('');
    setFormCategory(categories[0] || '');
    setFormDurationMins(60);
    setFormDesc('');
    setFormImage(DEFAULT_SPA_IMAGE);
    setFormPricingMode('UNIFORM');
    setFormUniformPrice(2800);
    setFormAvailable(true);
    setFormRoomPrices(buildInitialRoomRows([], 2800));
    setFormError(null);
    setModalOpen(true);
    syncHotelRoomTypesNow();
  }

  function handleOpenEdit(svc: SpaServiceRecord) {
    setEditingService(svc);
    setFormName(svc.name);
    setFormCategory(svc.category);
    setFormDurationMins(svc.durationMins || 60);
    setFormDesc(svc.desc || '');
    setFormImage(svc.image || DEFAULT_SPA_IMAGE);
    setFormPricingMode(svc.pricingMode || 'UNIFORM');
    setFormUniformPrice(Number(svc.uniformPrice) || 0);
    setFormAvailable(Boolean(svc.available));
    setFormRoomPrices(
      buildInitialRoomRows(
        svc.roomTypePrices ?? [],
        Number(svc.uniformPrice) || 0,
      ),
    );
    setFormError(null);
    setModalOpen(true);
    syncHotelRoomTypesNow();
  }

  function updateRoomPriceRow(index: number, patch: Partial<SpaRoomTypePriceRecord>) {
    setFormRoomPrices((prev) =>
      prev.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  }

  async function handleImageFileChange(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormError('Please select a valid image file (JPEG, PNG, WebP, or GIF).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setFormError('Spa service picture must be 10 MB or smaller.');
      return;
    }
    setUploadingImage(true);
    setFormError(null);
    try {
      const uploadedUrl = await uploadImageWithDataUrlFallback(file, 'spa-services');
      setFormImage(uploadedUrl);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to process selected image.');
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleQuickSwitchMode(svc: SpaServiceRecord, nextMode: SpaPricingMode) {
    if (isReadOnly || saving) return;

    // If switching to Case 2 and the service has zero room-type rows yet, open the modal so GM configures them cleanly
    if (nextMode === 'ROOM_TYPE_SPECIFIC' && (!svc.roomTypePrices || svc.roomTypePrices.filter((r) => r.active).length === 0)) {
      handleOpenEdit({ ...svc, pricingMode: 'ROOM_TYPE_SPECIFIC' });
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const updated = await updateSpaService(hotelSlug, svc.id, {
        name: svc.name,
        category: svc.category,
        duration: svc.duration,
        durationMins: svc.durationMins,
        desc: svc.desc,
        image: svc.image,
        pricingMode: nextMode,
        uniformPrice: svc.uniformPrice,
        uniformCouplePrice: svc.uniformCouplePrice,
        supportsCouple: svc.supportsCouple,
        available: svc.available,
        roomTypePrices: svc.roomTypePrices,
      });
      setServices((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      showToast(
        `${updated.name} switched to ${
          nextMode === 'UNIFORM' ? 'Case 1: Uniform Pricing' : 'Case 2: Room-Type-Specific Pricing'
        }. Guest Portal updated.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to switch pricing mode.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleAvailability(svc: SpaServiceRecord) {
    if (isReadOnly || saving) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await toggleSpaServiceAvailability(hotelSlug, svc.id, !svc.available);
      setServices((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      showToast(`${updated.name} is now ${updated.available ? 'visible in Guest Portal' : 'paused from Guest Portal'}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update service availability.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteService(svc: SpaServiceRecord) {
    if (isReadOnly || saving) return;
    setSaving(true);
    setError(null);
    try {
      await deleteSpaService(hotelSlug, svc.id);
      setServices((prev) => prev.filter((item) => item.id !== svc.id));
      showToast(`Removed "${svc.name}". Guest Portal updated.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete spa service.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveService(e: React.FormEvent) {
    e.preventDefault();
    if (isReadOnly || saving || uploadingImage) return;

    const cleanName = formName.trim();
    const cleanCategory = formCategory.trim();
    if (!cleanName) {
      setFormError('Service name is required.');
      return;
    }
    if (!cleanCategory) {
      setFormError('Category is required.');
      return;
    }
    if (!Number.isFinite(formUniformPrice) || formUniformPrice < 0) {
      setFormError('Standard price must be zero or greater.');
      return;
    }

    const activeCustomRows = formRoomPrices.filter((r) => r.active);
    if (formPricingMode === 'ROOM_TYPE_SPECIFIC' && activeCustomRows.length === 0) {
      setFormError('Enable at least one room type with a custom price for Room-Type-Specific pricing.');
      return;
    }

    for (const row of formRoomPrices) {
      if (row.active && (!Number.isFinite(row.singlePrice) || row.singlePrice < 0)) {
        setFormError(`Enter a valid non-negative price for room type "${row.roomType}".`);
        return;
      }
    }

    setSaving(true);
    setFormError(null);
    setError(null);

    const payload = {
      name: cleanName,
      category: cleanCategory,
      duration: `${formDurationMins} min`,
      durationMins: formDurationMins,
      desc: formDesc.trim(),
      image: formImage.trim() || DEFAULT_SPA_IMAGE,
      pricingMode: formPricingMode,
      uniformPrice: Number(formUniformPrice),
      uniformCouplePrice: Number(formUniformPrice),
      supportsCouple: false,
      available: formAvailable,
      roomTypePrices:
        editingService || formPricingMode === 'ROOM_TYPE_SPECIFIC'
          ? formRoomPrices.map((r) => ({
              roomType: r.roomType,
              singlePrice: Number(r.singlePrice) || 0,
              couplePrice: Number(r.singlePrice) || 0,
              active: Boolean(r.active),
            }))
          : undefined,
    };

    try {
      if (editingService) {
        const updated = await updateSpaService(hotelSlug, editingService.id, payload);
        setServices((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setCategories((prev) =>
          prev.some((c) => c.toLowerCase() === updated.category.trim().toLowerCase())
            ? prev
            : [...prev, updated.category.trim()],
        );
        showToast(`Saved "${updated.name}" (${updated.pricingMode === 'UNIFORM' ? 'Case 1: Uniform' : 'Case 2: Room-Type'}). Guest Portal updated.`);
      } else {
        const created = await createSpaService(hotelSlug, payload);
        setServices((prev) => [...prev, created]);
        setCategories((prev) =>
          prev.some((c) => c.toLowerCase() === created.category.trim().toLowerCase())
            ? prev
            : [...prev, created.category.trim()],
        );
        showToast(`Added "${created.name}" to Spa catalog. Guest Portal updated.`);
      }
      setCatalogVersion((v) => v + 1);
      setModalOpen(false);
    } catch (err) {
      if (err instanceof ApiError) {
        const fieldMsg = err.fieldErrors ? Object.values(err.fieldErrors).join(' ') : '';
        setFormError(fieldMsg ? `${err.message} ${fieldMsg}` : err.message);
      } else {
        setFormError('Unable to save spa service configuration.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 pb-10">
      {/* Top Controls: 1st Navbar (Header + KPIs) & 2nd Navbar (Search + Category Editor + Filters) */}
      <div className="space-y-4">
        {/* Header Banner (1st Navbar) */}
        <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white/95 dark:bg-ink-900/90 p-4 sm:p-5 shadow-sm backdrop-blur-md">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="grid h-9 w-9 place-items-center rounded-2xl bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-400/30">
                  <Flower2 className="h-4.5 w-4.5" />
                </span>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                      Spa Services &amp; Pricing Control
                    </h2>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-400/15 text-amber-700 dark:text-amber-300 border border-amber-400/30">
                      {hotelLabel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-mist-400">
                    Switch seamlessly between Uniform Pricing (Case 1) and Room-Type-Specific Pricing (Case 2). Changes reflect live in the Guest Portal.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => void loadCatalog(true)}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-mist-200 hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
                <span>Sync (v{catalogVersion})</span>
              </button>

              {!isReadOnly && (
                <button
                  type="button"
                  onClick={handleOpenCreate}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white px-4 py-2 text-xs font-bold shadow-sm transition cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Spa Service</span>
                </button>
              )}
            </div>
          </div>

          {/* Summary KPI Strip */}
          <div className="mt-3.5 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-mist-400">Total Spa Services</p>
              <p className="mt-0.5 text-lg font-black text-slate-900 dark:text-white">{stats.total}</p>
            </div>
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50/60 dark:bg-emerald-500/[0.06] px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Live in Guest Portal</p>
              <p className="mt-0.5 text-lg font-black text-emerald-700 dark:text-emerald-300">{stats.active}</p>
            </div>
            <div className="rounded-2xl border border-sky-200 dark:border-sky-500/20 bg-sky-50/60 dark:bg-sky-500/[0.06] px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">Case 1 · Uniform</p>
              <p className="mt-0.5 text-lg font-black text-sky-700 dark:text-sky-300">{stats.uniformCount}</p>
            </div>
            <div className="rounded-2xl border border-purple-200 dark:border-purple-500/25 bg-purple-50/60 dark:bg-purple-500/[0.08] px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-purple-700 dark:text-purple-300">Case 2 · Room-Type</p>
              <p className="mt-0.5 text-lg font-black text-purple-700 dark:text-purple-300">{stats.roomSpecificCount}</p>
            </div>
          </div>
        </div>

        {/* Feedback Toast / Error */}
        {toast && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-400/40 bg-emerald-50 dark:bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {toast}
            </span>
            <button type="button" onClick={() => setToast(null)} className="cursor-pointer opacity-70 hover:opacity-100">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-2xl border border-rose-400/40 bg-rose-50 dark:bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-800 dark:text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Search, Filters & Room-Type Rate Preview (2nd Navbar) */}
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/95 dark:bg-ink-900/90 p-3 flex flex-col lg:flex-row lg:items-center gap-2.5 shadow-sm backdrop-blur-md">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search spa treatments, descriptions, categories..."
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-purple-400"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by Spa category"
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-mist-200 focus:outline-none"
              >
                <option value="all">All Categories ({services.length})</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              {!isReadOnly && (
                <button
                  type="button"
                  onClick={handleOpenCategoryModal}
                  title="Edit Spa Categories"
                  aria-label="Edit Spa Categories"
                  className="inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950 p-2 text-slate-600 dark:text-mist-300 hover:border-purple-400 hover:text-purple-600 dark:hover:text-purple-300 transition cursor-pointer"
                >
                  <Edit2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <select
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value as 'all' | SpaPricingMode)}
              aria-label="Filter by pricing mode"
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-mist-200 focus:outline-none"
            >
              <option value="all">All Pricing Modes</option>
              <option value="UNIFORM">Case 1: Uniform Pricing</option>
              <option value="ROOM_TYPE_SPECIFIC">Case 2: Room-Type Pricing</option>
            </select>

            <div className="flex items-center gap-1.5 rounded-xl border border-purple-300/60 dark:border-purple-400/30 bg-purple-50/70 dark:bg-purple-500/10 px-2.5 py-1.5">
              <BedDouble className="h-3.5 w-3.5 text-purple-600 dark:text-purple-300 shrink-0" />
              <span className="text-[11px] font-semibold text-purple-800 dark:text-purple-200 whitespace-nowrap">Preview Room:</span>
              <select
                value={previewRoomType}
                onChange={(e) => setPreviewRoomType(e.target.value)}
                aria-label="Preview Guest Portal price for room type"
                className="bg-transparent text-xs font-bold text-purple-900 dark:text-white focus:outline-none cursor-pointer"
              >
                <option value="" className="bg-white dark:bg-ink-950">Default (Uniform)</option>
                {availableRoomTypes.map((rt) => (
                  <option key={rt} value={rt} className="bg-white dark:bg-ink-950">
                    {rt}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Treatments Catalog Grid */}
      {loading ? (
        <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-ink-900/50 p-10 text-center text-xs text-slate-500 dark:text-mist-400">
          Loading Spa services and room-type pricing configuration...
        </div>
      ) : filteredServices.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 dark:border-white/15 p-10 text-center space-y-2">
          <Flower2 className="h-8 w-8 mx-auto text-purple-400 opacity-70" />
          <p className="text-sm font-bold text-slate-800 dark:text-white">No Spa treatments match this filter</p>
          <p className="text-xs text-slate-500 dark:text-mist-400">Adjust filters or add a new Spa service above.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredServices.map((svc) => {
            const isRoomSpecific = svc.pricingMode === 'ROOM_TYPE_SPECIFIC';
            const activeRoomRates = (svc.roomTypePrices ?? []).filter((r) => r.active);
            const previewed = resolveEffectiveSpaRates(svc, previewRoomType || null);

            return (
              <div
                key={svc.id}
                className={cn(
                  'rounded-3xl border p-4 flex flex-col justify-between gap-3 transition-all',
                  svc.available
                    ? 'border-slate-200 dark:border-white/10 bg-white dark:bg-ink-900/70 shadow-sm hover:border-purple-400/40'
                    : 'border-slate-200/70 dark:border-white/5 bg-slate-100/70 dark:bg-white/[0.02] opacity-75',
                )}
              >
                <div className="space-y-3">
                  {/* Top Media & Mode Badge */}
                  <div className="flex items-start gap-3">
                    <img
                      src={svc.image || DEFAULT_SPA_IMAGE}
                      alt={svc.name}
                      className="h-16 w-16 rounded-2xl object-cover border border-slate-200 dark:border-white/10 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-400/25">
                          {svc.category}
                        </span>
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-md text-[10px] font-bold border',
                            isRoomSpecific
                              ? 'bg-purple-500/15 text-purple-700 dark:text-purple-200 border-purple-400/35'
                              : 'bg-sky-500/15 text-sky-700 dark:text-sky-200 border-sky-400/35',
                          )}
                        >
                          {isRoomSpecific ? 'Case 2: Room-Type' : 'Case 1: Uniform'}
                        </span>
                      </div>

                      <h3 className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white leading-snug">
                        {svc.name}
                      </h3>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500 dark:text-mist-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-purple-500 dark:text-purple-400" />
                          {svc.duration}
                        </span>
                        {svc.supportsCouple && (
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3 text-amber-500" />
                            Couple Option
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {svc.desc && (
                    <p className="text-[11px] text-slate-600 dark:text-mist-300 line-clamp-2 leading-relaxed">
                      {svc.desc}
                    </p>
                  )}

                  {/* Pricing Summary Box */}
                  <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950/70 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-mist-400">
                          {previewRoomType
                            ? `Guest Rate (${previewRoomType})`
                            : isRoomSpecific
                              ? 'Fallback Base Rate'
                              : 'Uniform Standard Rate'}
                        </p>
                        <div className="flex items-baseline gap-2 mt-0.5">
                          <span className="text-base font-black text-slate-900 dark:text-amber-300 font-mono">
                            ₹{previewRoomType ? previewed.price : svc.uniformPrice}
                          </span>
                          {svc.supportsCouple && (
                            <span className="text-[11px] text-slate-500 dark:text-mist-400 font-mono">
                              Couple: ₹{previewRoomType ? previewed.couplePrice : svc.uniformCouplePrice}
                            </span>
                          )}
                        </div>
                      </div>
                      {previewRoomType && previewed.hasCustomRoomPrice && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-400/30">
                          {previewed.appliedRoomType} Custom
                        </span>
                      )}
                    </div>

                    {isRoomSpecific && (
                      <div className="pt-2 border-t border-slate-200/80 dark:border-white/10">
                        <p className="text-[10px] font-semibold text-slate-500 dark:text-mist-400 mb-1.5 flex items-center gap-1">
                          <Layers className="h-3 w-3 text-purple-500" />
                          <span>Room-Type Custom Pricing ({activeRoomRates.length})</span>
                        </p>
                        {activeRoomRates.length === 0 ? (
                          <p className="text-[11px] text-amber-600 dark:text-amber-300">
                            No custom room prices active yet (using fallback base rate).
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {activeRoomRates.map((rp) => (
                              <span
                                key={rp.roomType}
                                className="inline-flex items-center gap-1 rounded-lg border border-purple-300/60 dark:border-purple-400/30 bg-white dark:bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-mist-200"
                              >
                                <span>{rp.roomType}:</span>
                                <span className="font-mono font-bold text-purple-700 dark:text-amber-300">₹{rp.singlePrice}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Strip */}
                {!isReadOnly && (
                  <div className="pt-2.5 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                    {/* Seamless 1-click Case 1 <-> Case 2 Switcher */}
                    <div className="inline-flex rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-ink-950 p-0.5 text-[10px] font-bold">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleQuickSwitchMode(svc, 'UNIFORM')}
                        className={cn(
                          'px-2 py-1 rounded-lg transition cursor-pointer',
                          !isRoomSpecific
                            ? 'bg-sky-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-mist-400 hover:text-slate-900 dark:hover:text-white',
                        )}
                      >
                        Uniform
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleQuickSwitchMode(svc, 'ROOM_TYPE_SPECIFIC')}
                        className={cn(
                          'px-2 py-1 rounded-lg transition cursor-pointer',
                          isRoomSpecific
                            ? 'bg-purple-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-mist-400 hover:text-slate-900 dark:hover:text-white',
                        )}
                      >
                        Room-Type
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleToggleAvailability(svc)}
                        title={svc.available ? 'Pause from Guest Portal' : 'Enable in Guest Portal'}
                        className={cn(
                          'p-1.5 rounded-lg border text-xs transition cursor-pointer',
                          svc.available
                            ? 'border-emerald-300 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-300 dark:border-white/10 bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-mist-400',
                        )}
                      >
                        {svc.available ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(svc)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:text-white hover:border-purple-400 cursor-pointer"
                      >
                        <Edit2 className="h-3 w-3" />
                        <span>Configure</span>
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => setDeleting(svc)}
                        title="Delete Spa Service"
                        className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-500/25 bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/20 transition cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {deleting && <ConfirmRemoval name={deleting.name} onClose={() => setDeleting(null)}
        onConfirm={() => void handleDeleteService(deleting)} />}

      {/* Edit Spa Categories Modal */}
      {categoryModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          onClick={dismissOutside(() => !saving && setCategoryModalOpen(false))}
          className="fixed inset-0 z-[1100] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs animate-in fade-in duration-150"
        >
          <div className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-3xl border border-slate-200 dark:border-white/15 bg-white dark:bg-ink-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Tag className="h-4 w-4 text-purple-500" />
                  <span>Edit Spa Categories</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-mist-400 mt-0.5">
                  Add or remove categories. Updates reflect in Add Spa Service &amp; Guest Portal.
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setCategoryModalOpen(false)}
                className="p-1.5 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-mist-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {categoryError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-400/40 bg-rose-50 dark:bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{categoryError}</span>
              </div>
            )}

            {/* Add New Category with Plus (+) Button */}
            <form onSubmit={(e) => void handleAddCategory(e)} className="flex items-center gap-2">
              <input
                type="text"
                value={newCategoryInput}
                onChange={(e) => setNewCategoryInput(e.target.value)}
                placeholder="Add new category..."
                maxLength={80}
                className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-purple-400"
              />
              <button
                type="submit"
                disabled={saving || !newCategoryInput.trim()}
                title="Add Category"
                aria-label="Add Category"
                className="inline-flex items-center justify-center rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 p-2 text-white shadow-sm transition cursor-pointer"
              >
                <Plus className="h-4 w-4" />
              </button>
            </form>

            {/* Category List with Delete Button beside each Category */}
            <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
              {categories.length === 0 ? (
                <p className="text-center text-xs text-slate-400 dark:text-mist-400 py-6">
                  No categories yet. Add one above using the + button.
                </p>
              ) : (
                categories.map((cat) => {
                  const count = categoryServiceCounts.get(cat.trim().toLowerCase()) ?? 0;
                  const isPendingConfirm = pendingDeleteCategory === cat;
                  const otherCategories = categories.filter(
                    (c) => c.toLowerCase() !== cat.trim().toLowerCase(),
                  );

                  return (
                    <div
                      key={cat}
                      className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950/70 p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-bold text-slate-800 dark:text-white truncate">
                            {cat}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-200/80 dark:bg-white/10 text-slate-600 dark:text-mist-300 shrink-0">
                            {count} {count === 1 ? 'service' : 'services'}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleRequestDeleteCategory(cat)}
                          title={`Delete "${cat}"`}
                          aria-label={`Delete category ${cat}`}
                          className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-500/25 bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/20 transition cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {isPendingConfirm && (
                        <div className="rounded-xl border border-amber-300/60 dark:border-amber-400/30 bg-amber-50/80 dark:bg-amber-500/10 p-2.5 space-y-2 text-[11px]">
                          <p className="font-semibold text-amber-900 dark:text-amber-200">
                            &quot;{cat}&quot; has {count} {count === 1 ? 'service' : 'services'}. What should happen to them?
                          </p>
                          {otherCategories.length > 0 && (
                            <div className="flex items-center gap-1.5">
                              <select
                                value={reassignCategoryTarget}
                                onChange={(e) => setReassignCategoryTarget(e.target.value)}
                                className="flex-1 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-ink-900 px-2 py-1 text-[11px] font-semibold text-slate-800 dark:text-white"
                              >
                                {otherCategories.map((target) => (
                                  <option key={target} value={target}>
                                    Move to: {target}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={saving || !reassignCategoryTarget}
                                onClick={() =>
                                  void executeDeleteCategory(cat, { reassignTo: reassignCategoryTarget })
                                }
                                className="rounded-lg bg-purple-600 hover:bg-purple-500 text-white px-2.5 py-1 font-bold cursor-pointer"
                              >
                                Move &amp; Delete
                              </button>
                            </div>
                          )}
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => setPendingDeleteCategory(null)}
                              className="rounded-lg border border-slate-200 dark:border-white/15 px-2.5 py-1 font-semibold text-slate-600 dark:text-mist-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void executeDeleteCategory(cat, { deleteServices: true })}
                              className="rounded-lg bg-rose-600 hover:bg-rose-500 text-white px-2.5 py-1 font-bold cursor-pointer"
                            >
                              Delete Category &amp; Services
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Create / Configure Pricing Modal */}
      {modalOpen && typeof document !== 'undefined' && createPortal(
        <div onClick={dismissOutside(() => !(saving || uploadingImage) && setModalOpen(false))} className="fixed inset-0 z-[1100] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-3xl border border-slate-200 dark:border-white/15 bg-white dark:bg-ink-900 p-5 sm:p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-purple-500" />
                  <span>{editingService ? `Configure "${editingService.name}"` : 'Add New Spa Service'}</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-mist-400 mt-0.5">
                  Configure treatment details and choose Case 1 (Uniform) or Case 2 (Room-Type-Specific) pricing.
                </p>
              </div>
              <button
                type="button"
                disabled={saving || uploadingImage} onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-mist-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-400/40 bg-rose-50 dark:bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleSaveService(e)} className="space-y-5">
              {/* Basic Service Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-mist-200 mb-1">
                    Treatment Name *
                  </label>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Royal Ayurvedic Abhyanga"
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-purple-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-mist-200 mb-1">
                    Category *
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-purple-400"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-mist-200 mb-1">
                    Duration (Minutes) *
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={360}
                    value={formDurationMins}
                    onChange={(e) => setFormDurationMins(Math.max(5, Number(e.target.value) || 60))}
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-purple-400"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-mist-200 mb-1">
                    Description
                  </label>
                  <textarea
                    rows={2}
                    value={formDesc}
                    onChange={(e) => setFormDesc(e.target.value)}
                    placeholder="Treatment summary displayed in the Guest Portal..."
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-purple-400"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-mist-200 mb-1.5 flex items-center gap-1.5">
                    <ImageIcon className="h-3.5 w-3.5 text-purple-500" />
                    <span>Spa Service Picture</span>
                  </label>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950/70 p-3">
                    <div className="h-16 w-24 shrink-0 overflow-hidden rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-ink-900">
                      <img
                        src={formImage.trim() || DEFAULT_SPA_IMAGE}
                        alt="Spa service preview"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = DEFAULT_SPA_IMAGE;
                        }}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="flex-1 space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-xl border border-purple-400/50 bg-purple-50 dark:bg-purple-500/15 px-3 py-1.5 text-xs font-semibold text-purple-700 dark:text-purple-200 hover:bg-purple-100 dark:hover:bg-purple-500/25 transition-colors cursor-pointer',
                            (uploadingImage || saving) && 'opacity-60 pointer-events-none',
                          )}
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>{uploadingImage ? 'Uploading...' : 'Upload Image'}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            disabled={uploadingImage || saving}
                            onChange={(e) => {
                              void handleImageFileChange(e.target.files?.[0]);
                              e.target.value = '';
                            }}
                            className="sr-only"
                          />
                        </label>
                        {formImage.trim() && formImage.trim() !== DEFAULT_SPA_IMAGE && (
                          <button
                            type="button"
                            disabled={uploadingImage || saving}
                            onClick={() => setFormImage(DEFAULT_SPA_IMAGE)}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-[#ffffff] px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-white/15 dark:bg-white/10 dark:text-mist-200 dark:hover:bg-white/15 dark:hover:text-[#ffffff] transition-colors cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Reset</span>
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-mist-400">
                        Upload a picture (JPEG, PNG, WebP or GIF, up to 10 MB).
                      </p>
                    </div>
                  </div>
                </div>

                <div className="sm:col-span-2 flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-mist-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formAvailable}
                      onChange={(e) => setFormAvailable(e.target.checked)}
                      className="rounded accent-emerald-500"
                    />
                    <span>Available in Guest Portal</span>
                  </label>
                </div>
              </div>

              {/* Selectable Dual-Mode Pricing Strategy */}
              <div className="space-y-3 border-t border-slate-200 dark:border-white/10 pt-4">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-mist-400 flex items-center gap-1.5">
                  <Tag className="h-3.5 w-3.5 text-purple-500" />
                  <span>Select Pricing Model</span>
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setFormPricingMode('UNIFORM')}
                    className={cn(
                      'rounded-2xl border p-3.5 text-left transition-all cursor-pointer',
                      formPricingMode === 'UNIFORM'
                        ? 'border-sky-500 bg-sky-50 dark:bg-sky-500/15 ring-2 ring-sky-500/25'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] hover:border-slate-300',
                    )}
                  >
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Case 1: Uniform Pricing
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormPricingMode('ROOM_TYPE_SPECIFIC')}
                    className={cn(
                      'rounded-2xl border p-3.5 text-left transition-all cursor-pointer',
                      formPricingMode === 'ROOM_TYPE_SPECIFIC'
                        ? 'border-purple-500 bg-purple-50 dark:bg-purple-500/15 ring-2 ring-purple-500/25'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] hover:border-slate-300',
                    )}
                  >
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Case 2: Room-Type-Specific Pricing
                    </p>
                  </button>
                </div>

                {/* Case 1 / Base Uniform Rate Inputs */}
                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-950/70 p-3.5 space-y-3">
                  <p className="text-xs font-bold text-slate-800 dark:text-white">
                    {formPricingMode === 'UNIFORM'
                      ? 'Uniform Rate (Applied to All Room Types)'
                      : 'Base / Fallback Rate (Used if a Room Type Has No Custom Override)'}
                  </p>
                  <div className="grid grid-cols-1 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-mist-300 mb-1">
                        Price (₹) *
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="1"
                        value={formUniformPrice}
                        onChange={(e) => setFormUniformPrice(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-ink-900 px-3 py-2 text-xs font-mono font-bold text-slate-900 dark:text-amber-300 focus:outline-none focus:border-purple-400"
                      />
                    </div>
                  </div>
                </div>

                {/* Case 2 Room-Type Custom Pricing Matrix */}
                {formPricingMode === 'ROOM_TYPE_SPECIFIC' && (
                  <div className="rounded-2xl border border-purple-300/70 dark:border-purple-400/35 bg-purple-50/40 dark:bg-purple-500/[0.06] p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          Room-Type Custom Add-On Rates
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-mist-400">
                          Enable room types and set each room type&apos;s custom Guest Portal price.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                      {formRoomPrices.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-purple-300 dark:border-purple-400/30 p-4 text-center text-xs text-slate-600 dark:text-mist-300">
                          No room types configured in Hotel-Wide Room Matrix yet. Add room types via{' '}
                          <strong>Hotel-Wide Room Matrix &rarr; Manage Room</strong> first.
                        </div>
                      ) : (
                        formRoomPrices.map((row, idx) => (
                        <div
                          key={row.roomType}
                          className={cn(
                            'grid grid-cols-1 sm:grid-cols-[1.5fr_1fr] items-center gap-2 rounded-xl border p-2.5 text-xs',
                            row.active
                              ? 'border-purple-300 dark:border-purple-400/35 bg-white dark:bg-ink-950/90'
                              : 'border-slate-200 dark:border-white/10 bg-slate-100/70 dark:bg-white/[0.02] opacity-65',
                          )}
                        >
                          <label className="inline-flex items-center gap-2 font-bold text-slate-800 dark:text-white cursor-pointer">
                            <input
                              type="checkbox"
                              checked={row.active}
                              onChange={(e) => updateRoomPriceRow(idx, { active: e.target.checked })}
                              className="rounded accent-purple-500"
                            />
                            <span className="truncate">{row.roomType}</span>
                          </label>

                          <div>
                            <span className="block text-[10px] text-slate-400 mb-0.5">Price (₹)</span>
                            <input
                              type="number"
                              min={0}
                              step="1"
                              disabled={!row.active}
                              value={row.singlePrice}
                              onChange={(e) =>
                                updateRoomPriceRow(idx, { singlePrice: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-ink-900 px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900 dark:text-amber-300 disabled:opacity-50"
                            />
                          </div>
                        </div>
                      ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-200 dark:border-white/10 pt-4">
                <button
                  type="button"
                  disabled={saving || uploadingImage} onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 dark:border-white/10 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-mist-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingImage}
                  className="rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 px-5 py-2 text-xs font-bold text-white shadow-md cursor-pointer"
                >
                  {saving ? 'Saving...' : uploadingImage ? 'Uploading Image...' : editingService ? 'Save & Sync Guest Portal' : 'Create & Sync Guest Portal'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
