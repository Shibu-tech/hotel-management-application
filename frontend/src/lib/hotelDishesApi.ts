import { apiFetch } from '@/lib/authApi';
import { sharePendingDataRequest } from '@/lib/sharedDataRequest';
import type { AllergenType, DietaryType, DiningMenuItem, MealTimeSlot } from '@/types/demo';

export interface BackendDishDto {
  id: number;
  hotelId: number;
  dishName: string;
  category: string;
  cuisine?: string | null;
  price: number;
  dietaryClassification: DietaryType;
  description?: string | null;
  imageUrl?: string | null;
  ingredients?: string[];
  allergens?: string[];
  mealTimes?: string[];
  isAvailable: boolean;
  supportsSpiceLevel?: boolean;
  supportsPortionSize?: boolean;
  prepNotesAllowed?: boolean;
  availableAddons?: { id: string; name: string; price: number }[];
  rating?: number;
  ratingCount?: number;
}

const DEFAULT_DISH_IMAGE =
  'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80';

export function mapBackendDishToMenuItem(dto: BackendDishDto): DiningMenuItem {
  return {
    id: String(dto.id),
    name: dto.dishName,
    category: dto.category,
    cuisine: dto.cuisine ?? undefined,
    price: Number(dto.price) || 0,
    dietary: dto.dietaryClassification || 'veg',
    rating: dto.rating ?? 4.8,
    ratingCount: dto.ratingCount ?? 1,
    image: dto.imageUrl || DEFAULT_DISH_IMAGE,
    desc: dto.description ?? undefined,
    ingredients: Array.isArray(dto.ingredients) ? dto.ingredients : [],
    allergens: (Array.isArray(dto.allergens) ? dto.allergens : []) as AllergenType[],
    isAvailable: dto.isAvailable ?? true,
    mealTimes: (Array.isArray(dto.mealTimes) ? dto.mealTimes : ['all_day']) as MealTimeSlot[],
    supportsSpiceLevel: Boolean(dto.supportsSpiceLevel),
    supportsPortionSize: Boolean(dto.supportsPortionSize),
    prepNotesAllowed: dto.prepNotesAllowed ?? true,
    availableAddons: Array.isArray(dto.availableAddons)
      ? dto.availableAddons.map((a) => ({
          id: String(a.id),
          name: String(a.name),
          price: Number(a.price) || 0,
        }))
      : [],
  };
}

export async function fetchHotelDishes(
  slug: string,
  availableOnly = false,
): Promise<DiningMenuItem[] | null> {
  return sharePendingDataRequest(`hotel-dishes:${slug}:${availableOnly}`, async () => {
    try {
      const query = availableOnly ? '?availableOnly=true' : '';
      const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/dishes${query}`, {
        method: 'GET',
      });
      if (!res.ok) return null;
      const data: BackendDishDto[] = await res.json();
      return Array.isArray(data) ? data.map(mapBackendDishToMenuItem) : [];
    } catch {
      return null;
    }
  });
}

export async function createHotelDish(
  slug: string,
  item: Omit<DiningMenuItem, 'id'>,
): Promise<DiningMenuItem | null> {
  try {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/dishes`, {
      method: 'POST',
      body: JSON.stringify({
        dishName: item.name,
        category: item.category,
        cuisine: item.cuisine ?? null,
        price: item.price,
        dietaryClassification: item.dietary,
        description: item.desc ?? null,
        imageUrl: item.image || null,
        ingredients: item.ingredients ?? [],
        allergens: item.allergens ?? [],
        mealTimes: item.mealTimes ?? ['all_day'],
        isAvailable: item.isAvailable ?? true,
        supportsSpiceLevel: item.supportsSpiceLevel ?? false,
        supportsPortionSize: item.supportsPortionSize ?? false,
        prepNotesAllowed: item.prepNotesAllowed ?? true,
        availableAddons: item.availableAddons ?? [],
      }),
    });
    if (!res.ok) {
      return null;
    }
    const dto: BackendDishDto = await res.json();
    return mapBackendDishToMenuItem(dto);
  } catch {
    return null;
  }
}

export async function updateHotelDish(
  slug: string,
  dishId: string,
  updates: Partial<DiningMenuItem>,
): Promise<DiningMenuItem | null> {
  try {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/dishes/${encodeURIComponent(dishId)}`, {
      method: 'PUT',
      body: JSON.stringify({
        dishName: updates.name,
        category: updates.category,
        cuisine: updates.cuisine,
        price: updates.price,
        dietaryClassification: updates.dietary,
        description: updates.desc,
        imageUrl: updates.image,
        ingredients: updates.ingredients,
        allergens: updates.allergens,
        mealTimes: updates.mealTimes,
        isAvailable: updates.isAvailable,
        supportsSpiceLevel: updates.supportsSpiceLevel,
        supportsPortionSize: updates.supportsPortionSize,
        prepNotesAllowed: updates.prepNotesAllowed,
        availableAddons: updates.availableAddons,
      }),
    });
    if (!res.ok) {
      return null;
    }
    const dto: BackendDishDto = await res.json();
    return mapBackendDishToMenuItem(dto);
  } catch {
    return null;
  }
}

export async function toggleHotelDishAvailability(
  slug: string,
  dishId: string,
): Promise<DiningMenuItem | null> {
  try {
    const res = await apiFetch(
      `/hotels/${encodeURIComponent(slug)}/dishes/${encodeURIComponent(dishId)}/availability`,
      { method: 'PATCH' },
    );
    if (!res.ok) {
      return null;
    }
    const dto: BackendDishDto = await res.json();
    return mapBackendDishToMenuItem(dto);
  } catch {
    return null;
  }
}

export async function deleteHotelDish(slug: string, dishId: string): Promise<boolean> {
  try {
    const res = await apiFetch(
      `/hotels/${encodeURIComponent(slug)}/dishes/${encodeURIComponent(dishId)}`,
      { method: 'DELETE' },
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchHotelDiningGst(slug: string): Promise<number | null> {
  return sharePendingDataRequest(`hotel-dining-gst:${slug}`, async () => {
    try {
      const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/dishes/gst`, {
        method: 'GET',
      });
      if (!res.ok) return null;
      const data = await res.json();
      const val = Number(data?.gstPercent);
      return Number.isFinite(val) ? val : null;
    } catch {
      return null;
    }
  });
}

export async function updateHotelDiningGst(
  slug: string,
  gstPercent: number,
): Promise<{ gstPercent: number | null; error?: string }> {
  try {
    const res = await apiFetch(`/hotels/${encodeURIComponent(slug)}/dishes/gst`, {
      method: 'PUT',
      body: JSON.stringify({ gstPercent }),
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const errData = await res.json();
        if (errData?.message) msg = String(errData.message);
      } catch {
        // ignore JSON parse failure
      }
      return { gstPercent: null, error: msg };
    }
    const data = await res.json();
    const val = Number(data?.gstPercent);
    return { gstPercent: Number.isFinite(val) ? val : null };
  } catch (err) {
    return {
      gstPercent: null,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}
