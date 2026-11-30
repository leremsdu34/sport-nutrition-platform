/**
 * @tandem/training-engine — calculs sportifs déterministes (Phase 4).
 * Règle de dépendance : n'importe que @tandem/domain et @tandem/shared
 * (vérifié par scripts/check-deps.mjs). Fonctions pures, sans I/O.
 * La charge d'entraînement et la récupération arrivent en Phase 5.
 */
import type { AlgorithmRef } from '@tandem/domain';
import { TRAINING_ALGORITHMS } from './algorithms';

export * from './algorithms';
export * from './running';
export * from './heart-rate';
export * from './strength';
export * from './records';
export * from './plan';

export const ALGORITHMS: readonly AlgorithmRef[] = TRAINING_ALGORITHMS;
