import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ALGORITHMS,
  comparePeriod,
  estimateMaxHr,
  estimatedOneRepMax,
  exerciseProgress,
  hrZones,
  paceSecondsPerKm,
  runningRecords,
  sessionVolume,
  speedKmh,
  strengthRecords,
  suggestPlannedMatch,
  weeklyTotals,
  workingSets,
  zoneOf,
  type ActivityLike,
  type DoneLike,
  type PlannedLike,
} from './index';

describe('versions d’algorithmes ↔ migration', () => {
  it('chaque algorithme est déclaré dans algorithm_versions', () => {
    const dir = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
    const sql = readdirSync(dir)
      .map((f) => readFileSync(join(dir, f), 'utf8'))
      .join('\n');
    for (const a of ALGORITHMS) expect(sql).toContain(`('${a.id}', '${a.version}'`);
  });
});

describe('running', () => {
  it('allure et vitesse', () => {
    expect(paceSecondsPerKm(10000, 2820)).toBe(282);
    expect(speedKmh(10000, 3000)).toBe(12);
    expect(paceSecondsPerKm(null, 2820)).toBeNull();
    expect(speedKmh(0, 100)).toBeNull();
  });
});

describe('zones cardiaques', () => {
  it('FC max estimée (Tanaka)', () => {
    expect(estimateMaxHr(40)).toBe(180);
    expect(() => estimateMaxHr(5)).toThrow(RangeError);
  });
  it('cinq zones contiguës', () => {
    const z = hrZones(190);
    expect(z.map((x) => [x.minBpm, x.maxBpm])).toEqual([
      [95, 113],
      [114, 132],
      [133, 151],
      [152, 170],
      [171, 190],
    ]);
  });
  it('zone d’une FC', () => {
    expect(zoneOf(90, 190)).toBeNull();
    expect(zoneOf(140, 190)).toBe(3);
    expect(zoneOf(151, 190)).toBe(3);
    expect(zoneOf(152, 190)).toBe(4);
    expect(zoneOf(200, 190)).toBe(5);
  });
});

const set = (
  o: Partial<Parameters<typeof sessionVolume>[0][number]> & { activity_id?: string },
) => ({
  exercise_id: 'bench',
  reps: null,
  load_kg: null,
  duration_s: null,
  is_warmup: false,
  activity_id: 'a1',
  ...o,
});

describe('musculation', () => {
  it('volume hors échauffement', () => {
    const sets = [
      set({ reps: 10, load_kg: 40, is_warmup: true }),
      set({ reps: 8, load_kg: 60 }),
      set({ reps: 8, load_kg: 60 }),
      set({ reps: 12 }),
    ];
    expect(sessionVolume(sets)).toBe(960);
    expect(workingSets(sets)).toBe(3);
  });
  it('1RM estimé (Epley)', () => {
    expect(estimatedOneRepMax(100, 1)).toBe(100);
    expect(estimatedOneRepMax(60, 10)).toBe(80);
    expect(estimatedOneRepMax(60, 15)).toBeNull();
    expect(estimatedOneRepMax(null, 5)).toBeNull();
  });
  it('progression par séance, chronologique', () => {
    const dates = new Map([
      ['a1', '2026-12-08'],
      ['a2', '2026-12-01'],
    ]);
    const p = exerciseProgress(
      'bench',
      [
        set({ activity_id: 'a1', reps: 5, load_kg: 70 }),
        set({ activity_id: 'a1', reps: 5, load_kg: 72.5 }),
        set({ activity_id: 'a2', reps: 8, load_kg: 60 }),
        set({ activity_id: 'a2', exercise_id: 'squat', reps: 5, load_kg: 100 }),
      ],
      dates,
    );
    expect(p.map((x) => [x.date, x.bestLoadKg, x.volumeKg, x.sets])).toEqual([
      ['2026-12-01', 60, 480, 1],
      ['2026-12-08', 72.5, 712.5, 2],
    ]);
    expect(p[1]?.bestEstimated1RmKg).toBeCloseTo(84.583, 3);
  });
  it('records par exercice', () => {
    const dates = new Map([
      ['a1', '2026-12-01'],
      ['a2', '2026-12-08'],
    ]);
    const r = strengthRecords(
      [
        set({ activity_id: 'a1', reps: 3, load_kg: 80 }),
        set({ activity_id: 'a2', reps: 6, load_kg: 80 }),
        set({ activity_id: 'a2', reps: 1, load_kg: 100, is_warmup: true }),
        set({ activity_id: 'a2', exercise_id: 'plank', duration_s: 75 }),
      ],
      dates,
    );
    const bench = r.find((x) => x.exerciseId === 'bench');
    expect(bench?.maxLoad).toEqual({ loadKg: 80, reps: 6, activityId: 'a2', date: '2026-12-08' });
    expect(bench?.bestEstimated1Rm?.valueKg).toBe(96);
    expect(r.find((x) => x.exerciseId === 'plank')?.maxDuration?.durationS).toBe(75);
  });
});

