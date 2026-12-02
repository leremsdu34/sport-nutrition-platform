// POST /functions/v1/maintenance : tâche quotidienne (purge des photos de repas expirées).
// Appelée par pg_cron (public.run_daily_maintenance, via pg_net) avec le jeton du Vault, jamais
// par l'app : la vérification JWT de la passerelle est coupée (config.jsonc), la fonction vérifie
// elle-même le jeton. MAINTENANCE_DISABLED=true pour couper.
import { createMaintenanceHandler, maintenanceEnvFrom } from '../_shared/coach.bundle.js';

const handler = createMaintenanceHandler({
  env: maintenanceEnvFrom((k: string) => Deno.env.get(k)),
});

Deno.serve((req) => handler(req));
