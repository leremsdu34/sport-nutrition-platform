import { SPORT_PROMPT } from './prompt';
import type { CoachStreamEvent, TrainingChangePayload } from '@tandem/domain';
import { sportToolInputSchemas, type SportToolName } from '@tandem/validation';
import { describe, expect, it } from 'vitest';
import type { CoachEnv } from '../nutrition-coach/handler';
import { toGeminiSchema } from '../nutrition-coach/gemini';
import type { NewProposal } from '../nutrition-coach/toolbox';
import { FakeDb, fakeClient } from '../testing/fake-supabase';
import { createFixtureData } from '../testing/fixtures';
import { scriptedModel, type ScriptStep } from '../testing/scripted-model';
import {
  createSportFixtureData,
  SPORT_FIX,
  type SportFixtureOptions,
} from '../testing/sport-fixtures';
import { createSportCoachHandler } from './handler';
import { createSportToolbox } from './toolbox';
import { SPORT_COACH_TOOLS } from './tools';

function toolbox(opts: SportFixtureOptions = {}) {
  const data = createSportFixtureData(opts);
  const saved: NewProposal[] = [];
  const tb = createSportToolbox({
    data,
    today: SPORT_FIX.today,
    saveProposal: (p) => {
      saved.push(p);
      return Promise.resolve(`prop-${saved.length}`);
    },
  });
  return { tb, saved, data };
}

const nullStep = {
  duration_s: null,
  distance_m: null,
  pace_min_s_per_km: null,
  pace_max_s_per_km: null,
  note: null,
  times: null,
  steps: null,
  exercise_id: null,
  sets: null,
  reps: null,
  load_kg: null,
  rest_s: null,
};
const session = (over: Record<string, unknown>) => ({
  sport: 'running',
  title: 'Footing',
  scheduled_on: '2026-12-04',
  start_time: '18:00',
  planned_duration_min: 40,
  planned_distance_m: null,
  target_rpe: 4,
  session_type: 'easy',
  steps: [],
  notes: null,
  ...over,
});
const moveFractionne = {
  planned_session_id: SPORT_FIX.ids.fractionne,
  sport: null,
  title: null,
  scheduled_on: '2026-12-04',
  start_time: null,
  planned_duration_min: null,
  planned_distance_m: null,
  target_rpe: null,
  session_type: null,
  steps: null,
  notes: null,
};

describe('définitions des outils du coach sportif', () => {
  it('mêmes outils et mêmes clés que les schémas Zod', () => {
    expect(SPORT_COACH_TOOLS.map((t) => t.name).sort()).toEqual(
      Object.keys(sportToolInputSchemas).sort(),
    );
    for (const t of SPORT_COACH_TOOLS) {
      const schema = sportToolInputSchemas[t.name as SportToolName] as unknown as {
        shape?: Record<string, unknown>;
        def?: { in?: { shape?: Record<string, unknown> } };
      };
      const shape = schema.shape ?? schema.def?.in?.shape;
      if (shape)
        expect(Object.keys(t.input_schema.properties).sort(), t.name).toEqual(
          Object.keys(shape).sort(),
        );
      expect(t.strict).toBe(true);
    }
  });

  it('se traduisent pour Gemini (enum nullable sans null)', () => {
    const t = SPORT_COACH_TOOLS.find((x) => x.name === 'propose_training_change')!;
    const g = toGeminiSchema(t.input_schema) as {
      properties: { creates: { items: { properties: Record<string, Record<string, unknown>> } } };
    };
    const type = g.properties.creates.items.properties.session_type!;
    expect(type.nullable).toBe(true);
    expect(type.enum).not.toContain(null);
    expect(type.type).toBe('STRING');
  });
});

