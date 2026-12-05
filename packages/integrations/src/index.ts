/**
 * @tandem/integrations — connecteurs et normalisation des sources externes.
 * Règle de dépendance : n'importe que @tandem/domain, @tandem/shared et @tandem/validation
 * (vérifié par scripts/check-deps.mjs). Fonctions pures : les apps lisent les sources
 * (fichiers, Health Connect, Apple Santé, API) et passent les données brutes ici.
 * Phase 6 : référentiel CIQUAL (import) et Open Food Facts (code-barres).
 * Intégrations santé : FIT, TCX, Health Connect, Apple Santé, doublons et priorité des sources.
 */
import type { AlgorithmRef } from '@tandem/domain';
import { INTEGRATION_ALGORITHMS } from './algorithms';

export * from './ciqual';
export * from './open-food-facts';
export * from './algorithms';
export * from './fit/decoder';
export * from './fit/activity';
export * from './fit/workout';
export * from './tcx';
export * from './files';
export * from './health-connect';
export * from './health-connect-export';
export * from './healthkit';
export * from './normalize';
export * from './dedupe';
export * from './payload';

export const ALGORITHMS: readonly AlgorithmRef[] = INTEGRATION_ALGORITHMS;
