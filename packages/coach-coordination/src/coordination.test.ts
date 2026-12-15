import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SessionSpec, TrainingChangeInput } from '@tandem/validation';
import { describe, expect, it } from 'vitest';
import {
  ALGORITHMS,
  crossCheck,
  dayLabel,
  lowCarbConflicts,
  validateTrainingChange,
  type CoordinationContext,
  type CoordinationDay,
} from './index';

const TODAY = '2026-12-01'; // mardi
const T = {
  low: 'd0000000-0000-4000-8000-000000000001',
  run: 'd0000000-0000-4000-8000-000000000002',
  runHigh: 'd0000000-0000-4000-8000-000000000003',
  rest: 'd0000000-0000-4000-8000-000000000004',
};
const dayTypes: CoordinationContext['dayTypes'] = [
  { id: T.low, name: 'Repos bas', category: 'rest', carb_level: 'low', is_default: false },
  { id: T.run, name: 'Course', category: 'running', carb_level: 'moderate', is_default: true },
  {
    id: T.runHigh,
    name: 'Course longue',
    category: 'running',
    carb_level: 'high',
    is_default: false,
  },
  { id: T.rest, name: 'Repos', category: 'rest', carb_level: 'moderate', is_default: false },
];
const intervals = {
  id: 's1',
  sport: 'running' as const,
  title: 'Fractionné',
  durationMin: 50,
  targetRpe: 8,
};
const easy = {
  id: 's2',
  sport: 'running' as const,
  title: 'Footing',
  durationMin: 40,
  targetRpe: 4,
};
const plan = (dayTypeId: string | null) => ({
  id: `p-${dayTypeId}`,
  updatedAt: '2026-11-30T10:00:00+00:00',
  dayTypeId,
});
const ctx = (
  days: CoordinationDay[],
  over: Partial<CoordinationContext> = {},
): CoordinationContext => ({
  today: TODAY,
  days,
  dayTypes,
  readiness: { level: 'favorable', signals: [] },
  ...over,
});

describe('versions d’algorithmes ↔ migration', () => {
  const dir = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
  const sql = readdirSync(dir)
    .map((f) => readFileSync(join(dir, f), 'utf8'))
    .join('\n');
  it('chaque contrôle est déclaré dans algorithm_versions', () => {
    for (const a of ALGORITHMS) expect(sql).toContain(`('${a.id}', '${a.version}'`);
  });
});

describe('contrôle croisé sport ↔ nutrition (coordination.cross_check)', () => {
  it('signale une séance intense un jour à glucides bas et propose un type adapté', () => {
    const r = crossCheck(ctx([{ date: '2026-12-03', sessions: [intervals], plan: plan(T.low) }]));
    expect(r.value).toHaveLength(1);
    const a = r.value[0]!;
    expect(a.rule).toBe('hard_session_low_carb');
    expect(a.severity).toBe('warning');
    expect(a.owner).toBe('nutrition');
    expect(a.title).toBe('Jeudi 3 décembre : séance intense un jour à glucides bas');
    expect(a.suggestion).toEqual({
      kind: 'set_day_type',
      day_type_id: T.runHigh,
      day_type_name: 'Course longue',
      plan_day_id: `p-${T.low}`,
      plan_updated_at: '2026-11-30T10:00:00+00:00',
    });
    expect(a.algorithms).toEqual([
      'coordination.cross_check@1.0.0',
      'nutrition.day_type_suggestion@1.0.0',
    ]);
    expect(a.dataUsed).toMatchObject({ day_type: { carb_level: 'low' } });
  });

  it('une séance longue (≥ 90 min) compte aussi', () => {
    const long = { ...easy, durationMin: 100, targetRpe: 5 };
    const r = crossCheck(ctx([{ date: '2026-12-02', sessions: [long], plan: plan(T.low) }]));
    expect(r.value[0]?.title).toBe('Demain : séance longue un jour à glucides bas');
  });

  it('séance légère un jour « repos » : simple information', () => {
    const r = crossCheck(ctx([{ date: TODAY, sessions: [easy], plan: plan(T.rest) }]));
    expect(r.value.map((a) => [a.rule, a.severity])).toEqual([
      ['rest_type_on_session_day', 'info'],
    ]);
    expect(r.value[0]?.suggestion).toMatchObject({ kind: 'set_day_type', day_type_id: T.run });
  });

  it('ne dit rien sans plan nutritionnel, ou quand le type convient', () => {
    expect(crossCheck(ctx([{ date: TODAY, sessions: [intervals], plan: null }])).value).toEqual([]);
    expect(
      crossCheck(ctx([{ date: TODAY, sessions: [intervals], plan: plan(T.runHigh) }])).value,
    ).toEqual([]);
    expect(crossCheck(ctx([{ date: TODAY, sessions: [easy], plan: plan(T.run) }])).value).toEqual(
      [],
    );
  });

  it('pas de restriction automatique : un jour sans séance n’est jamais signalé', () => {
    expect(crossCheck(ctx([{ date: TODAY, sessions: [], plan: plan(T.runHigh) }])).value).toEqual(
      [],
    );
  });

  it('ne propose jamais un type à glucides bas', () => {
    const onlyLow = dayTypes.filter((t) => t.carb_level === 'low');
    const r = crossCheck(
      ctx([{ date: TODAY, sessions: [intervals], plan: plan(T.low) }], { dayTypes: onlyLow }),
    );
    expect(r.value[0]?.suggestion).toBeNull();
    expect(r.value[0]?.reasons.at(-1)).toContain('Crée un type de journée');
  });

  it('ignore les jours hors fenêtre (passé, au-delà de 7 jours)', () => {
    const days = ['2026-11-30', '2026-12-08'].map((date) => ({
      date,
      sessions: [intervals],
      plan: plan(T.low),
    }));
    expect(crossCheck(ctx(days)).value).toEqual([]);
  });
});

