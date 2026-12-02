import { addDays, type EngineResult, type EngineWarning, type GoalType } from '@tandem/domain';
import { inputsHash } from '@tandem/shared';

import { WEIGHT_TREND_ALGORITHM } from './algorithms';
import {
  compositionChange,
  compositionSeries,
  fieldSummaries,
  type BodyField,
  type CompositionChange,
  type CompositionPoint,
  type FieldSummary,
} from './composition';
import {
  assessRate,
  goalProjection,
  primaryBodyGoal,
  type GoalProjection,
  type RateAssessment,
} from './goal';
import {
  dailyWeights,
  trendAt,
  trendChange,
  weightRate,
  weightTrend,
  type BodyMeasurementLike,
  type DailyWeight,
  type TrendPoint,
  type WeightRate,
} from './weight';

export interface BodyTarget {
  weightKg: number | null;
  bodyFatPct: number | null;
  waistCm: number | null;
  date: string | null;
}

export interface BodySummaryInput {
  measurements: readonly BodyMeasurementLike[];
  timeZone: string;
  asOf: string;
  /** Objectifs du profil, par ordre de priorité. */
  goals: readonly GoalType[];
  target: BodyTarget | null;
  /** Période des variations affichées (jours). */
  periodDays: number;
}

export interface BodySummary {
  daily: DailyWeight[];
  trend: TrendPoint[];
  latest: { date: string; weightKg: number; trendKg: number } | null;
  rate: WeightRate | null;
  periodChange: { deltaKg: number; from: string; to: string } | null;
  rateAssessment: RateAssessment | null;
  projection: GoalProjection | null;
  composition: { latest: CompositionPoint | null; change: CompositionChange | null };
  fields: Partial<Record<BodyField, FieldSummary>>;
}

/** Vue d'ensemble de la composition corporelle, dans l'enveloppe commune des moteurs. */
export function bodyCompositionSummary(input: BodySummaryInput): EngineResult<BodySummary> {
  const { measurements, timeZone, asOf, periodDays } = input;
  const daily = dailyWeights(measurements, timeZone).filter((d) => d.date <= asOf);
  const trend = weightTrend(daily);
  const last = trendAt(trend, asOf);
  const rate = weightRate(daily, asOf);
  const goal = primaryBodyGoal(input.goals);
  const comp = compositionSeries(measurements, timeZone).filter((p) => p.date <= asOf);
  const warnings: EngineWarning[] = [];

  const projection =
    last && input.target?.weightKg != null
      ? goalProjection({
          currentKg: last.trendKg,
          targetKg: input.target.weightKg,
          kgPerWeek: rate?.kgPerWeek ?? null,
          asOf,
          targetDate: input.target.date,
        })
      : null;

  if (daily.length > 0 && !rate)
    warnings.push({
      code: 'few_weighings',
      message: 'Au moins 4 pesées sur 10 jours sont nécessaires pour estimer un rythme.',
    });
  if (projection?.ambitious)
    warnings.push({
      code: 'ambitious_target',
      message: 'Tenir la date demande plus de 1 % du poids par semaine.',
    });
  const methods = new Set(comp.map((p) => p.method));
  if (methods.size > 1)
    warnings.push({
      code: 'mixed_body_fat_methods',
      message:
        'Masse grasse mesurée avec plusieurs méthodes : seules les mesures de même méthode sont comparées.',
    });

  const qualities = new Set(daily.map((d) => d.quality));
  const recent = daily.filter((d) => d.date > addDays(asOf, -28));
  return {
    value: {
      daily,
      trend,
      latest: last ? { date: last.date, weightKg: last.weightKg, trendKg: last.trendKg } : null,
      rate,
      periodChange: trendChange(trend, asOf, periodDays),
      rateAssessment: goal && rate ? assessRate(goal, rate.pctPerWeek) : null,
      projection,
      composition: {
        latest: comp[comp.length - 1] ?? null,
        change: compositionChange(comp, asOf, periodDays),
      },
      fields: fieldSummaries(measurements, timeZone, asOf, periodDays),
    },
    algorithm: WEIGHT_TREND_ALGORITHM,
    inputsHash: inputsHash(input),
    dataQuality:
      qualities.size === 1
        ? ([...qualities][0] as DailyWeight['quality'])
        : qualities.size
          ? 'mixed'
          : 'declared',
    // Deux pesées par semaine sur 4 semaines suffisent à une tendance fiable.
    completeness: Math.min(1, recent.length / 8),
    warnings,
  };
}
