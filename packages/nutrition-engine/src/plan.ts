import {
  CORE_NUTRIENTS,
  type CoreNutrient,
  type EngineResult,
  type MealSlot,
  type NutrientValues,
} from '@tandem/domain';
import { inputsHash } from '@tandem/shared';
import { mealKey, entryNutrients, type EntryLike } from './aggregate';
import { PLAN_VS_ACTUAL_ALGORITHM } from './algorithms';
import { sumNutrients, type NutrientTotals } from './nutrients';

/**
 * Comparaison prévu / réel (nutrition.plan_vs_actual 1.0.0, cahier § 7.8).
 * Les écarts sont des faits, affichés sans jugement ni couleur d'alerte : le moteur ne propose
 * jamais de compenser un écart sur les jours suivants (cahier § 8.4).
 */
export interface PlannedLine {
  meal_slot: MealSlot;
  meal_label?: string | null;
  /** Valeurs de la ligne prévue (calculées par le moteur à partir de l'aliment ou de la recette). */
  nutrients: NutrientValues;
}

export interface MealComparison {
  key: string;
  slot: MealSlot;
  label: string | null;
  planned: NutrientTotals | null;
  actual: NutrientTotals | null;
  /** Réel − prévu, par nutriment, quand les deux sont connus. */
  delta: Partial<Record<CoreNutrient, number>>;
  status: 'as_planned' | 'different' | 'planned_not_logged' | 'unplanned';
}

export interface DayComparison {
  meals: MealComparison[];
  planned: NutrientTotals | null;
  actual: NutrientTotals | null;
  delta: Partial<Record<CoreNutrient, number>>;
  hasPlan: boolean;
  hasEntries: boolean;
}

/** Écart de 10 % ou 50 kcal pour un repas : en deçà, le repas est « comme prévu ». */
export const MEAL_TOLERANCE = { ratio: 0.1, kcal: 50 } as const;

const deltaOf = (a: NutrientTotals | null, p: NutrientTotals | null) => {
  const out: Partial<Record<CoreNutrient, number>> = {};
  if (!a || !p) return out;
  for (const k of CORE_NUTRIENTS) {
    const av = a[k];
    const pv = p[k];
    if (av !== null && pv !== null) out[k] = Math.round((av - pv) * 10) / 10;
  }
  return out;
};

export function comparePlanToActual(
  planned: readonly PlannedLine[],
  actual: readonly Omit<EntryLike, 'local_date'>[],
): EngineResult<DayComparison> {
  const keys = new Map<string, { slot: MealSlot; label: string | null }>();
  const plannedBy = new Map<string, NutrientValues[]>();
  const actualBy = new Map<string, NutrientValues[]>();
  for (const p of planned) {
    const k = mealKey(p.meal_slot, p.meal_label);
    keys.set(k, { slot: p.meal_slot, label: p.meal_slot === 'custom' ? (p.meal_label ?? null) : null });
    plannedBy.set(k, [...(plannedBy.get(k) ?? []), p.nutrients]);
  }
  for (const e of actual) {
    const k = mealKey(e.meal_slot, e.meal_label);
    if (!keys.has(k)) keys.set(k, { slot: e.meal_slot, label: e.meal_slot === 'custom' ? (e.meal_label ?? null) : null });
    actualBy.set(k, [...(actualBy.get(k) ?? []), entryNutrients(e)]);
  }
  const order = ['breakfast', 'snack', 'lunch', 'pre_workout', 'post_workout', 'dinner', 'custom'];
  const meals = [...keys]
    .sort(([, a], [, b]) => order.indexOf(a.slot) - order.indexOf(b.slot) || (a.label ?? '').localeCompare(b.label ?? ''))
    .map(([key, m]): MealComparison => {
      const p = plannedBy.has(key) ? sumNutrients(plannedBy.get(key) ?? []) : null;
      const a = actualBy.has(key) ? sumNutrients(actualBy.get(key) ?? []) : null;
      const delta = deltaOf(a, p);
      let status: MealComparison['status'];
      if (p && !a) status = 'planned_not_logged';
      else if (a && !p) status = 'unplanned';
      else {
        const pe = p?.energy_kcal ?? null;
        const de = delta.energy_kcal ?? null;
        status =
          de === null || pe === null || Math.abs(de) <= Math.max(MEAL_TOLERANCE.kcal, MEAL_TOLERANCE.ratio * pe)
            ? 'as_planned'
            : 'different';
      }
      return { key, slot: m.slot, label: m.label, planned: p, actual: a, delta, status };
    });
  const p = planned.length ? sumNutrients(planned.map((x) => x.nutrients)) : null;
  const a = actual.length ? sumNutrients(actual.map(entryNutrients)) : null;
  return {
    value: { meals, planned: p, actual: a, delta: deltaOf(a, p), hasPlan: planned.length > 0, hasEntries: actual.length > 0 },
    algorithm: PLAN_VS_ACTUAL_ALGORITHM,
    inputsHash: inputsHash({ planned, actual }),
    dataQuality: 'mixed',
    completeness: planned.length && actual.length ? 1 : 0.5,
    warnings: [],
  };
}
