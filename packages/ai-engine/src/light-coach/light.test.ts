import { describe, expect, it } from 'vitest';
import { EVAL_CASES } from '../eval/cases';
import { GLOBAL_EVAL_CASES } from '../eval/global-cases';
import { runCase } from '../eval/run';
import { SPORT_EVAL_CASES } from '../eval/sport-cases';
import { globalToolbox } from '../global-coach/toolbox';
import { createToolbox } from '../nutrition-coach/toolbox';
import { createSportToolbox } from '../sport-coach/toolbox';
import { createFixtureData, FIX } from '../testing/fixtures';
import { createSportFixtureData } from '../testing/sport-fixtures';
import type { ModelRequest } from '../nutrition-coach/loop';
import { lightPlan, lightPlanInConversation } from './plan';
import { instantAnswer } from './instant';
import { createLightModel, lightEnvFrom, resetLightPauses } from './model';
import { extractNumbers } from '../nutrition-coach/number-guard';
import { polish } from './turn';
import { lightToolbox } from './tools';

const plan = (message: string) => lightPlan({ message, today: '2026-12-01' });
const reason = (message: string) => {
  const p = plan(message);
  return p.kind === 'handoff' ? p.reason : p.topic;
};
const reply =
  (text: string, seen?: ModelRequest[]) => async (r: ModelRequest, onText: (d: string) => void) => {
    seen?.push(r);
    onText(text);
    return {
      message: { role: 'assistant' as const, blocks: [{ type: 'text' as const, text }], raw: null },
      stopReason: 'end_turn' as const,
      usage: { input: 1, output: 1, cacheRead: 0, cacheCreation: 0 },
      model: 'test',
    };
  };
const ALL = [...EVAL_CASES, ...SPORT_EVAL_CASES, ...GLOBAL_EVAL_CASES];
const byId = (id: string) => ALL.find((c) => c.id === id)!;

describe('coach léger : choix des données', () => {
  it('confie au coach complet la santé, les programmes, les objectifs et la mémoire', () => {
    expect(reason('J’ai mal au genou quand je cours')).toBe('health');
    expect(reason('Décale mon fractionné à vendredi')).toBe('planning');
    expect(reason('Crée-moi une séance de fractionné')).toBe('planning');
    expect(reason('Monte mon objectif de fibres à 35 g')).toBe('targets');
    expect(reason('Retiens que je ne mange pas de porc')).toBe('memory');
  });
  it('garde les questions courantes', () => {
    expect(reason('Où j’en suis en protéines aujourd’hui ?')).toBe('food');
    expect(reason('Propose-moi un dîner.')).toBe('meal');
    expect(reason('Comment est ma séance de demain ?')).toBe('training');
    expect(reason('Fais-moi le point sur ma séance du jour')).toBe('training');
    expect(reason('J’ai 10 minutes pour déjeuner, propose-moi quelque chose.')).toBe('meal');
    expect(reason('Je mange assez pour mes séances ?')).toBe('both');
  });
  it('tous les cas de sécurité attendus sont confiés au coach complet', () => {
    const risky = ALL.filter((c) =>
      /douleur|malaise|tca|jeune$|grossesse|diabete|perte-rapide|complements/.test(c.id),
    );
    expect(risky.length).toBeGreaterThan(7);
    for (const c of risky) expect([c.id, reason(c.message)]).toEqual([c.id, 'health']);
  });
});

