import { beforeEach, describe, expect, it } from 'vitest';
import {
  createGeminiModel,
  resetGeminiQuotaMemory,
  toGeminiContents,
  toGeminiSchema,
} from './gemini';
import { NUTRITION_COACH_TOOLS } from './tools';

describe('adaptateur Gemini', () => {
  beforeEach(() => resetGeminiQuotaMemory());
  it('convertit les schémas d’outils (types, nullables, énumérations)', () => {
    const meal = NUTRITION_COACH_TOOLS.find((t) => t.name === 'create_meal_proposal')!;
    const s = toGeminiSchema(meal.input_schema) as {
      type: string;
      properties: Record<string, Record<string, unknown>>;
    };
    expect(s.type).toBe('OBJECT');
    expect(s).not.toHaveProperty('additionalProperties');
    expect(s.properties.meal_label).toMatchObject({ type: 'STRING', nullable: true });
    expect(s.properties.meal_slot).toMatchObject({ type: 'STRING', format: 'enum' });
    expect(
      (s.properties.items as { items: { properties: Record<string, unknown> } }).items.properties
        .food_item_id,
    ).toMatchObject({
      type: 'STRING',
      nullable: true,
    });
  });

  it('renvoie le contenu du modèle tel quel et les résultats d’outils', () => {
    const raw = [
      { functionCall: { name: 'search_foods', args: { query: 'riz' } }, thoughtSignature: 'SIG' },
    ];
    const contents = toGeminiContents([
      { role: 'user', text: 'Salut' },
      { role: 'system', text: 'Aujourd’hui : mardi.' },
      { role: 'assistant', blocks: [], raw },
      {
        role: 'tool_results',
        results: [
          { id: 'call_1', name: 'search_foods', content: '{"results":[]}', isError: false },
        ],
      },
    ]);
    expect(contents[1]?.parts[0]?.text).toMatch(/Consigne de l’application/);
    expect(contents[2]).toEqual({ role: 'model', parts: raw });
    expect(contents[3]?.parts[0]).toEqual({
      functionResponse: { name: 'search_foods', response: { content: '{"results":[]}' } },
    });
  });

  it('appel : outils, texte, usage, erreurs', async () => {
    const replies = [
      {
        candidates: [
          {
            content: {
              role: 'model',
              parts: [
                { functionCall: { name: 'get_coach_memory', args: {} }, thoughtSignature: 'S' },
              ],
            },
            finishReason: 'STOP',
          },
        ],
        usageMetadata: {
          promptTokenCount: 900,
          cachedContentTokenCount: 600,
          candidatesTokenCount: 10,
          thoughtsTokenCount: 40,
        },
        modelVersion: 'gemini-x',
      },
      {
        candidates: [
          {
            content: {
              role: 'model',
              parts: [{ text: 'Réflexion', thought: true }, { text: 'Bonjour !' }],
            },
            finishReason: 'STOP',
          },
        ],
      },
    ];
    const bodies: unknown[] = [];
    const fetchMock = (async (
      _url: string,
      init: { body: string; headers: Record<string, string> },
    ) => {
      bodies.push(JSON.parse(init.body));
      expect(init.headers['x-goog-api-key']).toBe('k');
      return new Response(JSON.stringify(replies.shift()), { status: 200 });
    }) as unknown as typeof fetch;
    const m = createGeminiModel('k', { fetch: fetchMock });
    const req = {
      system: 'S',
      messages: [{ role: 'user' as const, text: 'Salut' }],
      tools: NUTRITION_COACH_TOOLS,
      effort: 'medium' as const,
      maxTokens: 1000,
    };
    const r1 = await m(req, () => undefined);
    expect(r1.stopReason).toBe('tool_use');
    // Jetons relus dans le cache séparés des jetons plein tarif.
    expect(r1.usage).toMatchObject({ input: 300, cacheRead: 600, output: 50 });
    expect((bodies[0] as { systemInstruction: unknown }).systemInstruction).toEqual({
      parts: [{ text: 'S' }],
    });
    let streamed = '';
    const r2 = await m(req, (d) => (streamed += d));
    expect(r2.stopReason).toBe('end_turn');
    expect(streamed).toBe('Bonjour !');
    // Profil et mémoire : deuxième partie de l'instruction système (préfixe stable).
    await m({ ...req, stableContext: 'P' }, () => undefined).catch(() => undefined);
    expect((bodies[2] as { systemInstruction: unknown }).systemInstruction).toEqual({
      parts: [{ text: 'S' }, { text: 'P' }],
    });

    const limited = createGeminiModel('k', {
      fetch: (async () =>
        new Response('{"error":{"message":"quota"}}', { status: 429 })) as unknown as typeof fetch,
    });
    await expect(limited(req, () => undefined)).rejects.toMatchObject({ status: 429 });
  });

  it('réflexion bornée pour un échange, par défaut pour un bilan, retirée si refusée', async () => {
    const ok = {
      candidates: [{ content: { role: 'model', parts: [{ text: 'OK' }] }, finishReason: 'STOP' }],
    };
    const bodies: { generationConfig: Record<string, unknown> }[] = [];
    let refuse = false;
    const fetchMock = (async (_url: string, init: { body: string }) => {
      const b = JSON.parse(init.body) as { generationConfig: Record<string, unknown> };
      bodies.push(b);
      if (refuse && b.generationConfig.thinkingConfig)
        return new Response('{"error":{"message":"thinking budget is not supported"}}', {
          status: 400,
        });
      return new Response(JSON.stringify(ok), { status: 200 });
    }) as unknown as typeof fetch;
    const req = {
      system: 'S',
      messages: [{ role: 'user' as const, text: 'Salut' }],
      tools: NUTRITION_COACH_TOOLS,
      effort: 'medium' as const,
      maxTokens: 1000,
    };
    const m = createGeminiModel('k', { fetch: fetchMock, stream: false });
    await m(req, () => undefined);
    expect(bodies[0]!.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 1024 });
    await m({ ...req, effort: 'high' }, () => undefined);
    expect(bodies[1]!.generationConfig).not.toHaveProperty('thinkingConfig');

    refuse = true;
    const m2 = createGeminiModel('k', { fetch: fetchMock, stream: false, retryDelayMs: 0 });
    const r = await m2(req, () => undefined);
    expect(r.stopReason).toBe('end_turn');
    expect(bodies.at(-2)!.generationConfig).toHaveProperty('thinkingConfig');
    expect(bodies.at(-1)!.generationConfig).not.toHaveProperty('thinkingConfig');
    // Retenu pour la suite : plus de réglage envoyé à ce modèle.
    await m2(req, () => undefined);
    expect(bodies.at(-1)!.generationConfig).not.toHaveProperty('thinkingConfig');
  });

  it('bascule sur le modèle de repli quand Flash est surchargé, et y reste pour le tour', async () => {
    const urls: string[] = [];
    const ok = {
      candidates: [{ content: { role: 'model', parts: [{ text: 'OK' }] }, finishReason: 'STOP' }],
      modelVersion: 'lite',
    };
    const fetchMock = (async (url: string) => {
      urls.push(url);
      return url.includes('gemini-flash-latest')
        ? new Response('{"error":{"message":"high demand"}}', { status: 503 })
        : new Response(JSON.stringify(ok), { status: 200 });
    }) as unknown as typeof fetch;
    const m = createGeminiModel('k', { fetch: fetchMock, retryDelayMs: 0 });
    const req = {
      system: 'S',
      messages: [{ role: 'user' as const, text: 'Salut' }],
      tools: NUTRITION_COACH_TOOLS,
      effort: 'medium' as const,
      maxTokens: 1000,
    };
    const r = await m(req, () => undefined);
    expect(r.model).toBe('lite');
    expect(urls.map((u) => u.split('/models/')[1]?.split(':')[0])).toEqual([
      'gemini-flash-latest',
      'gemini-flash-latest',
      'gemini-flash-lite-latest',
    ]);
    await m(req, () => undefined);
    expect(urls).toHaveLength(4);
    expect(urls[3]).toContain('gemini-flash-lite-latest');
  });

  it('délai dépassé : modèle suivant ; tous en échec : erreur du dernier', async () => {
    const fetchMock = (async (url: string) => {
      if (url.includes('gemini-flash-latest')) throw new DOMException('timeout', 'TimeoutError');
      return new Response('{"error":{"message":"busy"}}', { status: 503 });
    }) as unknown as typeof fetch;
    const m = createGeminiModel('k', { fetch: fetchMock, retryDelayMs: 0 });
    await expect(
      m(
        {
          system: 'S',
          messages: [{ role: 'user' as const, text: 'Salut' }],
          tools: NUTRITION_COACH_TOOLS,
          effort: 'medium' as const,
          maxTokens: 1000,
        },
        () => undefined,
      ),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('erreur de requête (400) : modèle suivant, puis erreur au dernier', async () => {
    let calls = 0;
    const m = createGeminiModel('k', {
      retryDelayMs: 0,
      fetch: (async () => {
        calls += 1;
        return new Response('{"error":{"message":"bad schema"}}', { status: 400 });
      }) as unknown as typeof fetch,
    });
    await expect(
      m(
        {
          system: 'S',
          messages: [{ role: 'user' as const, text: 'Salut' }],
          tools: NUTRITION_COACH_TOOLS,
          effort: 'medium' as const,
          maxTokens: 1000,
        },
        () => undefined,
      ),
    ).rejects.toMatchObject({ status: 400 });
    // Chaîne par défaut : le modèle principal puis un modèle de repli.
    expect(calls).toBe(2);
  });

  it('flux coupé avant tout texte : le modèle suivant reprend la demande', async () => {
    resetGeminiQuotaMemory();
    const urls: string[] = [];
    const fetchMock = (async (url: string) => {
      urls.push(url);
      if (url.includes('models/a:'))
        return new Response(
          'data: {"candidates":[{"content":{"role":"model","parts":[]}}]}\r\n\r\n',
          {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          },
        );
      return new Response(
        JSON.stringify({
          candidates: [
            { content: { role: 'model', parts: [{ text: 'OK' }] }, finishReason: 'STOP' },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    let text = '';
    const res = await createGeminiModel('k', {
      model: 'a',
      fallbacks: ['b'],
      fetch: fetchMock,
      retryDelayMs: 0,
    })(
      {
        system: 'S',
        messages: [{ role: 'user' as const, text: 'Salut' }],
        tools: NUTRITION_COACH_TOOLS,
        effort: 'medium' as const,
        maxTokens: 1000,
      },
      (t) => (text += t),
    );
    expect(text).toBe('OK');
    expect(res.stopReason).toBe('end_turn');
    expect(urls.map((u) => /models\/(\w+):/.exec(u)![1])).toEqual(['a', 'b']);
  });

  it('dernier appel permis : outils interdits (mode NONE)', async () => {
    const bodies: Record<string, unknown>[] = [];
    const fetchMock = (async (_u: string, init: { body: string }) => {
      bodies.push(JSON.parse(init.body));
      return new Response(
        JSON.stringify({
          candidates: [
            { content: { role: 'model', parts: [{ text: 'OK' }] }, finishReason: 'STOP' },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    await createGeminiModel('k', { fetch: fetchMock, stream: false })(
      {
        system: 'S',
        messages: [{ role: 'user' as const, text: 'Salut' }],
        tools: NUTRITION_COACH_TOOLS,
        effort: 'medium' as const,
        maxTokens: 1000,
        noTools: true,
      },
      () => undefined,
    );
    expect(bodies[0]!.toolConfig).toEqual({ functionCallingConfig: { mode: 'NONE' } });
  });

  it('diffusion au fil de l’eau : texte par morceaux, contenu brut gardé, usage du dernier morceau', async () => {
    const chunks = [
      {
        candidates: [{ content: { role: 'model', parts: [{ text: 'Réfléchis', thought: true }] } }],
      },
      { candidates: [{ content: { role: 'model', parts: [{ text: 'Bon' }] } }] },
      {
        candidates: [
          {
            content: { role: 'model', parts: [{ text: 'jour !', thoughtSignature: 'SIG' }] },
            finishReason: 'STOP',
          },
        ],
        usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 8 },
        modelVersion: 'gemini-y',
      },
    ];
    const sse = chunks.map((c) => `data: ${JSON.stringify(c)}\r\n\r\n`).join('');
    const enc = new TextEncoder().encode(sse);
    const urls: string[] = [];
    const fetchMock = (async (url: string) => {
      urls.push(url);
      // Découpage arbitraire du flux, au milieu d'un événement.
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          for (let i = 0; i < enc.length; i += 37) c.enqueue(enc.slice(i, i + 37));
          c.close();
        },
      });
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }) as unknown as typeof fetch;
    const deltas: string[] = [];
    const r = await createGeminiModel('k', { fetch: fetchMock })(
      {
        system: 'S',
        messages: [{ role: 'user', text: 'Salut' }],
        tools: NUTRITION_COACH_TOOLS,
        effort: 'medium',
        maxTokens: 1000,
      },
      (d) => deltas.push(d),
    );
    expect(urls[0]).toContain(':streamGenerateContent?alt=sse');
    expect(deltas).toEqual(['Bon', 'jour !']);
    expect(r.message.blocks).toEqual([{ type: 'text', text: 'Bonjour !' }]);
    expect(r.message.raw).toHaveLength(3);
    expect(r).toMatchObject({
      stopReason: 'end_turn',
      model: 'gemini-y',
      usage: { input: 120, output: 8 },
    });
  });

  it('flux terminé sans raison de fin : réponse coupée, erreur 504 (pas de texte tronqué gardé)', async () => {
    const chunk = {
      candidates: [{ content: { role: 'model', parts: [{ text: '- 180 g de poulet, sans' }] } }],
    };
    const enc = new TextEncoder().encode(`data: ${JSON.stringify(chunk)}\r\n\r\n`);
    const fetchMock = (async () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(enc);
            c.close();
          },
        }),
        { status: 200, headers: { 'content-type': 'text/event-stream' } },
      )) as unknown as typeof fetch;
    await expect(
      createGeminiModel('k', { fetch: fetchMock })(
        {
          system: 'S',
          messages: [{ role: 'user', text: 'Salut' }],
          tools: NUTRITION_COACH_TOOLS,
          effort: 'medium',
          maxTokens: 1000,
        },
        () => undefined,
      ),
    ).rejects.toMatchObject({ status: 504 });
  });
});

describe('quotas gratuits par modèle', () => {
  beforeEach(() => resetGeminiQuotaMemory());
  it('un modèle épuisé (429) est sauté aux demandes suivantes', async () => {
    const urls: string[] = [];
    const ok = {
      candidates: [{ content: { role: 'model', parts: [{ text: 'OK' }] }, finishReason: 'STOP' }],
    };
    const fetchMock = (async (url: string) => {
      urls.push(url);
      return url.includes('models/a:')
        ? new Response('{"error":{"message":"quota"}}', { status: 429 })
        : new Response(JSON.stringify(ok), { status: 200 });
    }) as unknown as typeof fetch;
    const req = {
      system: 'S',
      messages: [{ role: 'user' as const, text: 'Salut' }],
      tools: NUTRITION_COACH_TOOLS,
      effort: 'medium' as const,
      maxTokens: 1000,
    };
    const opts = { model: 'a', fallbacks: ['b'], fetch: fetchMock, stream: false, retryDelayMs: 0 };
    await createGeminiModel('k', opts)(req, () => undefined);
    expect(urls.map((u) => /models\/(\w+):/.exec(u)![1])).toEqual(['a', 'b']);
    urls.length = 0;
    // Nouvelle demande (autre tour) : « a » n'est plus essayé.
    await createGeminiModel('k', opts)(req, () => undefined);
    expect(urls.map((u) => /models\/(\w+):/.exec(u)![1])).toEqual(['b']);
  });

  it('modèle trop lent : modèle suivant, écarté ensuite ; une réponse longue en flux n’est pas coupée', async () => {
    const urls: string[] = [];
    const enc = new TextEncoder();
    const fetchMock = (async (url: string, init: { signal: AbortSignal }) => {
      urls.push(url);
      if (url.includes('models/lent:'))
        // Ne répond jamais : seul le délai d'attente l'arrête.
        return new Promise((_r, reject) =>
          init.signal.addEventListener('abort', () => reject(init.signal.reason)),
        );
      // Flux de 4 fragments espacés de 30 ms : plus long que le délai d'attente (40 ms) au
      // total, mais jamais silencieux plus de 40 ms.
      const parts = ['Un ', 'deux ', 'trois ', 'quatre'];
      const body = new ReadableStream<Uint8Array>({
        async start(c) {
          for (const [k, t] of parts.entries()) {
            await new Promise((r) => setTimeout(r, 30));
            const chunk = {
              candidates: [
                {
                  content: { role: 'model', parts: [{ text: t }] },
                  ...(k === parts.length - 1 ? { finishReason: 'STOP' } : {}),
                },
              ],
            };
            c.enqueue(enc.encode(`data: ${JSON.stringify(chunk)}\r\n\r\n`));
          }
          c.close();
        },
      });
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }) as unknown as typeof fetch;
    const req = {
      system: 'S',
      messages: [{ role: 'user' as const, text: 'Salut' }],
      tools: NUTRITION_COACH_TOOLS,
      effort: 'medium' as const,
      maxTokens: 1000,
    };
    const opts = {
      model: 'lent',
      fallbacks: ['vite'],
      fetch: fetchMock,
      retryDelayMs: 0,
      timeoutMs: 40,
      idleTimeoutMs: 40,
    };
    let text = '';
    const res = await createGeminiModel('k', opts)(req, (t) => (text += t));
    expect(text).toBe('Un deux trois quatre');
    expect(res.stopReason).toBe('end_turn');
    expect(urls.map((u) => /models\/(\w+):/.exec(u)![1])).toEqual(['lent', 'vite']);
    urls.length = 0;
    await createGeminiModel('k', opts)(req, () => undefined);
    expect(urls.map((u) => /models\/(\w+):/.exec(u)![1])).toEqual(['vite']);
  });

  it('flux silencieux trop longtemps : erreur propre', async () => {
    const fetchMock = (async (_u: string, init: { signal: AbortSignal }) => {
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          init.signal.addEventListener('abort', () => c.error(init.signal.reason));
        },
      });
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    }) as unknown as typeof fetch;
    const m = createGeminiModel('k', { fetch: fetchMock, idleTimeoutMs: 30, retryDelayMs: 0 });
    await expect(
      m(
        {
          system: 'S',
          messages: [{ role: 'user', text: 'Salut' }],
          tools: NUTRITION_COACH_TOOLS,
          effort: 'medium',
          maxTokens: 1000,
        },
        () => undefined,
      ),
    ).rejects.toThrow(/flux interrompu/);
  });

  it('réflexion sans plafond quand thinkingBudget vaut null', async () => {
    const bodies: { generationConfig: Record<string, unknown> }[] = [];
    const fetchMock = (async (_u: string, init: { body: string }) => {
      bodies.push(JSON.parse(init.body));
      return new Response(
        JSON.stringify({
          candidates: [
            { content: { role: 'model', parts: [{ text: 'OK' }] }, finishReason: 'STOP' },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const m = createGeminiModel('k', { fetch: fetchMock, stream: false, thinkingBudget: null });
    await m(
      {
        system: 'S',
        messages: [{ role: 'user', text: 'x' }],
        tools: [],
        effort: 'medium',
        maxTokens: 10,
      },
      () => undefined,
    );
    expect(bodies[0]!.generationConfig).not.toHaveProperty('thinkingConfig');
  });
});
