// POST /functions/v1/meal-photo : analyse d'une photo de repas (Phase 9), réponse JSON.
// Toute la logique est dans @tandem/ai-engine (testée sous Node), assemblée dans
// _shared/coach.bundle.js par `pnpm build:edge`. Mêmes secrets que les coachs (GEMINI_API_KEY,
// ou ANTHROPIC_API_KEY avec COACH_PROVIDER=anthropic) ; PHOTO_MODEL facultatif,
// PHOTO_DISABLED=true pour couper l'analyse sans redéployer, PHOTO_DAILY_LIMIT (20 par défaut).
import { createMealPhotoHandler, mealPhotoEnvFrom } from '../_shared/coach.bundle.js';

const handler = createMealPhotoHandler({ env: mealPhotoEnvFrom((k: string) => Deno.env.get(k)) });

Deno.serve((req) => handler(req));