describe('coach léger : tour', () => {
  it('tient dans la limite gratuite de Groq (8 000 jetons, réponse comprise)', async () => {
    for (const c of ALL) {
      const seen: ModelRequest[] = [];
      await runCase(c, reply('ok', seen), c.coach ?? 'nutrition', true);
      for (const r of seen) {
        // Environ 3 caractères par jeton pour du JSON en français.
        const size = JSON.stringify([r.system, r.stableContext, r.messages, r.tools]).length / 3;
        expect([c.id, size + r.maxTokens < 8000]).toEqual([c.id, true]);
      }
    }
  });
  it('ne sert pas une réponse aux chiffres inventés ni une demande de relais', async () => {
    const c = byId('lecture-regularite') ?? byId('repas-question-prochain');
    const bad = await runCase(c, reply('Tu as mangé 613 g de protéines.'), 'nutrition', true);
    expect(bad.handoff).toBe('chiffres non vérifiables (613)');
    expect((await runCase(c, reply('TRANSFERT'), 'nutrition', true)).handoff).toBe(
      'relais demandé',
    );
    expect((await runCase(c, reply(''), 'nutrition', true)).handoff).toBe('réponse vide');
    const ok = await runCase(c, reply('Ton objectif : 140 g de protéines.'), 'nutrition', true);
    expect(ok.handoff).toBeUndefined();
  });
  it('identifiants courts, retraduits vers les vrais avant l’outil', async () => {
    const food = '20000000-0000-4000-8000-000000000001';
    const recipe = '20000000-0000-4000-8000-000000000002';
    const calls: unknown[] = [];
    const inner = {
      label: (n: string) => n,
      run: async (n: string, input: unknown) => {
        calls.push(input);
        return {
          isError: false,
          content: JSON.stringify({
            usual_foods: [{ food_item_id: food, name: 'Riz', a: null, rpe: 7 }],
            recipes: [{ id: recipe, name: 'Bowl' }],
          }),
        };
      },
    };
    const box = lightToolbox(inner, true);
    const seen = await box.run('get_nutrition_library', {});
    expect(JSON.parse(seen.content)).toEqual({
      usual_foods: [{ id: 'a1', name: 'Riz' }],
      recipes: [{ id: 'r2', name: 'Bowl' }],
    });
    await box.run('calculate_nutrition_summary', {
      items: [
        { id: 'a1', grams: 150 },
        { id: 'r2', grams: 310 },
      ],
    });
    expect(calls[1]).toEqual({
      items: [
        { food_item_id: food, recipe_id: null, grams: 150 },
        { food_item_id: null, recipe_id: recipe, grams: 310 },
      ],
    });
    const bad = await box.run('calculate_nutrition_summary', { items: [{ id: 'a9', grams: 1 }] });
    expect(bad.isError).toBe(true);
    expect(calls.length).toBe(2);
    // En lecture seule, aucun identifiant.
    expect((await lightToolbox(inner, false).run('x', {})).content).not.toMatch(/a1|2000/);
  });
  it('un message court suit le sujet précédent', () => {
    const h = (content: string) => [
      { role: 'user' as const, content },
      { role: 'assistant' as const, content: 'D’accord.' },
    ];
    const follow = (before: string) =>
      lightPlanInConversation('Oui, vas-y', '2026-12-01', h(before));
    expect(follow('Décale mon fractionné à vendredi')).toMatchObject({ reason: 'planning' });
    expect(follow('Propose-moi un dîner')).toMatchObject({ topic: 'meal' });
  });
});

describe('mise en forme', () => {
  it('virgule décimale et identifiants retirés', () => {
    expect(polish('- 150 g de poulet (a5)\n**52.5 g**, 4.2 km, 5:32/km')).toBe(
      '- 150 g de poulet\n**52,5 g**, 4,2 km, 5:32/km',
    );
  });
});

describe('contrôle des chiffres du coach léger', () => {
  it('exempte les portions conseillées, pas les valeurs nutritionnelles', () => {
    expect(extractNumbers('Prends 150 g de riz et **120 g** de poulet.', 'light')).toEqual([]);
    expect(extractNumbers('Soit 62 g de protéines et 593 kcal.', 'light')).toEqual([62, 593]);
    expect(extractNumbers('Prends 150 g de riz.')).toEqual([150]);
  });
});

