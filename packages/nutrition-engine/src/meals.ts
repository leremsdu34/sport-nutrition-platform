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
/**
 * Objectifs fixés pour un repas (demande de Remi du 08/12/2026) : p = protéines, c = glucides,
 * f = lipides, en grammes ; k = kcal, facultatif (sinon 4 kcal/g de protéines et de glucides,
 * 9 kcal/g de lipides). Ils priment sur la part en %. En base, dans `meal_split.macros`, chaque
 * repas est un tableau [p, c, f, k] (la colonne est limitée à 512 octets : 432 au pire ainsi).
 */
export interface MealMacros {
  p: number;
  c: number;
  f: number;
  k?: number | null;
}
export type MealMacroTargets = Partial<Record<MealSplitSlot, MealMacros>>;
export type MealSplit = Record<MealSplitSlot, number> & { macros?: MealMacroTargets };

export const DEFAULT_MEAL_SPLIT: MealSplit = { breakfast: 25, lunch: 35, snack: 10, dinner: 30 };

/** kcal calculées à partir des grammes. */
export const macrosKcal = (m: Pick<MealMacros, 'p' | 'c' | 'f'>) => Math.round(4 * m.p + 4 * m.c + 9 * m.f);
/** kcal d'un repas fixé : celles saisies, sinon calculées à partir des grammes. */
export const mealMacrosKcal = (m: MealMacros) => (m.k != null && m.k > 0 ? Math.round(m.k) : macrosKcal(m));

const okGrams = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1000;
const okKcal = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 5000;

/** Objectifs fixés lus en base, repas par repas (un repas incomplet est ignoré). */
export function mealMacrosOf(raw: unknown): MealMacroTargets {
  const out: MealMacroTargets = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  for (const s of MEAL_SPLIT_SLOTS) {
    const m = (raw as Record<string, unknown>)[s];
    const [p, c, f, k] = Array.isArray(m)
      ? m
      : typeof m === 'object' && m !== null
        ? [(m as MealMacros).p, (m as MealMacros).c, (m as MealMacros).f, (m as MealMacros).k]
        : [];
    if (okGrams(p) && okGrams(c) && okGrams(f)) out[s] = { p, c, f, k: okKcal(k) ? k : null };
  }
  return out;
}

/** Forme enregistrée en base : [p, c, f] ou [p, c, f, k]. */
export type MealMacrosJson = [number, number, number] | [number, number, number, number];
export function mealMacrosToJson(m: MealMacroTargets): Partial<Record<MealSplitSlot, MealMacrosJson>> {
  return Object.fromEntries(
    MEAL_SPLIT_SLOTS.flatMap((s) => {
      const x = m[s];
      return x ? [[s, (x.k != null ? [x.p, x.c, x.f, x.k] : [x.p, x.c, x.f]) as MealMacrosJson]] : [];
    }),
  );
}

/** Répartition déduite des objectifs en grammes, quand les 4 repas en ont (total 100 %). */
export function splitFromMacros(macros: MealMacroTargets): Record<MealSplitSlot, number> | null {
  const kcal = MEAL_SPLIT_SLOTS.map((s) => (macros[s] ? mealMacrosKcal(macros[s]) : null));
  if (kcal.some((k) => k === null)) return null;
  const total = kcal.reduce<number>((a, k) => a + (k ?? 0), 0);
  if (total <= 0) return null;
  const pct = kcal.map((k) => Math.round(((k ?? 0) * 100) / total));
  // L'arrondi peut laisser ±1 % : on l'ajuste sur le plus gros repas.
  const big = pct.indexOf(Math.max(...pct));
  pct[big] = (pct[big] ?? 0) + 100 - pct.reduce((a, v) => a + v, 0);
  return Object.fromEntries(MEAL_SPLIT_SLOTS.map((s, i) => [s, pct[i]])) as Record<MealSplitSlot, number>;
}

/** Répartition lue en base : utilisée si elle couvre les 4 repas et totalise 100 % (à 1 % près). */
export function mealSplitOf(raw: unknown): MealSplit {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return DEFAULT_MEAL_SPLIT;
  const r = raw as Record<string, unknown>;
  const macros = mealMacrosOf(r.macros);
  const withMacros = (base: Record<MealSplitSlot, number>): MealSplit =>
    Object.keys(macros).length ? { ...base, macros } : base;
  const out = {} as Record<MealSplitSlot, number>;
  for (const s of MEAL_SPLIT_SLOTS) {
    const v = r[s];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100) return withMacros(DEFAULT_MEAL_SPLIT);
    out[s] = v;
  }
  return withMacros(isCompleteSplit(out) ? out : DEFAULT_MEAL_SPLIT);
}

export const splitTotal = (s: MealSplit) => MEAL_SPLIT_SLOTS.reduce((a, k) => a + s[k], 0);
export const isCompleteSplit = (s: MealSplit) => Math.abs(splitTotal(s) - 100) <= 1;

const share = (v: number | null, pct: number) => (v === null ? null : Math.round((v * pct) / 10) / 10);

/** Objectifs d'un repas : objectifs du jour × part du repas. null : pas d'objectif pour cette prise. */
export function mealTargets(day: DayTargets | null, split: MealSplit, slot: MealSlot): DayTargets | null {
  if (!day || !(MEAL_SPLIT_SLOTS as readonly string[]).includes(slot)) return null;
  const pct = split[slot as MealSplitSlot];
  const fixed = split.macros?.[slot as MealSplitSlot];
  if (fixed) return fixedMealTargets(fixed, share(day.fiber_g, pct));
  return {
    energy_kcal: day.energy_kcal === null ? null : Math.round((day.energy_kcal * pct) / 100),
    protein_g: share(day.protein_g, pct),
    carbs_g: share(day.carbs_g, pct),
    fat_g: share(day.fat_g, pct),
    fiber_g: share(day.fiber_g, pct),
  };
}

/** Objectifs d'un repas fixé (les fibres suivent la part du repas). */
function fixedMealTargets(m: MealMacros, fiber: number | null): DayTargets {
  return { energy_kcal: mealMacrosKcal(m), protein_g: m.p, carbs_g: m.c, fat_g: m.f, fiber_g: fiber };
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
 * Un repas fixé en grammes garde son objectif fixé.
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
  // Repas fixé en grammes : son objectif reste celui fixé, quoi qu'il se soit passé avant.
  const fixed = split.macros?.[slot as MealSplitSlot];
  if (fixed) return fixedMealTargets(fixed, share(day.fiber_g, split[slot as MealSplitSlot]));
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
