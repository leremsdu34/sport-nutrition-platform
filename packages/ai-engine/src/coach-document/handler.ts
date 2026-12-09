import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { TandemClient } from '@tandem/api-client';
import {
  COACH_DOCUMENT_MAX_BYTES,
  COACH_DOCUMENT_MAX_CHARS,
  COACH_DOCUMENT_TEXT_TYPES,
  COACH_DOCUMENT_UNSENT_HOURS,
  type CoachDocumentErrorCode,
  type CoachDocumentMime,
  type Database,
} from '@tandem/domain';
import {
  coachDocumentModelOutputSchema,
  coachDocumentRequestSchema,
  type CoachDocumentRequest,
} from '@tandem/validation';
import { imageMatchesMime } from '../meal-photo/handler';
import { createVision, type VisionCall, type VisionResult } from '../meal-photo/vision';
import { ModelError } from '../nutrition-coach/loop';
import { allowOriginHeader, parseAllowedOrigins } from '../nutrition-coach/origins';
import { modelList, resolveProvider, type CoachProvider } from '../nutrition-coach/provider';
import {
  COACH_DOCUMENT_OUTPUT_SCHEMA,
  COACH_DOCUMENT_PROMPT,
  COACH_DOCUMENT_SYSTEM,
  COACH_DOCUMENT_USER_TEXT,
} from './prompt';
import { withIntervalAnalysis } from './intervals';

/**
 * Import d'un document pour le coach (Edge Function coach-document), testable sous Node :
 *  1. contrôles : session, consentement « coach IA », interrupteur et clé, quota du jour, type
 *     et contenu du fichier ;
 *  2. lecture : texte tel quel (fichier texte) ou transcription par le modèle (PDF, image) ;
 *  3. enregistrement du texte seul (le fichier n'est pas conservé), pas encore rattaché à une
 *     conversation : il le sera à l'envoi du message ;
 *  4. effacement des documents importés mais jamais envoyés depuis 24 heures.
 */
export interface CoachDocumentEnv {
  supabaseUrl: string;
  anonKey: string;
  serviceRoleKey: string;
  provider: CoachProvider;
  apiKey: string | null;
  /** DOCUMENT_MODEL : modèle imposé, sinon Flash-Lite (Gemini) ou Sonnet (Claude). */
  model: string | null;
  fallbackModels: readonly string[] | null;
  disabled: boolean;
  dailyLimit: number;
  allowedOrigins: readonly string[];
}

export const COACH_DOCUMENT_DEFAULT_DAILY_LIMIT = 20;

export function coachDocumentEnvFrom(get: (k: string) => string | undefined): CoachDocumentEnv {
  const limit = Number(get('DOCUMENT_DAILY_LIMIT'));
  return {
    supabaseUrl: get('SUPABASE_URL') ?? '',
    anonKey: get('SUPABASE_ANON_KEY') ?? '',
    serviceRoleKey: get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    ...resolveProvider(get),
    model: get('DOCUMENT_MODEL') || null,
    fallbackModels: modelList(get('DOCUMENT_FALLBACK_MODELS')),
    disabled: get('COACH_DISABLED') === 'true',
    dailyLimit:
      Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : COACH_DOCUMENT_DEFAULT_DAILY_LIMIT,
    allowedOrigins: parseAllowedOrigins(get('ALLOWED_ORIGINS')),
  };
}

export interface CoachDocumentDeps {
  env: CoachDocumentEnv;
  createVision?: (env: CoachDocumentEnv) => VisionCall;
  createUserClient?: (authorization: string) => TandemClient;
  createServiceClient?: () => SupabaseClient;
  now?: () => Date;
}

