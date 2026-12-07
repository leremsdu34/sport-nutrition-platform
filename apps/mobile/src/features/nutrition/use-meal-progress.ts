import type { MealSlot } from '@tandem/domain';
import {
  entryNutrients,
  mealKey,
  mealSplitOf,
  mealTargets,
  sumNutrients,
} from '@tandem/nutrition-engine';

import { useDayTypes, useEntries, usePlan } from './hooks';
import { dayTypeFor, targetsOf } from './model';

/**
 * Énergie déjà notée dans une prise et son objectif (part du type de journée), pour l'en-tête
 * de la fenêtre d'ajout. `target` est null sans type de journée ou pour une autre prise.
 */
export function useMealProgress(date: string, slot: MealSlot | null, label: string | null) {
  const entries = useEntries(date, date);
  const plan = usePlan(date, date);
  const dayTypes = useDayTypes();
  if (!slot || !entries.data || !dayTypes.data) return null;
  const { type } = dayTypeFor(plan.data?.[0]?.day.day_type_id, dayTypes.data);
  const key = mealKey(slot, slot === 'custom' ? label : null);
  const consumed = sumNutrients(
    entries.data.filter((e) => mealKey(e.meal_slot, e.meal_label) === key).map(entryNutrients),
  ).energy_kcal;
  const target =
    mealTargets(targetsOf(type), mealSplitOf(type?.meal_split), slot)?.energy_kcal ?? null;
  return { consumed: consumed ?? 0, target };
}
