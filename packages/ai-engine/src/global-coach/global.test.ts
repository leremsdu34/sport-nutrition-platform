import { DAY_BRIEF_MAX_PER_DAY, type CoachStreamEvent } from '@tandem/domain';
import { describe, expect, it } from 'vitest';
import { createNutritionCoachHandler, envFrom, type CoachEnv } from '../nutrition-coach/handler';
import { createToolbox } from '../nutrition-coach/toolbox';
import { FakeDb, fakeClient } from '../testing/fake-supabase';
import { createFixtureData, FIX } from '../testing/fixtures';
import { scriptedModel, type ScriptStep } from '../testing/scripted-model';
import { createSportFixtureData } from '../testing/sport-fixtures';
import { createGlobalCoachHandler, GLOBAL_COACH_TOOLS } from './handler';
import { GLOBAL_PROMPT } from './prompt';
import { SPORT_WITH_NUTRITION_TOOLS } from '../sport-coach/handler';
import { NUTRITION_WITH_TRAINING_TOOLS } from '../nutrition-coach/handler';

const env: CoachEnv = {
  supabaseUrl: 'http://localhost',
  anonKey: 'anon',
  serviceRoleKey: 'service',
  provider: 'gemini',
  apiKey: 'test-key',
  model: null,
  disabled: false,
  dailyMessageLimit: 10,
  monthlyTokenLimit: 100_000,
  allowedOrigins: ['http://localhost:8081'],
};
const USER = 'aaaaaaaa-0000-4000-8000-00000000000a';

function db() {
  const d = new FakeDb();
  d.rpc.has_consent = true;
  d.rows('user_profiles').push({ user_id: USER, timezone: 'Europe/Paris' });
  return d;
}