describe('records running', () => {
  const run = (id: string, date: string, d: number | null, s: number, e: number | null = null) =>
    ({
      id,
      sport: 'running',
      local_date: date,
      distance_m: d,
      duration_s: s,
      elevation_gain_m: e,
    }) satisfies ActivityLike;
  it('distance de référence avec tolérance de +3 %', () => {
    const r = runningRecords([
      run('a', '2026-11-01', 5000, 1500),
      run('b', '2026-11-08', 5100, 1450),
      run('c', '2026-11-15', 5200, 1300), // +4 % : hors tolérance
      run('d', '2026-11-20', 21100, 6600, 210),
      run('e', '2026-11-22', 4990, 1200), // trop court
    ]);
    expect(r.distances.map((x) => [x.key, x.activityId])).toEqual([
      ['5k', 'b'],
      ['half', 'd'],
    ]);
    expect(r.longest?.activityId).toBe('d');
    expect(r.mostElevation?.elevationM).toBe(210);
  });
  it('à égalité, le premier établi', () => {
    const r = runningRecords([
      run('b', '2026-11-08', 10000, 3000),
      run('a', '2026-11-01', 10000, 3000),
    ]);
    expect(r.distances[0]?.activityId).toBe('a');
  });
});

describe('prévu / réalisé', () => {
  const dates = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'];
  const planned: PlannedLike[] = [
    {
      id: 'p1',
      sport: 'running',
      scheduled_on: '2026-11-30',
      planned_duration_min: 45,
      status: 'completed',
    },
    {
      id: 'p2',
      sport: 'tennis',
      scheduled_on: '2026-12-01',
      planned_duration_min: 90,
      status: 'planned',
    },
    {
      id: 'p3',
      sport: 'strength_training',
      scheduled_on: '2026-12-01',
      planned_duration_min: 60,
      status: 'cancelled',
    },
    {
      id: 'p4',
      sport: 'running',
      scheduled_on: '2026-12-03',
      planned_duration_min: 30,
      status: 'planned',
    },
    {
      id: 'p5',
      sport: 'running',
      scheduled_on: '2026-12-02',
      planned_duration_min: 50,
      status: 'replaced',
    },
  ];
  const done: DoneLike[] = [
    {
      id: 'a1',
      sport: 'running',
      local_date: '2026-11-30',
      duration_s: 2700,
      planned_session_id: 'p1',
    },
    {
      id: 'a2',
      sport: 'cycling',
      local_date: '2026-12-02',
      duration_s: 3600,
      planned_session_id: null,
    },
  ];
  it('bilan de période', () => {
    const c = comparePeriod(dates, planned, done, '2026-12-02');
    expect(c.plannedCount).toBe(4);
    expect(c.completedCount).toBe(1);
    expect(c.cancelledCount).toBe(1);
    expect(c.missedCount).toBe(1);
    expect(c.upcomingCount).toBe(1);
    expect(c.unplannedCount).toBe(1);
    expect(c.plannedMinutes).toBe(165);
    expect(c.doneMinutes).toBe(105);
    expect(c.completionRate).toBe(0.5);
    expect(c.days[1]?.missed.map((s) => s.id)).toEqual(['p2']);
    expect(c.bySport.cycling).toEqual({ planned: 0, done: 1, doneMinutes: 60 });
  });
  it('rien à évaluer', () => {
    expect(comparePeriod(dates, [], [], '2026-11-30').completionRate).toBeNull();
  });
  it('rapprochement proposé', () => {
    expect(
      suggestPlannedMatch({ sport: 'tennis', local_date: '2026-12-01', duration_s: 5000 }, planned)
        ?.id,
    ).toBe('p2');
    expect(
      suggestPlannedMatch(
        { sport: 'running', local_date: '2026-11-30', duration_s: 2700 },
        planned,
      ),
    ).toBeNull();
  });
  it('totaux hebdomadaires', () => {
    const w = weeklyTotals(
      ['2026-11-23', '2026-11-30'],
      [
        { local_date: '2026-11-30', duration_s: 2700, distance_m: 9000 },
        { local_date: '2026-12-06', duration_s: 1800, distance_m: null },
        { local_date: '2026-12-07', duration_s: 999, distance_m: 1 },
      ],
    );
    expect(w).toEqual([
      { weekStart: '2026-11-23', count: 0, durationS: 0, distanceM: 0 },
      { weekStart: '2026-11-30', count: 2, durationS: 4500, distanceM: 9000 },
    ]);
  });
});
