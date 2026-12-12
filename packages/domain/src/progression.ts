/**
 * Onglet Progression (refonte du 12/12/2026) : affichage, activités suivies et objectifs de
 * progression par activité (table activity_goals).
 */
export const PROGRESSION_LAYOUTS = ['feed', 'tabs'] as const;
export type ProgressionLayout = (typeof PROGRESSION_LAYOUTS)[number];

/** Activités qui ont un bilan, un niveau et des objectifs dans Progression. */
export const PROGRESS_SPORTS = ['running', 'strength_training'] as const;
export type ProgressSport = (typeof PROGRESS_SPORTS)[number];

export const ACTIVITY_GOAL_METRICS = [
  'race_5k',
  'race_10k',
  'race_half',
  'race_marathon',
  'weekly_distance',
  'exercise_1rm',
  'weekly_sessions',
] as const;
export type ActivityGoalMetric = (typeof ACTIVITY_GOAL_METRICS)[number];

/** Mesures possibles par activité (même règle que la contrainte activity_goals_metric_sport). */
export const GOAL_METRICS_BY_SPORT: Record<ProgressSport, readonly ActivityGoalMetric[]> = {
  running: [
    'race_5k',
    'race_10k',
    'race_half',
    'race_marathon',
    'weekly_distance',
    'weekly_sessions',
  ],
  strength_training: ['exercise_1rm', 'weekly_sessions'],
};

/** Distance de référence (m) des objectifs de temps de course. */
export const RACE_GOAL_METERS: Partial<Record<ActivityGoalMetric, number>> = {
  race_5k: 5000,
  race_10k: 10000,
  race_half: 21097.5,
  race_marathon: 42195,
};
