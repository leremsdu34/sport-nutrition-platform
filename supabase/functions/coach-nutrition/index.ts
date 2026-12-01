// POST /functions/v1/coach-nutrition : un message au coach, réponse en Server-Sent Events.
// Toute la logique est dans @tandem/ai-engine (testée sous Node), assemblée dans
// _shared/coach.bundle.js par `pnpm build:edge`. Secrets : GEMINI_API_KEY (ou ANTHROPIC_API_KEY
// avec COACH_PROVIDER=anthropic ; sans clé, coach indisponible), COACH_MODEL facultatif,
// COACH_DISABLED=true pour couper le coach sans redéployer.
import { createNutritionCoachHandler, envFrom } from '../_shared/coach.bundle.js';

const handler = createNutritionCoachHandler({ env: envFrom((k: string) => Deno.env.get(k)) });

Deno.serve((req) => handler(req));
