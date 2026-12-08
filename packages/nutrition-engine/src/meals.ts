import type { MealSlot } from '@tandem/domain';
import type { DayTargets, TargetProgress } from './aggregate';
import type { NutrientValues } from '@tandem/domain';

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

/** Seuils d'écart à l'objectif du repas (0,15 = 15 %). */
export const MEAL_SCORE_THRESHOLDS = { green: 0.15, yellow: 0.3, orange: 0.5 } as const;
/** Un manque de protéines compte pour moitié : l'énergie reste le premier repère du repas. */
export const MEAL_SCORE_PROTEIN_WEIGHT = 0.5;

export interface MealScoreDetail {
  score: MealScore;
  /** Écart d'énergie signé (−0,24 = 24 % sous l'objectif) ; seul un écart positif compte. */
  energyGap: number;
  /** Manque de protéines (0,47 = 47 % sous l'objectif ; 0 si atteint), null sans objectif. */
  proteinShortfall: number | null;
  /** Écart retenu pour l'émoticône. */
  gap: number;
}

/**
 * Émoticône d'un repas noté : dépassement d'énergie, et manque de protéines compté pour moitié
 * (en manger plus n'est pas un écart). Être sous l'objectif d'énergie ne pénalise pas (demande de
 * Remi du 08/12/2026) : seul le dépassement compte. Vert jusqu'à 15 %, jaune jusqu'à 30 %,
 * orange jusqu'à 50 %, rouge au-delà. Sans objectif d'énergie ou sans saisie : pas d'émoticône.
 */
export function mealScoreDetail(progress: readonly TargetProgress[], hasEntries: boolean): MealScoreDetail | null {
  if (!hasEntries) return null;
  const energy = progress.find((p) => p.key === 'energy_kcal');
  if (!energy || energy.ratio === null) return null;
  const energyGap = Math.round((energy.ratio - 1) * 1000) / 1000;
  const protein = progress.find((p) => p.key === 'protein_g');
  const proteinShortfall =
    protein && protein.ratio !== null ? Math.round(Math.max(0, 1 - protein.ratio) * 1000) / 1000 : null;
  const gap = Math.max(Math.max(0, energyGap), (proteinShortfall ?? 0) * MEAL_SCORE_PROTEIN_WEIGHT);
  const score: MealScore =
    gap <= MEAL_SCORE_THRESHOLDS.green
      ? 'green'
      : gap <= MEAL_SCORE_THRESHOLDS.yellow
        ? 'yellow'
        : gap <= MEAL_SCORE_THRESHOLDS.orange
          ? 'orange'
          : 'red';
  return { score, energyGap, proteinShortfall, gap };
}

export function mealScore(progress: readonly TargetProgress[], hasEntries: boolean): MealScore | null {
  return mealScoreDetail(progress, hasEntries)?.score ?? null;
}

/**
 * Cible d'un repas encore à venir : ce qui reste de l'objectif du jour, partagé entre les
 * repas restants au prorata de leur part (coach repas, demande de Remi du 07/12/2026).
 * Un repas plus copieux plus tôt réduit la cible des suivants sans jamais passer sous zéro ;
 * c'est un repère, pas une compensation. null : pas d'objectif, ou repas hors répartition.
 */
export function remainingMealTargets(
  day: DayTargets | null,
  consumed: Pick<NutrientValues, 'energy_kcal' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g'>,
  split: MealSplit,
  remaining: readonly MealSlot[],
  slot: MealSlot,
): DayTargets | null {
  const left = remaining.filter((s): s is MealSplitSlot => (MEAL_SPLIT_SLOTS as readonly string[]).includes(s));
  if (!day || !left.includes(slot as MealSplitSlot)) return null;
  const shares = left.reduce((a, s) => a + split[s], 0);
  if (shares <= 0) return null;
  const part = split[slot as MealSplitSlot] / shares;
  const rest = (k: 'energy_kcal' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g', digits: 0 | 1) => {
    const t = day[k];
    if (t === null) return null;
    const v = Math.max(0, t - (consumed[k] ?? 0)) * part;
    return digits === 0 ? Math.round(v) : Math.round(v * 10) / 10;
  };
  return {
    energy_kcal: rest('energy_kcal', 0),
    protein_g: rest('protein_g', 1),
    carbs_g: rest('carbs_g', 1),
    fat_g: rest('fat_g', 1),
    fiber_g: rest('fiber_g', 1),
  };
}

/**
 * Zone visée de chaque objectif du jour, en part de l'objectif (demande de Remi du 08/12/2026 :
 * détail des objectifs par macro dans la zone dépliable). Énergie et glucides à ±10 %, lipides
 * à ±15 %, protéines de 90 à 130 % (en manger plus n'est pas un écart), fibres : au moins
 * l'objectif. Repère d'affichage, sans jugement : rien n'est à « rattraper ».
 */
export const DAY_TARGET_ZONES: Record<TargetProgress['key'], { min: number; max: number | null }> = {
  energy_kcal: { min: 0.9, max: 1.1 },
  protein_g: { min: 0.9, max: 1.3 },
  carbs_g: { min: 0.9, max: 1.1 },
  fat_g: { min: 0.85, max: 1.15 },
  fiber_g: { min: 1, max: null },
};

export interface TargetZone {
  key: TargetProgress['key'];
  target: number;
  consumed: number | null;
  /** Bornes de la zone, dans l'unité de l'objectif (kcal ou g), arrondies. */
  low: number;
  high: number | null;
  /** Où en est la journée : sous la zone, dedans, au-delà ; null si la valeur manque. */
  status: 'below' | 'in' | 'above' | null;
}

const roundTo = (v: number, kcal: boolean) => (kcal ? Math.round(v) : Math.round(v * 10) / 10);

/** Zone de chaque objectif défini (les objectifs absents sont omis). */
export function targetZones(progress: readonly TargetProgress[]): TargetZone[] {
  return progress.flatMap((p) => {
    if (p.target === null || p.target <= 0) return [];
    const z = DAY_TARGET_ZONES[p.key];
    const kcal = p.key === 'energy_kcal';
    const low = roundTo(p.target * z.min, kcal);
    const high = z.max === null ? null : roundTo(p.target * z.max, kcal);
    const status =
      p.consumed === null || p.incomplete
        ? null
        : p.consumed < low
          ? 'below'
          : high !== null && p.consumed > high
            ? 'above'
            : 'in';
    return [{ key: p.key, target: p.target, consumed: p.consumed, low, high, status }];
  });
}
