/**
 * @tandem/nutrition-engine — moteur nutritionnel déterministe (Phase 6, cahier § 8).
 * Règle de dépendance : n'importe que @tandem/domain et @tandem/shared
 * (vérifié par scripts/check-deps.mjs). Fonctions pures, sans I/O ni IA : mêmes entrées,
 * mêmes résultats. Claude (Phase 7) lira ces résultats ; il ne les recalculera pas.
 */
import type { AlgorithmRef } from '@tandem/domain';
import { NUTRITION_ALGORITHMS } from './algorithms';

export * from './algorithms';
export * from './nutrients';
export * from './quantity';
export * from './energy';
export * from './recipe';
export * from './lines';
export * from './aggregate';
export * from './needs';
export * from './targets';
export * from './suggestion';
export * from './plan';
export * from './review';
export * from './meals';
export * from './habits';
export * from './breakdown';

export const ALGORITHMS: readonly AlgorithmRef[] = NUTRITION_ALGORITHMS;
