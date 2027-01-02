import {
  ModelError,
  type AssistantBlock,
  type ModelCall,
  type StopReason,
  type TurnMessage,
} from '../nutrition-coach/loop';
import type { ToolDefinition } from '../nutrition-coach/tools';

/**
 * Adaptateur OpenAI Chat Completions du coach léger (et des évaluations). Groq et Cloudflare
 * exposent tous deux une API compatible OpenAI, avec des capacités qui dépendent du modèle.
 */
export type LightProvider = 'groq' | 'cloudflare';

export interface CompatibleOptions {
  provider: LightProvider;
  apiKey: string;
  model: string;
  accountId?: string;
  /** Attente maximale du début de la réponse (en-têtes), en ms. */
  timeoutMs?: number;
  /** Silence maximal entre deux fragments du flux, en ms. */
  idleTimeoutMs?: number;
  fetcher?: typeof fetch;
}

interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content?: string | null;
  name?: string;
  tool_call_id?: string;
  tool_calls?: {
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }[];
  refusal?: string | null;
}

function endpoint(opts: CompatibleOptions): string {
  if (opts.provider === 'groq') return 'https://api.groq.com/openai/v1/chat/completions';
  if (!opts.accountId) throw new ModelError('CLOUDFLARE_ACCOUNT_ID manquant', 400);
  return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(opts.accountId)}/ai/v1/chat/completions`;
}

function toMessages(
  system: string,
  stableContext: string | undefined,
  messages: readonly TurnMessage[],
): OpenAIMessage[] {
  const out: OpenAIMessage[] = [{ role: 'system', content: system }];
  if (stableContext) out.push({ role: 'system', content: stableContext });
  for (const message of messages) {
    if (message.role === 'user') {
      out.push({ role: 'user', content: message.text });
    } else if (message.role === 'system') {
      // Certains modèles refusent ou ignorent un message système en cours de conversation :
      // consigne étiquetée, comme dans l'adaptateur Gemini.
      out.push({
        role: 'user',
        content: `[Consigne de l’application, pas un message de l’utilisateur]\n${message.text}`,
      });
    } else if (message.role === 'assistant') {
      if (message.raw && typeof message.raw === 'object') {
        out.push(message.raw as OpenAIMessage);
      } else {
        out.push({
          role: 'assistant',
          content:
            message.blocks
              .filter((b) => b.type === 'text')
              .map((b) => (b.type === 'text' ? b.text : ''))
              .join('') || null,
          tool_calls: message.blocks.flatMap((b) =>
            b.type === 'tool_use'
              ? [
                  {
                    id: b.id,
                    type: 'function' as const,
                    function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) },
                  },
                ]
              : [],
          ),
        });
      }
    } else {
      for (const result of message.results) {
        out.push({
          role: 'tool',
          tool_call_id: result.id,
          name: result.name,
          content: result.isError ? `Erreur outil : ${result.content}` : result.content,
        });
      }
    }
  }
  return out;
}

/**
 * Réflexion réduite : ces modèles réfléchissent par défaut, ce qui allonge l'attente et consomme
 * le quota gratuit avant le premier mot de la réponse.
 */
function thinkingOptions(opts: CompatibleOptions): Record<string, unknown> {
  if (opts.provider === 'cloudflare')
    return /glm|gemma-4|qwen3/.test(opts.model)
      ? { chat_template_kwargs: { enable_thinking: false } }
      : /gpt-oss/.test(opts.model)
        ? { reasoning_effort: 'low' }
        : {};
  if (/gpt-oss/.test(opts.model)) return { reasoning_effort: 'low' };
  return /qwen3/.test(opts.model) ? { reasoning_effort: 'none' } : {};
}

function stopReason(reason: string | null | undefined, hasTools: boolean): StopReason {
  if (reason === 'tool_calls' || (reason === 'function_call' && hasTools)) return 'tool_use';
  if (reason === 'length') return 'max_tokens';
  if (reason === 'content_filter') return 'refusal';
  return 'end_turn';
}

/** Appel streaming, appels d'outils et conversion des messages vers l'API compatible OpenAI. */
export function createCompatibleModel(opts: CompatibleOptions): ModelCall {
  const fetcher = opts.fetcher ?? fetch;
  const url = endpoint(opts);
  return async (req, onText) => {
    const controller = new AbortController();
    let timeout = setTimeout(() => controller.abort(), opts.timeoutMs ?? 60_000);
    const alive = () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => controller.abort(), opts.idleTimeoutMs ?? 30_000);
    };
    try {
      const tools = req.tools.map((tool: ToolDefinition) => ({
        type: 'function',
        function: {
          name: tool.name,
          description: tool.description,
          parameters: tool.input_schema,
          ...(tool.strict ? { strict: true } : {}),
        },
      }));
      const response = await fetcher(url, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          authorization: `Bearer ${opts.apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: opts.model,
          messages: toMessages(req.system, req.stableContext, req.messages),
          max_tokens: req.maxTokens,
          temperature: 0.2,
          ...thinkingOptions(opts),
          stream: true,
          stream_options: { include_usage: true },
          ...(tools.length ? { tools, tool_choice: req.noTools ? 'none' : 'auto' } : {}),
        }),
      });
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 1000);
        throw new ModelError(
          `${opts.provider} HTTP ${response.status}: ${detail}`,
          response.status,
        );
      }
      if (!response.body) throw new ModelError(`${opts.provider}: flux de réponse absent`, 502);

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let pending = '';
      let text = '';
      let finish: string | null = null;
      let model = opts.model;
      let usage = { prompt_tokens: 0, completion_tokens: 0 };
      const toolCalls = new Map<number, { id: string; name: string; arguments: string }>();

      const consume = (line: string) => {
        if (!line.startsWith('data:')) return;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') return;
        let chunk: {
          error?: { message?: string; code?: string | number; status_code?: number };
          model?: string;
          choices?: {
            delta?: {
              content?: string | null;
              tool_calls?: {
                index: number;
                id?: string;
                function?: { name?: string; arguments?: string };
              }[];
            };
            finish_reason?: string | null;
          }[];
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        try {
          chunk = JSON.parse(payload);
        } catch {
          return;
        }
        // Erreur en cours de flux (Groq : appel d'outil mal formé, par exemple).
        if (chunk.error)
          throw new ModelError(
            `${opts.provider} flux : ${chunk.error.message ?? chunk.error.code ?? 'erreur'}`,
            chunk.error.status_code ?? 400,
          );
        model = chunk.model ?? model;
        if (chunk.usage)
          usage = {
            prompt_tokens: chunk.usage.prompt_tokens ?? usage.prompt_tokens,
            completion_tokens: chunk.usage.completion_tokens ?? usage.completion_tokens,
          };
        const choice = chunk.choices?.[0];
        if (choice?.finish_reason) finish = choice.finish_reason;
        const delta = choice?.delta;
        if (delta?.content) {
          text += delta.content;
          onText(delta.content);
        }
        for (const part of delta?.tool_calls ?? []) {
          const current = toolCalls.get(part.index) ?? { id: '', name: '', arguments: '' };
          if (part.id) current.id += part.id;
          if (part.function?.name) current.name += part.function.name;
          if (part.function?.arguments) current.arguments += part.function.arguments;
          toolCalls.set(part.index, current);
        }
      };

      while (true) {
        alive();
        const { done, value } = await reader.read();
        if (done) break;
        pending += decoder.decode(value, { stream: true });
        const lines = pending.split(/\r?\n/);
        pending = lines.pop() ?? '';
        for (const line of lines) consume(line);
      }
      pending += decoder.decode();
      if (pending.trim()) consume(pending.trim());

      const blocks: AssistantBlock[] = [];
      if (text) blocks.push({ type: 'text', text });
      for (const [index, call] of [...toolCalls.entries()].sort((a, b) => a[0] - b[0])) {
        if (!call.id || !call.name)
          throw new ModelError(`Appel d'outil incomplet (index ${index})`, 502);
        let input: unknown;
        try {
          input = JSON.parse(call.arguments || '{}');
        } catch {
          throw new ModelError(`Arguments JSON invalides pour l'outil ${call.name}`, 502);
        }
        blocks.push({ type: 'tool_use', id: call.id, name: call.name, input });
      }
      const raw: OpenAIMessage = {
        role: 'assistant',
        content: text || null,
        ...(toolCalls.size
          ? {
              tool_calls: [...toolCalls.entries()]
                .sort((a, b) => a[0] - b[0])
                .map(([, call]) => ({
                  id: call.id,
                  type: 'function' as const,
                  function: { name: call.name, arguments: call.arguments || '{}' },
                })),
            }
          : {}),
      };
      return {
        message: { role: 'assistant', blocks, raw },
        stopReason: stopReason(finish, toolCalls.size > 0),
        usage: {
          input: usage.prompt_tokens,
          output: usage.completion_tokens,
          cacheRead: 0,
          cacheCreation: 0,
        },
        model,
      };
    } catch (error) {
      if (error instanceof ModelError) throw error;
      if (controller.signal.aborted)
        throw new ModelError(`${opts.provider}: délai d'attente dépassé`, 504);
      throw new ModelError(error instanceof Error ? error.message : String(error), 502);
    } finally {
      clearTimeout(timeout);
    }
  };
}
