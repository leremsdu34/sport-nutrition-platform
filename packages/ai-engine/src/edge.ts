/**
 * Point d'entrée des Edge Functions (bundle Deno, scripts/build-edge.mjs) : uniquement ce
 * dont les fonctions ont besoin.
 */
export { createNutritionCoachHandler, envFrom } from './nutrition-coach/handler';
export { createSportCoachHandler } from './sport-coach/handler';
export { createGlobalCoachHandler } from './global-coach/handler';
export { createMealPhotoHandler, mealPhotoEnvFrom } from './meal-photo/handler';
export { createCoachDocumentHandler, coachDocumentEnvFrom } from './coach-document/handler';
export { createCoordinationHandler, coordinationEnvFrom } from './coordination/handler';
export { createMaintenanceHandler, maintenanceEnvFrom } from './maintenance/handler';
export { createPrivacyHandler, privacyEnvFrom } from './privacy/handler';
