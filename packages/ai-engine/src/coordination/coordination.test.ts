import type { DayTypeRow, PlanDayRow, TandemClient } from '@tandem/api-client';
import type { CoordinationAlertDraft } from '@tandem/coach-coordination';
import { describe, expect, it } from 'vitest';
import { createSportFixtureData, SPORT_FIX } from '../testing/sport-fixtures';
import {
  coordinationEnvFrom,
  createCoordinationHandler,
  runCoordination,
  type AlertRow,
  type CoordinationData,
  type CoordinationStore,
} from './handler';

const TODAY = SPORT_FIX.today; // mardi 1er décembre 2026 ; fractionné (effort 8) jeudi 3
const LOW = 'd0000000-0000-4000-8000-000000000001';
const RUN = 'd0000000-0000-4000-8000-000000000002';

const dayType = (id: string, name: string, over: Partial<DayTypeRow>): DayTypeRow =>
  ({
    id,
    user_id: 'u',
    name,
    category: 'custom',
    carb_level: null,
    energy_kcal: null,
    protein_g: null,
    carbs_g: null,
    fat_g: null,
    fiber_g: null,
    water_ml: null,
    meal_split: {},
    origin: 'manual',
    algorithm_version: null,
    rationale: null,
    is_default: false,
    position: 1,
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
    ...over,
  }) as DayTypeRow;

const types = [
  dayType(LOW, 'Repos bas', { category: 'rest', carb_level: 'low' }),
  dayType(RUN, 'Course', { category: 'running', carb_level: 'high', is_default: true }),
];

function data(
  plan: PlanDayRow[],
  opts: Parameters<typeof createSportFixtureData>[0] = {},
): CoordinationData {
  return {
    sport: createSportFixtureData(opts),
    planDays: async (from, to) => plan.filter((p) => p.local_date >= from && p.local_date <= to),
    dayTypes: async () => types,
  };
}
const planDay = (date: string, dayTypeId: string | null, updatedAt = '2026-11-30T10:00:00Z') =>
  ({
    id: `plan-${date}`,
    user_id: 'u',
    local_date: date,
    day_type_id: dayTypeId,
    template_id: null,
    notes: null,
    created_at: updatedAt,
    updated_at: updatedAt,
  }) as PlanDayRow;

/** Journal en mémoire, même logique que la table (identité date + règle + empreinte). */
function memoryStore(events: string[] = []) {
  const rows: AlertRow[] = [];
  const flags: string[] = [];
  let n = 0;
  const store: CoordinationStore = {
    async claimEvents() {
      const e = [...events];
      events.length = 0;
      return e;
    },
    async listAlerts(_u, from, to) {
      return rows.filter((r) => r.local_date >= from && r.local_date <= to).map((r) => ({ ...r }));
    },
    async expireBefore(_u, date) {
      for (const r of rows)
        if (r.status === 'open' && r.local_date < date)
          Object.assign(r, { status: 'expired', decided_at: 'now' });
    },
    async insertAlerts(userId, drafts: readonly CoordinationAlertDraft[]) {
      for (const a of drafts)
        rows.push({
          id: `a${++n}`,
          user_id: userId,
          local_date: a.date,
          rule: a.rule,
          severity: a.severity,
          owner: a.owner,
          title: a.title,
          reasons: a.reasons,
          suggestion: a.suggestion as AlertRow['suggestion'],
          data_used: a.dataUsed as AlertRow['data_used'],
          algorithms: a.algorithms,
          inputs_hash: a.inputsHash,
          status: 'open',
          applied_ref: null,
          created_at: 'now',
          decided_at: null,
        });
    },
    async resolveAlerts(_u, ids) {
      for (const r of rows)
        if (ids.includes(r.id)) Object.assign(r, { status: 'resolved', decided_at: 'now' });
    },
    async raiseRecoveryFlag(_u, today) {
      if (flags.includes(today)) return false;
      flags.push(today);
      return true;
    },
  };
  return { store, rows, flags };
}

