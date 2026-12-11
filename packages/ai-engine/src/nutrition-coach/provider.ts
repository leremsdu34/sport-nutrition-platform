import { createAnthropicModel } from './anthropic';
import { createGeminiModel } from './gemini';
import type { ModelCall } from './loop';

/**
 * Fournisseur du modèle, choisi par configuration (COACH_PROVIDER) : Gemini (offre gratuite
 * Google AI Studio) pour démarrer, Claude (Anthropic) quand l'offre payante est choisie.
 * Prompt, outils, contrôles et évaluation sont communs.
 */
export const COACH_PROVIDERS = ['gemini', 'anthropic'] as const;
export type CoachProvider = (typeof COACH_PROVIDERS)[number];

export const PROVIDER_KEY_ENV: Record<CoachProvider, string> = {
  gemini: 'GEMINI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
};

export function createModel(
  provider: CoachProvider,
  apiKey: string,
  model?: string | null,
  /** Gemini : modèles de repli si le premier est surchargé (GEMINI_FALLBACK_MODELS). */
  fallbacks?: readonly string[] | null,
  /** Gemini : plafond de réflexion (null : réflexion par défaut du modèle). */
  gemini: { thinkingBudget?: number | null } = {},
): ModelCall {
  return provider === 'anthropic'
    ? createAnthropicModel(apiKey, model ? { model } : {})
    : createGeminiModel(apiKey, {
        ...(model ? { model } : {}),
        ...(fallbacks ? { fallbacks } : {}),
        ...gemini,
      });
}

/** Fournisseur demandé, sinon celui dont la clé est présente (Gemini d'abord). */
export function resolveProvider(get: (k: string) => string | undefined): {
  provider: CoachProvider;
  apiKey: string | null;
} {
  const asked = get('COACH_PROVIDER');
  const provider: CoachProvider =
    asked === 'anthropic' || asked === 'gemini'
      ? asked
      : get('GEMINI_API_KEY')
        ? 'gemini'
        : get('ANTHROPIC_API_KEY')
          ? 'anthropic'
          : 'gemini';
  return { provider, apiKey: get(PROVIDER_KEY_ENV[provider]) || null };
}

/** Liste « a,b,c » d'une variable d'environnement, ou null si absente ou vide. */
export function modelList(raw: string | undefined): string[] | null {
  const list = (raw ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  return list.length ? list : null;
}