const MESSAGES: Record<CoachDocumentErrorCode, string> = {
  UNAUTHENTICATED: 'Connecte-toi pour envoyer un document au coach.',
  CONSENT_REQUIRED: 'Active le coach IA dans Profil > Confidentialité pour lui envoyer un document.',
  COACH_UNAVAILABLE: 'La lecture des documents est indisponible pour le moment.',
  DAILY_LIMIT: 'Tu as atteint la limite de documents du jour. Réessaie demain.',
  PROVIDER_LIMIT: 'La lecture des documents a atteint sa limite pour le moment. Réessaie un peu plus tard.',
  VALIDATION_ERROR: 'Document non pris en charge : PDF, image (JPEG, PNG, WebP) ou texte, 5 Mo au plus.',
  UNREADABLE: 'Ce document est illisible ou vide. Essaie une version plus nette ou un autre format.',
  REFUSED: 'Ce document ne peut pas être lu.',
  UPSTREAM_ERROR: 'La lecture du document n’a pas abouti. Réessaie dans un instant.',
  INTERNAL_ERROR: 'Une erreur est survenue.',
};

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Le contenu correspond-il au type annoncé ? (texte : UTF-8 valide, sans octet nul). */
export function documentMatchesMime(bytes: Uint8Array, mime: CoachDocumentMime): boolean {
  if (mime === 'application/pdf')
    return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  if (mime.startsWith('image/')) return imageMatchesMime(bytes, mime);
  if (bytes.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

/** Texte borné à COACH_DOCUMENT_MAX_CHARS (coupé sur une fin de ligne si possible). */
export function boundText(text: string): { content: string; truncated: boolean } {
  const t = text.replace(/\r\n/g, '\n').split(String.fromCharCode(0)).join('').trim();
  if (t.length <= COACH_DOCUMENT_MAX_CHARS) return { content: t, truncated: false };
  const cut = t.slice(0, COACH_DOCUMENT_MAX_CHARS);
  const nl = cut.lastIndexOf('\n');
  return { content: nl > COACH_DOCUMENT_MAX_CHARS * 0.8 ? cut.slice(0, nl) : cut, truncated: true };
}

export function createCoachDocumentHandler(deps: CoachDocumentDeps) {
  const { env } = deps;
  const now = deps.now ?? (() => new Date());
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
  const fail = (req: Request, status: number, code: CoachDocumentErrorCode) =>
    reply(req, status, { error: { code, message: MESSAGES[code] } });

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
    if (length > COACH_DOCUMENT_MAX_BYTES * 1.4 + 4096) return fail(req, 413, 'VALIDATION_ERROR');
    let body: CoachDocumentRequest;
    try {
      const parsed = coachDocumentRequestSchema.safeParse(await req.json());
      if (!parsed.success) return fail(req, 400, 'VALIDATION_ERROR');
      body = parsed.data;
    } catch {
      return fail(req, 400, 'VALIDATION_ERROR');
    }
    let bytes: Uint8Array;
    try {
      bytes = decodeBase64(body.data_base64);
    } catch {
      return fail(req, 400, 'VALIDATION_ERROR');
    }
    if (!bytes.length || bytes.length > COACH_DOCUMENT_MAX_BYTES || !documentMatchesMime(bytes, body.mime))
      return fail(req, 400, 'VALIDATION_ERROR');

    const { data: consent } = await client.rpc('has_consent', { p_type: 'ai_coach' });
    if (consent !== true) return fail(req, 403, 'CONSENT_REQUIRED');
    const isText = COACH_DOCUMENT_TEXT_TYPES.includes(body.mime);
    if (env.disabled || (!isText && !env.apiKey)) return fail(req, 503, 'COACH_UNAVAILABLE');

    const service = serviceClient();
    const at = now();
    const dayStart = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate())).toISOString();
    const { count: todayCount } = await service
      .from('ai_usage')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('coach', 'document')
      .gte('created_at', dayStart);
    if ((todayCount ?? 0) >= env.dailyLimit) return fail(req, 429, 'DAILY_LIMIT');

    const usage = (result: VisionResult | null, outcome: 'complete' | 'error' | 'refused' | 'limit') =>
      service.from('ai_usage').insert({
        user_id: userId,
        coach: 'document',
        model: (result?.model ?? (isText ? 'none' : 'unknown')).slice(0, 64),
        prompt_version: COACH_DOCUMENT_PROMPT.version,
        requests: result ? 1 : 0,
        input_tokens: result?.usage.input ?? 0,
        output_tokens: result?.usage.output ?? 0,
        outcome,
      });

    // 2. Lecture.
    let reading: { kind: string; title: string | null; summary: string | null; text: string; model: string | null };
    if (isText) {
      reading = {
        kind: 'other',
        title: body.name.replace(/\.[a-z0-9]{1,5}$/i, '').slice(0, 120) || null,
        summary: null,
        text: new TextDecoder('utf-8').decode(bytes),
        model: null,
      };
      await usage(null, 'complete');
    } else {
      const apiKey = env.apiKey as string;
      const vision = (
        deps.createVision ??
        ((e: CoachDocumentEnv) =>
          createVision(e.provider, apiKey, e.model ?? null, e.fallbackModels))
      )(env);
      let result: VisionResult;
      try {
        result = await vision({
          imageBase64: body.data_base64,
          mime: body.mime,
          prompt: {
            system: COACH_DOCUMENT_SYSTEM,
            userText: COACH_DOCUMENT_USER_TEXT,
            schema: COACH_DOCUMENT_OUTPUT_SCHEMA,
            maxOutputTokens: 16_000,
            timeoutMs: 60_000,
          },
        });
      } catch (e) {
        console.error('coach document reading failed', e instanceof Error ? e.message : e);
        const limited = e instanceof ModelError && e.status === 429;
        await usage(null, limited ? 'limit' : 'error');
        return fail(req, limited ? 429 : 502, limited ? 'PROVIDER_LIMIT' : 'UPSTREAM_ERROR');
      }
      if (result.refused) {
        await usage(result, 'refused');
        return fail(req, 422, 'REFUSED');
      }
      const parsed = coachDocumentModelOutputSchema.safeParse(result.json ?? {});
      if (result.json === null || !parsed.success) {
        await usage(result, 'error');
        return fail(req, 502, 'UPSTREAM_ERROR');
      }
      await usage(result, 'complete');
      const out = parsed.data;
      if (!out.readable || !out.text) return fail(req, 422, 'UNREADABLE');
      reading = {
        kind: out.kind,
        title: out.title || null,
        summary: out.summary || null,
        text: out.text,
        model: result.model.slice(0, 64),
      };
    }
    // Tableau des intervalles d'une séance : calculs exacts de l'application joints au texte.
    const { content, truncated } = boundText(withIntervalAnalysis(reading.text));
    if (!content) return fail(req, 422, 'UNREADABLE');

    // 3. Texte seul, en attente d'envoi.
    const { data: row, error } = await service
      .from('coach_documents')
      .insert({
        user_id: userId,
        coach: body.coach,
        name: body.name,
        mime: body.mime,
        size_bytes: bytes.length,
        kind: reading.kind,
        title: reading.title,
        summary: reading.summary,
        content,
        truncated,
        model: reading.model,
        prompt_version: isText ? null : COACH_DOCUMENT_PROMPT.version,
      })
      .select('id, coach, name, mime, size_bytes, kind, title, summary, truncated, created_at')
      .single();
    if (error || !row) {
      console.error('coach document insert failed', error?.code ?? 'no-row', error?.message);
      return fail(req, 500, 'INTERNAL_ERROR');
    }
    await service.from('audit_logs').insert({
      user_id: userId,
      actor: `coach.${body.coach}`,
      action: 'coach.document_read',
      target: (row as { id: string }).id,
      metadata: { mime: body.mime, chars: content.length, truncated },
    });

    // 4. Documents jamais envoyés : effacés après 24 heures.
    try {
      const cutoff = new Date(at.getTime() - COACH_DOCUMENT_UNSENT_HOURS * 3_600_000).toISOString();
      await service
        .from('coach_documents')
        .delete()
        .eq('user_id', userId)
        .is('conversation_id', null)
        .lt('created_at', cutoff);
    } catch (e) {
      console.error('coach document purge failed', e instanceof Error ? e.message : e);
    }

    return reply(req, 200, { document: row });
  };
}
