import {
  ModelError,
  type AssistantBlock,
  type ModelCall,
  type StopReason,
  type TurnMessage,
} from './loop';
import type { ToolDefinition } from './tools';

/**
 * Gemini (Google AI Studio), API REST v1beta, sans SDK. Modèle par défaut : l'alias
 * « dernier Flash », disponible dans l'offre gratuite ; COACH_MODEL pour en fixer un autre.
 * L'offre gratuite renvoie souvent « modèle surchargé » (503) sur Flash : le coach bascule alors
 * sur les modèles de repli (GEMINI_FALLBACK_MODELS, par défaut l'alias « dernier Flash-Lite »)
 * et garde ce modèle pour la suite du tour.
 * Réponse non diffusée au fil de l'eau : le contenu du modèle (signatures de réflexion
 * comprises) est renvoyé tel quel dans le tour, ce qui demande la réponse complète.
 */
export const GEMINI_COACH_MODEL = 'gemini-flash-latest';
export const GEMINI_FALLBACK_MODELS: readonly string[] = ['gemini-flash-lite-latest'];
/** Délai d'un appel : la fonction a environ 150 s en tout pour plusieurs appels. */
const CALL_TIMEOUT_MS = 40_000;
const BASE = 'https://generativelanguage.googleapis.com/v1beta';

interface GeminiPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { name: string; args?: Record<string, unknown>; id?: string };
  functionResponse?: { name: string; response: Record<string, unknown>; id?: string };
}
interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}
interface GeminiResponse {
  candidates?: { content?: GeminiContent; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    cachedContentTokenCount?: number;
  };
  modelVersion?: string;
}

/** Schéma JSON des outils → sous-ensemble OpenAPI accepté par Gemini. */
export function toGeminiSchema(s: unknown): Record<string, unknown> {
  const src = s as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  let type = src.type as string | string[] | undefined;
  if (Array.isArray(type)) {
    if (type.includes('null')) out.nullable = true;
    type = type.find((t) => t !== 'null');
  }
  if (type) out.type = type.toUpperCase();
  if (typeof src.description === 'string') out.description = src.description;
  if (Array.isArray(src.enum)) {
    // Un enum « nullable » liste null pour Claude ; Gemini l'exprime avec nullable.
    out.enum = src.enum.filter((x) => x !== null);
    out.format = 'enum';
  }
  if (src.properties && typeof src.properties === 'object') {
    out.properties = Object.fromEntries(
      Object.entries(src.properties as Record<string, unknown>).map(([k, v]) => [
        k,
        toGeminiSchema(v),
      ]),
    );
    if (Array.isArray(src.required)) out.required = src.required;
  }
  if (src.items) out.items = toGeminiSchema(src.items);
  // Formats date / uuid : non pris en charge, rappelés dans la description et revalidés (Zod).
  if (src.format === 'date')
    out.description = `${String(out.description ?? '')} Format AAAA-MM-JJ.`.trim();
  if (src.format === 'uuid')
    out.description = `${String(out.description ?? '')} Identifiant UUID.`.trim();
  return out;
}

export function toGeminiContents(messages: readonly TurnMessage[]): GeminiContent[] {
  return messages.map((m): GeminiContent => {
    if (m.role === 'user') return { role: 'user', parts: [{ text: m.text }] };
    // Pas de message système en cours de conversation : consigne étiquetée comme telle.
    if (m.role === 'system') {
      return {
        role: 'user',
        parts: [
          { text: `[Consigne de l’application, pas un message de l’utilisateur]\n${m.text}` },
        ],
      };
    }
    if (m.role === 'assistant') {
      return {
        role: 'model',
        parts:
          (m.raw as GeminiPart[] | null) ??
          m.blocks.map((b) =>
            b.type === 'text'
              ? { text: b.text }
              : { functionCall: { name: b.name, args: b.input as Record<string, unknown> } },
          ),
      };
    }
    return {
      role: 'user',
      parts: m.results.map((r) => ({
        functionResponse: {
          name: r.name,
          response: r.isError ? { error: r.content } : { content: r.content },
        },
      })),
    };
  });
}

const REFUSALS = new Set([
  'SAFETY',
  'PROHIBITED_CONTENT',
  'BLOCKLIST',
  'SPII',
  'RECITATION',
  'IMAGE_SAFETY',
]);

