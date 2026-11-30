import { describe, expect, it } from 'vitest';
import {
  banisterTrimp,
  exerciseTrend,
  linearTrend,
  muscleGroupVolume,
  previousPeriod,
  relativeChange,
  runningPeriodStats,
  sessionLoads,
  sessionRpeLoad,
  sessionsMissingRpe,
  summarizePeriod,
  totalsByMethod,
  type ExerciseSessionPoint,
  type PeriodActivityLike,
} from './index';

describe('charge de séance', () => {
  it('session-RPE = minutes x RPE', () => {
    expect(sessionRpeLoad(3600, 6)).toBe(360);
    expect(sessionRpeLoad(2700, 4)).toBe(180);
    expect(sessionRpeLoad(90, 7)).toBe(10.5);
  });
  it('sans RPE, aucune charge sRPE inventée', () => {
    expect(sessionRpeLoad(3600, null)).toBeNull();
  });
  it('bornes', () => {
    expect(() => sessionRpeLoad(3600, 11)).toThrow(RangeError);
    expect(() => sessionRpeLoad(0, 5)).toThrow(RangeError);
  });

  it('TRIMP de Banister selon le sexe, moyenne sans sexe', () => {
    // 60 min, FC moy 150, repos 50, max 190 : ΔFC = 100/140
    const male = banisterTrimp(3600, 150, 50, 190, 'male') as number;
    const female = banisterTrimp(3600, 150, 50, 190, 'female') as number;
    const none = banisterTrimp(3600, 150, 50, 190, null) as number;
    const r = 100 / 140;
    expect(male).toBeCloseTo(60 * r * 0.64 * Math.exp(1.92 * r), 1);
    expect(female).toBeCloseTo(60 * r * 0.86 * Math.exp(1.67 * r), 1);
    expect(none).toBeGreaterThan(Math.min(male, female));
    expect(none).toBeLessThan(Math.max(male, female));
  });
  it('TRIMP : FC manquante ou incohérente → null, ΔFC bornée', () => {
    expect(banisterTrimp(3600, null, 50, 190, 'male')).toBeNull();
    expect(banisterTrimp(3600, 150, null, 190, 'male')).toBeNull();
    expect(banisterTrimp(3600, 150, 180, 190, 'male')).toBeNull();
    expect(banisterTrimp(3600, 40, 50, 190, 'male')).toBe(0);
    expect(banisterTrimp(3600, 250, 50, 190, 'male')).toBe(
      banisterTrimp(3600, 190, 50, 190, 'male'),
    );
  });

  it('une ligne par méthode, jamais additionnées', () => {
    const loads = sessionLoads(
      { id: 'a', sport: 'strength_training', local_date: '2026-12-01', duration_s: 3600, rpe: 7 },
      {
        avgHr: 120,
        restingHr: 55,
        maxHr: 185,
        biologicalSex: 'female',
        sets: [
          { exercise_id: 'x', reps: 10, load_kg: 50, duration_s: null, is_warmup: false },
          { exercise_id: 'x', reps: 10, load_kg: 20, duration_s: null, is_warmup: true },
        ],
      },
    );
    expect(loads.map((l) => [l.method, l.value, l.quality])).toEqual([
      ['srpe', 420, 'declared'],
      ['trimp', expect.any(Number), 'estimated'],
      ['tonnage', 500, 'declared'],
    ]);
    expect(new Set(loads.map((l) => l.method)).size).toBe(loads.length);
  });
  it('totaux par méthode séparés', () => {
    const e = [
      ...sessionLoads({
        id: 'a',
        sport: 'running',
        local_date: '2026-12-01',
        duration_s: 3000,
        rpe: 5,
      }),
      ...sessionLoads({
        id: 'b',
        sport: 'tennis',
        local_date: '2026-12-02',
        duration_s: 5400,
        rpe: 6,
      }),
      ...sessionLoads(
        { id: 'c', sport: 'running', local_date: '2026-12-03', duration_s: 3000, rpe: null },
        { avgHr: 150, restingHr: 50, maxHr: 190 },
      ),
    ];
    const t = totalsByMethod(e);
    expect(t.find((x) => x.method === 'srpe')).toMatchObject({ total: 790, sessions: 2 });
    expect(t.find((x) => x.method === 'trimp')).toMatchObject({
      sessions: 1,
      quality: 'estimated',
    });
  });
  it('séances sans RPE', () => {
    const a = [
      { id: 'a', sport: 'running' as const, local_date: '2026-12-01', duration_s: 60, rpe: null },
      { id: 'b', sport: 'running' as const, local_date: '2026-12-01', duration_s: 60, rpe: 3 },
    ];
    expect(sessionsMissingRpe(a).map((x) => x.id)).toEqual(['a']);
  });
});

