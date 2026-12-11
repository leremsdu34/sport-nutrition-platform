// POST /functions/v1/coach-sport : un message au coach sportif, réponse en Server-Sent Events.
// Même bundle et mêmes secrets que coach-nutrition (GEMINI_API_KEY ou ANTHROPIC_API_KEY avec
// COACH_PROVIDER=anthropic, COACH_MODEL facultatif, COACH_DISABLED=true pour couper).
import { createSportCoachHandler, envFrom } from '../_shared/coach.bundle.js';

const handler = createSportCoachHandler({
  env: envFrom((k: string) => Deno.env.get(k)),
  // Journal d'usage et conservation finis après la réponse : le flux se ferme plus tôt.
  waitUntil: (p: Promise<unknown>) =>
    (
      globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }
    ).EdgeRuntime?.waitUntil(p) ?? void p,
});

Deno.serve((req) => handler(req));