describe('outils de lecture', () => {
  it('état du jour sur les mesures seulement, sans charge ni effort noté (Remi, 15/12/2026)', async () => {
    const { tb } = toolbox();
    const out = await tb.run('get_training_status', {});
    expect(out.isError).toBe(false);
    const v = JSON.parse(out.content);
    expect(v).not.toHaveProperty('srpe');
    expect(v).not.toHaveProperty('weekly_loads');
    expect(out.content).not.toMatch(/load|rpe/i);
    // Plus de questionnaire de ressenti : aucun check-in réclamé.
    expect(v.readiness.signals.map((s: { code: string }) => s.code)).not.toContain(
      'checkin_missing',
    );
    expect(v.algorithms).toEqual(['recovery.readiness@1.1.0']);
  });

  it('sommeil, récupération et alimentation des derniers jours, avec références', async () => {
    const { tb } = toolbox({ measured: true });
    const out = await tb.run('get_recovery_data', {});
    expect(out.isError).toBe(false);
    const v = JSON.parse(out.content);
    expect(v.available).toBe(true);
    expect(v.nights).toHaveLength(14);
    expect(v.nights.at(-1)).toMatchObject({
      date: SPORT_FIX.today,
      asleep_min: 330,
      resting_hr: 56,
      hrv_rmssd_ms: 48,
      steps: 3200,
      source: 'health_connect',
    });
    expect(v.baselines.sleep_min.reference).toBe(420);
    expect(v.baselines.resting_hr.reference).toBe(50);
    expect(v.baselines.hrv_rmssd_ms.today).toBe(48);
    expect(v.steps_reference.reference).toBe(9000);
    expect(v.food_last_days).toHaveLength(3);
    // Nuit courte et FC de repos haute : l'état du jour s'appuie sur les mesures.
    const st = JSON.parse((await tb.run('get_training_status', {})).content);
    expect(st.readiness.signals.map((s: { code: string }) => s.code)).toContain('sleep_short');
  });

  it('calendrier avec id et structure lisible', async () => {
    const { tb } = toolbox();
    const v = JSON.parse(
      (await tb.run('get_training_calendar', { from: '2026-11-30', to: '2026-12-06' })).content,
    );
    const f = v.planned.find((p: { id: string }) => p.id === SPORT_FIX.ids.fractionne);
    expect(f.structure).toBe(
      'échauffement 15 min, 6 × (800 m à 4:15-4:25/km + 2 min), retour au calme 10 min',
    );
    expect(v.done).toHaveLength(1); // lundi 30 : musculation
  });

  it('historique : volume, allure moyenne, volume par groupe musculaire', async () => {
    const { tb } = toolbox();
    const v = JSON.parse(
      (await tb.run('get_training_history', { from: '2026-11-02', to: '2026-11-29' })).content,
    );
    expect(v.sessions).toBe(20);
    expect(v.running.runs).toBe(12);
    expect(v.running.avg_pace).toMatch(/^\d:\d\d\/km$/);
    expect(v.strength_volume[0]).toMatchObject({ group: 'quadriceps', working_sets: 24 });
  });

  it('refuse une période trop longue', async () => {
    const { tb } = toolbox();
    const out = await tb.run('get_training_calendar', { from: '2026-12-01', to: '2027-03-01' });
    expect(out.isError).toBe(true);
  });
});

describe('proposition de programme', () => {
  it('déplace le fractionné et ajoute un footing : contrôlé, carte calculée par le moteur', async () => {
    const { tb, saved } = toolbox();
    const out = await tb.run('propose_training_change', {
      title: 'Fractionné vendredi',
      rationale: 'Tu as signalé une réunion jeudi soir.',
      block: false,
      creates: [session({ scheduled_on: '2026-12-02' })],
      updates: [moveFractionne],
      cancels: [],
    });
    expect(out.isError, out.content).toBe(false);
    expect(out.proposal?.kind).toBe('training_change');
    const p = saved[0]!;
    expect(p.validationLevel).toBe('confirm');
    const payload = p.payload as TrainingChangePayload;
    expect(payload.updates).toEqual([
      {
        id: SPORT_FIX.ids.fractionne,
        base_updated_at: '2026-11-01T08:00:00.000000+00:00',
        changes: { scheduled_on: '2026-12-04' },
      },
    ]);
    expect(payload.creates[0]).toMatchObject({ running_type: 'easy', structure: [] });
    expect(p.computed.training?.operations.map((o) => o.op)).toEqual(['create', 'update']);
    expect(p.algorithms).toEqual(['coach.training_validation@1.4.0']);
  });

  it('séance structurée : étapes rangées au format de l’app', async () => {
    const { tb, saved } = toolbox();
    const out = await tb.run('propose_training_change', {
      title: 'Seuil',
      rationale: 'Travail au seuil.',
      block: false,
      creates: [
        session({
          scheduled_on: '2026-12-05',
          session_type: 'threshold',
          target_rpe: 6,
          planned_duration_min: 50,
          steps: [
            { ...nullStep, kind: 'warmup', duration_s: 900 },
            {
              ...nullStep,
              kind: 'repeat',
              times: 3,
              steps: [
                {
                  kind: 'run',
                  duration_s: 480,
                  distance_m: null,
                  pace_min_s_per_km: 275,
                  pace_max_s_per_km: 285,
                  note: null,
                },
                {
                  kind: 'recovery',
                  duration_s: 120,
                  distance_m: null,
                  pace_min_s_per_km: null,
                  pace_max_s_per_km: null,
                  note: null,
                },
              ],
            },
            { ...nullStep, kind: 'cooldown', duration_s: 600 },
          ],
        }),
      ],
      updates: [],
      cancels: [],
    });
    expect(out.isError, out.content).toBe(false);
    const draft = (saved[0]!.payload as TrainingChangePayload).creates[0]!;
    expect(draft.structure[1]).toEqual({
      kind: 'repeat',
      times: 3,
      steps: [
        { kind: 'run', duration_s: 480, pace_min_s_per_km: 275, pace_max_s_per_km: 285 },
        { kind: 'recovery', duration_s: 120 },
      ],
    });
  });

  it('état « à ménager » : la séance intense de demain est proposée, avec un avertissement', async () => {
    const { tb, saved } = toolbox({ painToday: 8 });
    const out = await tb.run('propose_training_change', {
      title: 'Fractionné demain',
      rationale: 'Avancer le fractionné.',
      block: false,
      creates: [],
      updates: [{ ...moveFractionne, scheduled_on: '2026-12-02' }],
      cancels: [],
    });
    expect(out.isError).toBeFalsy();
    expect(out.content).toMatch(/à ménager/);
    expect(saved).toHaveLength(1);
  });

  it('hausse brutale du volume : semaine programmée, avec un avertissement', async () => {
    const { tb, saved } = toolbox();
    const out = await tb.run('propose_training_change', {
      title: 'Grosse semaine',
      rationale: 'Plus de volume.',
      block: false,
      creates: ['2026-12-02', '2026-12-04', '2026-12-05'].map((d) =>
        session({
          scheduled_on: d,
          planned_duration_min: 120,
          target_rpe: 7,
          session_type: 'long_run',
        }),
      ),
      updates: [],
      cancels: [],
    });
    expect(out.isError).toBeFalsy();
    // Volume en minutes de séance, plus de charge sRPE (Remi, 15/12/2026).
    expect(out.content).toMatch(/hausse est brutale/);
    expect(out.content).toMatch(/de séances prévues/);
    expect(out.content).not.toMatch(/charge/);
    expect(saved).toHaveLength(1);
    expect(JSON.stringify(saved[0])).toMatch(/hausse est brutale/);
  });

  it('un exercice inconnu est refusé', async () => {
    const { tb } = toolbox();
    const out = await tb.run('propose_training_change', {
      title: 'Renfo',
      rationale: 'Gainage.',
      block: false,
      creates: [
        session({
          sport: 'strength_training',
          session_type: 'circuit',
          steps: [
            {
              ...nullStep,
              kind: 'exercise',
              exercise_id: '99999999-0000-4000-8000-000000000000',
              sets: 3,
              reps: 10,
            },
          ],
        }),
      ],
      updates: [],
      cancels: [],
    });
    expect(out.isError).toBe(true);
    expect(out.content).toMatch(/exercice inconnu/);
  });
});

