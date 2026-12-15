import { addDays } from '@tandem/domain';
import type { SessionSpec, SessionUpdate, TrainingChangeInput } from '@tandem/validation';
import { describe, expect, it } from 'vitest';
import {
  structureSummary,
  toStructure,
  trainingStatus,
  validateTrainingChange,
  type PlannedInfo,
  type TrainingProposalContext,
} from './training-proposals';

const TODAY = '2026-12-01'; // mardi ; semaine du lundi 30 novembre
const SQUAT = '33333333-3333-4333-8333-333333333333';
const ID = {
  intervals: '44444444-4444-4444-8444-444444444441',
  long: '44444444-4444-4444-8444-444444444442',
  past: '44444444-4444-4444-8444-444444444443',
  done: '44444444-4444-4444-8444-444444444444',
};

const planned = (
  over: Partial<PlannedInfo> & Pick<PlannedInfo, 'id' | 'scheduled_on'>,
): PlannedInfo => ({
  sport: 'running',
  title: null,
  start_time: null,
  planned_duration_min: 50,
  planned_distance_m: null,
  target_rpe: 5,
  running_type: 'easy',
  strength_format: null,
  tennis_type: null,
  structure: [],
  notes: null,
  status: 'planned',
  updated_at: '2026-11-20T08:00:00.123456+00:00',
  ...over,
});

const ctx = (over: Partial<TrainingProposalContext['status']> = {}): TrainingProposalContext => ({
  today: TODAY,
  planned: [
    planned({
      id: ID.intervals,
      scheduled_on: '2026-12-02',
      title: 'Fractionné',
      target_rpe: 8,
      running_type: 'intervals',
    }),
    planned({
      id: ID.long,
      scheduled_on: '2026-12-06',
      title: 'Sortie longue',
      planned_duration_min: 90,
      target_rpe: 6,
      running_type: 'long_run',
    }),
    planned({ id: ID.past, scheduled_on: '2026-11-28' }),
    planned({ id: ID.done, scheduled_on: '2026-12-01', status: 'completed' }),
  ],
  exercises: new Map([[SQUAT, { id: SQUAT, name: 'Squat', measure: 'reps' as const }]]),
  status: {
    recentWeeklyMinutes: 1000,
    sensitivity: 'standard',
    readiness: { level: 'favorable', signals: [] },
    ...over,
  },
});

const spec = (over: Partial<SessionSpec> = {}): SessionSpec => ({
  sport: 'running',
  title: 'Footing',
  scheduled_on: '2026-12-04',
  start_time: null,
  planned_duration_min: 40,
  planned_distance_m: null,
  target_rpe: 4,
  session_type: 'easy',
  steps: [],
  notes: null,
  ...over,
});
const update = (
  over: Partial<SessionUpdate> & Pick<SessionUpdate, 'planned_session_id'>,
): SessionUpdate => ({
  sport: null,
  title: null,
  scheduled_on: null,
  start_time: null,
  planned_duration_min: null,
  planned_distance_m: null,
  target_rpe: null,
  session_type: null,
  steps: null,
  notes: null,
  ...over,
});
const change = (over: Partial<TrainingChangeInput>): TrainingChangeInput => ({
  title: 'Semaine',
  rationale: 'Pourquoi',
  block: false,
  creates: [],
  updates: [],
  cancels: [],
  day_types: [],
  ...over,
});
const step = (over: Record<string, unknown>) => ({
  kind: 'run' as const,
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
  ...over,
});

