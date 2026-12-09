import type { ActivityRow } from '@tandem/api-client';
import { describe, expect, it } from 'vitest';
import { analyzeSessions } from './session-analysis';

const run = (id: string, date: string, durationS: number, distanceM: number): ActivityRow =>
  ({
    id,
    user_id: 'u',
    sport: 'running',
    title: 'Run/walk',
    started_at: `${date}T07:00:00Z`,
    timezone: 'Europe/Paris',
    local_date: date,
    duration_s: durationS,
    distance_m: distanceM,
    elevation_gain_m: 19,
    avg_cadence_spm: 139,
    rpe: 5,
    fatigue_after: null,
    energy_kcal: 560,
    energy_quality: null,
    running_type: 'run_walk',
    strength_format: null,
    tennis_type: null,
    notes: null,
    planned_session_id: null,
  }) as unknown as ActivityRow;

describe('analyse d’une séance réalisée', () => {
  it('compare à la séance semblable précédente, écarts calculés', () => {
    const [a] = analyzeSessions({
      date: '2026-12-09',
      activities: [run('a', '2026-12-09', 3801, 7480), run('b', '2026-12-02', 3780, 6590)],
      heart: new Map([
        ['a', { avg_hr: 128, max_hr: 154 }],
        ['b', { avg_hr: 130, max_hr: 150 }],
      ]),
      sets: [],
      exerciseNames: new Map(),
    });
    if (!a) throw new Error('séance absente');
    expect(a.session).toMatchObject({
      duration: '1 h 03',
      distance_km: 7.48,
      avg_hr: 128,
      start_time: '08:00',
    });
    expect(a.similar_before).toHaveLength(1);
    expect(a.similar_before[0]?.difference_today_minus_then).toMatchObject({
      distance_km: 0.89,
      avg_hr: -2,
      duration: '+0 min',
    });
    expect(a.similar_before[0]?.difference_today_minus_then.pace_s_per_km).toBeLessThan(0);
  });
});
