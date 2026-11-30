import { describe, expect, it } from 'vitest';
import {
  activityHealthInputSchema,
  activityInputSchema,
  exerciseSetsInputSchema,
  plannedSessionInputSchema,
  recurrenceInputSchema,
} from './training';

const id = '3f1c2a4e-8b7d-4c6a-9e1f-2a3b4c5d6e7f';
const activity = {
  sport: 'running' as const,
  title: null,
  started_at: '2026-12-01T18:30:00+01:00',
  timezone: 'Europe/Paris',
  duration_s: 2820,
  distance_m: 10000,
  elevation_gain_m: 85,
  avg_cadence_spm: 172,
  rpe: 6,
  fatigue_after: null,
  energy_kcal: null,
  energy_quality: null,
  running_type: 'repetitions' as const,
  strength_format: null,
  tennis_type: null,
  notes: null,
  planned_session_id: null,
};

describe('activityInputSchema', () => {
  it('accepte une sortie running complète', () => {
    expect(activityInputSchema.safeParse(activity).success).toBe(true);
  });
  it('refuse un type de séance d’un autre sport', () => {
    expect(activityInputSchema.safeParse({ ...activity, sport: 'tennis' }).success).toBe(false);
  });
  it('exige la qualité de la dépense énergétique', () => {
    expect(activityInputSchema.safeParse({ ...activity, energy_kcal: 600 }).success).toBe(false);
    expect(
      activityInputSchema.safeParse({ ...activity, energy_kcal: 600, energy_quality: 'estimated' })
        .success,
    ).toBe(true);
  });
  it('reprend les bornes de la base', () => {
    expect(activityInputSchema.safeParse({ ...activity, duration_s: 30 }).success).toBe(false);
    expect(activityInputSchema.safeParse({ ...activity, rpe: 11 }).success).toBe(false);
    expect(activityInputSchema.safeParse({ ...activity, distance_m: 10000.05 }).success).toBe(
      false,
    );
  });
});

describe('exerciseSetsInputSchema', () => {
  const s = {
    exercise_id: id,
    position: 1,
    set_number: 1,
    reps: 8,
    load_kg: 62.5,
    duration_s: null,
    rest_s: 120,
    tempo: '3010',
    is_warmup: false,
    round: null,
  };
  it('accepte des séries valides', () => {
    expect(exerciseSetsInputSchema.safeParse([s, { ...s, set_number: 2 }]).success).toBe(true);
  });
  it('refuse les doublons, un tempo invalide et une série vide', () => {
    expect(exerciseSetsInputSchema.safeParse([s, s]).success).toBe(false);
    expect(exerciseSetsInputSchema.safeParse([{ ...s, tempo: 'lent' }]).success).toBe(false);
    expect(exerciseSetsInputSchema.safeParse([{ ...s, reps: null }]).success).toBe(false);
  });
});

describe('activityHealthInputSchema', () => {
  const h = {
    avg_hr: 145,
    max_hr: 182,
    discomfort_area: null,
    discomfort_level: null,
    discomfort_note: null,
  };
  it('FC cohérente', () => {
    expect(activityHealthInputSchema.safeParse(h).success).toBe(true);
    expect(activityHealthInputSchema.safeParse({ ...h, max_hr: 120 }).success).toBe(false);
  });
  it('gêne : zone requise', () => {
    expect(activityHealthInputSchema.safeParse({ ...h, discomfort_level: 4 }).success).toBe(false);
  });
});

describe('plannedSessionInputSchema', () => {
  const base = {
    sport: 'running' as const,
    title: 'Fractionné',
    scheduled_on: '2026-12-02',
    start_time: '18:30',
    planned_duration_min: 50,
    planned_distance_m: null,
    target_rpe: 7,
    running_type: 'repetitions' as const,
    strength_format: null,
    tennis_type: null,
    notes: null,
  };
  it('séance structurée running', () => {
    const r = plannedSessionInputSchema.safeParse({
      ...base,
      structure: [
        { kind: 'warmup', duration_s: 900 },
        {
          kind: 'repeat',
          times: 10,
          steps: [
            { kind: 'run', distance_m: 400, pace_min_s_per_km: 225, pace_max_s_per_km: 235 },
            { kind: 'recovery', duration_s: 90 },
          ],
        },
        { kind: 'cooldown', duration_s: 600 },
      ],
    });
    expect(r.success).toBe(true);
  });
  it('refuse une étape sans durée ni distance', () => {
    expect(
      plannedSessionInputSchema.safeParse({ ...base, structure: [{ kind: 'run' }] }).success,
    ).toBe(false);
  });
});

describe('recurrenceInputSchema', () => {
  it('borne à 26 semaines', () => {
    expect(
      recurrenceInputSchema.safeParse({ weekdays: [2, 4], from: '2026-12-01', to: '2027-02-28' })
        .success,
    ).toBe(true);
    expect(
      recurrenceInputSchema.safeParse({ weekdays: [2], from: '2026-12-01', to: '2027-12-01' })
        .success,
    ).toBe(false);
    expect(
      recurrenceInputSchema.safeParse({ weekdays: [], from: '2026-12-01', to: '2026-12-08' })
        .success,
    ).toBe(false);
  });
});