describe('progression', () => {
  const acts: PeriodActivityLike[] = [
    {
      id: '1',
      sport: 'running',
      local_date: '2026-11-02',
      duration_s: 3000,
      distance_m: 10000,
      rpe: 4,
    },
    {
      id: '2',
      sport: 'running',
      local_date: '2026-11-05',
      duration_s: 1800,
      distance_m: 5000,
      rpe: 8,
    },
    {
      id: '3',
      sport: 'tennis',
      local_date: '2026-11-05',
      duration_s: 5400,
      distance_m: null,
      rpe: null,
    },
    {
      id: '4',
      sport: 'running',
      local_date: '2026-10-28',
      duration_s: 3600,
      distance_m: 10000,
      rpe: 5,
    },
  ];
  it('résumé de période', () => {
    const s = summarizePeriod(acts, '2026-11-02', '2026-11-08');
    expect(s).toMatchObject({
      sessions: 3,
      durationS: 10200,
      distanceM: 15000,
      srpeLoad: 440,
      missingRpe: 1,
      activeDays: 2,
    });
    // RPE moyen pondéré par la durée : (4x3000 + 8x1800) / 4800
    expect(s.avgRpe).toBe(5.5);
    expect(s.bySport.tennis).toEqual({ sessions: 1, durationS: 5400, distanceM: 0 });
    expect(summarizePeriod([], '2026-11-02', '2026-11-08').avgRpe).toBeNull();
  });
  it('période précédente et variation', () => {
    expect(previousPeriod('2026-11-02', '2026-11-08')).toEqual({
      from: '2026-10-26',
      to: '2026-11-01',
    });
    expect(relativeChange(120, 100)).toBe(0.2);
    expect(relativeChange(1, 0)).toBeNull();
  });
  it('allure running pondérée par la distance', () => {
    expect(runningPeriodStats(acts, '2026-11-02', '2026-11-08')).toEqual({
      runs: 2,
      distanceM: 15000,
      avgPaceSPerKm: 320,
      longestM: 10000,
    });
    expect(runningPeriodStats(acts, '2026-12-01', '2026-12-07').avgPaceSPerKm).toBeNull();
  });
  it('tendance linéaire', () => {
    const t = linearTrend([
      { date: '2026-11-01', value: 100 },
      { date: '2026-11-08', value: 107 },
      { date: '2026-11-15', value: 114 },
    ]);
    expect(t?.slopePerDay).toBeCloseTo(1, 6);
    expect(t).toMatchObject({ start: 100, end: 114, n: 3 });
    expect(linearTrend([{ date: '2026-11-01', value: 1 }])).toBeNull();
    expect(
      linearTrend([
        { date: '2026-11-01', value: 1 },
        { date: '2026-11-01', value: 2 },
      ]),
    ).toBeNull();
  });
  it('tendance d’un exercice : 1RM estimé, minimum 3 séances', () => {
    const pt = (date: string, e1rm: number | null, load: number | null): ExerciseSessionPoint => ({
      activity_id: date,
      date,
      bestLoadKg: load,
      bestEstimated1RmKg: e1rm,
      volumeKg: 0,
      totalReps: 10,
      bestDurationS: null,
      sets: 3,
    });
    const pts = [pt('2026-11-01', 80, 60), pt('2026-11-08', 84, 62), pt('2026-11-15', 88, 65)];
    expect(exerciseTrend('x', pts, '2026-11-01', '2026-11-30')).toMatchObject({
      metric: 'e1rm',
      first: 80,
      last: 88,
      change: 0.1,
      sessions: 3,
    });
    expect(exerciseTrend('x', pts.slice(0, 2), '2026-11-01', '2026-11-30')).toBeNull();
    const noE1rm = pts.map((p) => ({ ...p, bestEstimated1RmKg: null }));
    expect(exerciseTrend('x', noE1rm, '2026-11-01', '2026-11-30')?.metric).toBe('load');
  });
  it('volume par groupe musculaire principal, échauffement exclu', () => {
    const sets = [
      {
        activity_id: 'a',
        exercise_id: 'squat',
        reps: 5,
        load_kg: 100,
        duration_s: null,
        is_warmup: false,
      },
      {
        activity_id: 'a',
        exercise_id: 'squat',
        reps: 5,
        load_kg: 60,
        duration_s: null,
        is_warmup: true,
      },
      {
        activity_id: 'a',
        exercise_id: 'plank',
        reps: null,
        load_kg: null,
        duration_s: 60,
        is_warmup: false,
      },
      {
        activity_id: 'b',
        exercise_id: 'squat',
        reps: 5,
        load_kg: 100,
        duration_s: null,
        is_warmup: false,
      },
    ];
    const groups = new Map([
      ['squat', 'quadriceps' as const],
      ['plank', 'core' as const],
    ]);
    const dates = new Map([
      ['a', '2026-11-03'],
      ['b', '2026-10-01'],
    ]);
    expect(muscleGroupVolume(sets, groups, dates, '2026-11-01', '2026-11-30')).toEqual([
      { group: 'core', sets: 1, volumeKg: 0 },
      { group: 'quadriceps', sets: 1, volumeKg: 500 },
    ]);
  });
});
