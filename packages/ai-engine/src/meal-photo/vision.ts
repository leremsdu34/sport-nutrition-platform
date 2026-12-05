import Anthropic, { APIError } from '@anthropic-ai/sdk';
import { ModelError } from '../nutrition-coach/loop';
import { toGeminiSchema } from '../nutrition-coach/gemini';
import type { CoachProvider } from '../nutrition-coach/provider';
import { MEAL_PHOTO_OUTPUT_SCHEMA, MEAL_PHOTO_SYSTEM, MEAL_PHOTO_USER_TEXT } from './prompt';

/**
 * Appel « vision » du fournisseur d'IA : une image, une consigne, une réponse JSON. Même règle
 * que les coachs : Gemini (offre gratuite) pour démarrer, Claude interchangeable par
 * configuration (COACH_PROVIDER). La réponse reste une donnée non fiable, revalidée par Zod.
 */
export interface VisionRequest {
  /** Absente : consigne texte seule (estimation d'un aliment à partir de son nom). */
  imageBase64?: string;
  /** Image (JPEG, PNG, WebP) ou PDF. */
  mime?: string;
  /** Consigne, texte et schéma de sortie ; par défaut ceux de la photo de repas. */
  prompt?: VisionPrompt;
}
export interface VisionPrompt {
  system: string;
  userText: string;
  schema: unknown;
  maxOutputTokens?: number;
  timeoutMs?: number;
}
const MEAL_PROMPT: VisionPrompt = {
  system: MEAL_PHOTO_SYSTEM,
  userText: MEAL_PHOTO_USER_TEXT,
  schema: MEAL_PHOTO_OUTPUT_SCHEMA,
};
export interface VisionResult {
  /** Objet JSON renvoyé par le modèle (non validé), ou null si illisible. */
  json: unknown;
  /** Refus du fournisseur (sécurité). */
  refused: boolean;
  model: string;
  usage: { input: number; output: number };
}
export type VisionCall = (req: VisionRequest) => Promise<VisionResult>;

/** Flash-Lite d'abord (Flash est souvent surchargé sur l'offre gratuite), puis Flash. */
export const GEMINI_PHOTO_MODEL = 'gemini-flash-lite-latest';
export const GEMINI_PHOTO_FALLBACKS: readonly string[] = ['gemini-flash-latest'];
export const CLAUDE_PHOTO_MODEL = 'claude-sonnet-5-5';
const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const REFUSALS = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'IMAGE_SAFETY']);

