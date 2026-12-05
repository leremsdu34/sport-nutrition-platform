import type { MealSlot } from '@tandem/domain';
import type { DayTargets, TargetProgress } from './aggregate';

/**
 * Objectifs par repas (demande de Remi du 05/12/2026). Chaque type de journée peut répartir
 * son énergie entre les repas (`nutrition_day_types.meal_split`, en %) ; sans réglage, la
 * répartition par défaut s'applique. Les macros suivent la même part que l'énergie.
 * Les prises hors répartition (avant ou après l'effort, autre prise) n'ont pas d'objectif.
 */
export const MEAL_SPLIT_SLOTS = ['breakfast', 'lunch', 'snack', 'dinner'] as const satisfies readonly MealSlot[];
export type MealSplitSlot = (typeof MEAL_SPLIT_SLOTS)[number];
export type MealSplit = Record<MealSplitSlot, number>;

export const DEFAULT_MEAL_SPLIT: MealSplit = { breakfast: 25, lunch: 35, snack: 10, dinner: 30 };

/** Répartition lue en base : utilisée si elle couvre les 4 repas et totalise 100 % (à 1 % près). */
export function mealSplitOf(raw: unknown): MealSplit {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return DEFAULT_MEAL_SPLIT;
  const r = raw as Record<string, unknown>;
  const out = {} as MealSplit;
  for (const s of MEAL_SPLIT_SLOTS) {
    const v = r[s];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100) return DEFAULT_MEAL_SPLIT;
    out[s] = v;
  }
  return isCompleteSplit(out) ? out : DEFAULT_MEAL_SPLIT;
}

export const splitTotal = (s: MealSplit) => MEAL_SPLIT_SLOTS.reduce((a, k) => a + s[k], 0);
export const isCompleteSplit = (s: MealSplit) => Math.abs(splitTotal(s) - 100) <= 1;

const share = (v: number | null, pct: number) => (v === null ? null : Math.round((v * pct) / 10) / 10);

/** Objectifs d'un repas : objectifs du jour × part du repas. null : pas d'objectif pour cette prise. */
export function mealTargets(day: DayTargets | null, split: MealSplit, slot: MealSlot): DayTargets | null {
  if (!day || !(MEAL_SPLIT_SLOTS as readonly string[]).includes(slot)) return null;
  const pct = split[slot as MealSplitSlot];
  return {
    energy_kcal: day.energy_kcal === null ? null : Math.round((day.energy_kcal * pct) / 100),
    protein_g: share(day.protein_g, pct),
    carbs_g: share(day.carbs_g, pct),
    fat_g: share(day.fat_g, pct),
    fiber_g: share(day.fiber_g, pct),
  };
}

export type MealScore = 'green' | 'yellow' | 'orange' | 'red';

/** Seuils d'écart à l'objectif du repas (0,10 = 10 %). */
export const MEAL_SCORE_THRESHOLDS = { green: 0.1, yellow: 0.2, orange: 0.35 } as const;

/**
 * Émoticône d'un repas noté : plus grand écart entre l'énergie (au-dessus ou en dessous) et
 * les protéines (en dessous seulement : en manger plus n'est pas un écart). Sans objectif
 * d'énergie ou sans saisie : pas d'émoticône.
 */
export function mealScore(progress: readonly TargetProgress[], hasEntries: boolean): MealScore | null {
  if (!hasEntries) return null;
  const energy = progress.find((p) => p.key === 'energy_kcal');
  if (!energy || energy.ratio === null) return null;
  let gap = Math.abs(energy.ratio - 1);
  const protein = progress.find((p) => p.key === 'protein_g');
  if (protein && protein.ratio !== null) gap = Math.max(gap, Math.max(0, 1 - protein.ratio));
  if (gap <= MEAL_SCORE_THRESHOLDS.green) return 'green';
  if (gap <= MEAL_SCORE_THRESHOLDS.yellow) return 'yellow';
  if (gap <= MEAL_SCORE_THRESHOLDS.orange) return 'orange';
  return 'red';
}
