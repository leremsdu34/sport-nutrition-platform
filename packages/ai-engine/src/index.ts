/**
 * @tandem/ai-engine — coachs IA. SERVEUR UNIQUEMENT : jamais importé par les apps
 * (vérifié par scripts/check-deps.mjs). Prompts versionnés, définitions d'outils, boucle
 * du modèle (Gemini ou Claude, interchangeables), contrôle des chiffres ; les calculs restent dans les moteurs, les contrôles des
 * propositions dans @tandem/coach-coordination.
 */
import type { AlgorithmRef } from '@tandem/domain';
import { NUMBER_CHECK } from './nutrition-coach/number-guard';
import { NUTRITION_PROMPT } from './nutrition-coach/prompt';
import { SPORT_PROMPT } from './sport-coach/prompt';
import { GLOBAL_PROMPT } from './global-coach/prompt';
import { MASTER_PROMPT } from './coach-master/prompt';
import { MEAL_PHOTO_PROMPT } from './meal-photo/prompt';
import { COACH_DOCUMENT_PROMPT } from './coach-document/prompt';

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
export * from './nutrition-coach/origins';
export * from './sport-coach/prompt';
export * from './sport-coach/tools';
export * from './sport-coach/data';
export * from './sport-coach/toolbox';
export * from './sport-coach/handler';
export * from './global-coach/prompt';
export * from './global-coach/handler';
export * from './meal-photo/prompt';
export * from './meal-photo/vision';
export * from './meal-photo/match';
export * from './meal-photo/handler';
export * from './coach-document/prompt';
export * from './coach-document/handler';

export const ALGORITHMS: readonly AlgorithmRef[] = [
  MASTER_PROMPT,
  NUTRITION_PROMPT,
  SPORT_PROMPT,
  GLOBAL_PROMPT,
  NUMBER_CHECK,
  MEAL_PHOTO_PROMPT,
  COACH_DOCUMENT_PROMPT,
];
export * from './coordination/handler';
