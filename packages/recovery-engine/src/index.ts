/**
 * @tandem/recovery-engine — charge, récupération, fatigue et bilans (Phase 5).
 * Règle de dépendance : n'importe que @tandem/domain et @tandem/shared
 * (vérifié par scripts/check-deps.mjs). Fonctions pures, sans I/O.
 */
import type { AlgorithmRef } from '@tandem/domain';
import { RECOVERY_ALGORITHMS } from './algorithms';

export * from './algorithms';
export * from './load-metrics';
export * from './baselines';
export * from './readiness';
export * from './review';
export * from './sleep';

export const ALGORITHMS: readonly AlgorithmRef[] = RECOVERY_ALGORITHMS;
