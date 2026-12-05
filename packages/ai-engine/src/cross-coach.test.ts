import type { CoachStreamEvent } from '@tandem/domain';
import { describe, expect, it } from 'vitest';
import {
  combineToolboxes,
  NUTRITION_TOOLS_FOR_SPORT,
  TRAINING_TOOLS_FOR_NUTRITION,
} from './cross-coach';
import {
  createNutritionCoachHandler,
  NUTRITION_WITH_TRAINING_TOOLS,
  type CoachEnv,
  type CoachHandlerDeps,
} from './nutrition-coach/handler';
import { NUTRITION_COACH_SYSTEM } from './nutrition-coach/prompt';
import { SPORT_COACH_SYSTEM } from './sport-coach/prompt';
import { createSportCoachHandler, SPORT_WITH_NUTRITION_TOOLS } from './sport-coach/handler';
import { FakeDb, fakeClient } from './testing/fake-supabase';
import { createFixtureData, FIX } from './testing/fixtures';
import { scriptedModel, type ScriptStep } from './testing/scripted-model';
import { createSportFixtureData, SPORT_FIX } from './testing/sport-fixtures';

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

function setup(
  create: (deps: CoachHandlerDeps) => (req: Request) => Promise<Response>,
  steps: ScriptStep[],
) {
  const db = new FakeDb();
  db.rpc.has_consent = true;
  db.rows('user_profiles').push({ user_id: USER, timezone: 'Europe/Paris' });
  const model = scriptedModel(steps);
  const handler = create({
    env,
    createUserClient: () => fakeClient(db, USER) as never,
    createServiceClient: () => fakeClient(db, null) as never,
    createData: () => createFixtureData(),
    createSportData: () => createSportFixtureData(),
    createModel: () => model,
    now: () => new Date('2026-12-01T09:00:00Z'),
  });
  return { db, handler, model };
}

const post = (message: string, screen: string | null = null) =>
  new Request('http://localhost/functions/v1/coach', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer jwt' },
    body: JSON.stringify({ message, screen }),
  });

async function events(res: Response): Promise<CoachStreamEvent[]> {
  return (await res.text())
    .split('\n\n')
    .filter((l) => l.startsWith('data: '))
    .map((l) => JSON.parse(l.slice(6)) as CoachStreamEvent);
}

const footing = {
  sport: 'running',
  title: 'Footing',
  scheduled_on: '2026-12-04',
  start_time: '18:00',
  planned_duration_min: 45,
  planned_distance_m: null,
  target_rpe: 4,
  session_type: 'easy',
  steps: [],
  notes: null,
};

describe('un coach qui gère repas et séances', () => {
  it('chaque coach a ses outils et ceux de l’autre, sans doublon', () => {
    const nutrition = NUTRITION_WITH_TRAINING_TOOLS.map((t) => t.name);
    const sport = SPORT_WITH_NUTRITION_TOOLS.map((t) => t.name);
    for (const n of TRAINING_TOOLS_FOR_NUTRITION) expect(nutrition).toContain(n);
    for (const n of NUTRITION_TOOLS_FOR_SPORT) expect(sport).toContain(n);
    expect(new Set(nutrition).size).toBe(nutrition.length);
    expect(new Set(sport).size).toBe(sport.length);
  });

  it('les prompts n’envoient plus vers l’autre coach et nomment les outils empruntés', () => {
    expect(NUTRITION_COACH_SYSTEM).not.toMatch(/relève du coach sportif/);
    expect(NUTRITION_COACH_SYSTEM).toMatch(/propose_training_change/);
    expect(SPORT_COACH_SYSTEM).not.toMatch(/relèvent du coach alimentaire/);
    expect(SPORT_COACH_SYSTEM).toMatch(/propose_nutrition_plan/);
  });

  it('boîte combinée : outils empruntés routés vers l’autre boîte, créée au premier appel', async () => {
    const calls: string[] = [];
    let created = 0;
    const box = (tag: string) => ({
      label: (n: string) => `${tag}:${n}`,
      run: (n: string) => {
        calls.push(`${tag}:${n}`);
        return Promise.resolve({ isError: false, content: '{}' });
      },
    });
    const combined = combineToolboxes(
      box('own'),
      () => {
        created += 1;
        return box('other');
      },
      ['propose_training_change'],
    );
    await combined.run('get_user_profile', {});
    expect(created).toBe(0);
    await combined.run('propose_training_change', {});
    await combined.run('propose_training_change', {});
    expect(created).toBe(1);
    expect(calls).toEqual([
      'own:get_user_profile',
      'other:propose_training_change',
      'other:propose_training_change',
    ]);
  });

  it('le coach alimentaire programme une séance (carte « programme »), allure acceptée', async () => {
    const { db, handler, model } = setup(createNutritionCoachHandler, [
      {
        tools: [
          { name: 'get_training_status', input: {} },
          { name: 'get_training_calendar', input: { from: '2026-11-30', to: '2026-12-06' } },
        ],
      },
      {
        tools: [
          {
            name: 'propose_training_change',
            input: {
              title: 'Footing vendredi',
              rationale: 'Tu veux courir vendredi.',
              block: false,
              creates: [footing],
              updates: [],
              cancels: [],
              day_types: [],
            },
          },
        ],
      },
      { text: 'Je te propose un footing de 45 min vendredi, vers 5:37/km. Valide la carte.' },
    ]);
    const ev = await events(
      await handler(post('Programme-moi un footing vendredi', 'nutrition')),
    );
    expect(ev.find((e) => e.type === 'proposal')).toMatchObject({ kind: 'training_change' });
    expect(ev.at(-1)?.type).toBe('done');
    expect(model.requests[0]?.tools.map((t) => t.name)).toContain('propose_training_change');
    expect(db.rows('coach_proposals')[0]).toMatchObject({
      coach: 'nutrition',
      kind: 'training_change',
    });
    const answer = db.rows('coach_messages').find((m) => m.role === 'assistant');
    expect(answer?.number_check).toMatchObject({ ok: true });
    expect(answer?.content).toMatch(/5:37\/km/);
  });

  it('le coach sportif prépare un repas assorti (carte « repas »)', async () => {
    const { db, handler, model } = setup(createSportCoachHandler, [
      { tools: [{ name: 'search_foods', input: { query: 'poulet', limit: null } }] },
      {
        tools: [
          {
            name: 'create_meal_proposal',
            input: {
              title: 'Déjeuner avant la séance',
              rationale: 'Fractionné ce soir.',
              date: FIX.today,
              meal_slot: 'lunch',
              meal_label: null,
              items: [
                { food_item_id: FIX.ids.poulet, recipe_id: null, grams: 150 },
                { food_item_id: FIX.ids.riz, recipe_id: null, grams: 200 },
              ],
            },
          },
        ],
      },
      {
        text: (r) =>
          `Je te propose un déjeuner à ${JSON.parse(r[1] as string).totals.energy_kcal} kcal avant ta séance.`,
      },
    ]);
    const ev = await events(await handler(post('Que manger avant ma séance ?', 'sport')));
    expect(ev.find((e) => e.type === 'proposal')).toMatchObject({ kind: 'meal' });
    expect(model.requests[0]?.tools.map((t) => t.name)).toContain('propose_nutrition_plan');
    expect(db.rows('coach_proposals')[0]).toMatchObject({ coach: 'sport', kind: 'meal' });
    expect(SPORT_FIX.today).toBe(FIX.today);
    const answer = db.rows('coach_messages').find((m) => m.role === 'assistant');
    expect(answer?.number_check).toMatchObject({ ok: true });
  });
});
