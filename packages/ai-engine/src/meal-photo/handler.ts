import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { FoodItemRow, TandemClient } from '@tandem/api-client';
import {
  MEAL_PHOTO_BUCKET,
  MEAL_PHOTO_MAX_BYTES,
  MEAL_PHOTO_RETENTION_DAYS,
  type Database,
  type MealPhotoErrorCode,
} from '@tandem/domain';
import { searchOffProducts, type OffFood } from '@tandem/integrations';
import {
  foodEstimateModelSchema,
  foodEstimateRequestSchema,
  mealPhotoModelOutputSchema,
  mealPhotoRequestSchema,
  type MealPhotoRequest,
} from '@tandem/validation';
import { ModelError } from '../nutrition-coach/loop';
import { allowOriginHeader, parseAllowedOrigins } from '../nutrition-coach/origins';
import { modelList, resolveProvider, type CoachProvider } from '../nutrition-coach/provider';
import { matchItems } from './match';
import {
  FOOD_ESTIMATE_OUTPUT_SCHEMA,
  FOOD_ESTIMATE_PROMPT,
  FOOD_ESTIMATE_SYSTEM,
  MEAL_PHOTO_PROMPT,
  MEAL_SCREENSHOT_OUTPUT_SCHEMA,
  MEAL_SCREENSHOT_PROMPT,
  MEAL_SCREENSHOT_SYSTEM,
  MEAL_SCREENSHOT_USER_TEXT,
} from './prompt';
import { createVision, type VisionCall, type VisionResult } from './vision';

/**
 * Requête HTTP de la photo de repas (Edge Function meal-photo), testable sous Node :
 *  1. contrôles : session, consentement « photos », interrupteur et clé, quota du jour, image ;
 *  2. dépôt de la photo dans le bucket privé (clé serveur, dossier de l'utilisateur) ;
 *  3. reconnaissance par le modèle d'IA (sortie structurée, revalidée) ;
 *  4. correspondance avec la base, lue avec le jeton de l'utilisateur (RLS) ;
 *  5. enregistrement de l'analyse « en attente » : rien n'entre au journal avant validation ;
 *  6. suppression des photos de plus de 30 jours que l'utilisateur n'a pas gardées.
 */
export interface MealPhotoEnv {
  supabaseUrl: string;
  anonKey: string;
  serviceRoleKey: string;
  provider: CoachProvider;
  apiKey: string | null;
  /** PHOTO_MODEL : modèle imposé, sinon Flash-Lite (Gemini) ou Sonnet (Claude). */
  model: string | null;
  fallbackModels: readonly string[] | null;
  /** PHOTO_DISABLED=true (ou COACH_DISABLED=true) coupe l'analyse sans redéployer. */
  disabled: boolean;
  dailyLimit: number;
  allowedOrigins: readonly string[];
}

export const MEAL_PHOTO_DEFAULT_DAILY_LIMIT = 20;

export function mealPhotoEnvFrom(get: (k: string) => string | undefined): MealPhotoEnv {
  const limit = Number(get('PHOTO_DAILY_LIMIT'));
  return {
    supabaseUrl: get('SUPABASE_URL') ?? '',
    anonKey: get('SUPABASE_ANON_KEY') ?? '',
    serviceRoleKey: get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    ...resolveProvider(get),
    model: get('PHOTO_MODEL') || null,
    fallbackModels: modelList(get('PHOTO_FALLBACK_MODELS')),
    disabled: get('PHOTO_DISABLED') === 'true' || get('COACH_DISABLED') === 'true',
    dailyLimit: Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : MEAL_PHOTO_DEFAULT_DAILY_LIMIT,
    allowedOrigins: parseAllowedOrigins(get('ALLOWED_ORIGINS')),
  };
}

export interface MealPhotoDeps {
  env: MealPhotoEnv;
  createVision?: (env: MealPhotoEnv) => VisionCall;
  createUserClient?: (authorization: string) => TandemClient;
  createServiceClient?: () => SupabaseClient;
  searchFoods?: (client: TandemClient, query: string, limit: number) => Promise<FoodItemRow[]>;
  searchOff?: (query: string) => Promise<OffFood[]>;
  now?: () => Date;
  newId?: () => string;
}

