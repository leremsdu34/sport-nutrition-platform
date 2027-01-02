import { describe, expect, it } from 'vitest';
import { ModelError, type ModelRequest } from '../nutrition-coach/loop';
import { createCompatibleModel } from './openai-compatible';
import type { ToolDefinition } from '../nutrition-coach/tools';

const request: ModelRequest = {
  system: 'Prompt du coach',
  stableContext: 'Profil stable',
  messages: [{ role: 'user' as const, text: 'Analyse ma journée.' }],
  tools: [
    {
      name: 'get_nutrition_targets',
      description: 'Lire les objectifs nutritionnels',
      input_schema: {
        type: 'object' as const,
        properties: {},
        required: [],
        additionalProperties: false as const,
      },
      strict: true as const,
    } satisfies ToolDefinition,
  ],
  effort: 'medium',
  maxTokens: 4096,
};

function streamResponse(chunks: string[], status = 200) {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
      controller.close();
    },
  });
  return new Response(body, { status });
}

describe('adaptateur Groq / Cloudflare', () => {
  it('envoie le prompt et les outils, puis reconstitue un tool call streamé et son usage', async () => {
    let url = '';
    let payload: Record<string, unknown> = {};
    const fetcher = (async (input: string | URL, init?: RequestInit) => {
      url = String(input);
      payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return streamResponse([
        'data: {"model":"qwen-test","choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":"get_nutrition_targets","arguments":"{}"}}]},"finish_reason":null}]}\n\n',
        'data: {"model":"qwen-test","choices":[{"delta":{},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":120,"completion_tokens":8}}\n\n',
        'data: [DONE]\n\n',
      ]);
    }) as typeof fetch;
    const model = createCompatibleModel({
      provider: 'groq',
      apiKey: 'secret',
      model: 'qwen-test',
      fetcher,
    });
    const result = await model(request, () => undefined);
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(payload).toMatchObject({
      model: 'qwen-test',
      stream: true,
      stream_options: { include_usage: true },
      messages: [
        { role: 'system', content: 'Prompt du coach' },
        { role: 'system', content: 'Profil stable' },
        { role: 'user', content: 'Analyse ma journée.' },
      ],
    });
    expect(result.stopReason).toBe('tool_use');
    expect(result.message.blocks).toContainEqual({
      type: 'tool_use',
      id: 'call_1',
      name: 'get_nutrition_targets',
      input: {},
    });
    expect(result.usage).toMatchObject({ input: 120, output: 8 });
    expect(result.model).toBe('qwen-test');
  });

  it('diffuse le texte et conserve la réponse assistant native pour le tour suivant', async () => {
    const fetcher = (async () =>
      streamResponse([
        'data: {"choices":[{"delta":{"content":"Bonjour "},"finish_reason":null}]}\n\n',
        'data: {"choices":[{"delta":{"content":"Rémi."},"finish_reason":"stop"}],"usage":{"prompt_tokens":30,"completion_tokens":4}}\n\n',
      ])) as typeof fetch;
    const model = createCompatibleModel({
      provider: 'cloudflare',
      apiKey: 'token',
      accountId: 'account-123',
      model: '@cf/test/model',
      fetcher,
    });
    let text = '';
    const result = await model(request, (delta) => {
      text += delta;
    });
    expect(text).toBe('Bonjour Rémi.');
    expect(result.message.blocks).toEqual([{ type: 'text', text: 'Bonjour Rémi.' }]);
    expect(result.message.raw).toMatchObject({ role: 'assistant', content: 'Bonjour Rémi.' });
    expect(result.stopReason).toBe('end_turn');
  });

  it('construit l’URL Cloudflare et distingue les erreurs HTTP', async () => {
    let url = '';
    const fetcher = (async (input: string | URL | Request) => {
      url = String(input);
      return new Response('quota exceeded', { status: 429 });
    }) as typeof fetch;
    const model = createCompatibleModel({
      provider: 'cloudflare',
      apiKey: 'token',
      accountId: 'account/id',
      model: '@cf/test/model',
      fetcher,
    });
    await expect(model(request, () => undefined)).rejects.toMatchObject({
      status: 429,
      message: expect.stringContaining('HTTP 429'),
    });
    expect(url).toContain('/accounts/account%2Fid/ai/v1/chat/completions');
    expect(() =>
      createCompatibleModel({
        provider: 'cloudflare',
        apiKey: 'token',
        model: '@cf/test/model',
      }),
    ).toThrow(ModelError);
  });
});
