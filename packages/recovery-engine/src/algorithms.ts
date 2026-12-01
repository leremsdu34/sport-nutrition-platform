import type { AlgorithmRef } from '@tandem/domain';

/** Versions publiées (miroir de algorithm_versions, migration 0004). */
export const LOAD_METRICS_ALGORITHM = { id: 'recovery.load_metrics', version: '1.0.0' } as const;
export const BASELINES_ALGORITHM = { id: 'recovery.baselines', version: '1.0.0' } as const;
export const READINESS_ALGORITHM = { id: 'recovery.readiness', version: '1.1.0' } as const;
export const WEEKLY_REVIEW_ALGORITHM = { id: 'recovery.weekly_review', version: '1.0.0' } as const;

export const RECOVERY_ALGORITHMS: readonly AlgorithmRef[] = [
  LOAD_METRICS_ALGORITHM,
  BASELINES_ALGORITHM,
  READINESS_ALGORITHM,
  WEEKLY_REVIEW_ALGORITHM,
];
