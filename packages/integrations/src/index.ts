/**
 * @tandem/integrations — connecteurs et normalisation des sources externes.
 * Règle de dépendance : n'importe que @tandem/domain, @tandem/shared et @tandem/validation
 * (vérifié par scripts/check-deps.mjs).
 * Phase 6 : référentiel CIQUAL (import) et Open Food Facts (code-barres).
 */
import type { AlgorithmRef } from '@tandem/domain';

export * from './ciqual';
export * from './open-food-facts';

export const ALGORITHMS: readonly AlgorithmRef[] = [];
