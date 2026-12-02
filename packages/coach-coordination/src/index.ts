/**
 * @tandem/coach-coordination — moteur central.
 * Règle de dépendance : n'importe que @tandem/domain, @tandem/shared, @tandem/validation et
 * les moteurs (nutrition, entraînement, récupération) (vérifié par scripts/check-deps.mjs). Il contrôle les propositions
 * des coachs IA avec les résultats des moteurs ; il ne parle jamais au modèle.
 */
import type { AlgorithmRef } from '@tandem/domain';
import { CROSS_CHECK_ALGORITHM } from './coordination';
import { FOOD_SAFETY_ALGORITHM } from './food-safety';
import { GOAL_COHERENCE_ALGORITHM } from './goals';
import { NUTRITION_PLAN_ALGORITHM } from './nutrition-plan';
import { TRAINING_VALIDATION_ALGORITHM } from './training-proposals';

export * from './goals';
export * from './food-safety';
export * from './nutrition-proposals';
export * from './nutrition-plan';
export * from './training-proposals';
export * from './coordination';

export const ALGORITHMS: readonly AlgorithmRef[] = [
  GOAL_COHERENCE_ALGORITHM,
  FOOD_SAFETY_ALGORITHM,
  TRAINING_VALIDATION_ALGORITHM,
  CROSS_CHECK_ALGORITHM,
  NUTRITION_PLAN_ALGORITHM,
];