// ---------- Edge Function ----------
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

async function events(res: Response): Promise<CoachStreamEvent[]> {
  return (await res.text())
    .split('\n\n')
    .filter((l) => l.startsWith('data: '))
    .map((l) => JSON.parse(l.slice(6)) as CoachStreamEvent);
}

describe('Edge Function coach-sport', () => {
  it('lit la charge, propose un changement de programme et trace le coach sportif', async () => {
    const db = new FakeDb();
    db.rpc.has_consent = true;
    db.rows('user_profiles').push({ user_id: USER, timezone: 'Europe/Paris' });
    const steps: ScriptStep[] = [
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
              title: 'Fractionné vendredi',
              rationale: 'Réunion jeudi.',
              block: false,
              creates: [],
              updates: [moveFractionne],
              cancels: [],
            },
          },
        ],
      },
      {
        text: (r) =>
          `Ta charge récente est de ${JSON.parse(r[0] as string).recent_weekly_load_4w} par semaine. Je te propose de décaler le fractionné à vendredi.`,
      },
    ];
    const model = scriptedModel(steps);
    const handler = createSportCoachHandler({
      env,
      createUserClient: () => fakeClient(db, USER) as never,
      createServiceClient: () => fakeClient(db, null) as never,
      createSportData: () => createSportFixtureData(),
      createModel: () => model,
      now: () => new Date('2026-12-01T09:00:00Z'),
    });
    const ev = await events(
      await handler(
        new Request('http://localhost/functions/v1/coach-sport', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer jwt' },
          body: JSON.stringify({ message: 'Je ne peux pas jeudi soir, on décale ?' }),
        }),
      ),
    );
    expect(ev.map((e) => e.type)).toContain('proposal');
    expect(ev.at(-1)?.type).toBe('done');
    expect(model.requests[0]?.system).toMatch(/coach de l'écran Sport/);
    expect(model.requests[0]?.tools.map((t) => t.name)).toContain('propose_training_change');
    expect(db.rows('coach_conversations')[0]).toMatchObject({ coach: 'sport' });
    expect(db.rows('coach_proposals')[0]).toMatchObject({
      coach: 'sport',
      kind: 'training_change',
    });
    expect(db.rows('ai_usage')[0]).toMatchObject({
      coach: 'sport',
      prompt_version: SPORT_PROMPT.version,
    });
    expect(db.rows('audit_logs')[0]).toMatchObject({ actor: 'coach.sport' });
    const answer = db.rows('coach_messages').find((m) => m.role === 'assistant');
    expect(answer?.number_check).toMatchObject({ ok: true });
  });
});

