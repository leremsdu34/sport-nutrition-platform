import type { GoalType } from '@tandem/domain';
import { roundTo } from '@tandem/shared';

import { daysBetween } from './weight';

/**
 * Progression vers la cible (body.goal_progress 1.0.0). Repères de rythme en % du poids par
 * semaine : perte de gras -0,25 à -1 % (au-delà, la masse maigre et la performance trinquent),
 * prise de muscle +0,1 à +0,5 % (au-delà, surtout du gras), recomposition et maintien ±0,25 %.
 * Le moteur signale ; l'utilisateur décide.
 */
export const BODY_GOALS = ['fat_loss', 'muscle_gain', 'recomposition', 'maintenance'] as const;
export type BodyGoal = (typeof BODY_GOALS)[number];

export const RATE_RANGES: Record<BodyGoal, { min: number; max: number }> = {
  fat_loss: { min: -1, max: -0.25 },
  muscle_gain: { min: 0.1, max: 0.5 },
  recomposition: { min: -0.25, max: 0.25 },
  maintenance: { min: -0.25, max: 0.25 },
};

/** Premier objectif de composition dans l'ordre de priorité de l'utilisateur. */
export function primaryBodyGoal(goals: readonly GoalType[]): BodyGoal | null {
  return (goals.find((g) => (BODY_GOALS as readonly string[]).includes(g)) as BodyGoal) ?? null;
}

export type RateStatus = 'on_track' | 'too_fast' | 'too_slow' | 'opposite' | 'drifting';

export interface RateAssessment {
  goal: BodyGoal;
  status: RateStatus;
  pctPerWeek: number;
  range: { min: number; max: number };
}

export function assessRate(goal: BodyGoal, pctPerWeek: number): RateAssessment {
  const range = RATE_RANGES[goal];
  const p = pctPerWeek;
  let status: RateStatus;
  if (goal === 'fat_loss') {
    status =
      p < range.min ? 'too_fast' : p <= range.max ? 'on_track' : p > 0.1 ? 'opposite' : 'too_slow';
  } else if (goal === 'muscle_gain') {
    status =
      p > range.max ? 'too_fast' : p >= range.min ? 'on_track' : p < -0.1 ? 'opposite' : 'too_slow';
  } else {
    status = p >= range.min && p <= range.max ? 'on_track' : 'drifting';
  }
  return { goal, status, pctPerWeek: p, range };
}

/** Écart inférieur à ce seuil : cible atteinte (la variation d'un jour à l'autre est plus grande). */
export const REACHED_TOLERANCE_KG = 0.3;
/** Au-delà de deux ans, une projection n'a plus de sens. */
export const MAX_PROJECTION_WEEKS = 104;
/** Rythme demandé jugé ambitieux au-delà de 1 % du poids par semaine. */
export const AMBITIOUS_PCT_PER_WEEK = 1;

export interface GoalProjection {
  targetKg: number;
  remainingKg: number;
  reached: boolean;
  /** Semaines au rythme actuel, si le rythme va dans le bon sens. */
  weeksAtRate: number | null;
  eta: string | null;
  /** Rythme nécessaire pour tenir la date cible, si elle est fixée et à venir. */
  requiredKgPerWeek: number | null;
  requiredPctPerWeek: number | null;
  ambitious: boolean;
}

export function goalProjection(input: {
  currentKg: number;
  targetKg: number;
  kgPerWeek: number | null;
  asOf: string;
  targetDate: string | null;
}): GoalProjection {
  const remaining = roundTo(input.targetKg - input.currentKg, 2);
  const reached = Math.abs(remaining) < REACHED_TOLERANCE_KG;
  let weeksAtRate: number | null = null;
  let eta: string | null = null;
  const r = input.kgPerWeek;
  if (!reached && r != null && Math.abs(r) >= 0.05 && Math.sign(r) === Math.sign(remaining)) {
    const w = remaining / r;
    if (w <= MAX_PROJECTION_WEEKS) {
      weeksAtRate = roundTo(w, 1);
      const d = new Date(`${input.asOf}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + Math.round(w * 7));
      eta = d.toISOString().slice(0, 10);
    }
  }
  let requiredKgPerWeek: number | null = null;
  let requiredPctPerWeek: number | null = null;
  if (!reached && input.targetDate && input.targetDate > input.asOf) {
    const weeks = daysBetween(input.asOf, input.targetDate) / 7;
    requiredKgPerWeek = roundTo(remaining / weeks, 2);
    requiredPctPerWeek = roundTo((remaining / weeks / input.currentKg) * 100, 2);
  }
  return {
    targetKg: input.targetKg,
    remainingKg: remaining,
    reached,
    weeksAtRate,
    eta,
    requiredKgPerWeek,
    requiredPctPerWeek,
    ambitious: requiredPctPerWeek != null && Math.abs(requiredPctPerWeek) > AMBITIOUS_PCT_PER_WEEK,
  };
}
