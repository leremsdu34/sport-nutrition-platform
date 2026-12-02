// POST /functions/v1/coordination : moteur de coordination sport ↔ nutrition (Phase 8).
// Lit les événements en attente de l'utilisateur, recalcule le contexte partagé sur 7 jours et
// met à jour le journal coordination_alerts. Aucun appel à un modèle d'IA, aucune clé à ajouter
// (COORDINATION_DISABLED=true pour couper).
import { coordinationEnvFrom, createCoordinationHandler } from '../_shared/coach.bundle.js';

const handler = createCoordinationHandler({
  env: coordinationEnvFrom((k: string) => Deno.env.get(k)),
});

Deno.serve((req) => handler(req));
