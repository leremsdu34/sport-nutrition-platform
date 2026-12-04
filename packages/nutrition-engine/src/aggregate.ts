import {
  CORE_NUTRIENTS,
  MEAL_SLOT_ORDER,
  MICRONUTRIENTS,
  emptyNutrients,
  type CoreNutrient,
  type MealSlot,
  type Micronutrient,
  type NutrientValues,
} from '@tandem/domain';
import { sumNutrients, type NutrientTotals } from './nutrients';

/**
 * Totaux par repas, par jour et moyennes (nutrition.day_totals 1.0.0, cahier § 8.1).
 * Les lignes du journal portent leurs valeurs figées : on additionne, on ne recalcule pas.
 */
export interface EntryLike {
  local_date: string;
  meal_slot: MealSlot;
  meal_label?: string | null;
  energy_kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  sugars_g: number | null;
  fat_g: number | null;
  sat_fat_g: number | null;
  fiber_g: number | null;
  salt_g: number | null;
  alcohol_g: number | null;
  micros?: unknown;
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Valeurs d'une ligne (les numeric PostgreSQL peuvent arriver en texte). */
export function entryNutrients(e: Omit<EntryLike, 'local_date' | 'meal_slot'>): NutrientValues {
  const out = emptyNutrients();
  for (const k of CORE_NUTRIENTS) out[k] = num(e[k]);
  const m = (typeof e.micros === 'object' && e.micros !== null ? e.micros : {}) as Record<string, unknown>;
  for (const k of MICRONUTRIENTS) {
    const v = num(m[k]);
    if (v !== null) out.micros[k as Micronutrient] = v;
  }
  return out;
}

export interface MealTotals {
  slot: MealSlot;
  /** Libellé d'une prise personnalisée. */
  label: string | null;
  totals: NutrientTotals;
}

/** Clé d'un repas : la prise, ou la prise personnalisée et son libellé. */
export const mealKey = (slot: MealSlot, label?: string | null) =>
  slot === 'custom' ? `custom:${(label ?? '').trim().toLowerCase()}` : slot;

/** Totaux par repas, dans l'ordre de la journée. */
export function totalsByMeal(entries: readonly EntryLike[]): MealTotals[] {
  const groups = new Map<string, { slot: MealSlot; label: string | null; items: NutrientValues[] }>();
  for (const e of entries) {
    const key = mealKey(e.meal_slot, e.meal_label);
    const g = groups.get(key);
    if (g) g.items.push(entryNutrients(e));
    else
      groups.set(key, {
        slot: e.meal_slot,
        label: e.meal_slot === 'custom' ? (e.meal_label ?? null) : null,
        items: [entryNutrients(e)],
      });
  }
  return [...groups.values()]
    .sort(
      (a, b) =>
        MEAL_SLOT_ORDER.indexOf(a.slot) - MEAL_SLOT_ORDER.indexOf(b.slot) ||
        (a.label ?? '').localeCompare(b.label ?? ''),
    )
    .map((g) => ({ slot: g.slot, label: g.label, totals: sumNutrients(g.items) }));
}

export function dayTotals(entries: readonly EntryLike[]): NutrientTotals {
  return sumNutrients(entries.map(entryNutrients));
}

/** Totaux de chaque date (dates sans saisie absentes). */
export function totalsByDate(entries: readonly EntryLike[]): Map<string, NutrientTotals> {
  const by = new Map<string, EntryLike[]>();
  for (const e of entries) {
    const list = by.get(e.local_date);
    if (list) list.push(e);
    else by.set(e.local_date, [e]);
  }
  return new Map([...by].map(([d, list]) => [d, dayTotals(list)]));
}

export interface PeriodAverage {
  /** Moyenne par jour saisi ; null si aucun jour saisi. */
  average: Record<CoreNutrient, number | null>;
  daysLogged: number;
  daysInPeriod: number;
  /** Jours saisis / jours de la période. */
  coverage: number;
}

/**
 * Moyenne sur les jours saisis seulement : un jour sans saisie n'est pas un jour à 0 kcal.
 * Le nombre de jours couverts accompagne toujours la moyenne.
 */
export function periodAverage(
  dates: readonly string[],
  byDate: ReadonlyMap<string, NutrientTotals>,
): PeriodAverage {
  const logged = dates.filter((d) => (byDate.get(d)?.count ?? 0) > 0);
  const average = {} as Record<CoreNutrient, number | null>;
  for (const k of CORE_NUTRIENTS) {
    const vals = logged.map((d) => byDate.get(d)?.[k] ?? null).filter((v): v is number => v !== null);
    average[k] = vals.length
      ? Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 10) / 10
      : null;
  }
  return {
    average,
    daysLogged: logged.length,
    daysInPeriod: dates.length,
    coverage: dates.length ? Math.round((logged.length / dates.length) * 100) / 100 : 0,
  };
}

/** Objectifs d'une journée (type de journée). Chaque objectif est facultatif. */
export interface DayTargets {
  energy_kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fiber_g: number | null;
  water_ml?: number | null;
}

export type TargetKey = 'energy_kcal' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g';
export const TARGET_KEYS: readonly TargetKey[] = ['energy_kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g'];

export interface TargetProgress {
  key: TargetKey;
  consumed: number | null;
  target: number | null;
  /** Objectif − consommé ; négatif = au-delà de l'objectif (affiché sans couleur d'alerte). */
  remaining: number | null;
  /** consommé / objectif. */
  ratio: number | null;
  incomplete: boolean;
}

/** Ce qu'il reste à manger (« Que me reste-t-il à manger ? »). */
export function progressAgainstTargets(totals: NutrientTotals, targets: DayTargets | null): TargetProgress[] {
  return TARGET_KEYS.map((key) => {
    const consumed = totals.count > 0 ? (totals[key] ?? null) : 0;
    const target = targets?.[key] ?? null;
    const remaining =
      target !== null && consumed !== null ? Math.round((target - consumed) * 10) / 10 : null;
    return {
      key,
      consumed,
      target,
      remaining,
      ratio: target && consumed !== null ? Math.round((consumed / target) * 1000) / 1000 : null,
      incomplete: totals.incomplete.includes(key),
    };
  });
}