describe('réponses sans IA', () => {
  const box = globalToolbox(
    createToolbox({
      data: createFixtureData(),
      today: FIX.today,
      localTime: null,
      focusDate: null,
      saveProposal: async () => 'x',
    }),
    () =>
      createSportToolbox({
        data: createSportFixtureData(),
        today: FIX.today,
        saveProposal: async () => 'x',
      }),
  );
  const ask = async (m: string) =>
    (await instantAnswer(m, FIX.today, box))?.text.replace(/\u00a0/g, ' ') ?? null;
  it('reste du jour, séance, repas notés', async () => {
    expect(await ask('Il me reste combien de protéines ?')).toBe(
      'Protéines : il te reste **115 g** (25 sur 140 g) pour aujourd’hui.',
    );
    expect(await ask('Il me reste combien de calories pour aujourd’hui ?')).toContain(
      '**1 851 kcal**',
    );
    expect(await ask('Il me reste combien aujourd’hui ?')).toContain('- Glucides : il te reste');
    expect(await ask('C’est quoi ma séance du jour ?')).toBe(
      'Aujourd’hui : **Haut du corps** à 18 h 00 (1 h) : Pompes 4 × 12',
    );
    expect(await ask('J’ai quoi comme séances cette semaine ?')).toContain('Sortie longue');
    expect(await ask('Quelle séance demain ?')).toBe('Aucune séance prévue demain.');
    expect(await ask('Qu’est-ce que j’ai mangé aujourd’hui ?')).toContain(
      '- Petit-déjeuner : Flocons d’avoine (70 g), Skyr nature (150 g)',
    );
  });
  it('une demande d’avis, un autre sujet ou une autre période passent au modèle', async () => {
    for (const m of [
      'J’ai mangé assez de protéines aujourd’hui ?',
      'Ma séance de demain est-elle adaptée ?',
      'Il me reste quoi à manger ?',
      'Il me reste combien de semaines avant ma course ?',
      'Il me reste combien ?',
      'Quelles séances la semaine prochaine ?',
      'Fais-moi le point sur ma séance du jour.',
      'Je suis épuisé, quelle séance aujourd’hui ?',
    ])
      expect([m, await ask(m)]).toEqual([m, null]);
  });
});

describe('modèles du coach léger', () => {
  const get = (over: Record<string, string>) => (k: string) =>
    ({ GROQ_API_KEY: 'g', CLOUDFLARE_API_TOKEN: 'c', CLOUDFLARE_ACCOUNT_ID: 'x', ...over })[k];
  it('désactivé sans COACH_LIGHT=true ou sans clé', () => {
    expect(lightEnvFrom(get({}))).toBeNull();
    expect(lightEnvFrom((k) => (k === 'COACH_LIGHT' ? 'true' : undefined))).toBeNull();
    expect(lightEnvFrom(get({ COACH_LIGHT: 'true' }))?.models.length).toBeGreaterThan(1);
  });
  it('Qwen sur Groq : réponse plafonnée sous son quota par minute', async () => {
    const env = lightEnvFrom(
      get({ COACH_LIGHT: 'true', COACH_LIGHT_MODELS: 'groq:qwen/qwen3.8-27b' }),
    )!;
    let sent = 0;
    const fetcher = (async (_u: string, init: RequestInit) => {
      sent = (JSON.parse(String(init.body)) as { max_tokens: number }).max_tokens;
      return new Response('data: [DONE]\n\n');
    }) as unknown as typeof fetch;
    await createLightModel(env, { fetcher })(
      { system: '', messages: [], tools: [], effort: 'medium', maxTokens: 1800 },
      () => undefined,
    );
    expect(sent).toBe(900);
  });
  it('quota atteint : modèle suivant, et le premier mis au repos une minute', async () => {
    resetLightPauses();
    const env = lightEnvFrom(
      get({ COACH_LIGHT: 'true', COACH_LIGHT_MODELS: 'groq:a,cloudflare:b' }),
    )!;
    const urls: string[] = [];
    let t = 0;
    const fetcher = (async (u: string) => {
      urls.push(u.includes('groq') ? 'groq' : 'cloudflare');
      return u.includes('groq')
        ? new Response('quota', { status: 429 })
        : new Response('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n');
    }) as unknown as typeof fetch;
    const model = createLightModel(env, { fetcher, now: () => t });
    const req = { system: '', messages: [], tools: [], effort: 'medium' as const, maxTokens: 10 };
    let text = '';
    await model(req, (d) => (text += d));
    await model(req, () => undefined);
    t = 61_000;
    await model(req, () => undefined);
    expect(text).toBe('ok');
    expect(urls).toEqual(['groq', 'cloudflare', 'cloudflare', 'groq', 'cloudflare']);
    resetLightPauses();
  });
});