const post = (fn: string, body: unknown) =>
  new Request(`http://localhost/functions/v1/${fn}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer jwt' },
    body: JSON.stringify(body),
  });

async function events(res: Response): Promise<CoachStreamEvent[]> {
  return (await res.text())
    .split('\n\n')
    .filter((l) => l.startsWith('data: '))
    .map((l) => JSON.parse(l.slice(6)) as CoachStreamEvent);
}

describe('coach unique de l’onglet Coach', () => {
  it('a tous les outils des deux coachs, une seule fois chacun', () => {
    const names = GLOBAL_COACH_TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const t of [...NUTRITION_WITH_TRAINING_TOOLS, ...SPORT_WITH_NUTRITION_TOOLS])
      expect(names).toContain(t.name);
  });

  it('profil réuni, séance et repas dans la même conversation, tracé comme coach global', async () => {
    const d = db();
    const steps: ScriptStep[] = [
      {
        tools: [
          { name: 'get_training_calendar', input: { from: '2026-12-01', to: '2026-12-03' } },
          { name: 'get_meal_analysis', input: { date: null } },
        ],
      },
      { text: 'Ta séance de ce soir et ton déjeuner vont ensemble.' },
    ];
    const model = scriptedModel(steps);
    const handler = createGlobalCoachHandler({
      env,
      createUserClient: () => fakeClient(d, USER) as never,
      createServiceClient: () => fakeClient(d, null) as never,
      createData: () => createFixtureData(),
      createSportData: () => createSportFixtureData(),
      createModel: () => model,
      now: () => new Date('2026-12-01T09:00:00Z'),
    });
    const ev = await events(
      await handler(post('coach-global', { message: 'Que manger avant ma séance de ce soir ?' })),
    );
    expect(ev.at(-1)?.type).toBe('done');
    const req = model.requests[0]!;
    expect(req.system).toMatch(/nutritionniste du sport et entraîneur/);
    // Profil lu d'office : préférences alimentaires ET jours disponibles.
    // Profil dans le préfixe stable mis en cache (PR 47), plus dans le contexte du tour.
    const ctx = req.stableContext ?? '';
    const profile = JSON.parse(/<get_user_profile>\n(.*)\n<\/get_user_profile>/s.exec(ctx)![1]!);
    expect(profile).toHaveProperty('nutrition');
    expect(profile).toHaveProperty('available_days_iso');
    expect(d.rows('coach_conversations')[0]).toMatchObject({ coach: 'global' });
    expect(d.rows('ai_usage')[0]).toMatchObject({
      coach: 'global',
      prompt_version: GLOBAL_PROMPT.version,
    });
    expect(d.rows('audit_logs')[0]).toMatchObject({ actor: 'coach.global' });
  });
});

describe('bilan du jour unique (Accueil)', () => {
  function global(steps: ScriptStep[], over: Partial<CoachEnv> = {}) {
    const d = db();
    const model = scriptedModel(steps);
    const later: Promise<unknown>[] = [];
    const handler = createGlobalCoachHandler({
      env: { ...env, ...over },
      createUserClient: () => fakeClient(d, USER) as never,
      createServiceClient: () => fakeClient(d, null) as never,
      createData: () => createFixtureData(),
      createSportData: () => createSportFixtureData(),
      createModel: () => model,
      now: () => new Date('2026-12-01T09:00:00Z'),
      waitUntil: (p) => void later.push(p),
    });
    return { d, model, handler, later };
  }
  const day = { message: 'Fais-moi le bilan du jour.', automatic: true, brief: 'day' };

  it('une conversation du coach unique, forme, charge et repas lus d’avance', async () => {
    const { d, model, handler, later } = global([
      { text: 'Bonne journée.\nForme : ok.\nEntraînement : ok.\nAlimentation : ok.' },
    ]);
    const ev = await events(await handler(post('coach-global', day)));
    expect(ev.at(-1)?.type).toBe('done');
    expect(d.rows('coach_conversations')[0]).toMatchObject({
      coach: 'global',
      origin: 'auto_daily',
      brief: 'day',
      title: 'Bilan du jour du 1 décembre',
    });
    // Un seul appel au modèle : les lectures utiles sont jointes au contexte du tour.
    expect(model.requests).toHaveLength(1);
    const sys = model.requests[0]!.messages.find((m) => m.role === 'system') as { text: string };
    for (const t of ['get_recovery_data', 'get_training_status', 'get_meal_analysis'])
      expect(sys.text).toContain(`<${t}>`);
    expect(sys.text).toContain('« Alimentation : »');
    const names = model.requests[0]!.tools.map((t) => t.name);
    expect(names.some((n) => n.startsWith('propose_') || n.startsWith('create_'))).toBe(false);
    // Journal d'usage écrit après la fermeture du flux (EdgeRuntime.waitUntil).
    expect(later).toHaveLength(1);
    await Promise.all(later);
    expect(d.rows('ai_usage')[0]).toMatchObject({ coach: 'global' });
  });

  it('deux relances au plus, puis « déjà fait »', async () => {
    const { handler } = global(
      Array.from({ length: 4 }, () => ({ text: 'Forme : ok.' })),
      { dailyMessageLimit: 20 },
    );
    for (let i = 0; i < DAY_BRIEF_MAX_PER_DAY; i++)
      expect((await events(await handler(post('coach-global', day)))).at(-1)?.type).toBe('done');
    expect((await handler(post('coach-global', day))).status).toBe(409);
  });

  it('refusé aux coachs nutrition et sport', async () => {
    const d = db();
    const handler = createNutritionCoachHandler({
      env,
      createUserClient: () => fakeClient(d, USER) as never,
      createServiceClient: () => fakeClient(d, null) as never,
      createData: () => createFixtureData(),
      createModel: () => scriptedModel([]),
    });
    expect((await handler(post('coach-nutrition', day))).status).toBe(400);
  });

  it('modèle gratuit : pas de limite de l’app, seuls les quotas de Gemini comptent', async () => {
    expect(envFrom((k) => ({ GEMINI_API_KEY: 'k' })[k]).enforceLimits).toBe(false);
    expect(envFrom((k) => ({ GEMINI_API_KEY: 'k', GEMINI_PAID: 'true' })[k]).enforceLimits).toBe(
      true,
    );
    expect(
      envFrom((k) => ({ COACH_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k' })[k]).enforceLimits,
    ).toBe(true);
    const { d, handler } = global([{ text: 'Salut !' }], { enforceLimits: false });
    d.rows('ai_usage').push({
      user_id: USER,
      input_tokens: 900_000,
      output_tokens: 0,
      created_at: '2026-12-01T08:00:00Z',
    });
    const ev = await events(await handler(post('coach-global', { message: 'Salut' })));
    expect(ev.at(-1)?.type).toBe('done');
  });

  it('limite mensuelle atteinte : message avec la date de renouvellement', async () => {
    const { d, handler } = global([]);
    d.rows('ai_usage').push({
      user_id: USER,
      input_tokens: 90_000,
      output_tokens: 20_000,
      created_at: '2026-12-01T08:00:00Z',
    });
    const res = await handler(post('coach-global', { message: 'Salut' }));
    expect(res.status).toBe(429);
    const body = (await res.json()) as {
      error: { code: string; message: string; details: unknown };
    };
    expect(body.error.code).toBe('MONTHLY_LIMIT');
    expect(body.error.message).toContain('1er janvier');
    expect(body.error.details).toMatchObject({ month_tokens: 110_000, monthly_limit: 100_000 });
  });
});

describe('bilan d’une journée (écran Nutrition)', () => {
  function nutrition(steps: ScriptStep[]) {
    const d = db();
    const model = scriptedModel(steps);
    const handler = createNutritionCoachHandler({
      env,
      createUserClient: () => fakeClient(d, USER) as never,
      createServiceClient: () => fakeClient(d, null) as never,
      createData: () => createFixtureData(),
      createModel: () => model,
      now: () => new Date('2026-12-01T09:00:00Z'),
    });
    return { d, handler, model };
  }

  it('jour passé : analyse de ce jour jointe d’office, consigne du bilan', async () => {
    const { d, handler, model } = nutrition([{ text: 'Objectifs :\nJournée correcte.' }]);
    const ev = await events(
      await handler(
        post('coach-nutrition', {
          message: 'Fais-moi le bilan de ma journée.',
          screen: 'nutrition',
          preset: 'daily_review',
          day: '2026-11-30',
        }),
      ),
    );
    expect(ev.at(-1)?.type).toBe('done');
    // Conversation retrouvée par la carte du coach grâce à son titre.
    expect(d.rows('coach_conversations')[0]).toMatchObject({ title: 'Journée du 30 novembre' });
    const ctx = (model.requests[0]!.messages.find((m) => m.role === 'system') as { text: string })
      .text;
    expect(ctx).toContain('Bilan de la journée du 2026-11-30');
    expect(ctx).toContain('« À améliorer : »');
    const analysis = JSON.parse(/<get_meal_analysis>\n(.*)\n<\/get_meal_analysis>/s.exec(ctx)![1]!);
    expect(analysis.date).toBe('2026-11-30');
    expect(analysis.next_meal).toBeNull();
    // Séance du jour avec son heure locale (17:30 UTC = 18:30 à Paris).
    expect(analysis.sessions_today[0]).toMatchObject({
      sport: 'strength_training',
      done: true,
      start_time: '18:30',
    });
  });

  it('question sur un jour passé : contexte de la journée affichée', async () => {
    const { handler, model } = nutrition([{ text: 'Réponse.' }]);
    await events(
      await handler(
        post('coach-nutrition', {
          message: 'Mon dîner était-il adapté ?',
          screen: 'nutrition',
          day: '2026-11-30',
        }),
      ),
    );
    const ctx = (model.requests[0]!.messages.find((m) => m.role === 'system') as { text: string })
      .text;
    expect(ctx).toContain('journée du 2026-11-30 (jour passé)');
    expect(ctx).toContain('<get_meal_analysis>');
  });

  it('jour à venir ou trop ancien : refusé', async () => {
    const { handler } = nutrition([]);
    const body = { message: 'Bilan.', screen: 'nutrition', preset: 'daily_review' };
    expect((await handler(post('coach-nutrition', { ...body, day: '2026-12-02' }))).status).toBe(
      400,
    );
    expect((await handler(post('coach-nutrition', { ...body, day: '2026-09-01' }))).status).toBe(
      400,
    );
  });

  it('get_meal_analysis : refuse une date à venir', async () => {
    const box = createToolbox({
      data: createFixtureData(),
      today: FIX.today,
      saveProposal: async () => 'x',
    });
    expect((await box.run('get_meal_analysis', { date: '2026-12-05' })).isError).toBe(true);
    const today = JSON.parse((await box.run('get_meal_analysis', { date: null })).content);
    expect(today.date).toBe(FIX.today);
  });
});
