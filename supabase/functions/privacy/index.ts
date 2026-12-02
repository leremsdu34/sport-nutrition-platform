// POST /functions/v1/privacy : suppression du compte (RGPD art. 17).
// Corps : { "action": "delete_account", "confirm": "SUPPRIMER" }, avec une connexion récente
// (l'app redemande le mot de passe juste avant). Fichiers du Storage puis compte Auth ; la base
// efface le reste en cascade. L'export passe par la RPC export_my_data. PRIVACY_DISABLED=true
// pour couper.
import { createPrivacyHandler, privacyEnvFrom } from '../_shared/coach.bundle.js';

const handler = createPrivacyHandler({
  env: privacyEnvFrom((k: string) => Deno.env.get(k)),
});

Deno.serve((req) => handler(req));
