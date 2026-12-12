import { CORE_NUTRIENTS, nutrientsOf, type CoreNutrient, type NutrientValues } from '@tandem/domain';
import { entryNutrients, mealKey, type EntryLike } from './aggregate';
import { scaleNutrients } from './nutrients';

/**
 * Bilan des aliments par macro (demande de Remi du 12/12/2026) : pour chaque nutriment, les
 * aliments notés classés du plus gros apport au plus petit, avec leur part du total. Les
 * aliments dont la valeur est inconnue sont mis à part : ils ne comptent pas pour 0.
 */
export const BREAKDOWN_NUTRIENTS = ['energy_kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g'] as const;
export type BreakdownNutrient = (typeof BREAKDOWN_NUTRIENTS)[number];

export interface BreakdownItem<T> {
  entry: T;
  value: number;
  /** Part du total connu, de 0 à 1. */
  share: number;
}

export interface NutrientBreakdown<T> {
  key: BreakdownNutrient;
  /** Somme des valeurs connues ; null si aucune n'est connue. */
  total: number | null;
  /** Aliments qui apportent ce nutriment (valeur > 0), du plus gros au plus petit. */
  items: BreakdownItem<T>[];
  /** Aliments dont la valeur est inconnue. */
  missing: T[];
}

export function nutrientBreakdown<T extends Omit<EntryLike, 'local_date'>>(
  entries: readonly T[],
  keys: readonly BreakdownNutrient[] = BREAKDOWN_NUTRIENTS,
): NutrientBreakdown<T>[] {
  const values = entries.map((e) => ({ entry: e, n: entryNutrients(e) }));
  return keys.map((key) => {
    const known = values.filter((v) => v.n[key] !== null);
    const total = known.length ? known.reduce((s, v) => s + (v.n[key] as number), 0) : null;
    const items = known
      .filter((v) => (v.n[key] as number) > 0)
      .map((v) => ({ entry: v.entry, value: v.n[key] as number, share: total ? (v.n[key] as number) / total : 0 }))
      .sort((a, b) => b.value - a.value);
    return { key, total, items, missing: values.filter((v) => v.n[key] === null).map((v) => v.entry) };
  });
}

/** Parts de l'énergie apportées par les protéines, glucides et lipides (4, 4 et 9 kcal/g). */
export function energyShares(n: Pick<NutrientValues, 'protein_g' | 'carbs_g' | 'fat_g'>) {
  const p = (n.protein_g ?? 0) * 4;
  const c = (n.carbs_g ?? 0) * 4;
  const f = (n.fat_g ?? 0) * 9;
  const sum = p + c + f;
  if (!(sum > 0)) return null;
  return { protein_g: p / sum, carbs_g: c / sum, fat_g: f / sum };
}

/** Repas présents dans les saisies, avec leur clé (prise ou prise personnalisée). */
export function mealsOf<T extends Pick<EntryLike, 'meal_slot' | 'meal_label'>>(entries: readonly T[]) {
  const out = new Map<string, { slot: T['meal_slot']; label: string | null }>();
  for (const e of entries) {
    const key = mealKey(e.meal_slot, e.meal_label);
    if (!out.has(key)) out.set(key, { slot: e.meal_slot, label: e.meal_slot === 'custom' ? (e.meal_label ?? null) : null });
  }
  return out;
}

/**
 * Valeurs d'une saisie une fois l'aliment complété : seules les valeurs inconnues de la saisie
 * sont recalculées depuis l'aliment (pour 100 g ou 100 ml × grammes) ; les autres restent figées.
 * Renvoie null si rien ne change.
 */
export function fillMissingNutrients(
  entry: Omit<EntryLike, 'local_date' | 'meal_slot'> & { grams: number | string },
  food: Parameters<typeof nutrientsOf>[0],
): NutrientValues | null {
  const current = entryNutrients(entry);
  const grams = Number(entry.grams);
  if (!(grams > 0)) return null;
  const scaled = scaleNutrients(nutrientsOf(food), grams);
  let changed = false;
  const out: NutrientValues = { ...current, micros: { ...current.micros } };
  for (const k of CORE_NUTRIENTS as readonly CoreNutrient[]) {
    if (current[k] === null && scaled[k] !== null) {
      out[k] = scaled[k];
      changed = true;
    }
  }
  return changed ? out : null;
}