/** Premier objet JSON d'un texte (le modèle peut l'entourer de ```json). */
export function extractJson(text: string): unknown {
  const t = text.trim();
  try {
    return JSON.parse(t);
  } catch {
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(t.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

interface GeminiVisionResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  modelVersion?: string;
}

export function createGeminiVision(
  apiKey: string,
  opts: {
    model?: string;
    fallbacks?: readonly string[];
    timeoutMs?: number;
    fetch?: typeof fetch;
    retryDelayMs?: number;
  } = {},
): VisionCall {
  const doFetch = opts.fetch ?? fetch;
  const chain = [...new Set([opts.model ?? GEMINI_PHOTO_MODEL, ...(opts.fallbacks ?? GEMINI_PHOTO_FALLBACKS)])];
  const delay = opts.retryDelayMs ?? 800;
  return async ({ imageBase64, mime, prompt = MEAL_PROMPT }) => {
    const body = JSON.stringify({
      systemInstruction: { parts: [{ text: prompt.system }] },
      contents: [
        {
          role: 'user',
          parts: [
            ...(imageBase64 && mime ? [{ inlineData: { mimeType: mime, data: imageBase64 } }] : []),
            { text: prompt.userText },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: toGeminiSchema(prompt.schema),
        temperature: 0.2,
        maxOutputTokens: prompt.maxOutputTokens ?? 4096,
      },
    });
    let failure: { status: number; detail: string } | null = null;
    for (const model of chain) {
      for (let attempt = 0; attempt < 2; attempt++) {
        let res: Response;
        try {
          res = await doFetch(`${BASE}/models/${encodeURIComponent(model)}:generateContent`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            body,
            signal: AbortSignal.timeout(prompt.timeoutMs ?? opts.timeoutMs ?? 45_000),
          });
        } catch (e) {
          failure = { status: 504, detail: e instanceof Error ? e.message : String(e) };
          break;
        }
        if (res.ok) {
          const data = (await res.json()) as GeminiVisionResponse;
          const cand = data.candidates?.[0];
          const text = (cand?.content?.parts ?? [])
            .filter((p) => p.text && !p.thought)
            .map((p) => p.text)
            .join('');
          const u = data.usageMetadata ?? {};
          return {
            json: text ? extractJson(text) : null,
            refused: !!data.promptFeedback?.blockReason || REFUSALS.has(cand?.finishReason ?? ''),
            model: data.modelVersion ?? model,
            usage: {
              input: u.promptTokenCount ?? 0,
              output: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
            },
          };
        }
        let detail = '';
        try {
          detail = ((await res.json()) as { error?: { message?: string } })?.error?.message ?? '';
        } catch {
          // corps illisible
        }
        failure = { status: res.status, detail };
        if (res.status !== 503 && res.status !== 500) break;
        if (attempt === 0 && delay) await new Promise((r) => setTimeout(r, delay));
      }
      if (!failure || ![429, 404, 500, 503, 504].includes(failure.status)) break;
      console.warn('gemini photo fallback', model, failure.status);
    }
    const f = failure ?? { status: 500, detail: '' };
    throw new ModelError(`Gemini ${f.status}${f.detail ? ` : ${f.detail}` : ''}`, f.status);
  };
}

/** Claude (offre payante), même consigne ; le schéma est rappelé dans le message. */
export function createAnthropicVision(
  apiKey: string,
  opts: { model?: string; timeoutMs?: number } = {},
): VisionCall {
  const client = new Anthropic({ apiKey, timeout: opts.timeoutMs ?? 60_000, maxRetries: 2 });
  return async ({ imageBase64, mime, prompt = MEAL_PROMPT }) => {
    try {
      const file = !imageBase64
        ? null
        : mime === 'application/pdf'
          ? ({
              type: 'document',
              source: { type: 'base64', media_type: 'application/pdf', data: imageBase64 },
            } as const)
          : ({
              type: 'image',
              source: {
                type: 'base64',
                media_type: mime as 'image/jpeg' | 'image/png' | 'image/webp',
                data: imageBase64,
              },
            } as const);
      const msg = await client.messages.create({
        model: opts.model ?? CLAUDE_PHOTO_MODEL,
        max_tokens: prompt.maxOutputTokens ?? 4096,
        system: prompt.system,
        messages: [
          {
            role: 'user',
            content: [
              ...(file ? [file] : []),
              {
                type: 'text',
                text: `${prompt.userText}\nSchéma : ${JSON.stringify(prompt.schema)}`,
              },
            ],
          },
        ],
      });
      const text = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
      return {
        json: text ? extractJson(text) : null,
        refused: msg.stop_reason === 'refusal',
        model: msg.model,
        usage: { input: msg.usage.input_tokens, output: msg.usage.output_tokens },
      };
    } catch (e) {
      if (e instanceof APIError) throw new ModelError(e.message, e.status ?? 500);
      throw e;
    }
  };
}

export function createVision(
  provider: CoachProvider,
  apiKey: string,
  model?: string | null,
  fallbacks?: readonly string[] | null,
): VisionCall {
  return provider === 'anthropic'
    ? createAnthropicVision(apiKey, model ? { model } : {})
    : createGeminiVision(apiKey, { ...(model ? { model } : {}), ...(fallbacks ? { fallbacks } : {}) });
}