describe('moteur de coordination côté serveur', () => {
  it('journalise la contradiction, ne la duplique pas, puis la résout quand elle disparaît', async () => {
    const { store, rows } = memoryStore(['training.plan_changed', 'nutrition.plan_changed']);
    const plan = [planDay('2026-12-03', LOW)];
    const first = await runCoordination({ userId: 'u', today: TODAY, data: data(plan), store });
    expect(first.events).toEqual(['training.plan_changed', 'nutrition.plan_changed']);
    expect(first.created).toBe(1);
    expect(first.alerts.map((a) => [a.rule, a.local_date])).toEqual([
      ['hard_session_low_carb', '2026-12-03'],
    ]);
    expect(first.alerts[0]?.suggestion).toMatchObject({ kind: 'set_day_type', day_type_id: RUN });
    expect(first.alerts[0]?.data_used).toMatchObject({
      sessions: [{ title: 'Fractionné 6 × 800 m', target_rpe: 8 }],
    });

    const again = await runCoordination({ userId: 'u', today: TODAY, data: data(plan), store });
    expect(again.created).toBe(0);
    expect(rows).toHaveLength(1);

    // L'utilisateur a changé le type de la journée lui-même : la contradiction disparaît.
    const fixed = [planDay('2026-12-03', RUN, '2026-12-01T09:00:00Z')];
    const third = await runCoordination({ userId: 'u', today: TODAY, data: data(fixed), store });
    expect(third.resolved).toBe(1);
    expect(third.alerts).toEqual([]);
    expect(rows[0]?.status).toBe('resolved');
  });

  it('une alerte ignorée ne revient pas tant que ses entrées sont les mêmes', async () => {
    const { store, rows } = memoryStore();
    const plan = [planDay('2026-12-03', LOW)];
    await runCoordination({ userId: 'u', today: TODAY, data: data(plan), store });
    Object.assign(rows[0]!, { status: 'dismissed', decided_at: 'now' });
    const next = await runCoordination({ userId: 'u', today: TODAY, data: data(plan), store });
    expect(next.alerts).toEqual([]);
    expect(rows).toHaveLength(1);
  });

  it('expire les alertes passées sans décision', async () => {
    const { store, rows } = memoryStore();
    await runCoordination({
      userId: 'u',
      today: TODAY,
      data: data([planDay('2026-12-03', LOW)]),
      store,
    });
    await runCoordination({ userId: 'u', today: '2026-12-04', data: data([]), store });
    expect(rows[0]?.status).toBe('expired');
  });

  it('état « à ménager » : alerte pour le coach sportif et événement recovery.flag_raised', async () => {
    const { store, flags } = memoryStore();
    const d = data([], { fatigueToday: 5 });
    // Séance intense demain (le fractionné de jeudi avancé à mercredi).
    const planned = d.sport.planned.bind(d.sport);
    d.sport = {
      ...d.sport,
      planned: async (from, to) =>
        (await planned(from, '2026-12-31'))
          .map((p) => (p.target_rpe === 8 ? { ...p, scheduled_on: '2026-12-02' } : p))
          .filter((p) => p.scheduled_on >= from && p.scheduled_on <= to),
    };
    const run = await runCoordination({ userId: 'u', today: TODAY, data: d, store });
    expect(flags).toEqual([TODAY]);
    const alert = run.alerts.find((a) => a.rule === 'hard_session_while_ease');
    expect(alert).toMatchObject({ local_date: '2026-12-02', owner: 'sport', severity: 'warning' });
    expect(alert?.suggestion).toMatchObject({ kind: 'ask_coach', coach: 'sport' });
    // Un seul événement par jour.
    await runCoordination({ userId: 'u', today: TODAY, data: d, store });
    expect(flags).toEqual([TODAY]);
  });
});

describe('Edge Function coordination', () => {
  const env = coordinationEnvFrom(
    (k) => ({ SUPABASE_URL: 'http://x', ALLOWED_ORIGINS: 'https://app.test' })[k],
  );
  const client = (user: { id: string } | null) =>
    ({
      auth: { getUser: async () => ({ data: { user }, error: null }) },
      from: () => ({
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: { timezone: 'Europe/Paris' } }) }),
        }),
      }),
    }) as unknown as TandemClient;

  it('refuse sans authentification', async () => {
    const handle = createCoordinationHandler({ env, createUserClient: () => client(null) });
    expect((await handle(new Request('http://x', { method: 'POST' }))).status).toBe(401);
    const res = await handle(
      new Request('http://x', { method: 'POST', headers: { Authorization: 'Bearer t' } }),
    );
    expect(res.status).toBe(401);
  });

  it('renvoie les alertes ouvertes du jour (date locale de l’utilisateur)', async () => {
    const { store } = memoryStore();
    const handle = createCoordinationHandler({
      env,
      createUserClient: () => client({ id: 'u' }),
      createServiceClient: () => ({}) as never,
      createStore: () => store,
      createData: () => data([planDay('2026-12-03', LOW)]),
      now: () => new Date('2026-12-01T07:00:00Z'),
    });
    const res = await handle(
      new Request('http://x', {
        method: 'POST',
        headers: { Authorization: 'Bearer t', origin: 'https://app.test' },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://app.test');
    const body = (await res.json()) as { today: string; alerts: AlertRow[] };
    expect(body.today).toBe(TODAY);
    expect(body.alerts).toHaveLength(1);
  });
});
