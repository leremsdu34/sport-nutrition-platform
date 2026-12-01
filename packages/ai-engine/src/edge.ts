/**
 * Point d'entrée des Edge Functions (bundle Deno, scripts/build-edge.mjs) : uniquement ce
 * dont les fonctions ont besoin.
 */
export { createNutritionCoachHandler, envFrom } from './nutrition-coach/handler';
export { createSportCoachHandler } from './sport-coach/handler';
