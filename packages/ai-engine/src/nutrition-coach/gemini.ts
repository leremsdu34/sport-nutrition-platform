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
 * Réponse diffusée au fil de l'eau (streamGenerateContent, SSE) : le texte s'affiche dès
 * qu'il arrive. Les morceaux sont gardés tels quels (signatures de réflexion comprises) et
 * renvoyés ensemble dans le tour. Une réponse JSON classique reste acceptée.
 */
export const GEMINI_COACH_MODEL = 'gemini-flash-latest';
export const GEMINI_FALLBACK_MODELS: readonly string[] = ['gemini-flash-lite-latest'];
/**
 * Réflexion bornée pour les échanges courants (effort « medium ») : la réflexion dynamique des
 * modèles Flash récents allongeait chaque appel de plusieurs secondes (demande de Remi du
 * 11/12/2026 : un coach plus rapide). Les bilans de la semaine (effort « high ») gardent la
 * réflexion par défaut. thinkingBudget est accepté par Gemini 2.5 et 3 ; un modèle qui le
 * refuse est rappelé sans.
 */
export const GEMINI_THINKING_BUDGET = { medium: 1024 } as const;
/**
 * Modèles dont le quota gratuit vient d'être épuisé (429) ou qui n'ont pas répondu à temps
 * (surcharge) : sautés pendant QUOTA_PAUSE_MS dans cette instance de la fonction, pour ne pas
 * perdre un aller-retour (ou 25 s d'attente) à chaque demande.
 */
const exhausted = new Map<string, number>();
const QUOTA_PAUSE_MS = 10 * 60_000;
/** Pour les tests : oublie les quotas épuisés retenus. */
export function resetGeminiQuotaMemory(): void {
  exhausted.clear();
}
/**
 * Délais (incident du 11/12/2026 : Gemini 3.8 Flash surchargé mettait 45 à 90 s à répondre, et
 * l'ancien délai de 40 s couvrait toute la réponse, coupant les réponses longues en route) :
 *   - CONNECT_TIMEOUT_MS : attente de la réponse du modèle (en-têtes), puis modèle suivant ;
 *   - IDLE_TIMEOUT_MS : silence maximal entre deux fragments du flux, sans limite de durée
 *     totale tant que le modèle écrit ;
 *   - TURN_BUDGET_MS : temps d'attente cumulé d'un tour (la fonction a environ 150 s) ; passé
 *     ce budget, seul le dernier modèle de la chaîne (le plus rapide) est essayé.
 */
const CONNECT_TIMEOUT_MS = 25_000;
const IDLE_TIMEOUT_MS = 30_000;
const TURN_BUDGET_MS = 60_000;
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

/** Événements SSE « data: {…} » d'une réponse streamGenerateContent?alt=sse. */
export async function* sseEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<GeminiResponse> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  const parse = (event: string): GeminiResponse | null => {
    const data = event
      .split(/\r?\n/)
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trimStart())
      .join('\n');
    return data ? (JSON.parse(data) as GeminiResponse) : null;
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buf += decoder.decode(value, { stream: !done });
    let i: number;
    while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
      const event = buf.slice(0, i);
      buf = buf.slice(buf.slice(i).match(/^\r?\n\r?\n/)![0].length + i);
      const chunk = parse(event);
      if (chunk) yield chunk;
    }
    if (done) break;
  }
  const last = parse(buf.trim());
  if (last) yield last;
}

