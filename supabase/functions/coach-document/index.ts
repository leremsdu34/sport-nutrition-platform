// POST /functions/v1/coach-document : lecture d'un document importé pour le coach IA (texte
// conservé, fichier non conservé), réponse JSON. Logique dans @tandem/ai-engine (testée sous
// Node), assemblée dans _shared/coach.bundle.js par `pnpm build:edge`. Mêmes secrets que les
// coachs ; DOCUMENT_MODEL et DOCUMENT_DAILY_LIMIT (20 par défaut) facultatifs.
import { coachDocumentEnvFrom, createCoachDocumentHandler } from '../_shared/coach.bundle.js';

const handler = createCoachDocumentHandler({
  env: coachDocumentEnvFrom((k: string) => Deno.env.get(k)),
});

Deno.serve((req) => handler(req));