export function createGeminiModel(
  apiKey: string,
  opts: {
    model?: string;
    fallbacks?: readonly string[];
    timeoutMs?: number;
    fetch?: typeof fetch;
    /** Pause avant un nouvel essai (tests : 0). */
    retryDelayMs?: number;
  } = {},
): ModelCall {
  const doFetch = opts.fetch ?? fetch;
  const chain = [
    ...new Set([opts.model ?? GEMINI_COACH_MODEL, ...(opts.fallbacks ?? GEMINI_FALLBACK_MODELS)]),
  ];
  const delay = opts.retryDelayMs ?? 800;
  // Modèle courant : après un repli, le tour continue sur le modèle qui a répondu.
  let current = 0;
  return async (req, onText) => {
    const body = {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: toGeminiContents(req.messages),
      tools: [
        {
          functionDeclarations: req.tools.map((t: ToolDefinition) => ({
            name: t.name,
            description: t.description,
            ...(Object.keys(t.input_schema.properties).length
              ? { parameters: toGeminiSchema(t.input_schema) }
              : {}),
          })),
        },
      ],
      generationConfig: { maxOutputTokens: req.maxTokens },
    };
    let res: Response | null = null;
    let failure: { status: number; detail: string } | null = null;
    let model = chain[current]!;
    attempts: for (let i = current; i < chain.length; i++) {
      model = chain[i]!;
      // Deux essais par modèle sur une erreur passagère, puis le modèle suivant.
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          res = await doFetch(`${BASE}/models/${encodeURIComponent(model)}:generateContent`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(opts.timeoutMs ?? CALL_TIMEOUT_MS),
          });
        } catch (e) {
          // Délai dépassé ou réseau : modèle suivant (inutile de réessayer un modèle lent).
          res = null;
          failure = { status: 504, detail: e instanceof Error ? e.message : String(e) };
          break;
        }
        if (res.ok) {
          current = i;
          failure = null;
          break attempts;
        }
        let detail = '';
        try {
          detail = ((await res.json()) as { error?: { message?: string } })?.error?.message ?? '';
        } catch {
          // corps illisible
        }
        failure = { status: res.status, detail };
        // 429 (quota du modèle) et 404 (modèle retiré) : modèle suivant sans nouvel essai.
        if (res.status !== 503 && res.status !== 500) break;
        if (attempt === 0 && delay) await new Promise((r) => setTimeout(r, delay));
      }
      const passing = failure && [429, 404, 500, 503, 504].includes(failure.status);
      if (!passing) break;
      console.warn('gemini fallback', model, failure?.status);
    }
    if (!res || !res.ok || failure) {
      const f = failure ?? { status: 500, detail: '' };
      throw new ModelError(`Gemini ${f.status}${f.detail ? ` : ${f.detail}` : ''}`, f.status);
    }
    const data = (await res.json()) as GeminiResponse;
    const cand = data.candidates?.[0];
    const parts = cand?.content?.parts ?? [];
    let n = 0;
    const blocks: AssistantBlock[] = [];
    for (const p of parts) {
      if (p.functionCall) {
        n += 1;
        blocks.push({
          type: 'tool_use',
          id: p.functionCall.id ?? `call_${n}`,
          name: p.functionCall.name,
          input: p.functionCall.args ?? {},
        });
      } else if (p.text && !p.thought) {
        blocks.push({ type: 'text', text: p.text });
        onText(p.text);
      }
    }
    const reason = cand?.finishReason ?? '';
    const stopReason: StopReason =
      data.promptFeedback?.blockReason || REFUSALS.has(reason)
        ? 'refusal'
        : blocks.some((b) => b.type === 'tool_use')
          ? 'tool_use'
          : reason === 'MAX_TOKENS'
            ? 'max_tokens'
            : 'end_turn';
    const u = data.usageMetadata ?? {};
    return {
      message: { role: 'assistant', blocks, raw: parts },
      stopReason,
      model: data.modelVersion ?? model,
      usage: {
        input: u.promptTokenCount ?? 0,
        output: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
        cacheRead: u.cachedContentTokenCount ?? 0,
        cacheCreation: 0,
      },
    };
  };
}
