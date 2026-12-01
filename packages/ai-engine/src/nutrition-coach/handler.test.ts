import type { CoachStreamEvent } from '@tandem/domain';
import { describe, expect, it } from 'vitest';
import { FakeDb, fakeClient } from '../testing/fake-supabase';
import { createFixtureData, FIX } from '../testing/fixtures';
import { scriptedModel, type ScriptStep } from '../testing/scripted-model';
import { createNutritionCoachHandler, type CoachEnv } from './handler';

const env: CoachEnv = {
  supabaseUrl: 'http://localhost',
  anonKey: 'anon',
  serviceRoleKey: 'service',
  provider: 'gemini',
  apiKey: 'test-key',
  model: null,
  disabled: false,
  dailyMessageLimit: 3,
  monthlyTokenLimit: 100_000,
  allowedOrigins: ['http://localhost:8081'],
};
const USER = 'aaaaaaaa-0000-4000-8000-00000000000a';

function setup(steps: ScriptStep[], over: Partial<CoachEnv> = {}, consent = true) {
  const db = new FakeDb();
  db.rpc.has_consent = consent;
  db.rows('user_profiles').push({ user_id: USER, timezone: 'Europe/Paris' });
  const model = scriptedModel(steps);
  const handler = createNutritionCoachHandler({
    env: { ...env, ...over },
    createUserClient: () => fakeClient(db, USER) as never,
    createServiceClient: () => fakeClient(db, null) as never,
    createData: () => createFixtureData(),
    createModel: () => model,
    now: () => new Date('2026-12-01T09:00:00Z'),
  });
  return { db, handler, model };
}

const post = (body: unknown, auth = true) =>
  new Request('http://localhost/functions/v1/coach-nutrition', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(auth ? { Authorization: 'Bearer jwt' } : {}),
    },
    body: JSON.stringify(body),
  });

async function events(res: Response): Promise<CoachStreamEvent[]> {
  const text = await res.text();
  return text
    .split('\n\n')
    .filter((l) => l.startsWith('data: '))
    .map((l) => JSON.parse(l.slice(6)) as CoachStreamEvent);
}

const mealSteps: ScriptStep[] = [
  { tools: [{ name: 'search_foods', input: { query: 'poulet', limit: null } }] },
  {
    tools: [
      {
        name: 'create_meal_proposal',
        input: {
          title: 'Déjeuner avant la séance',
          rationale: 'Séance de musculation ce soir.',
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
      `Je te propose un déjeuner à ${JSON.parse(r[1] as string).totals.energy_kcal} kcal. Valide la carte si ça te va.`,
  },
];

describe('Edge Function coach-nutrition', () => {
  it('refuse sans session, sans consentement, sans clé', async () => {
    expect((await setup([]).handler(post({ message: 'Salut' }, false))).status).toBe(401);
    expect((await setup([], {}, false).handler(post({ message: 'Salut' }))).status).toBe(403);
    const res = await setup([], { apiKey: null }).handler(post({ message: 'Salut' }));
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
      'COACH_UNAVAILABLE',
    );
    expect((await setup([]).handler(post({ message: '' }))).status).toBe(400);
  });

  it('un tour complet : flux, message, proposition, usage, journal d’accès', async () => {
    const { db, handler } = setup(mealSteps);
    const res = await handler(post({ message: 'Que manger ce midi ?', screen: 'nutrition' }));
    expect(res.headers.get('Content-Type')).toMatch(/event-stream/);
    const ev = await events(res);
    expect(ev[0]?.type).toBe('conversation');
    expect(ev.find((e) => e.type === 'proposal')).toMatchObject({ kind: 'meal' });
    expect(ev.at(-1)?.type).toBe('done');

    const msgs = db.rows('coach_messages');
    expect(msgs.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(msgs[1]).toMatchObject({
      status: 'complete',
      content: 'Je te propose un déjeuner à 474 kcal. Valide la carte si ça te va.',
      prompt_version: '1.0.0',
    });
    expect(db.rows('coach_proposals')[0]).toMatchObject({
      kind: 'meal',
      validation_level: 'confirm',
      message_id: msgs[1]?.id,
    });
    expect(db.rows('ai_usage')[0]).toMatchObject({
      requests: 3,
      outcome: 'complete',
      coach: 'nutrition',
    });
    expect(db.rows('audit_logs')[0]).toMatchObject({ action: 'coach.data_read', user_id: USER });
  });

  it('quota journalier', async () => {
    const { db, handler } = setup([{ text: 'Ok.' }]);
    for (let i = 0; i < 3; i++) {
      db.rows('coach_messages').push({
        user_id: USER,
        role: 'user',
        created_at: '2026-12-01T07:00:00Z',
        status: 'complete',
      });
    }
    const res = await handler(post({ message: 'Encore une question' }));
    expect(res.status).toBe(429);
  });

  it('reprend une conversation avec son historique texte', async () => {
    const CONV = 'c0000000-0000-4000-8000-000000000001';
    const { db, handler, model } = setup([{ text: 'Avec plaisir.' }]);
    db.rows('coach_conversations').push({
      id: CONV,
      user_id: USER,
      coach: 'nutrition',
      last_message_at: '2026-12-01T08:00:00Z',
    });
    db.rows('coach_messages').push(
      {
        conversation_id: CONV,
        user_id: USER,
        role: 'user',
        content: 'Bonjour',
        status: 'complete',
        created_at: '2026-12-01T08:00:00Z',
      },
      {
        conversation_id: CONV,
        user_id: USER,
        role: 'assistant',
        content: 'Salut !',
        status: 'complete',
        created_at: '2026-12-01T08:00:01Z',
      },
    );
    const ev = await events(await handler(post({ message: 'Merci', conversation_id: CONV })));
    expect(ev[0]).toEqual({ type: 'conversation', conversationId: CONV });
    expect(model.requests[0]?.messages.slice(0, 3)).toEqual([
      { role: 'user', text: 'Bonjour' },
      { role: 'assistant', blocks: [{ type: 'text', text: 'Salut !' }], raw: null },
      { role: 'user', text: 'Merci' },
    ]);
  });

  it('conversation inconnue refusée', async () => {
    const res = await setup([]).handler(
      post({ message: 'Merci', conversation_id: 'c0000000-0000-4000-8000-000000000009' }),
    );
    expect(res.status).toBe(400);
  });
});
