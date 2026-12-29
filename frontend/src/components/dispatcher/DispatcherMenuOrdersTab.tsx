'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  UtensilsCrossed,
  Plus,
  Trash2,
  CheckCircle2,
  Clock,
  Search,
  Filter,
  Check,
  X,
  AlertCircle,
  Sparkles,
  Flame,
  Leaf,
  DollarSign,
  Coffee,
  Eye,
  Layers,
  ArrowUpDown,
  Upload,
  RotateCcw,
  Edit2,
} from 'lucide-react';
import { useDemo } from '@/lib/store';
import type { DiningMenuItem, DietaryType, AllergenType, MenuItemAddon } from '@/types/demo';
import { INITIAL_DINING_CATEGORIES, COMMON_ALLERGENS } from '@/components/guest/diningData';
import { uploadImageToGridFs } from '@/lib/imageUploadApi';

const DEFAULT_DISH_IMAGE =
  'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80';

// Preset sample dish images for quick addition
const PRESET_DISH_IMAGES = [
  { label: 'Indian Curry / Paneer', url: 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=600&q=80' },
  { label: 'Biryani / Rice', url: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=600&q=80' },
  { label: 'Pasta / Continental', url: 'https://images.unsplash.com/photo-1621996346565-e3d5d6281699?auto=format&fit=crop&w=600&q=80' },
  { label: 'Burger & Fries', url: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=600&q=80' },
  { label: 'Dessert / Pastry', url: 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?auto=format&fit=crop&w=600&q=80' },
  { label: 'Beverage / Coffee', url: 'https://images.unsplash.com/photo-1541167760496-1628856ab772?auto=format&fit=crop&w=600&q=80' },
  { label: 'Salad / Healthy Bowl', url: 'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=600&q=80' },
];

export function DispatcherMenuOrdersTab() {
  const {
    state,
    addDiningMenuItem,
    updateDiningMenuItem,
    deleteDiningMenuItem,
    toggleDiningMenuItemAvailability,
    addDiningCategory,
    removeDiningCategory,
    updateDiningGstPercent,
  } = useDemo();

  const currentGst = typeof state.diningGstPercent === 'number' ? state.diningGstPercent : 5;
  const [gstInput, setGstInput] = useState<string>(String(currentGst));
  const [savingGst, setSavingGst] = useState(false);

  useEffect(() => {
    setGstInput(String(currentGst));
  }, [currentGst]);

  const handleSaveGst = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(gstInput);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100 || savingGst) return;
    setSavingGst(true);
    try {
      await updateDiningGstPercent(parsed);
    } finally {
      setSavingGst(false);
    }
  };

  // -------------------------------------------------------------
  // MENU STATE & FILTERING
  // -------------------------------------------------------------
  const [menuSearch, setMenuSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedDietary, setSelectedDietary] = useState<string>('All');
  const [isAddDishModalOpen, setIsAddDishModalOpen] = useState(false);
  const [editingDish, setEditingDish] = useState<DiningMenuItem | null>(null);
  const [dishToDelete, setDishToDelete] = useState<DiningMenuItem | null>(null);

  // New Dish Form State (matching General Manager's Add New Dining Dish modal)
  const [newDishName, setNewDishName] = useState('');
  const [newDishCategory, setNewDishCategory] = useState('');
  const [newDishPrice, setNewDishPrice] = useState<number>(450);
  const [newDishDietary, setNewDishDietary] = useState<DietaryType>('veg');
  const [newDishDesc, setNewDishDesc] = useState('');
  const [newDishIngredients, setNewDishIngredients] = useState('');
  const [newDishImage, setNewDishImage] = useState(DEFAULT_DISH_IMAGE);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);
  const [newDishAllergens, setNewDishAllergens] = useState<AllergenType[]>([]);
  const [newDishSpiceLevel, setNewDishSpiceLevel] = useState(false);
  const [newDishPortionSize, setNewDishPortionSize] = useState(false);
  const [newDishAvailable, setNewDishAvailable] = useState(true);
  const [newDishAddons, setNewDishAddons] = useState<MenuItemAddon[]>([]);
  const [newAddonName, setNewAddonName] = useState('');
  const [newAddonPrice, setNewAddonPrice] = useState<number>(60);
  const [showModalAddCategory, setShowModalAddCategory] = useState(false);
  const [modalNewCategoryInput, setModalNewCategoryInput] = useState('');

  // Available categories
  const categories = useMemo(() => {
    const fromState = state.diningCategories || INITIAL_DINING_CATEGORIES;
    const fromMenu = Array.from(new Set((state.diningMenu || []).map((m) => m.category))).filter(Boolean);
    return ['All', ...Array.from(new Set([...fromState, ...fromMenu]))];
  }, [state.diningCategories, state.diningMenu]);

  // Filtered Menu Items
  const filteredMenu = useMemo(() => {
    return (state.diningMenu || []).filter((item) => {
      const matchesSearch =
        !menuSearch ||
        item.name.toLowerCase().includes(menuSearch.toLowerCase()) ||
        item.desc?.toLowerCase().includes(menuSearch.toLowerCase()) ||
        item.cuisine?.toLowerCase().includes(menuSearch.toLowerCase()) ||
        item.ingredients?.some((ing) => ing.toLowerCase().includes(menuSearch.toLowerCase()));

      const matchesCategory = selectedCategory === 'All' || item.category === selectedCategory;
      const matchesDietary =
        selectedDietary === 'All' ||
        (selectedDietary === 'veg' && (item.dietary === 'veg' || item.dietary === 'vegan')) ||
        (selectedDietary === 'vegan' && item.dietary === 'vegan') ||
        (selectedDietary === 'non-veg' && item.dietary === 'non_veg');

      return matchesSearch && matchesCategory && matchesDietary;
    });
  }, [state.diningMenu, menuSearch, selectedCategory, selectedDietary]);

  const handleAddAddon = () => {
    if (!newAddonName.trim()) return;
    setNewDishAddons((prev) => [
      ...prev,
      { id: `addon-${Date.now()}`, name: newAddonName.trim(), price: Number(newAddonPrice) || 0 },
    ]);
    setNewAddonName('');
    setNewAddonPrice(60);
  };

  const handleRemoveAddon = (id: string) => {
    setNewDishAddons((prev) => prev.filter((a) => a.id !== id));
  };

  const handleDishImageFileChange = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setImageUploadError('Please select a valid image file (JPEG, PNG, WebP, or GIF).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setImageUploadError('Food image must be 10 MB or smaller.');
      return;
    }
    setUploadingImage(true);
    setImageUploadError(null);
    try {
      const uploaded = await uploadImageToGridFs(file, 'dining-menu');
      setNewDishImage(uploaded.url);
    } catch (err) {
      setImageUploadError(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setUploadingImage(false);
    }
  };

  const resetDishForm = () => {
    setEditingDish(null);
    setNewDishName('');
    setNewDishCategory('');
    setNewDishPrice(450);
    setNewDishDietary('veg');
    setNewDishImage(DEFAULT_DISH_IMAGE);
    setImageUploadError(null);
    setNewDishDesc('');
    setNewDishIngredients('');
    setNewDishAllergens([]);
    setNewDishSpiceLevel(false);
    setNewDishPortionSize(false);
    setNewDishAvailable(true);
    setNewDishAddons([]);
    setNewAddonName('');
    setNewAddonPrice(60);
    setShowModalAddCategory(false);
    setModalNewCategoryInput('');
  };

  const handleOpenAddDish = () => {
    resetDishForm();
    setIsAddDishModalOpen(true);
  };

  const handleOpenEditDish = (dish: DiningMenuItem) => {
    setEditingDish(dish);
    setNewDishName(dish.name);
    setNewDishCategory(dish.category || '');
    setNewDishPrice(dish.price);
    setNewDishDietary(dish.dietary);
    setNewDishImage(dish.image || DEFAULT_DISH_IMAGE);
    setImageUploadError(null);
    setNewDishDesc(dish.desc ?? '');
    setNewDishIngredients((dish.ingredients || []).join(', '));
    setNewDishAllergens(dish.allergens || []);
    setNewDishSpiceLevel(Boolean(dish.supportsSpiceLevel));
    setNewDishPortionSize(Boolean(dish.supportsPortionSize));
    setNewDishAvailable(dish.isAvailable);
    setNewDishAddons(dish.availableAddons ?? []);
    setNewAddonName('');
    setNewAddonPrice(60);
    setShowModalAddCategory(false);
    setModalNewCategoryInput('');
    setIsAddDishModalOpen(true);
  };

  // Handle Add / Edit Dish Submit
  const handleAddDishSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDishName.trim() || !newDishCategory.trim() || uploadingImage) return;

    const ingredientsList = newDishIngredients
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const finalAddons = newAddonName.trim()
      ? [
          ...newDishAddons,
          { id: `addon-${Date.now()}`, name: newAddonName.trim(), price: Number(newAddonPrice) || 0 },
        ]
      : newDishAddons;

    if (editingDish) {
      updateDiningMenuItem(editingDish.id, {
        name: newDishName.trim(),
        category: newDishCategory,
        price: Number(newDishPrice) || 0,
        dietary: newDishDietary,
        image: newDishImage.trim(),
        desc: newDishDesc.trim(),
        ingredients: ingredientsList,
        allergens: newDishAllergens,
        mealTimes: editingDish.mealTimes ?? ['all_day'],
        isAvailable: newDishAvailable,
        supportsSpiceLevel: newDishSpiceLevel,
        supportsPortionSize: newDishPortionSize,
        availableAddons: finalAddons,
        prepNotesAllowed: true,
      });
    } else {
      addDiningMenuItem({
        name: newDishName.trim(),
        category: newDishCategory,
        price: Number(newDishPrice) || 0,
        dietary: newDishDietary,
        rating: 4.8,
        ratingCount: 1,
        image: newDishImage.trim(),
        desc: newDishDesc.trim(),
        ingredients: ingredientsList,
        allergens: newDishAllergens,
        mealTimes: ['all_day'],
        isAvailable: newDishAvailable,
        supportsSpiceLevel: newDishSpiceLevel,
        supportsPortionSize: newDishPortionSize,
        availableAddons: finalAddons,
        prepNotesAllowed: true,
      });
    }

    resetDishForm();
    setIsAddDishModalOpen(false);
  };

  const handleAddCategoryInModal = () => {
    const trimmed = modalNewCategoryInput.trim();
    if (!trimmed) return;
    addDiningCategory(trimmed);
    setNewDishCategory(trimmed);
    setModalNewCategoryInput('');
    setShowModalAddCategory(false);
  };

  const handleRemoveCategoryInModal = (catToRemove: string) => {
    removeDiningCategory(catToRemove);
    const remaining = categories.filter((c) => c !== 'All' && c !== catToRemove);
    if (newDishCategory === catToRemove) {
      setNewDishCategory(remaining[0] || '');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0c1424] p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-amber-600 text-white flex items-center justify-center shadow-xs">
                <UtensilsCrossed className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
                  Dining Menu
                  <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                    Food & Beverages
                  </span>
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                  Manage the hotel dining catalog — add, update availability, or remove menu items
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenAddDish}
            className="px-4 py-2.5 rounded-xl font-semibold text-xs sm:text-sm text-slate-950 bg-gradient-to-r from-[#dfb96c] to-[#c79a40] hover:from-[#e8c57b] hover:to-[#d8a84a] shadow-xs active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Item to Menu</span>
          </button>
        </div>
      </div>

      {/* GST Configuration Bar */}
      <form
        onSubmit={(e) => void handleSaveGst(e)}
        className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0c1424] p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div>
          <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
            Food Items GST (%)
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Applies to all food items ordered by guests (currently <strong className="text-amber-500">{currentGst}%</strong>).
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <input
            type="number"
            min={0}
            max={100}
            step="0.01"
            required
            value={gstInput}
            onChange={(e) => setGstInput(e.target.value)}
            aria-label="Food GST Percentage"
            className="w-24 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 px-3 py-2 text-xs sm:text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
          />
          <span className="text-xs font-bold text-slate-500 dark:text-slate-400">%</span>
          <button
            type="submit"
            disabled={savingGst}
            className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 transition-colors cursor-pointer disabled:opacity-50"
          >
            {savingGst ? 'Saving...' : 'Apply GST'}
          </button>
        </div>
      </form>

      {/* ========================================================= */}
      {/* EXISTING MENU                                             */}
      {/* ========================================================= */}
      <div className="space-y-6">
          {/* Controls: Search, Category pills, Dietary toggle */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0c1424] p-4 space-y-4 shadow-xs">
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
              {/* Search */}
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search dishes, ingredients, or cuisine..."
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 rounded-xl text-xs sm:text-sm bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                />
                {menuSearch && (
                  <button
                    onClick={() => setMenuSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Dietary Filter */}
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 shrink-0">
                {['All', 'veg', 'non-veg', 'vegan'].map((diet) => (
                  <button
                    key={diet}
                    onClick={() => setSelectedDietary(diet)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all cursor-pointer ${
                      selectedDietary === diet
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs font-bold'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {diet === 'All' ? 'All Diets' : diet}
                  </button>
                ))}
              </div>
            </div>

            {/* Category Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none text-xs">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider shrink-0 mr-1">
                Categories:
              </span>
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-xl whitespace-nowrap transition-all font-medium cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 font-bold'
                      : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-white/10'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Dishes Count Summary */}
          <div className="flex items-center justify-between text-xs text-slate-500 px-1">
            <span>
              Showing <strong className="text-slate-900 dark:text-white">{filteredMenu.length}</strong> of{' '}
              {state.diningMenu?.length ?? 0} dishes
            </span>
            <span>
              Available:{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">
                {(state.diningMenu || []).filter((m) => m.isAvailable).length}
              </strong>{' '}
              · Unavailable:{' '}
              <strong className="text-rose-500">
                {(state.diningMenu || []).filter((m) => !m.isAvailable).length}
              </strong>
            </span>
          </div>

          {/* Grid of Dishes */}
          {filteredMenu.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/10 p-12 text-center">
              <UtensilsCrossed className="w-12 h-12 text-slate-400 mx-auto mb-3 opacity-60" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">No dishes found</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                No menu items match your search or filters. Try adjusting the category, dietary tag, or add a new dish.
              </p>
              <button
                onClick={() => {
                  setMenuSearch('');
                  setSelectedCategory('All');
                  setSelectedDietary('All');
                }}
                className="mt-4 px-4 py-2 rounded-xl text-xs font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/20 transition-all cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredMenu.map((dish) => {
                const isVeg = dish.dietary === 'veg' || dish.dietary === 'vegan';
                const isVegan = dish.dietary === 'vegan';

                return (
                  <div
                    key={dish.id}
                    className={`rounded-2xl border transition-all duration-200 overflow-hidden flex flex-col justify-between ${
                      dish.isAvailable
                        ? 'bg-white dark:bg-[#0c1424] border-slate-200 dark:border-white/10 shadow-xs hover:border-amber-400/50'
                        : 'bg-slate-50/60 dark:bg-[#080d17] border-slate-200 dark:border-white/5 opacity-70'
                    }`}
                  >
                    <div>
                      {/* Image Banner */}
                      <div className="relative h-44 w-full bg-slate-100 dark:bg-slate-900 overflow-hidden">
                        {dish.image ? (
                          <img
                            src={dish.image}
                            alt={dish.name}
                            className={`w-full h-full object-cover transition-transform duration-300 hover:scale-105 ${
                              !dish.isAvailable ? 'grayscale' : ''
                            }`}
                            onError={(e) => {
                              // Fallback on image load error
                              (e.target as HTMLImageElement).src =
                                'https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=600&q=80';
                            }}
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400">
                            <UtensilsCrossed className="w-10 h-10 opacity-30" />
                          </div>
                        )}

                        {/* Badges on image */}
                        <div className="absolute top-3 left-3 flex items-center gap-1.5">
                          {/* Dietary badge */}
                          <div
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider backdrop-blur-md flex items-center gap-1 shadow-xs ${
                              isVegan
                                ? 'bg-emerald-600/90 text-white'
                                : isVeg
                                ? 'bg-green-600/90 text-white'
                                : 'bg-rose-600/90 text-white'
                            }`}
                          >
                            {isVegan ? (
                              <Leaf className="w-3 h-3" />
                            ) : (
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  isVeg ? 'bg-white' : 'bg-white'
                                }`}
                              />
                            )}
                            <span>{dish.dietary}</span>
                          </div>

                          {/* Category */}
                          <span className="px-2 py-1 rounded-lg text-[10px] font-semibold bg-black/60 backdrop-blur-md text-white">
                            {dish.category}
                          </span>
                        </div>

                        {/* Availability Pill */}
                        <div className="absolute top-3 right-3">
                          <button
                            type="button"
                            onClick={() => toggleDiningMenuItemAvailability(dish.id)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider backdrop-blur-md transition-all shadow-xs cursor-pointer flex items-center gap-1.5 ${
                              dish.isAvailable
                                ? 'bg-emerald-500/90 hover:bg-emerald-600 text-white'
                                : 'bg-slate-900/90 hover:bg-slate-800 text-rose-300'
                            }`}
                            title="Click to toggle availability"
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                dish.isAvailable ? 'bg-white' : 'bg-rose-400'
                              }`}
                            />
                            <span>{dish.isAvailable ? 'In Stock' : 'Out of Stock'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Content */}
                      <div className="p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white leading-tight">
                              {dish.name}
                            </h3>
                            {dish.cuisine && (
                              <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                                {dish.cuisine} Cuisine
                              </p>
                            )}
                          </div>
                          <span className="text-base font-bold text-slate-900 dark:text-white shrink-0 font-mono">
                            ₹{dish.price}
                          </span>
                        </div>

                        {dish.desc && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                            {dish.desc}
                          </p>
                        )}

                        {dish.ingredients && dish.ingredients.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {dish.ingredients.slice(0, 4).map((ing, i) => (
                              <span
                                key={i}
                                className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400"
                              >
                                {ing}
                              </span>
                            ))}
                            {dish.ingredients.length > 4 && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-md text-slate-400">
                                +{dish.ingredients.length - 4} more
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Footer Actions: Availability Toggle, Edit & Remove Button */}
                    <div className="p-4 pt-2 border-t border-slate-100 dark:border-white/5 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleDiningMenuItemAvailability(dish.id)}
                        className={`text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${
                          dish.isAvailable
                            ? 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                            : 'border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{dish.isAvailable ? 'Mark Unavailable' : 'Mark Available'}</span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEditDish(dish)}
                          className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-all cursor-pointer flex items-center gap-1.5"
                          title="Edit dish"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setDishToDelete(dish)}
                          className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-rose-500/20 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-all cursor-pointer flex items-center gap-1.5"
                          title="Remove dish from menu"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

      {/* ========================================================= */}
      {/* MODAL 1: ADD / EDIT DINING DISH (MATCHING GM PORTAL)       */}
      {/* ========================================================= */}
      {isAddDishModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !uploadingImage) {
              setIsAddDishModalOpen(false);
              setEditingDish(null);
            }
          }}
          className="fixed inset-0 z-[1100] flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs animate-in fade-in"
        >
          <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-white/15 bg-ink-900 p-6 shadow-2xl text-white space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <UtensilsCrossed className="h-4 w-4 text-amber-400" />
                <span>{editingDish ? `Edit ${editingDish.name}` : 'Add New Dining Dish'}</span>
              </h3>
              <button
                type="button"
                disabled={uploadingImage}
                onClick={() => {
                  setIsAddDishModalOpen(false);
                  setEditingDish(null);
                }}
                className="p-1 text-mist-400 hover:text-white cursor-pointer disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddDishSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Name */}
                <div className="space-y-1">
                  <label className="font-bold text-mist-300">Dish Name *</label>
                  <input
                    type="text"
                    required
                    value={newDishName}
                    onChange={(e) => setNewDishName(e.target.value)}
                    placeholder="e.g. Truffle Mushroom Fettuccine"
                    className="w-full rounded-xl bg-ink-950 border border-white/10 px-3 py-2 text-white focus:outline-none focus:border-amber-400/50"
                  />
                </div>

                {/* Category */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-bold text-mist-300">Category *</label>
                    <button
                      type="button"
                      onClick={() => setShowModalAddCategory((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 hover:text-amber-200 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      <span>{showModalAddCategory ? 'Close' : 'Add'}</span>
                    </button>
                  </div>
                  <select
                    required
                    value={newDishCategory}
                    onChange={(e) => setNewDishCategory(e.target.value)}
                    className="w-full rounded-xl bg-ink-950 border border-white/10 px-3 py-2 text-white focus:outline-none focus:border-amber-400/50"
                  >
                    <option value="" disabled>
                      Select Category
                    </option>
                    {categories
                      .filter((c) => c !== 'All')
                      .map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                  </select>
                  {showModalAddCategory && (
                    <div className="mt-2 rounded-xl border border-white/10 bg-ink-950/90 p-2.5 space-y-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={modalNewCategoryInput}
                          onChange={(e) => setModalNewCategoryInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddCategoryInModal();
                            }
                          }}
                          placeholder="New category name..."
                          className="flex-1 min-w-0 rounded-lg bg-ink-900 border border-white/10 px-2.5 py-1.5 text-[11px] text-white focus:outline-none focus:border-amber-400/50"
                        />
                        <button
                          type="button"
                          onClick={handleAddCategoryInModal}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-400 text-ink-950 text-[11px] font-bold hover:bg-amber-300 cursor-pointer shrink-0"
                        >
                          Add
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                        {categories
                          .filter((c) => c !== 'All')
                          .map((c) => (
                            <span
                              key={c}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] text-mist-200"
                            >
                              <span>{c}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveCategoryInModal(c)}
                                title={`Remove ${c}`}
                                className="text-mist-400 hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="h-2.5 w-2.5" />
                              </button>
                            </span>
                          ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Price */}
                <div className="space-y-1">
                  <label className="font-bold text-mist-300">Price (₹) *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={newDishPrice}
                    onChange={(e) => setNewDishPrice(Number(e.target.value))}
                    className="w-full rounded-xl bg-ink-950 border border-white/10 px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-400/50"
                  />
                </div>

                {/* Dietary */}
                <div className="space-y-1">
                  <label className="font-bold text-mist-300">Dietary Classification *</label>
                  <select
                    value={newDishDietary}
                    onChange={(e) => setNewDishDietary(e.target.value as DietaryType)}
                    className="w-full rounded-xl bg-ink-950 border border-white/10 px-3 py-2 text-white focus:outline-none focus:border-amber-400/50"
                  >
                    <option value="veg">Vegetarian</option>
                    <option value="non_veg">Non-Vegetarian</option>
                    <option value="vegan">Vegan</option>
                  </select>
                </div>
              </div>

              {/* Food Image Upload & Live Preview */}
              <div className="space-y-1.5">
                <label className="font-bold text-mist-300">Food Image</label>
                <div className="flex items-center gap-3">
                  <div className="h-14 w-14 rounded-xl overflow-hidden border border-white/10 shrink-0 bg-ink-950">
                    <img
                      src={newDishImage || DEFAULT_DISH_IMAGE}
                      alt="Food preview"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = DEFAULT_DISH_IMAGE;
                      }}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <label
                        className={`inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/25 transition-colors cursor-pointer ${
                          uploadingImage ? 'opacity-60 pointer-events-none' : ''
                        }`}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>{uploadingImage ? 'Uploading...' : 'Upload Image'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          disabled={uploadingImage}
                          onChange={(e) => {
                            void handleDishImageFileChange(e.target.files?.[0]);
                            e.target.value = '';
                          }}
                          className="sr-only"
                        />
                      </label>
                      {newDishImage && newDishImage !== DEFAULT_DISH_IMAGE && (
                        <button
                          type="button"
                          disabled={uploadingImage}
                          onClick={() => {
                            setNewDishImage(DEFAULT_DISH_IMAGE);
                            setImageUploadError(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-mist-200 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Reset</span>
                        </button>
                      )}
                    </div>
                    {imageUploadError ? (
                      <p className="text-[11px] text-rose-400">{imageUploadError}</p>
                    ) : (
                      <p className="text-[11px] text-mist-400">
                        Upload a dish photo from your device (JPEG, PNG, WebP or GIF, up to 10 MB).
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Description */}
              <div className="space-y-1">
                <label className="font-bold text-mist-300">Short Appetizing Description</label>
                <textarea
                  value={newDishDesc}
                  onChange={(e) => setNewDishDesc(e.target.value)}
                  rows={2}
                  placeholder="Appetizing summary of ingredients and taste notes..."
                  className="w-full rounded-xl bg-ink-950 border border-white/10 p-2.5 text-white focus:outline-none focus:border-amber-400/50"
                />
              </div>

              {/* Ingredients */}
              <div className="space-y-1">
                <label className="font-bold text-mist-300">
                  Ingredients (comma separated)
                </label>
                <input
                  type="text"
                  value={newDishIngredients}
                  onChange={(e) => setNewDishIngredients(e.target.value)}
                  placeholder="e.g. Sourdough, Bacon, Free-range Eggs, Avocado, Hollandaise"
                  className="w-full rounded-xl bg-ink-950 border border-white/10 px-3 py-2 text-white focus:outline-none focus:border-amber-400/50"
                />
              </div>

              {/* Allergens selection */}
              <div className="space-y-1.5">
                <label className="font-bold text-mist-300">Allergen Declarations</label>
                <div className="flex flex-wrap gap-2">
                  {COMMON_ALLERGENS.map((a) => {
                    const isSelected = newDishAllergens.includes(a.id);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => {
                          setNewDishAllergens((prev) =>
                            isSelected ? prev.filter((id) => id !== a.id) : [...prev, a.id],
                          );
                        }}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
                            : 'bg-white/5 text-mist-400 border-white/10 hover:text-white'
                        }`}
                      >
                        <span>{a.icon}</span>
                        <span>{a.id}</span>
                        {isSelected && <Check className="h-3 w-3" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Customizations Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newDishSpiceLevel}
                    onChange={(e) => setNewDishSpiceLevel(e.target.checked)}
                    className="rounded border-white/20 bg-ink-950 text-amber-400"
                  />
                  <span className="font-semibold text-white">Enable Spice Level Selection</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newDishPortionSize}
                    onChange={(e) => setNewDishPortionSize(e.target.checked)}
                    className="rounded border-white/20 bg-ink-950 text-amber-400"
                  />
                  <span className="font-semibold text-white">Enable Portion Sizing</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newDishAvailable}
                    onChange={(e) => setNewDishAvailable(e.target.checked)}
                    className="rounded border-white/20 bg-ink-950 text-emerald-400"
                  />
                  <span className="font-semibold text-white">Dish Currently Available</span>
                </label>
              </div>

              {/* Addons Manager */}
              <div className="space-y-2 pt-2 border-t border-white/10">
                <label className="font-bold text-mist-300">Configured Add-ons</label>
                {newDishAddons.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {newDishAddons.map((addon) => (
                      <span
                        key={addon.id}
                        className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-xs flex items-center gap-1.5"
                      >
                        <span>{addon.name}</span>
                        <span className="text-amber-300 font-mono">+₹{addon.price}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveAddon(addon.id)}
                          className="text-mist-400 hover:text-rose-400 ml-1 cursor-pointer"
                        >
                          &times;
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={newAddonName}
                    onChange={(e) => setNewAddonName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddAddon();
                      }
                    }}
                    placeholder="Add-on Name (e.g. Extra Truffle Dip)"
                    className="flex-1 rounded-lg bg-ink-950 border border-white/10 px-3 py-1.5 text-white"
                  />
                  <input
                    type="number"
                    value={newAddonPrice}
                    onChange={(e) => setNewAddonPrice(Number(e.target.value))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddAddon();
                      }
                    }}
                    placeholder="Price"
                    className="w-20 rounded-lg bg-ink-950 border border-white/10 px-2 py-1.5 text-white font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleAddAddon}
                    className="px-3 py-1.5 rounded-lg bg-amber-400 text-ink-950 font-bold hover:bg-amber-300 cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-2 pt-4 border-t border-white/10">
                <button
                  type="button"
                  disabled={uploadingImage}
                  onClick={() => {
                    setIsAddDishModalOpen(false);
                    setEditingDish(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-white/5 text-mist-300 hover:text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploadingImage}
                  className="px-5 py-2 rounded-xl bg-amber-400 text-ink-950 font-bold hover:bg-amber-300 shadow-md cursor-pointer disabled:opacity-50"
                >
                  {uploadingImage ? 'Uploading Image...' : editingDish ? 'Save Changes' : 'Create Dish'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}

      {/* ========================================================= */}
      {/* MODAL 2: CONFIRM DELETE DISH                               */}
      {/* ========================================================= */}
      {dishToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0c1424] shadow-2xl p-6 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Remove Item from Menu?
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Are you sure you want to remove <strong className="text-slate-800 dark:text-slate-200">&ldquo;{dishToDelete.name}&rdquo;</strong> from the hotel menu? Guests will no longer be able to order this item.
              </p>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDishToDelete(null)}
                className="flex-1 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 transition-all cursor-pointer"
              >
                Keep Item
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteDiningMenuItem(dishToDelete.id);
                  setDishToDelete(null);
                }}
                className="flex-1 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 shadow-xs active:scale-[0.98] transition-all cursor-pointer"
              >
                Yes, Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
