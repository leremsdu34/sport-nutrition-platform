import {
  MEAL_SLOT_ORDER,
  type CarbLevel,
  type EngineResult,
  type MealSlot,
} from '@tandem/domain';
import { inputsHash } from '@tandem/shared';
import {
  periodAverage,
  totalsByDate,
  totalsByMeal,
  type DayTargets,
  type EntryLike,
  type PeriodAverage,
} from './aggregate';
import { REVIEW_ALGORITHM } from './algorithms';
import type { NutrientTotals } from './nutrients';

/**
 * Bilan nutritionnel d'une période (nutrition.review 1.0.0, cahier § 7.6 et Phase 6 « bilans »).
 * Faits chiffrés seulement : moyennes sur les jours saisis, écart aux objectifs du type de chaque
 * jour, répartition par repas, régularité. Pas de note, pas de rouge, pas de compensation.
 * L'interprétation en langage naturel viendra du coach alimentaire (Phase 7).
 */
export interface ReviewDayInput {
  date: string;
  targets: DayTargets | null;
  carbLevel: CarbLevel | null;
  /** Le jour comportait une séance (prévue réalisée ou activité). */
  trained: boolean;
  waterMl: number | null;
}

export interface ReviewDay {
  date: string;
  totals: NutrientTotals | null;
  targets: DayTargets | null;
  /** consommé / objectif d'énergie. */
  energyRatio: number | null;
  proteinReached: boolean | null;
  waterMl: number | null;
  trained: boolean;
}

export interface NutritionReview {
  days: ReviewDay[];
  average: PeriodAverage;
  /** Moyenne des objectifs des jours saisis qui en ont un. */
  averageTargets: Partial<Record<'energy_kcal' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g', number>>;
  /** Jours saisis dont l'énergie est à ±10 % de l'objectif. */
  daysNearEnergyTarget: number;
  daysWithEnergyTarget: number;
  daysProteinReached: number;
  daysWithProteinTarget: number;
  /** Part moyenne de l'énergie par repas (jours saisis). */
  mealShares: { slot: MealSlot; share: number }[];
  /** Glucides moyens selon le niveau du jour (carb cycling). */
  carbsByLevel: { level: CarbLevel | 'none'; days: number; carbs_g: number | null }[];
  trainingVsRest: { trained: number | null; rest: number | null };
  averageWaterMl: number | null;
  highlights: string[];
}

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null);

export function nutritionReview(
  days: readonly ReviewDayInput[],
  entries: readonly EntryLike[],
): EngineResult<NutritionReview> {
  const dates = days.map((d) => d.date);
  const byDate = totalsByDate(entries.filter((e) => dates.includes(e.local_date)));
  const average = periodAverage(dates, byDate);
  const reviewDays: ReviewDay[] = days.map((d) => {
    const t = byDate.get(d.date) ?? null;
    const e = t?.energy_kcal ?? null;
    const target = d.targets?.energy_kcal ?? null;
    const p = t?.protein_g ?? null;
    const pt = d.targets?.protein_g ?? null;
    return {
      date: d.date,
      totals: t,
      targets: d.targets,
      energyRatio: e !== null && target ? Math.round((e / target) * 1000) / 1000 : null,
      proteinReached: t && pt ? (p ?? 0) >= pt * 0.95 : null,
      waterMl: d.waterMl,
      trained: d.trained,
    };
  });
  const logged = reviewDays.filter((d) => d.totals && d.totals.count > 0);

  const averageTargets: NutritionReview['averageTargets'] = {};
  for (const k of ['energy_kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g'] as const) {
    const a = avg(logged.map((d) => d.targets?.[k] ?? null).filter((v): v is number => v !== null));
    if (a !== null) averageTargets[k] = a;
  }
  const withEnergy = logged.filter((d) => d.energyRatio !== null);
  const withProtein = logged.filter((d) => d.proteinReached !== null);

  // Répartition par repas : part de l'énergie de chaque prise, moyennée sur les jours saisis.
  const shares = new Map<MealSlot, number[]>();
  for (const d of logged) {
    const dayEntries = entries.filter((e) => e.local_date === d.date);
    const total = d.totals?.energy_kcal ?? 0;
    if (total <= 0) continue;
    for (const m of totalsByMeal(dayEntries)) {
      shares.set(m.slot, [...(shares.get(m.slot) ?? []), (m.totals.energy_kcal ?? 0) / total]);
    }
  }
  const mealShares = MEAL_SLOT_ORDER.filter((s) => shares.has(s)).map((slot) => ({
    slot,
    share: Math.round(((shares.get(slot) ?? []).reduce((a, b) => a + b, 0) / Math.max(1, logged.length)) * 1000) / 1000,
  }));

  const levelOf = new Map(days.map((d) => [d.date, d.carbLevel]));
  const carbsByLevel = (['low', 'moderate', 'high', 'none'] as const)
    .map((level) => {
      const ds = logged.filter((d) => (levelOf.get(d.date) ?? 'none') === level);
      return {
        level,
        days: ds.length,
        carbs_g: avg(ds.map((d) => d.totals?.carbs_g ?? null).filter((v): v is number => v !== null)),
      };
    })
    .filter((x) => x.days > 0);

  const energyOf = (ds: ReviewDay[]) =>
    avg(ds.map((d) => d.totals?.energy_kcal ?? null).filter((v): v is number => v !== null));
  const trainingVsRest = {
    trained: energyOf(logged.filter((d) => d.trained)),
    rest: energyOf(logged.filter((d) => !d.trained)),
  };
  const waters = days.map((d) => d.waterMl).filter((v): v is number => v !== null && v > 0);

  const highlights: string[] = [];
  highlights.push(
    average.daysLogged === 0
      ? 'Aucun jour saisi sur la période.'
      : `${average.daysLogged} jour${average.daysLogged > 1 ? 's' : ''} saisi${average.daysLogged > 1 ? 's' : ''} sur ${average.daysInPeriod} : les moyennes portent sur ces jours.`,
  );
  if (withProtein.length) {
    const n = withProtein.filter((d) => d.proteinReached).length;
    highlights.push(`Objectif de protéines atteint ${n} jour${n > 1 ? 's' : ''} sur ${withProtein.length}.`);
  }
  if (average.average.fiber_g !== null) {
    highlights.push(`Fibres : ${Math.round(average.average.fiber_g)} g par jour en moyenne.`);
  }
  const incomplete = logged.filter((d) => (d.totals?.incomplete.length ?? 0) > 0).length;
  if (incomplete) {
    highlights.push(
      `${incomplete} jour${incomplete > 1 ? 's' : ''} contien${incomplete > 1 ? 'nent' : 't'} des aliments aux valeurs incomplètes : leurs totaux sont des minimums.`,
    );
  }

  const value: NutritionReview = {
    days: reviewDays,
    average,
    averageTargets,
    daysNearEnergyTarget: withEnergy.filter((d) => Math.abs((d.energyRatio ?? 0) - 1) <= 0.1).length,
    daysWithEnergyTarget: withEnergy.length,
    daysProteinReached: withProtein.filter((d) => d.proteinReached).length,
    daysWithProteinTarget: withProtein.length,
    mealShares,
    carbsByLevel,
    trainingVsRest,
    averageWaterMl: avg(waters),
    highlights,
  };
  return {
    value,
    algorithm: REVIEW_ALGORITHM,
    inputsHash: inputsHash({ days, entries }),
    dataQuality: 'declared',
    completeness: average.coverage,
    warnings: [],
  };
}

