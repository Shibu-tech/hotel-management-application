import type {
  DiningMenuItem,
} from '@/types/demo';

export const INITIAL_DINING_CATEGORIES: string[] = [
  'Breakfast',
  'Starters',
  'Main Course',
  'Indian Cuisine',
  'Continental',
  'Chinese',
  'Snacks',
  'Desserts',
  'Beverages',
  'Special Menu',
];

export { COMMON_ALLERGENS } from '@/lib/dining-allergens';

export const DINING_TIME_SLOTS = [
  { time: '07:30 AM', hour24: 7 },
  { time: '08:30 AM', hour24: 8 },
  { time: '09:30 AM', hour24: 9 },
  { time: '10:30 AM', hour24: 10 },
  { time: '12:30 PM', hour24: 12 },
  { time: '01:30 PM', hour24: 13 },
  { time: '02:30 PM', hour24: 14 },
  { time: '04:30 PM', hour24: 16 },
  { time: '07:00 PM', hour24: 19 },
  { time: '08:00 PM', hour24: 20 },
  { time: '09:00 PM', hour24: 21 },
  { time: '10:00 PM', hour24: 22 },
  { time: '11:00 PM', hour24: 23 },
];

/**
 * Dining dishes are loaded dynamically from the backend `dishes` table.
 * Empty by default until a Manager or Department Supervisor adds dishes.
 */
export const INITIAL_DINING_MENU: DiningMenuItem[] = [];
