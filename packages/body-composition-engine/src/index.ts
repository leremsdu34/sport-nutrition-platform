/**
 * @tandem/body-composition-engine — poids, tendance, composition corporelle et cibles.
 * Règle de dépendance : n'importe que @tandem/domain et @tandem/shared
 * (vérifié par scripts/check-deps.mjs). Fonctions pures, sans I/O.
 */
import type { AlgorithmRef } from '@tandem/domain';
import { BODY_COMPOSITION_ALGORITHMS } from './algorithms';

export * from './algorithms';
export * from './weight';
export * from './composition';
export * from './goal';
export * from './summary';

export const ALGORITHMS: readonly AlgorithmRef[] = BODY_COMPOSITION_ALGORITHMS;