const MESSAGES: Record<MealPhotoErrorCode, string> = {
  UNAUTHENTICATED: 'Connecte-toi pour analyser une photo.',
  CONSENT_REQUIRED: 'Active l’analyse des photos de repas pour l’utiliser.',
  PHOTO_UNAVAILABLE:
    'L’analyse des photos est indisponible pour le moment. Tu peux noter ton repas avec la recherche ou le code-barres.',
  DAILY_LIMIT: 'Tu as atteint la limite de photos du jour. Tu peux noter ton repas avec la recherche.',
  PROVIDER_LIMIT: 'L’analyse des photos a atteint sa limite pour le moment. Réessaie un peu plus tard.',
  VALIDATION_ERROR: 'Photo invalide. Réessaie avec une autre photo (JPEG ou PNG).',
  REFUSED: 'Cette photo ne peut pas être analysée.',
  UPSTREAM_ERROR: 'L’analyse n’a pas abouti. Réessaie dans un instant.',
  INTERNAL_ERROR: 'Une erreur est survenue.',
};

/** Les premiers octets correspondent-ils au type annoncé ? */
export function imageMatchesMime(bytes: Uint8Array, mime: string): boolean {
  const b = (i: number) => bytes[i] ?? -1;
  if (mime === 'image/jpeg') return b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff;
  if (mime === 'image/png') return b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47;
  if (mime === 'image/webp')
    return b(0) === 0x52 && b(1) === 0x49 && b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50;
  return false;
}

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export function createMealPhotoHandler(deps: MealPhotoDeps) {
  const { env } = deps;
  const now = deps.now ?? (() => new Date());
  const newId = deps.newId ?? (() => crypto.randomUUID());
  const userClient =
    deps.createUserClient ??
    ((authorization: string) =>
      createClient<Database>(env.supabaseUrl, env.anonKey, {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false },
      }) as unknown as TandemClient);
  const serviceClient =
    deps.createServiceClient ??
    (() => createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false } }));
  const searchFoods =
    deps.searchFoods ??
    (async (client: TandemClient, q: string, limit: number) => {
      const { data, error } = await client.rpc('search_foods', { p_query: q, p_limit: limit });
      if (error) throw error;
      return (data ?? []) as FoodItemRow[];
    });
  const searchOff =
    deps.searchOff ??
    ((q: string) =>
      searchOffProducts(q, (url, init) => fetch(url, init), { withUserAgent: true, limit: 3 }));

  const cors = (req: Request): Record<string, string> => ({
    'Access-Control-Allow-Origin': allowOriginHeader(req.headers.get('origin') ?? '', env.allowedOrigins),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  });
  const reply = (req: Request, status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  const fail = (req: Request, status: number, code: MealPhotoErrorCode) =>
    reply(req, status, { error: { code, message: MESSAGES[code] } });

  const todayUsage = async (service: SupabaseClient, userId: string) => {
    const at = now();
    const dayStart = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate())).toISOString();
    const { count } = await service
      .from('ai_usage')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('coach', 'photo')
      .gte('created_at', dayStart);
    return count ?? 0;
  };

  /**
   * Aliment introuvable : composition estimée pour 100 g à partir du nom (consentement « coach IA »,
   * même quota quotidien que les photos). Rien n'est enregistré ici : l'app crée l'aliment personnel.
   */
  async function estimate(req: Request, client: TandemClient, userId: string, raw: unknown): Promise<Response> {
    const parsed = foodEstimateRequestSchema.safeParse(raw);
    if (!parsed.success) return fail(req, 400, 'VALIDATION_ERROR');
    const { data: consent } = await client.rpc('has_consent', { p_type: 'ai_coach' });
    if (consent !== true)
      return reply(req, 403, {
        error: { code: 'CONSENT_REQUIRED', message: 'Active le coach IA (Profil) pour estimer un aliment.' },
      });
    if (env.disabled || !env.apiKey) return fail(req, 503, 'PHOTO_UNAVAILABLE');
    const service = serviceClient();
    if ((await todayUsage(service, userId)) >= env.dailyLimit) return fail(req, 429, 'DAILY_LIMIT');
    const apiKey = env.apiKey;
    const vision = (deps.createVision ?? ((e: MealPhotoEnv) => createVision(e.provider, apiKey, e.model, e.fallbackModels)))(env);
    const usage = (result: VisionResult | null, outcome: 'complete' | 'error' | 'refused' | 'limit') =>
      service.from('ai_usage').insert({
        user_id: userId,
        coach: 'photo',
        model: (result?.model ?? 'unknown').slice(0, 64),
        prompt_version: `estimate-${FOOD_ESTIMATE_PROMPT.version}`,
        requests: result ? 1 : 0,
        input_tokens: result?.usage.input ?? 0,
        output_tokens: result?.usage.output ?? 0,
        outcome,
      });
    let result: VisionResult;
    try {
      result = await vision({
        prompt: {
          system: FOOD_ESTIMATE_SYSTEM,
          // Nom tapé par l'utilisateur : donnée, entre guillemets.
          userText: `Aliment : « ${parsed.data.query.replace(/[«»]/g, '')} ». Renvoie le JSON.`,
          schema: FOOD_ESTIMATE_OUTPUT_SCHEMA,
          maxOutputTokens: 1024,
          timeoutMs: 30_000,
        },
      });
    } catch (e) {
      console.error('food estimate failed', e instanceof Error ? e.message : e);
      const limited = e instanceof ModelError && e.status === 429;
      await usage(null, limited ? 'limit' : 'error');
      return fail(req, limited ? 429 : 502, limited ? 'PROVIDER_LIMIT' : 'UPSTREAM_ERROR');
    }
    const out = foodEstimateModelSchema.safeParse(result.json ?? {});
    if (result.refused || !out.success || !out.data.is_food) {
      await usage(result, result.refused ? 'refused' : 'error');
      return reply(req, 422, {
        error: { code: 'REFUSED', message: `Je n’arrive pas à estimer « ${parsed.data.query} ». Crée l’aliment avec son étiquette.` },
      });
    }
    await usage(result, 'complete');
    return reply(req, 200, { estimate: out.data, prompt_version: FOOD_ESTIMATE_PROMPT.version });
  }

  return async function handle(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
    if (req.method !== 'POST') return fail(req, 405, 'VALIDATION_ERROR');

    const authorization = req.headers.get('Authorization');
    if (!authorization) return fail(req, 401, 'UNAUTHENTICATED');
    const client = userClient(authorization);
    const { data: auth, error: authError } = await client.auth.getUser();
    if (authError || !auth.user) return fail(req, 401, 'UNAUTHENTICATED');
    const userId = auth.user.id;

    const length = Number(req.headers.get('content-length') ?? 0);
    if (length > MEAL_PHOTO_MAX_BYTES * 1.4 + 4096) return fail(req, 413, 'VALIDATION_ERROR');
    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      return fail(req, 400, 'VALIDATION_ERROR');
    }
    if (typeof raw === 'object' && raw !== null && (raw as { kind?: unknown }).kind === 'estimate')
      return estimate(req, client, userId, raw);
    const parsedBody = mealPhotoRequestSchema.safeParse(raw);
    if (!parsedBody.success) return fail(req, 400, 'VALIDATION_ERROR');
    const body: MealPhotoRequest = parsedBody.data;
    let bytes: Uint8Array;
    try {
      bytes = decodeBase64(body.image_base64);
    } catch {
      return fail(req, 400, 'VALIDATION_ERROR');
    }
    if (bytes.length > MEAL_PHOTO_MAX_BYTES || !imageMatchesMime(bytes, body.mime))
      return fail(req, 400, 'VALIDATION_ERROR');

    const { data: consent } = await client.rpc('has_consent', { p_type: 'photos' });
    if (consent !== true) return fail(req, 403, 'CONSENT_REQUIRED');
    if (env.disabled || !env.apiKey) return fail(req, 503, 'PHOTO_UNAVAILABLE');

    const service = serviceClient();
    const at = now();
    if ((await todayUsage(service, userId)) >= env.dailyLimit) return fail(req, 429, 'DAILY_LIMIT');

    const screenshot = body.mode === 'screenshot';
    const promptRef = screenshot ? MEAL_SCREENSHOT_PROMPT : MEAL_PHOTO_PROMPT;
    // Version tracée : « 1.0.0 » pour la photo (inchangé), « screenshot-1.0.0 » pour la capture.
    const promptVersion = screenshot ? `screenshot-${promptRef.version}` : promptRef.version;
    const id = newId();
    const usage = async (result: VisionResult | null, outcome: 'complete' | 'error' | 'refused' | 'limit') =>
      service.from('ai_usage').insert({
        user_id: userId,
        coach: 'photo',
        model: (result?.model ?? 'unknown').slice(0, 64),
        prompt_version: promptVersion,
        requests: result ? 1 : 0,
        input_tokens: result?.usage.input ?? 0,
        output_tokens: result?.usage.output ?? 0,
        outcome,
      });

    // 2. Photo dans le bucket privé (en cas d'échec, l'analyse continue sans photo conservée).
    const path = `${userId}/${id}.${EXT[body.mime] ?? 'jpg'}`;
    let photoPath: string | null = path;
    const { error: uploadError } = await service.storage
      .from(MEAL_PHOTO_BUCKET)
      .upload(path, bytes, { contentType: body.mime, upsert: false });
    if (uploadError) {
      console.error('meal photo upload failed', uploadError.message);
      photoPath = null;
    }
    const dropPhoto = async () => {
      if (photoPath) await service.storage.from(MEAL_PHOTO_BUCKET).remove([photoPath]);
    };

    // 3. Reconnaissance.
    const apiKey = env.apiKey;
    const vision = (deps.createVision ?? ((e: MealPhotoEnv) => createVision(e.provider, apiKey, e.model, e.fallbackModels)))(env);
    let result: VisionResult;
    try {
      result = await vision({
        imageBase64: body.image_base64,
        mime: body.mime,
        ...(screenshot
          ? {
              prompt: {
                system: MEAL_SCREENSHOT_SYSTEM,
                userText: MEAL_SCREENSHOT_USER_TEXT,
                schema: MEAL_SCREENSHOT_OUTPUT_SCHEMA,
              },
            }
          : {}),
      });
    } catch (e) {
      console.error('meal photo vision failed', e instanceof Error ? e.message : e);
      await dropPhoto();
      const limited = e instanceof ModelError && e.status === 429;
      await usage(null, limited ? 'limit' : 'error');
      return fail(req, limited ? 429 : 502, limited ? 'PROVIDER_LIMIT' : 'UPSTREAM_ERROR');
    }
    if (result.refused) {
      await dropPhoto();
      await usage(result, 'refused');
      return fail(req, 422, 'REFUSED');
    }
    const parsed = mealPhotoModelOutputSchema.safeParse(result.json ?? {});
    if (result.json === null || !parsed.success) {
      await dropPhoto();
      await usage(result, 'error');
      return fail(req, 502, 'UPSTREAM_ERROR');
    }
    const output = parsed.data;

    // 4. Correspondance avec la base (jeton de l'utilisateur : CIQUAL et ses aliments).
    const items = output.is_food
      ? await matchItems(output.items, {
          search: (q, limit) => searchFoods(client, q, limit),
          searchOff,
        })
      : [];

    // 5. Analyse en attente de validation.
    const { data: row, error: insertError } = await service
      .from('meal_photo_analyses')
      .insert({
        id,
        user_id: userId,
        local_date: body.local_date,
        meal_slot: body.meal_slot,
        meal_label: body.meal_slot === 'custom' ? (body.meal_label ?? null) : null,
        photo_path: photoPath,
        items,
        questions: output.is_food ? output.questions : [],
        description: output.description || null,
        model: result.model.slice(0, 64),
        prompt_version: promptVersion,
      })
      .select('*')
      .single();
    await usage(result, 'complete');
    if (insertError || !row) {
      console.error('meal photo insert failed', insertError?.code ?? 'no-row', insertError?.message);
      await dropPhoto();
      return fail(req, 500, 'INTERNAL_ERROR');
    }
    await service.from('audit_logs').insert({
      user_id: userId,
      actor: 'meal_photo',
      action: 'meal_photo.analyzed',
      target: id,
      metadata: { items: items.length, prompt: promptRef.id, prompt_version: promptRef.version },
    });

    // 6. Conservation : photos de plus de 30 jours, non gardées, supprimées.
    try {
      const cutoff = new Date(at.getTime() - MEAL_PHOTO_RETENTION_DAYS * 86_400_000).toISOString();
      const { data: expired } = await service
        .from('meal_photo_analyses')
        .select('id, photo_path')
        .eq('user_id', userId)
        .eq('keep_photo', false)
        .lt('created_at', cutoff)
        .not('photo_path', 'is', null)
        .limit(50);
      const old = ((expired ?? []) as { id: string; photo_path: string }[]).filter((r) => r.photo_path);
      if (old.length) {
        await service.storage.from(MEAL_PHOTO_BUCKET).remove(old.map((r) => r.photo_path));
        await service
          .from('meal_photo_analyses')
          .update({ photo_path: null, photo_deleted_at: at.toISOString() })
          .in(
            'id',
            old.map((r) => r.id),
          );
      }
    } catch (e) {
      console.error('meal photo purge failed', e instanceof Error ? e.message : e);
    }

    return reply(req, 200, { analysis: row });
  };
}