describe('séances structurées', () => {
  it('range les étapes du modèle au format de l’app', () => {
    const s = toStructure([
      step({ kind: 'warmup', duration_s: 900 }),
      step({
        kind: 'repeat',
        times: 6,
        steps: [
          {
            kind: 'run',
            duration_s: null,
            distance_m: 400,
            pace_min_s_per_km: 240,
            pace_max_s_per_km: 250,
            note: null,
          },
          {
            kind: 'recovery',
            duration_s: 90,
            distance_m: null,
            pace_min_s_per_km: null,
            pace_max_s_per_km: null,
            note: null,
          },
        ],
      }),
      step({ kind: 'cooldown', duration_s: 600 }),
    ]);
    expect(s).toEqual([
      { kind: 'warmup', duration_s: 900 },
      {
        kind: 'repeat',
        times: 6,
        steps: [
          { kind: 'run', distance_m: 400, pace_min_s_per_km: 240, pace_max_s_per_km: 250 },
          { kind: 'recovery', duration_s: 90 },
        ],
      },
      { kind: 'cooldown', duration_s: 600 },
    ]);
    expect(structureSummary(s, new Map())).toBe(
      'échauffement 15 min, 6 × (400 m à 4:00-4:10/km + 2 min), retour au calme 10 min',
    );
  });
});

