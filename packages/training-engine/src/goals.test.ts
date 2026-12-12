import { describe, expect, it } from 'vitest';
import { goalProgress } from './goals';
import type { ActivityLike } from './records';

const run = (id: string, date: string, km: number, s: number): ActivityLike => ({
  id,
  sport: 'running',
  local_date: date,
  duration_s: s,
  distance_m: km * 1000,
  elevation_gain_m: null,
});

describe('goalProgress', () => {
  const today = '2026-12-12';
  const acts = [
    run('a', '2026-12-01', 10.1, 3012),
    run('b', '2026-12-08', 10.0, 3100),
    run('c', '2026-11-20', 15, 5400),
    run('old', '2025-10-01', 10, 2700),
  ];

  it('temps de course : meilleur temps des 12 derniers mois, ratio cible / actuel', () => {
    const p = goalProgress(
      { sport: 'running', metric: 'race_10k', exercise_id: null, target_value: 2880 },
      acts,
      [],
      today,
    );
    expect(p.current).toBe(3012);
    expect(p.lowerIsBetter).toBe(true);
    expect(p.reached).toBe(false);
    expect(p.ratio).toBeCloseTo(2880 / 3012, 3);
  });

  it('distance par semaine : moyenne sur 4 semaines', () => {
    const p = goalProgress(
      { sport: 'running', metric: 'weekly_distance', exercise_id: null, target_value: 10000 },
      acts,
      [],
      today,
    );
    expect(p.current).toBe(Math.round(35100 / 4));
    expect(p.ratio).toBeCloseTo(0.878, 3);
  });

  it('1RM : meilleur 1RM estimé, objectif atteint plafonné à 1', () => {
    const lift: ActivityLike = {
      ...run('m', '2026-12-10', 0, 3600),
      sport: 'strength_training',
      distance_m: null,
    };
    const p = goalProgress(
      { sport: 'strength_training', metric: 'exercise_1rm', exercise_id: 'sq', target_value: 100 },
      [lift],
      [
        {
          activity_id: 'm',
          exercise_id: 'sq',
          reps: 5,
          load_kg: 90,
          duration_s: null,
          is_warmup: false,
        },
        {
          activity_id: 'm',
          exercise_id: 'sq',
          reps: 1,
          load_kg: 150,
          duration_s: null,
          is_warmup: true,
        },
      ],
      today,
    );
    expect(p.current).toBe(105);
    expect(p.reached).toBe(true);
    expect(p.ratio).toBe(1);
  });

  it('sans donnée : ratio nul', () => {
    const p = goalProgress(
      { sport: 'running', metric: 'race_marathon', exercise_id: null, target_value: 12600 },
      acts,
      [],
      today,
    );
    expect(p).toMatchObject({ current: null, ratio: null, reached: false });
  });
});
