import { ModelError, type ModelCall } from '../nutrition-coach/loop';
import { createCompatibleModel, type LightProvider } from './openai-compatible';

/**
 * Modèles du coach léger, essayés dans l'ordre. Chaque offre gratuite a son propre quota (Groq :
 * par modèle, 8 000 jetons par minute ; Cloudflare : 10 000 « neurones » par jour) : un modèle
 * épuisé ou en panne laisse la place au suivant, et le coach complet reste le dernier recours.
 */
export interface LightModelRef {
  provider: LightProvider;
  model: string;
}

/** Ordre retenu d'après l'évaluation du 01/01/2027 (docs/product/coach-leger.md). */
export const LIGHT_MODELS: readonly LightModelRef[] = [
  { provider: 'cloudflare', model: '@cf/google/gemma-4-26b-a4b-it' },
  { provider: 'groq', model: 'qwen/qwen3.8-27b' },
];

export interface LightKeys {
  groqKey: string | null;
  cloudflareToken: string | null;
  cloudflareAccount: string | null;
}

/** Réglages du coach léger ; null : désactivé (retour arrière), tout passe par le coach complet. */
export interface LightEnv extends LightKeys {
  models: readonly LightModelRef[];
}

/** « groq:modèle,cloudflare:modèle » (COACH_LIGHT_MODELS), sinon la liste par défaut. */
export function parseLightModels(raw: string | undefined): readonly LightModelRef[] {
  const list = (raw ?? '').split(',').flatMap((x): LightModelRef[] => {
    const [, provider, model] = /^\s*(groq|cloudflare):(\S+)\s*$/.exec(x) ?? [];
    return provider && model ? [{ provider: provider as LightProvider, model }] : [];
  });
  return list.length ? list : LIGHT_MODELS;
}

/** COACH_LIGHT=true et au moins une clé : coach léger actif. Sinon null. */
export function lightEnvFrom(get: (k: string) => string | undefined): LightEnv | null {
  if (get('COACH_LIGHT') !== 'true') return null;
  const keys: LightKeys = {
    groqKey: get('GROQ_API_KEY') || null,
    cloudflareToken: get('CLOUDFLARE_API_TOKEN') || null,
    cloudflareAccount: get('CLOUDFLARE_ACCOUNT_ID') || null,
  };
  const models = parseLightModels(get('COACH_LIGHT_MODELS')).filter((m) =>
    m.provider === 'groq' ? keys.groqKey : keys.cloudflareToken && keys.cloudflareAccount,
  );
  return models.length ? { ...keys, models } : null;
}

/** Modèles écartés jusqu'à une date (quota atteint), gardés tant que la fonction reste active. */
const paused = new Map<string, number>();
const PAUSE_MS = { quota: 60_000, error: 5 * 60_000 };
export const resetLightPauses = () => paused.clear();

/** Attente maximale du début de la réponse, puis entre deux fragments : au-delà, modèle suivant. */
const TIMEOUTS = { timeoutMs: 12_000, idleTimeoutMs: 10_000 };

export function createLightModel(
  env: LightEnv,
  opts: { fetcher?: typeof fetch; now?: () => number } = {},
): ModelCall {
  const now = opts.now ?? Date.now;
  const calls = env.models.map((m) => ({
    id: `${m.provider}:${m.model}`,
    // Qwen gratuit sur Groq : 1 000 jetons de réponse par minute, réservés dès la demande.
    maxTokens: m.provider === 'groq' && /qwen/.test(m.model) ? 900 : Infinity,
    call: createCompatibleModel({
      provider: m.provider,
      model: m.model,
      apiKey: (m.provider === 'groq' ? env.groqKey : env.cloudflareToken) ?? '',
      ...(env.cloudflareAccount ? { accountId: env.cloudflareAccount } : {}),
      ...(opts.fetcher ? { fetcher: opts.fetcher } : {}),
      ...TIMEOUTS,
    }),
  }));
  return async (req, onText) => {
    let last: unknown = new ModelError('Modèles légers au repos (quota atteint)', 429);
    for (const { id, call, maxTokens } of calls) {
      if ((paused.get(id) ?? 0) > now()) continue;
      let text = '';
      try {
        const res = await call({ ...req, maxTokens: Math.min(req.maxTokens, maxTokens) }, (d) => {
          text += d;
        });
        onText(text);
        return res;
      } catch (e) {
        last = e;
        const status = e instanceof ModelError ? e.status : 0;
        // 400 et 413 : requête refusée par ce modèle (outil mal formé, trop longue), pas une panne.
        if (status === 429) paused.set(id, now() + PAUSE_MS.quota);
        else if (status !== 400 && status !== 413) paused.set(id, now() + PAUSE_MS.error);
        console.error('coach léger', id, e instanceof Error ? e.message.slice(0, 200) : e);
      }
    }
    throw last;
  };
}
