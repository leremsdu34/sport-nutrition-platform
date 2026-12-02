import type { AlgorithmRef } from '@tandem/domain';

/** Versions publiées (miroir de algorithm_versions, migration 20261208143000). */
export const WEIGHT_TREND_ALGORITHM = { id: 'body.weight_trend', version: '1.0.0' } as const;
export const COMPOSITION_ALGORITHM = { id: 'body.composition', version: '1.0.0' } as const;
export const GOAL_PROGRESS_ALGORITHM = { id: 'body.goal_progress', version: '1.0.0' } as const;

export const BODY_COMPOSITION_ALGORITHMS: readonly AlgorithmRef[] = [
  WEIGHT_TREND_ALGORITHM,
  COMPOSITION_ALGORITHM,
  GOAL_PROGRESS_ALGORITHM,
];
