import { DEFAULT_DIST_STRATEGY, INITIAL_OPTIONS, MAX_CAPACITY, MPC_OPTIONS } from '../../constants';
import type { DistStrategy, MealOption } from '../../types';

export interface AppSettings {
  darkMode: boolean;
  mealsPerCart: number;
  distStrategy: DistStrategy;
}

export interface Plan {
  savedAt: number;
  numCarts: number;
  options: MealOption[];
  cartSpecials: Record<number, string>;
  cartNames: Record<number, string>;
  cartRows: Record<number, string>;
}

function read(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function save(key: string, data: AppSettings | Plan | null) {
  try {
    if (data === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function loadSettings(): AppSettings {
  const s = read('galley.settings.v1');
  return {
    darkMode: s?.darkMode === true,
    mealsPerCart: MPC_OPTIONS.includes(s?.mealsPerCart) ? s.mealsPerCart : MAX_CAPACITY,
    distStrategy: s?.distStrategy === 'Equally' ? 'Equally' : DEFAULT_DIST_STRATEGY,
  };
}

function isStringMap(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && Object.values(value).every(item => typeof item === 'string');
}

export function loadPlan(): Plan | null {
  const p = read('galley.plan.v1');
  if (!Number.isSafeInteger(p?.savedAt) || !Number.isInteger(p.numCarts)
    || p.numCarts < 2 || p.numCarts > 10 || !Array.isArray(p.options)
    || p.options.length !== INITIAL_OPTIONS.length
    || !INITIAL_OPTIONS.every((_, i) => typeof p.options[i]?.name === 'string'
      && typeof p.options[i]?.value === 'string')
    || ![p.cartSpecials, p.cartNames, p.cartRows].every(isStringMap)) return null;
  return {
    ...p,
    options: INITIAL_OPTIONS.map((opt, i) => ({
      ...opt, name: p.options[i].name, value: p.options[i].value,
    })),
  };
}
