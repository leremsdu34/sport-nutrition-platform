/**
 * @tandem/coach-coordination — moteur central.
 * Règle de dépendance : n'importe que @tandem/domain, @tandem/shared et @tandem/validation
 * (vérifié par scripts/check-deps.mjs).
 */
import type { AlgorithmRef } from '@tandem/domain';
import { GOAL_COHERENCE_ALGORITHM } from './goals';

export * from './goals';

export const ALGORITHMS: readonly AlgorithmRef[] = [GOAL_COHERENCE_ALGORITHM];