export function createGeminiModel(
  apiKey: string,
  opts: {
    model?: string;
    fallbacks?: readonly string[];
    /** Attente maximale de la réponse d'un modèle (en-têtes), en ms. */
    timeoutMs?: number;
    /** Silence maximal entre deux fragments du flux, en ms. */
    idleTimeoutMs?: number;
    /** Attente cumulée d'un tour avant de passer directement au dernier modèle, en ms. */
    turnBudgetMs?: number;
    fetch?: typeof fetch;
    /** Pause avant un nouvel essai (tests : 0). */
    retryDelayMs?: number;
    /** Diffusion au fil de l'eau (par défaut) ; false : réponse complète. */
    stream?: boolean;
    /** Réflexion bornée pour l'effort « medium » (par défaut). */
    thinking?: boolean;
    /**
     * Plafond de réflexion pour l'effort « medium » (GEMINI_THINKING_BUDGET.medium par défaut) ;
     * null : réflexion par défaut du modèle (analyse des séances).
     */
    thinkingBudget?: number | null;
  } = {},
): ModelCall {
  const doFetch = opts.fetch ?? fetch;
  const chain = [
    ...new Set([opts.model ?? GEMINI_COACH_MODEL, ...(opts.fallbacks ?? GEMINI_FALLBACK_MODELS)]),
  ];
  const delay = opts.retryDelayMs ?? 800;
  const stream = opts.stream ?? true;
  // Modèle courant : après un repli, le tour continue sur le modèle qui a répondu.
  let current = 0;
  // Réflexion bornée envoyée tant qu'aucun modèle ne l'a refusée (opts.thinking = false : jamais).
  let thinking = opts.thinking ?? true;
  const budget =
    opts.thinkingBudget === undefined ? GEMINI_THINKING_BUDGET.medium : opts.thinkingBudget;
  const connectMs = opts.timeoutMs ?? CONNECT_TIMEOUT_MS;
  const idleMs = opts.idleTimeoutMs ?? IDLE_TIMEOUT_MS;
  const turnBudget = opts.turnBudgetMs ?? TURN_BUDGET_MS;
  // Attente cumulée des modèles qui n'ont pas répondu, sur tout le tour (plusieurs appels).
  let waited = 0;
  const callModel: ModelCall = async (req, onText) => {
    const body = {
      // Partie stable d'abord (prompt, outils, profil et mémoire), contexte du tour en dernier :
      // le cache implicite de Gemini réutilise ce préfixe d'un appel à l'autre.
      systemInstruction: {
        parts: [{ text: req.system }, ...(req.stableContext ? [{ text: req.stableContext }] : [])],
      },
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
      ...(req.noTools ? { toolConfig: { functionCallingConfig: { mode: 'NONE' } } } : {}),
      generationConfig: {
        maxOutputTokens: req.maxTokens,
        ...(req.effort === 'medium' && thinking && budget !== null
          ? { thinkingConfig: { thinkingBudget: budget } }
          : {}),
      } as Record<string, unknown>,
    };
    let res: Response | null = null;
    let abort: AbortController | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failure: { status: number; detail: string } | null = null;
    let model = chain[current]!;
    attempts: for (let i = current; i < chain.length; i++) {
      model = chain[i]!;
      // Quota du jour épuisé il y a peu : modèle suivant directement (jamais le dernier).
      if ((exhausted.get(model) ?? 0) > Date.now() && i < chain.length - 1) continue;
      // Trop attendu sur ce tour : directement le dernier modèle de la chaîne.
      if (waited >= turnBudget && i < chain.length - 1) continue;
      // Deux essais par modèle sur une erreur passagère, puis le modèle suivant.
      for (let attempt = 0; attempt < 2; attempt++) {
        const started = Date.now();
        abort = new AbortController();
        const ctrl = abort;
        timer = setTimeout(() => ctrl.abort(new Error('délai dépassé')), connectMs);
        try {
          const method = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
          res = await doFetch(`${BASE}/models/${encodeURIComponent(model)}:${method}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            body: JSON.stringify(body),
            signal: ctrl.signal,
          });
        } catch (e) {
          // Délai dépassé ou réseau : modèle suivant (inutile de réessayer un modèle lent), et
          // modèle écarté quelques minutes (surcharge).
          clearTimeout(timer);
          res = null;
          waited += Date.now() - started;
          exhausted.set(model, Date.now() + QUOTA_PAUSE_MS);
          failure = { status: 504, detail: e instanceof Error ? e.message : String(e) };
          break;
        }
        // Réponse reçue : la suite n'est plus bornée que par le silence entre deux fragments.
        clearTimeout(timer);
        if (!res.ok) waited += Date.now() - started;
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
        if (res.status === 429) exhausted.set(model, Date.now() + QUOTA_PAUSE_MS);
        // Réglage de réflexion refusé par ce modèle : même modèle, sans ce réglage.
        if (
          res.status === 400 &&
          /thinking/i.test(detail) &&
          body.generationConfig.thinkingConfig
        ) {
          delete body.generationConfig.thinkingConfig;
          thinking = false;
          attempt -= 1;
          continue;
        }
        // 429 (quota du modèle) et 404 (modèle retiré) : modèle suivant sans nouvel essai.
        if (res.status !== 503 && res.status !== 500) break;
        if (attempt === 0 && delay) await new Promise((r) => setTimeout(r, delay));
      }
      // 400 propre à un modèle (réglage ou limite qu'il n'accepte pas) : le suivant peut
      // répondre ; le dernier modèle renvoie l'erreur.
      const passing =
        failure &&
        ([429, 404, 500, 503, 504].includes(failure.status) ||
          (failure.status === 400 && i < chain.length - 1));
      if (!passing) break;
      console.warn('gemini fallback', model, failure?.status, failure?.detail.slice(0, 160));
    }
    if (!res || !res.ok || failure) {
      const f = failure ?? { status: 500, detail: '' };
      throw new ModelError(`Gemini ${f.status}${f.detail ? ` : ${f.detail}` : ''}`, f.status);
    }
    const parts: GeminiPart[] = [];
    let emitted = false;
    let n = 0;
    const blocks: AssistantBlock[] = [];
    const take = (chunk: GeminiResponse) => {
      for (const p of chunk.candidates?.[0]?.content?.parts ?? []) {
        parts.push(p);
        if (p.functionCall) {
          n += 1;
          blocks.push({
            type: 'tool_use',
            id: p.functionCall.id ?? `call_${n}`,
            name: p.functionCall.name,
            input: p.functionCall.args ?? {},
          });
        } else if (p.text && !p.thought) {
          const last = blocks[blocks.length - 1];
          if (last?.type === 'text') last.text += p.text;
          else blocks.push({ type: 'text', text: p.text });
          emitted = true;
          onText(p.text);
        }
      }
    };
    let data: GeminiResponse = {};
    let reason = '';
    const ctrl = abort;
    const idle = () => {
      clearTimeout(timer);
      timer = setTimeout(() => ctrl?.abort(new Error('flux silencieux')), idleMs);
    };
    try {
      if ((res.headers.get('content-type') ?? '').includes('text/event-stream') && res.body) {
        idle();
        for await (const chunk of sseEvents(res.body)) {
          idle();
          take(chunk);
          reason = chunk.candidates?.[0]?.finishReason ?? reason;
          data = {
            ...data,
            ...(chunk.usageMetadata ? { usageMetadata: chunk.usageMetadata } : {}),
            ...(chunk.modelVersion ? { modelVersion: chunk.modelVersion } : {}),
            ...(chunk.promptFeedback ? { promptFeedback: chunk.promptFeedback } : {}),
          };
        }
      } else {
        data = (await res.json()) as GeminiResponse;
        take(data);
        reason = data.candidates?.[0]?.finishReason ?? '';
      }
      // Flux terminé sans raison de fin ni appel d'outil : réponse coupée en route (surcharge
      // du fournisseur), à ne pas enregistrer comme une réponse complète.
      if (stream && !reason && !blocks.some((b) => b.type === 'tool_use'))
        throw new ModelError('Gemini flux incomplet', 504);
    } catch (e) {
      const err =
        e instanceof ModelError
          ? e
          : new ModelError(`Gemini flux interrompu : ${e instanceof Error ? e.message : e}`, 504);
      // Rien n'a encore été montré : le modèle suivant reprend la demande (surcharge en cours
      // de flux), et celui-ci est écarté quelques minutes.
      if (!emitted && current < chain.length - 1) {
        clearTimeout(timer);
        exhausted.set(model, Date.now() + QUOTA_PAUSE_MS);
        console.warn('gemini fallback', model, 'flux', err.message.slice(0, 120));
        current += 1;
        return callModel(req, onText);
      }
      // Flux coupé (délai, réseau) : le tour échoue proprement.
      throw err;
    } finally {
      clearTimeout(timer);
    }
    const stopReason: StopReason =
      data.promptFeedback?.blockReason || REFUSALS.has(reason)
        ? 'refusal'
        : blocks.some((b) => b.type === 'tool_use')
          ? 'tool_use'
          : reason === 'MAX_TOKENS'
            ? 'max_tokens'
            : 'end_turn';
    const u = data.usageMetadata ?? {};
    // promptTokenCount inclut les jetons lus dans le cache : on les sépare, comme chez Claude
    // (input = jetons facturés plein tarif, cacheRead = jetons relus dans le cache).
    const cached = u.cachedContentTokenCount ?? 0;
    return {
      message: { role: 'assistant', blocks, raw: parts },
      stopReason,
      model: data.modelVersion ?? model,
      usage: {
        input: Math.max(0, (u.promptTokenCount ?? 0) - cached),
        output: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
        cacheRead: cached,
        cacheCreation: 0,
      },
    };
  };
  return callModel;
}
