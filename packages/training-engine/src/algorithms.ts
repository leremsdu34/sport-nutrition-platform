import type { AlgorithmRef } from '@tandem/domain';

/** Versions publiées (miroir de algorithm_versions, migrations 0003 et 0004). */
export const RUNNING_METRICS_ALGORITHM = {
  id: 'training.running_metrics',
  version: '1.0.0',
} as const;
export const HR_ZONES_ALGORITHM = { id: 'training.hr_zones', version: '1.0.0' } as const;
export const STRENGTH_VOLUME_ALGORITHM = {
  id: 'training.strength_volume',
  version: '1.0.0',
} as const;
export const ONE_REP_MAX_ALGORITHM = {
  id: 'training.estimated_one_rep_max',
  version: '1.0.0',
} as const;
export const PERSONAL_RECORDS_ALGORITHM = {
  id: 'training.personal_records',
  version: '1.0.0',
} as const;
export const PLAN_ADHERENCE_ALGORITHM = {
  id: 'training.plan_adherence',
  version: '1.0.0',
} as const;

export const SESSION_LOAD_ALGORITHM = {
  id: 'training.session_load',
  version: '1.0.0',
} as const;
export const PROGRESSION_ALGORITHM = {
  id: 'training.progression',
  version: '1.0.0',
} as const;

export const ACTIVITY_GOALS_ALGORITHM = {
  id: 'training.activity_goals',
  version: '1.0.0',
} as const;

export const TRAINING_ALGORITHMS: readonly AlgorithmRef[] = [
  RUNNING_METRICS_ALGORITHM,
  HR_ZONES_ALGORITHM,
  STRENGTH_VOLUME_ALGORITHM,
  ONE_REP_MAX_ALGORITHM,
  PERSONAL_RECORDS_ALGORITHM,
  PLAN_ADHERENCE_ALGORITHM,
  SESSION_LOAD_ALGORITHM,
  PROGRESSION_ALGORITHM,
  ACTIVITY_GOALS_ALGORITHM,
];
