import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  ACCOUNT_DELETION_PHRASE,
  MEAL_PHOTO_BUCKET,
  RECENT_SIGN_IN_MINUTES,
  type PrivacyErrorCode,
} from '@tandem/domain';
import { allowOriginHeader, parseAllowedOrigins } from '../nutrition-coach/origins';

/**
 * Suppression du compte (RGPD art. 17), Edge Function « privacy ».
 *
 * L'utilisateur confirme en tapant la phrase et en redonnant son mot de passe juste avant :
 * le serveur vérifie la date de la dernière connexion (connexion récente exigée). Ensuite, avec
 * la clé serveur : la demande est tracée, les fichiers du Storage sont effacés (ils ne partent
 * pas avec la cascade), puis le compte Auth est supprimé, ce qui efface en cascade toutes les
 * tables liées au compte. Le journal d'audit garde une ligne anonyme « account.deleted ».
 * L'export (art. 15 et 20) est une RPC de la base (export_my_data), sans clé serveur.
 */
export interface PrivacyEnv {
  supabaseUrl: string;
  anonKey: string;
  serviceRoleKey: string;
  allowedOrigins: readonly string[];
  disabled: boolean;
}

export function privacyEnvFrom(get: (k: string) => string | undefined): PrivacyEnv {
  return {
    supabaseUrl: get('SUPABASE_URL') ?? '',
    anonKey: get('SUPABASE_ANON_KEY') ?? '',
    serviceRoleKey: get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    allowedOrigins: parseAllowedOrigins(get('ALLOWED_ORIGINS')),
    disabled: get('PRIVACY_DISABLED') === 'true',
  };
}

export interface CallerAccount {
  id: string;
  lastSignInAt: string | null;
}

/** Opérations avec la clé serveur, remplaçables en test. */
export interface AccountEraser {
  /** Trace la demande (privacy_requests, « processing ») et renvoie son identifiant. */
  openRequest(userId: string): Promise<string>;
  failRequest(requestId: string): Promise<void>;
  /** Efface tous les fichiers de l'utilisateur ; renvoie leur nombre. */
  removeFiles(userId: string): Promise<number>;
  /** Supprime le compte Auth : la base efface en cascade. */
  deleteUser(userId: string): Promise<void>;
  /** Ligne anonyme du journal d'audit, après la suppression. */
  logDeleted(metadata: Record<string, unknown>): Promise<void>;
}

export interface PrivacyDeps {
  env: PrivacyEnv;
  /** Compte de l'appelant d'après son jeton (null si le jeton est invalide). */
  getCaller?: (authorization: string) => Promise<CallerAccount | null>;
  createEraser?: () => AccountEraser;
  now?: () => Date;
}

const FILE_BUCKETS = [MEAL_PHOTO_BUCKET] as const;
const PAGE = 100;

export function createSupabaseEraser(service: SupabaseClient): AccountEraser {
  return {
    async openRequest(userId) {
      const { data, error } = await service
        .from('privacy_requests')
        .insert({ user_id: userId, kind: 'delete', status: 'processing' })
        .select('id')
        .single();
      if (error) throw error;
      return (data as { id: string }).id;
    },
    async failRequest(requestId) {
      await service.from('privacy_requests').update({ status: 'failed' }).eq('id', requestId);
    },
    async removeFiles(userId) {
      let removed = 0;
      for (const bucket of FILE_BUCKETS) {
        // Un dossier par utilisateur ; on relit la première page jusqu'à ce qu'elle soit vide.
        for (let i = 0; i < 100; i++) {
          const { data, error } = await service.storage.from(bucket).list(userId, { limit: PAGE });
          if (error) throw error;
          const paths = (data ?? []).map((f) => `${userId}/${f.name}`);
          if (!paths.length) break;
          const { error: removeError } = await service.storage.from(bucket).remove(paths);
          if (removeError) throw removeError;
          removed += paths.length;
          if (paths.length < PAGE) break;
        }
      }
      return removed;
    },
    async deleteUser(userId) {
      const { error } = await service.auth.admin.deleteUser(userId);
      if (error) throw error;
    },
    async logDeleted(metadata) {
      await service
        .from('audit_logs')
        .insert({ user_id: null, actor: 'user', action: 'account.deleted', metadata });
    },
  };
}

export function createPrivacyHandler(deps: PrivacyDeps) {
  const { env } = deps;
  const now = deps.now ?? (() => new Date());
  const getCaller =
    deps.getCaller ??
    (async (authorization: string): Promise<CallerAccount | null> => {
      const client = createClient(env.supabaseUrl, env.anonKey, {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false },
      });
      const { data, error } = await client.auth.getUser();
      if (error || !data.user) return null;
      return { id: data.user.id, lastSignInAt: data.user.last_sign_in_at ?? null };
    });
  const createEraser =
    deps.createEraser ??
    (() =>
      createSupabaseEraser(
        createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false } }),
      ));

  const cors = (req: Request): Record<string, string> => ({
    'Access-Control-Allow-Origin': allowOriginHeader(
      req.headers.get('origin') ?? '',
      env.allowedOrigins,
    ),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  });
  const json = (req: Request, status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors(req), 'Content-Type': 'application/json' },
    });
  const fail = (req: Request, status: number, code: PrivacyErrorCode, message: string) =>
    json(req, status, { error: { code, message } });

  return async function handle(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
    if (req.method !== 'POST')
      return fail(req, 405, 'VALIDATION_ERROR', 'Méthode non prise en charge.');
    const authorization = req.headers.get('Authorization');
    if (!authorization) return fail(req, 401, 'UNAUTHENTICATED', 'Authentification requise.');
    const caller = await getCaller(authorization);
    if (!caller) return fail(req, 401, 'UNAUTHENTICATED', 'Session invalide.');

    let body: { action?: unknown; confirm?: unknown };
    try {
      body = (await req.json()) as typeof body;
    } catch {
      return fail(req, 400, 'VALIDATION_ERROR', 'Requête invalide.');
    }
    if (body?.action !== 'delete_account')
      return fail(req, 400, 'VALIDATION_ERROR', 'Action inconnue.');
    if (body.confirm !== ACCOUNT_DELETION_PHRASE)
      return fail(req, 400, 'VALIDATION_ERROR', `Tape ${ACCOUNT_DELETION_PHRASE} pour confirmer.`);
    if (env.disabled)
      return fail(req, 503, 'SERVICE_DISABLED', 'La suppression est indisponible pour le moment.');

    const signedIn = caller.lastSignInAt ? Date.parse(caller.lastSignInAt) : NaN;
    if (!(now().getTime() - signedIn <= RECENT_SIGN_IN_MINUTES * 60_000))
      return fail(
        req,
        403,
        'REAUTHENTICATION_REQUIRED',
        'Confirme ton mot de passe juste avant de supprimer ton compte.',
      );

    const eraser = createEraser();
    let requestId: string | null = null;
    let files: number;
    try {
      requestId = await eraser.openRequest(caller.id);
      files = await eraser.removeFiles(caller.id);
      await eraser.deleteUser(caller.id);
    } catch (e) {
      // Code Postgres/Storage ou message court, sans donnée personnelle.
      const err = e as { code?: string; message?: string };
      console.error('account deletion failed', err?.code ?? '', err?.message ?? String(e));
      if (requestId) await eraser.failRequest(requestId).catch(() => undefined);
      return fail(req, 500, 'INTERNAL_ERROR', 'La suppression a échoué. Réessaie plus tard.');
    }
    await eraser.logDeleted({ files_deleted: files }).catch(() => undefined);
    return json(req, 200, { deleted: true });
  };
}
