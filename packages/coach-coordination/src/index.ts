/**
 * @tandem/coach-coordination — moteur central.
 * Règle de dépendance : n'importe que @tandem/domain, @tandem/shared, @tandem/validation et
 * @tandem/nutrition-engine (vérifié par scripts/check-deps.mjs). Il contrôle les propositions
 * des coachs IA avec les résultats des moteurs ; il ne parle jamais au modèle.
 */
import type { AlgorithmRef } from '@tandem/domain';
import { FOOD_SAFETY_ALGORITHM } from './food-safety';
import { GOAL_COHERENCE_ALGORITHM } from './goals';

export * from './goals';
export * from './food-safety';
export * from './nutrition-proposals';

export const ALGORITHMS: readonly AlgorithmRef[] = [
  GOAL_COHERENCE_ALGORITHM,
  FOOD_SAFETY_ALGORITHM,
];
