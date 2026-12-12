/**
 * @tandem/training-engine — calculs sportifs déterministes (Phases 4 et 5).
 * Règle de dépendance : n'importe que @tandem/domain et @tandem/shared
 * (vérifié par scripts/check-deps.mjs). Fonctions pures, sans I/O.
 */
import type { AlgorithmRef } from '@tandem/domain';
import { TRAINING_ALGORITHMS } from './algorithms';

export * from './algorithms';
export * from './running';
export * from './heart-rate';
export * from './strength';
export * from './records';
export * from './plan';
export * from './load';
export * from './progression';
export * from './goals';

export const ALGORITHMS: readonly AlgorithmRef[] = TRAINING_ALGORITHMS;