describe('Bilan automatique après une séance (brief session)', () => {
  async function setupSession(steps: ScriptStep[]) {
    const db = new FakeDb();
    db.rpc.has_consent = true;
    db.rows('user_profiles').push({ user_id: USER, timezone: 'Europe/Paris' });
    db.rows('user_preferences').push({ user_id: USER, coach_auto_review: false });
    const data = createSportFixtureData();
    const [run] = await data.activities('2026-11-29', '2026-11-29');
    db.rows('activities').push({ ...run, user_id: USER });
    const model = scriptedModel(steps);
    const handler = createSportCoachHandler({
      env: { ...env, dailyMessageLimit: 20 },
      createUserClient: () => fakeClient(db, USER) as never,
      createServiceClient: () => fakeClient(db, null) as never,
      createSportData: () => createSportFixtureData(),
      createData: () => createFixtureData(),
      createModel: () => model,
      now: () => new Date('2026-12-01T09:00:00Z'),
    });
    const post = (body: unknown) =>
      new Request('http://localhost/functions/v1/coach-sport', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer jwt' },
        body: JSON.stringify(body),
      });
    return { db, handler, model, post, run: run! };
  }

  it('analyse la séance : lectures jointes, conversation du jour de séance, séance tracée', async () => {
    const { db, handler, model, post, run } = await setupSession([
      { text: '**Sortie longue de 1 h 20.** Analyse.' },
      { text: 'Réponse.' },
      { text: 'Nouvelle analyse.' },
    ]);
    const req = {
      message: 'Analyse ma séance.',
      automatic: true,
      brief: 'session',
      activity_id: run.id,
      screen: 'sport',
    };
    // Analyse demandée même si les bilans automatiques sont coupés (bouton de la fiche).
    expect((await events(await handler(post(req)))).at(-1)?.type).toBe('done');
    expect(db.rows('coach_conversations')[0]).toMatchObject({
      coach: 'sport',
      origin: 'auto_daily',
      brief: 'session',
      brief_date: '2026-11-29',
      title: 'Analyse des séances du 29 novembre',
    });
    const first = model.requests[0]!;
    const sys = first.messages.find((m) => m.role === 'system') as { text: string };
    expect(sys.text).toContain('<get_session_analysis>');
    expect(sys.text).toContain('"similar_before"');
    expect(sys.text).toContain('<get_meal_analysis>');
    expect(sys.text).toContain('<get_training_calendar>');
    expect(sys.text).toContain('le 2026-11-29');
    expect(sys.text).toContain('1 h 20');
    // Analyse automatique : pas d'outil de proposition.
    expect(first.tools.map((t) => t.name)).not.toContain('propose_training_change');
    const msgs = db.rows('coach_messages') as { role: string; activity_id?: string }[];
    expect(msgs.map((m) => m.activity_id)).toEqual([run.id, run.id]);

    // Question posée sous l'analyse : même jour de séance joint, pas de séance tracée.
    const conv = db.rows('coach_conversations')[0] as { id: string };
    expect(
      (
        await events(await handler(post({ message: 'Et ma cadence ?', conversation_id: conv.id })))
      ).at(-1)?.type,
    ).toBe('done');
    const q = model.requests[1]!.messages.find((m) => m.role === 'system') as { text: string };
    expect(q.text).toContain('Question posée sous ton analyse des séances du 2026-11-29');
    expect(q.text).toContain('<get_session_analysis>');

    // Relance : même conversation, consigne de mise à jour ; puis limite par séance atteinte.
    expect((await events(await handler(post(req)))).at(-1)?.type).toBe('done');
    const again = model.requests[2]!.messages.find((m) => m.role === 'system') as { text: string };
    expect(again.text).toContain('Nouvelle analyse demandée');
    expect(db.rows('coach_conversations')).toHaveLength(1);
    expect((await handler(post(req))).status).toBe(409);
  });

  it('refuse une séance inconnue, trop ancienne ou un activity_id hors analyse de séance', async () => {
    const { db, handler, post, run } = await setupSession([{ text: 'ok' }]);
    const base = { message: 'Analyse.', automatic: true, brief: 'session' };
    expect(
      (await handler(post({ ...base, activity_id: 'bbbbbbbb-0000-4000-8000-00000000000b' })))
        .status,
    ).toBe(400);
    expect((await handler(post(base))).status).toBe(400);
    expect((await handler(post({ message: 'Salut', activity_id: run.id }))).status).toBe(400);
    (db.rows('activities')[0] as { local_date: string }).local_date = '2026-09-01';
    expect((await handler(post({ ...base, activity_id: run.id }))).status).toBe(400);
  });
});
