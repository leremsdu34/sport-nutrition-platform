/**
 * @tandem/integrations — normalisation et connecteurs des sources externes.
 * Règle de dépendance : n'importe que @tandem/domain, @tandem/shared et @tandem/validation
 * (vérifié par scripts/check-deps.mjs). Fonctions pures : les apps lisent les sources natives
 * (Health Connect, Apple Santé, fichiers) et passent les données brutes ici.
 */
import type { AlgorithmRef } from '@tandem/domain';
import { INTEGRATION_ALGORITHMS } from './algorithms';

export * from './algorithms';
export * from './fit/decoder';
export * from './fit/activity';
export * from './tcx';
export * from './files';
export * from './health-connect';
export * from './healthkit';
export * from './normalize';
export * from './dedupe';

export const ALGORITHMS: readonly AlgorithmRef[] = INTEGRATION_ALGORITHMS;