describe('changement de programme', () => {
  it('déplace, annule et crée, avec la charge prévue recalculée', () => {
    const r = validateTrainingChange(
      change({
        updates: [update({ planned_session_id: ID.intervals, scheduled_on: '2026-12-03' })],
        cancels: [ID.long],
        creates: [
          spec({
            sport: 'strength_training',
            session_type: 'circuit',
            title: 'Renfo',
            scheduled_on: '2026-12-05',
            target_rpe: 5,
            steps: [step({ kind: 'exercise', exercise_id: SQUAT, sets: 3, reps: 10, load_kg: 40 })],
          }),
        ],
      }),
      ctx(),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payload.updates).toEqual([
      {
        id: ID.intervals,
        base_updated_at: '2026-11-20T08:00:00.123456+00:00',
        changes: { scheduled_on: '2026-12-03' },
      },
    ]);
    expect(r.payload.cancels).toEqual([
      { id: ID.long, base_updated_at: '2026-11-20T08:00:00.123456+00:00' },
    ]);
    expect(r.payload.creates[0]).toMatchObject({ strength_format: 'circuit', running_type: null });
    expect(r.validationLevel).toBe('confirm');
    const t = r.computed.training!;
    expect(t.operations.map((o) => [o.op, o.date, o.previous_date])).toEqual([
      ['update', '2026-12-03', '2026-12-02'],
      ['create', '2026-12-05', null],
      ['cancel', '2026-12-06', null],
    ]);
    expect(t.operations[1]?.summary).toBe('Squat 3 × 10 à 40 kg');
    // Volume en minutes de séance (Remi, 15/12/2026) : avant 50 + 90 = 140 ; après 50 + 40 = 90.
    expect(t.weeks).toEqual([
      { week_start: '2026-11-30', before: 140, after: 90, unknown_sessions: 0 },
    ]);
  });

  it('refuse une séance passée, réalisée, inconnue ou visée deux fois', () => {
    const r = validateTrainingChange(
      change({
        updates: [
          update({ planned_session_id: ID.past, target_rpe: 3 }),
          update({ planned_session_id: ID.done, target_rpe: 3 }),
          update({ planned_session_id: '55555555-5555-4555-8555-555555555555', target_rpe: 3 }),
        ],
        cancels: [ID.past],
      }),
      ctx(),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.join(' ')).toMatch(/passée/);
    expect(r.errors.join(' ')).toMatch(/n'est plus prévue/);
    expect(r.errors.join(' ')).toMatch(/introuvable/);
    expect(r.errors.join(' ')).toMatch(/qu'une fois/);
  });

  it('refuse une date hors horizon, un exercice inconnu et un type incompatible', () => {
    const r = validateTrainingChange(
      change({
        creates: [
          spec({ scheduled_on: addDays(TODAY, 90) }),
          spec({
            sport: 'strength_training',
            session_type: 'traditional',
            steps: [
              step({
                kind: 'exercise',
                exercise_id: '66666666-6666-4666-8666-666666666666',
                sets: 3,
                reps: 8,
              }),
            ],
          }),
          spec({ sport: 'tennis', session_type: 'intervals' }),
        ],
      }),
      ctx(),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toHaveLength(3);
  });

  it('une hausse de volume brutale ne bloque jamais : avertissement seulement', () => {
    const big = validateTrainingChange(
      change({
        creates: [spec({ scheduled_on: '2026-12-03', planned_duration_min: 120, target_rpe: 7 })],
      }),
      ctx({ recentWeeklyMinutes: 100 }),
    );
    // 140 + 120 = 260 min, soit 260 % de 100 : programmée, avec un avertissement.
    expect(big.ok).toBe(true);
    if (big.ok) {
      expect(big.computed.warnings.join(' ')).toMatch(/hausse est brutale/);
      expect(big.payload.creates).toHaveLength(1);
    }
    const mid = validateTrainingChange(
      change({
        creates: [spec({ scheduled_on: '2026-12-04', planned_duration_min: 30, target_rpe: 4 })],
      }),
      ctx({ recentWeeklyMinutes: 130 }),
    );
    // 140 + 30 = 170 min, soit 131 % de 130 : avertissement (seuil standard 130 %, renforcé à 150 %).
    expect(mid.ok).toBe(true);
    if (mid.ok) expect(mid.computed.warnings.join(' ')).toMatch(/hausse nette/);
  });

  it('une baisse de volume passe toujours', () => {
    const r = validateTrainingChange(
      change({ cancels: [ID.long] }),
      ctx({ recentWeeklyMinutes: 100 }),
    );
    expect(r.ok).toBe(true);
  });

  it('sans historique, prévient sans comparer', () => {
    const r = validateTrainingChange(
      change({ creates: [spec()] }),
      ctx({ recentWeeklyMinutes: null }),
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.computed.warnings.join(' ')).toMatch(/4 semaines/);
  });

  it('état « à ménager » : séance intense aujourd’hui ou demain acceptée avec avertissement', () => {
    const ease = ctx({ readiness: { level: 'ease', signals: [] } });
    const hard = validateTrainingChange(
      change({ creates: [spec({ scheduled_on: '2026-12-01', target_rpe: 8 })] }),
      ease,
    );
    expect(hard.ok).toBe(true);
    if (hard.ok) expect(hard.computed.warnings.join(' ')).toMatch(/à ménager/);
    const easy = validateTrainingChange(
      change({
        updates: [
          update({ planned_session_id: ID.intervals, target_rpe: 3, session_type: 'easy' }),
        ],
      }),
      ease,
    );
    expect(easy.ok).toBe(true);
    if (easy.ok)
      expect(easy.payload.updates[0]?.changes).toEqual({
        target_rpe: 3,
        running_type: 'easy',
        strength_format: null,
        tennis_type: null,
      });
  });

  it('signale deux séances intenses de suite', () => {
    const r = validateTrainingChange(
      change({
        creates: [spec({ scheduled_on: '2026-12-03', target_rpe: 7, planned_duration_min: 30 })],
      }),
      ctx(),
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.computed.warnings.join(' ')).toMatch(/Deux séances intenses de suite/);
  });

  it('un bloc demande une confirmation explicite et partage une série', () => {
    const creates = [0, 7, 14, 21].map((k) => spec({ scheduled_on: addDays('2026-12-07', k) }));
    const r = validateTrainingChange(
      change({ block: true, creates }),
      ctx({ recentWeeklyMinutes: 1000 }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.validationLevel).toBe('confirm_explicit');
    expect(r.payload.block).toBe(true);
    expect(r.computed.training?.weeks).toHaveLength(4);
  });
});

describe('état d’entraînement (moteurs)', () => {
  it('charge sRPE hebdomadaire et état du jour', () => {
    const activities = Array.from({ length: 42 }, (_, i) => addDays('2026-10-19', i))
      .filter((_, i) => i % 2 === 0)
      .map((d, i) => ({
        id: `a${i}`,
        local_date: d,
        sport: 'running' as const,
        duration_s: 3000,
        rpe: 5,
      }));
    const s = trainingStatus({
      today: TODAY,
      activities,
      checkins: [],
      metrics: [],
      sensitivity: 'standard',
    });
    expect(s.weeks).toHaveLength(6);
    expect(s.recentWeeklyLoad).toBeGreaterThan(0);
    expect(s.srpe?.weekLoad).toBeGreaterThan(0);
    expect(s.readiness.signals.length).toBeGreaterThan(0);
  });
});

describe('programmer la semaine : types de journée', () => {
  const HIGH = '55555555-5555-4555-8555-555555555551';
  const MOD = '55555555-5555-4555-8555-555555555552';
  const LOW = '55555555-5555-4555-8555-555555555553';
  const withTypes = (): TrainingProposalContext => ({
    ...ctx(),
    dayTypes: [
      { id: HIGH, name: 'High', carb_level: 'high' },
      { id: MOD, name: 'Moderate', carb_level: 'moderate' },
      { id: LOW, name: 'Low', carb_level: 'low' },
    ],
    nutritionDays: new Map([['2026-12-03', { name: 'Low', carb_level: 'low', day_type_id: LOW }]]),
  });

  it('inscrit les types avec les séances, sur la même carte', () => {
    const r = validateTrainingChange(
      change({
        creates: [spec({ scheduled_on: '2026-12-04' })],
        day_types: [
          { date: '2026-12-02', day_type_id: HIGH },
          { date: '2026-12-03', day_type_id: LOW },
          { date: '2026-12-04', day_type_id: MOD },
        ],
      }),
      withTypes(),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Le 3 est déjà « Low » : pas repris.
    expect(r.payload.day_types).toEqual([
      { date: '2026-12-02', day_type_id: HIGH, base_day_type_id: null },
      { date: '2026-12-04', day_type_id: MOD, base_day_type_id: null },
    ]);
    expect(r.computed.training?.day_types?.map((d) => [d.date, d.name, d.sessions])).toEqual([
      ['2026-12-02', 'High', ['Fractionné']],
      ['2026-12-04', 'Moderate', ['Footing']],
    ]);
  });

  it('accepte une carte avec seulement des types de journée, sans contrôle de charge', () => {
    const r = validateTrainingChange(
      change({ day_types: [{ date: '2026-12-03', day_type_id: MOD }] }),
      withTypes(),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payload.day_types).toEqual([
      { date: '2026-12-03', day_type_id: MOD, base_day_type_id: LOW },
    ]);
    expect(r.computed.training?.day_types?.[0]?.previous).toBe('Low');
    expect(r.computed.training?.weeks).toEqual([]);
    expect(r.computed.warnings).toEqual([]);
    expect(r.validationLevel).toBe('confirm');
  });

  it('refuse des glucides bas un jour de séance intense ou longue', () => {
    const r = validateTrainingChange(
      change({
        day_types: [
          { date: '2026-12-02', day_type_id: LOW },
          { date: '2026-12-06', day_type_id: LOW },
        ],
      }),
      withTypes(),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toHaveLength(2);
    expect(r.errors[0]).toContain('glucides bas');
  });

  it('refuse un type inconnu, une date passée et une carte sans changement', () => {
    const unknown = validateTrainingChange(
      change({ day_types: [{ date: '2026-12-02', day_type_id: SQUAT }] }),
      withTypes(),
    );
    expect(unknown.ok).toBe(false);
    const past = validateTrainingChange(
      change({ day_types: [{ date: '2026-11-30', day_type_id: MOD }] }),
      withTypes(),
    );
    expect(past.ok).toBe(false);
    const same = validateTrainingChange(
      change({ day_types: [{ date: '2026-12-03', day_type_id: LOW }] }),
      withTypes(),
    );
    expect(same.ok).toBe(false);
    if (same.ok) return;
    expect(same.errors[0]).toContain('déjà inscrits');
  });

  it('sans types de journée chez l’utilisateur, le dit au coach', () => {
    const r = validateTrainingChange(
      change({ day_types: [{ date: '2026-12-02', day_type_id: HIGH }] }),
      ctx(),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors[0]).toContain('Types de journée');
  });

  it('une semaine entière demande une confirmation explicite', () => {
    const r = validateTrainingChange(
      change({
        day_types: [0, 1, 2, 3, 4].map((k) => ({
          date: addDays('2026-12-07', k),
          day_type_id: MOD,
        })),
      }),
      withTypes(),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.validationLevel).toBe('confirm_explicit');
  });
});
