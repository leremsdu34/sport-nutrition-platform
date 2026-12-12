import { addDays, RACE_GOAL_METERS, type ActivityGoalMetric, type SportType } from '@tandem/domain';
import { roundTo } from '@tandem/shared';
import { RECORD_DISTANCE_TOLERANCE, type ActivityLike } from './records';
import { estimatedOneRepMax, type SetLike } from './strength';

/**
 * Avancement des objectifs de progression par activité (onglet Progression, 12/12/2026),
 * algorithme training.activity_goals 1.0.0.
 *  * Temps de course : meilleur temps sur la distance (+3 % au plus) des 12 derniers mois.
 *  * Distance et séances par semaine : moyenne des 4 dernières semaines (28 jours).
 *  * 1RM : meilleur 1RM estimé (Epley) de l'exercice sur les 90 derniers jours.
 * Le ratio vaut 1 quand l'objectif est atteint ; pour un temps, c'est cible / temps actuel.
 */
export const GOAL_WINDOW_DAYS = { race: 365, weekly: 28, strength: 90 } as const;

export interface GoalLike {
  sport: SportType;
  metric: ActivityGoalMetric;
  exercise_id: string | null;
  target_value: number;
}

export interface GoalProgress {
  /** Valeur actuelle dans l'unité de l'objectif ; null sans donnée. */
  current: number | null;
  target: number;
  /** Avancement entre 0 et 1 ; null sans donnée. */
  ratio: number | null;
  reached: boolean;
  /** Plus petit est meilleur (temps de course). */
  lowerIsBetter: boolean;
}

export function goalProgress(
  goal: GoalLike,
  activities: readonly ActivityLike[],
  sets: readonly (SetLike & { activity_id: string })[],
  today: string,
): GoalProgress {
  const target = goal.target_value;
  const done = (current: number | null, lowerIsBetter = false): GoalProgress => {
    if (current == null || current <= 0)
      return { current: null, target, ratio: null, reached: false, lowerIsBetter };
    const raw = lowerIsBetter ? target / current : current / target;
    return {
      current,
      target,
      ratio: roundTo(Math.min(1, raw), 3),
      reached: lowerIsBetter ? current <= target : current >= target,
      lowerIsBetter,
    };
  };
  const since = (days: number) => addDays(today, -(days - 1));
  const inWindow = (a: ActivityLike, days: number) =>
    a.local_date >= since(days) && a.local_date <= today;

  const race = RACE_GOAL_METERS[goal.metric];
  if (race != null) {
    const times = activities
      .filter(
        (a) =>
          a.sport === 'running' &&
          inWindow(a, GOAL_WINDOW_DAYS.race) &&
          a.distance_m != null &&
          a.distance_m >= race &&
          a.distance_m <= race * (1 + RECORD_DISTANCE_TOLERANCE),
      )
      .map((a) => a.duration_s);
    return done(times.length ? Math.min(...times) : null, true);
  }

  const weeks = GOAL_WINDOW_DAYS.weekly / 7;
  const recent = activities.filter(
    (a) => a.sport === goal.sport && inWindow(a, GOAL_WINDOW_DAYS.weekly),
  );
  if (goal.metric === 'weekly_distance') {
    const meters = recent.reduce((s, a) => s + (a.distance_m ?? 0), 0);
    return done(meters > 0 ? roundTo(meters / weeks, 0) : null);
  }
  if (goal.metric === 'weekly_sessions') {
    return done(recent.length ? roundTo(recent.length / weeks, 1) : null);
  }

  // exercise_1rm
  const dates = new Map(
    activities
      .filter((a) => inWindow(a, GOAL_WINDOW_DAYS.strength))
      .map((a) => [a.id, a.local_date]),
  );
  const best = sets
    .filter((s) => s.exercise_id === goal.exercise_id && !s.is_warmup && dates.has(s.activity_id))
    .map((s) => estimatedOneRepMax(s.load_kg, s.reps))
    .filter((v): v is number => v != null);
  return done(best.length ? roundTo(Math.max(...best), 1) : null);
}
