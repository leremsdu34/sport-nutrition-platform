/**
 * @tandem/ai-engine — coachs IA. SERVEUR UNIQUEMENT : jamais importé par les apps
 * (vérifié par scripts/check-deps.mjs). Prompts versionnés, définitions d'outils, boucle
 * du modèle (Gemini ou Claude, interchangeables), contrôle des chiffres ; les calculs restent dans les moteurs, les contrôles des
 * propositions dans @tandem/coach-coordination.
 */
import type { AlgorithmRef } from '@tandem/domain';
import { NUMBER_CHECK } from './nutrition-coach/number-guard';
import { NUTRITION_PROMPT } from './nutrition-coach/prompt';

export * from './nutrition-coach/prompt';
export * from './nutrition-coach/tools';
export * from './nutrition-coach/number-guard';
export * from './nutrition-coach/data';
export * from './nutrition-coach/toolbox';
export * from './nutrition-coach/loop';
export * from './nutrition-coach/anthropic';
export * from './nutrition-coach/gemini';
export * from './nutrition-coach/provider';
export * from './nutrition-coach/handler';

export const ALGORITHMS: readonly AlgorithmRef[] = [NUTRITION_PROMPT, NUMBER_CHECK];
