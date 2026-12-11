import Anthropic, { APIError } from '@anthropic-ai/sdk';
import type {
  BetaContentBlock,
  BetaMessageParam,
  BetaToolUnion,
} from '@anthropic-ai/sdk/resources/beta/messages/messages';
import {
  ModelError,
  type AssistantBlock,
  type ModelCall,
  type StopReason,
  type TurnMessage,
} from './loop';

/** Modèle Claude du coach (offre payante Anthropic). */
export const CLAUDE_COACH_MODEL = 'claude-opus-5-5';

function toAnthropic(messages: readonly TurnMessage[]): BetaMessageParam[] {
  return messages.map((m): BetaMessageParam => {
    if (m.role === 'user') return { role: 'user', content: m.text };
    if (m.role === 'system') return { role: 'system', content: m.text };
    if (m.role === 'assistant') {
      return {
        role: 'assistant',
        content:
          (m.raw as BetaContentBlock[] | null) ??
          m.blocks.map((b) =>
            b.type === 'text'
              ? { type: 'text' as const, text: b.text }
              : { type: 'tool_use' as const, id: b.id, name: b.name, input: b.input },
          ),
      } as BetaMessageParam;
    }
    return {
      role: 'user',
      content: m.results.map((r) => ({
        type: 'tool_result' as const,
        tool_use_id: r.id,
        content: r.content,
        ...(r.isError ? { is_error: true } : {}),
      })),
    };
  });
}

/**
 * Claude (Anthropic), serveur uniquement :
 *  - streaming (texte affiché au fil de l'eau) ; prompt système figé + cache automatique ;
 *  - réflexion adaptative, effort explicite (medium pour la conversation, high pour un bilan) ;
 *  - repli côté serveur (beta server-side-fallback) si le modèle est indisponible ;
 *  - outils en mode strict.
 */
export function createAnthropicModel(
  apiKey: string,
  opts: { model?: string; timeoutMs?: number } = {},
): ModelCall {
  const client = new Anthropic({ apiKey, timeout: opts.timeoutMs ?? 120_000, maxRetries: 2 });
  return async (req, onText) => {
    try {
      const stream = client.beta.messages.stream({
        model: opts.model ?? CLAUDE_COACH_MODEL,
        max_tokens: req.maxTokens,
        // Deux points de cache explicites d'une heure (les échanges sont espacés de plus de
        // 5 minutes dans la journée) : le prompt du coach avec les outils, rendus avant lui, puis
        // le profil et la mémoire. Le cache automatique (5 min) couvre la suite du tour.
        system: [
          { type: 'text', text: req.system, cache_control: { type: 'ephemeral', ttl: '1h' } },
          ...(req.stableContext
            ? [
                {
                  type: 'text' as const,
                  text: req.stableContext,
                  cache_control: { type: 'ephemeral' as const, ttl: '1h' as const },
                },
              ]
            : []),
        ],
        messages: toAnthropic(req.messages),
        tools: req.tools as unknown as BetaToolUnion[],
        ...(req.noTools ? { tool_choice: { type: 'none' as const } } : {}),
        thinking: { type: 'adaptive' },
        output_config: { effort: req.effort },
        cache_control: { type: 'ephemeral' },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      });
      stream.on('text', (delta) => onText(delta));
      const msg = await stream.finalMessage();
      const blocks: AssistantBlock[] = msg.content.flatMap((b): AssistantBlock[] =>
        b.type === 'text'
          ? [{ type: 'text', text: b.text }]
          : b.type === 'tool_use'
            ? [{ type: 'tool_use', id: b.id, name: b.name, input: b.input }]
            : [],
      );
      const stop = msg.stop_reason;
      const stopReason: StopReason =
        stop === 'tool_use' || stop === 'refusal' || stop === 'max_tokens' || stop === 'pause_turn'
          ? stop
          : 'end_turn';
      return {
        message: { role: 'assistant', blocks, raw: msg.content },
        stopReason,
        model: msg.model,
        usage: {
          input: msg.usage.input_tokens,
          output: msg.usage.output_tokens,
          cacheRead: msg.usage.cache_read_input_tokens ?? 0,
          cacheCreation: msg.usage.cache_creation_input_tokens ?? 0,
        },
      };
    } catch (e) {
      if (e instanceof APIError) throw new ModelError(e.message, e.status ?? 500);
      throw e;
    }
  };
}