describe('contrôle croisé récupération ↔ sport', () => {
  it('état « à ménager » : séance intense aujourd’hui ou demain → demander au coach sportif', () => {
    const r = crossCheck(
      ctx(
        [
          { date: TODAY, sessions: [easy], plan: null },
          { date: '2026-12-02', sessions: [intervals], plan: null },
          { date: '2026-12-03', sessions: [intervals], plan: null },
        ],
        { readiness: { level: 'ease', signals: ['Tu te déclares épuisé (5/5).'] } },
      ),
    );
    expect(r.value).toHaveLength(1);
    const a = r.value[0]!;
    expect(a).toMatchObject({
      rule: 'hard_session_while_ease',
      date: '2026-12-02',
      owner: 'sport',
      severity: 'warning',
    });
    expect(a.reasons).toContain('Tu te déclares épuisé (5/5).');
    expect(a.suggestion).toMatchObject({ kind: 'ask_coach', coach: 'sport' });
  });

  it('état « à surveiller » : information pour aujourd’hui seulement', () => {
    const days = [
      { date: TODAY, sessions: [intervals], plan: null },
      { date: '2026-12-02', sessions: [intervals], plan: null },
    ];
    const r = crossCheck(ctx(days, { readiness: { level: 'watch', signals: [] } }));
    expect(r.value.map((a) => [a.rule, a.date, a.severity])).toEqual([
      ['hard_session_while_watch', TODAY, 'info'],
    ]);
  });

  it('déterministe : mêmes entrées, mêmes alertes et mêmes empreintes', () => {
    const days = [{ date: '2026-12-03', sessions: [intervals], plan: plan(T.low) }];
    const a = crossCheck(ctx(days));
    const b = crossCheck(ctx(days));
    expect(a).toEqual(b);
    const moved = crossCheck(ctx([{ ...days[0]!, sessions: [{ ...intervals, targetRpe: 9 }] }]));
    expect(moved.value[0]?.inputsHash).not.toBe(a.value[0]?.inputsHash);
  });
});

describe('libellés de date', () => {
  it('aujourd’hui, demain, puis jour et date', () => {
    expect(dayLabel(TODAY, TODAY)).toBe('aujourd’hui');
    expect(dayLabel('2026-12-02', TODAY)).toBe('demain');
    expect(dayLabel('2026-12-05', TODAY)).toBe('samedi 5 décembre');
  });
});

describe('proposition du coach sportif ↔ plan nutritionnel', () => {
  const lowDays = new Map([['2026-12-04', { name: 'Repos bas', carb_level: 'low' as const }]]);

  it('lowCarbConflicts : séance intense ou longue un jour LOW', () => {
    expect(
      lowCarbConflicts(
        [
          { scheduled_on: '2026-12-04', planned_duration_min: 50, target_rpe: 8 },
          { scheduled_on: '2026-12-05', planned_duration_min: 120, target_rpe: 8 },
        ],
        lowDays,
      ),
    ).toEqual([
      'Le 2026-12-04 est prévu « Repos bas » (glucides bas) côté nutrition : après validation, l’app te proposera un type de journée adapté à la séance.',
    ]);
    expect(
      lowCarbConflicts(
        [{ scheduled_on: '2026-12-04', planned_duration_min: 40, target_rpe: 4 }],
        lowDays,
      ),
    ).toEqual([]);
  });

  it('validateTrainingChange avertit (sans refuser) et le dit dans les contrôles', () => {
    const session: SessionSpec = {
      sport: 'running',
      title: 'Seuil',
      scheduled_on: '2026-12-04',
      start_time: null,
      planned_duration_min: 45,
      planned_distance_m: null,
      target_rpe: 8,
      session_type: 'threshold',
      steps: [],
      notes: null,
    };
    const input: TrainingChangeInput = {
      title: 'Seuil vendredi',
      rationale: 'r',
      block: false,
      creates: [session],
      updates: [],
      cancels: [],
      day_types: [],
    };
    const check = validateTrainingChange(input, {
      today: TODAY,
      planned: [],
      exercises: new Map(),
      status: {
        recentWeeklyMinutes: 1000,
        sensitivity: 'standard',
        readiness: { level: 'favorable', signals: [] },
      },
      nutritionDays: lowDays,
    });
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect(check.computed.warnings.join(' ')).toContain('« Repos bas » (glucides bas)');
    expect(check.computed.checks).toContain(
      'Comparée à ton plan nutritionnel (types de journée déjà prévus).',
    );
    expect(check.algorithms).toEqual(['coach.training_validation@1.4.0']);
  });
});
