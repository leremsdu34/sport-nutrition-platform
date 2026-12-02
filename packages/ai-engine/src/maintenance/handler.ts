import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { MEAL_PHOTO_BUCKET, MEAL_PHOTO_RETENTION_DAYS } from '@tandem/domain';

/**
 * Tâche quotidienne côté serveur (Edge Function « maintenance »), appelée par pg_cron
 * (public.run_daily_maintenance, via pg_net) avec le jeton du Vault, jamais par l'app.
 *
 * Supprime, pour tous les utilisateurs, les photos de repas de plus de 30 jours qui n'ont pas
 * été gardées : fichier du Storage effacé par l'API, analyse marquée « photo supprimée ». Les
 * repas déjà notés au journal ne changent pas. Les tâches purement SQL (alertes périmées,
 * documents non envoyés) tournent dans la base.
 */
export interface MaintenanceEnv {
  supabaseUrl: string;
  serviceRoleKey: string;
  disabled: boolean;
}

export function maintenanceEnvFrom(get: (k: string) => string | undefined): MaintenanceEnv {
  return {
    supabaseUrl: get('SUPABASE_URL') ?? '',
    serviceRoleKey: get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    disabled: get('MAINTENANCE_DISABLED') === 'true',
  };
}

export interface MaintenanceDeps {
  env: MaintenanceEnv;
  createServiceClient?: () => SupabaseClient;
  now?: () => Date;
  /** Taille d'un lot et nombre de lots au plus par appel (le reste passe le lendemain). */
  batchSize?: number | undefined;
  maxBatches?: number | undefined;
}

export interface MaintenanceResult {
  photos_deleted: number;
  /** Vrai si des photos restent à supprimer (lots épuisés). */
  more: boolean;
}

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

export function createMaintenanceHandler(deps: MaintenanceDeps) {
  const { env } = deps;
  const now = deps.now ?? (() => new Date());
  const batchSize = deps.batchSize ?? 200;
  const maxBatches = deps.maxBatches ?? 10;
  const serviceClient =
    deps.createServiceClient ??
    (() => createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false } }));

  return async (req: Request): Promise<Response> => {
    if (req.method !== 'POST') return reply(405, { error: { code: 'METHOD_NOT_ALLOWED' } });
    const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get('Authorization') ?? '')?.[1] ?? '';
    if (!token) return reply(401, { error: { code: 'UNAUTHENTICATED' } });

    const service = serviceClient();
    const { data: valid, error: tokenError } = await service.rpc('verify_maintenance_token', {
      p_token: token,
    });
    if (tokenError || valid !== true) return reply(401, { error: { code: 'UNAUTHENTICATED' } });
    if (env.disabled) return reply(200, { disabled: true });

    const cutoff = new Date(now().getTime() - MEAL_PHOTO_RETENTION_DAYS * 86_400_000).toISOString();
    let deleted = 0;
    let more = false;
    try {
      for (let i = 0; i < maxBatches; i++) {
        const { data, error } = await service
          .from('meal_photo_analyses')
          .select('id, photo_path')
          .eq('keep_photo', false)
          .lt('created_at', cutoff)
          .not('photo_path', 'is', null)
          .limit(batchSize);
        if (error) throw error;
        const rows = ((data ?? []) as { id: string; photo_path: string | null }[]).filter(
          (r): r is { id: string; photo_path: string } => !!r.photo_path,
        );
        if (!rows.length) break;
        const { error: removeError } = await service.storage
          .from(MEAL_PHOTO_BUCKET)
          .remove(rows.map((r) => r.photo_path));
        if (removeError) throw removeError;
        const { error: updateError } = await service
          .from('meal_photo_analyses')
          .update({ photo_path: null, photo_deleted_at: now().toISOString() })
          .in(
            'id',
            rows.map((r) => r.id),
          );
        if (updateError) throw updateError;
        deleted += rows.length;
        more = rows.length === batchSize && i === maxBatches - 1;
        if (rows.length < batchSize) break;
      }
    } catch (e) {
      console.error('maintenance photo purge failed', e instanceof Error ? e.message : e);
      return reply(500, { error: { code: 'INTERNAL_ERROR' }, photos_deleted: deleted });
    }
    console.log(`maintenance: ${deleted} photo(s) supprimée(s)${more ? ', reste à faire' : ''}`);
    return reply(200, { photos_deleted: deleted, more } satisfies MaintenanceResult);
  };
}
