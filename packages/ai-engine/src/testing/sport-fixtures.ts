import type {
  ActivityRow,
  CheckinRow,
  SleepRecordRow,
  ExerciseRow,
  ExerciseSetRow,
  PlannedSessionRow,
  RecoveryMetricRow,
} from '@tandem/api-client';
import { addDays } from '@tandem/domain';
import type { SportCoachData } from '../sport-coach/data';
import { createFixtureData, FIX } from './fixtures';

/**
 * Données sportives fixes (8 semaines de course et de musculation régulières), pour les tests
 * et le jeu d'évaluation du coach sportif. Aucune donnée réelle.
 */
export const SPORT_FIX = {
  today: FIX.today, // mardi 1er décembre 2026
  ids: {
    squat: '80000000-0000-4000-8000-000000000001',
    pompes: '80000000-0000-4000-8000-000000000002',
    gainage: '80000000-0000-4000-8000-000000000003',
    fractionne: '70000000-0000-4000-8000-000000000003',
    sortieLongue: '70000000-0000-4000-8000-000000000006',
    hautDuCorps: '70000000-0000-4000-8000-000000000001',
  },
} as const;

const T = '2026-11-01T08:00:00.000000+00:00';

const activity = (
  date: string,
  sport: ActivityRow['sport'],
  min: number,
  rpe: number | null,
  distanceM: number | null = null,
): ActivityRow =>
  ({
    id: `60000000-0000-4000-8000-${date.replace(/-/g, '')}0000`,
    user_id: 'u',
    sport,
    title: null,
    started_at: `${date}T17:30:00Z`,
    timezone: 'Europe/Paris',
    local_date: date,
    duration_s: min * 60,
    distance_m: distanceM,
    elevation_gain_m: null,
    avg_cadence_spm: null,
    rpe,
    fatigue_after: null,
    energy_kcal: null,
    energy_quality: null,
    running_type: sport === 'running' ? 'easy' : null,
    strength_format: sport === 'strength_training' ? 'traditional' : null,
    tennis_type: null,
    notes: null,
    planned_session_id: null,
    source_type: 'manual',
    data_quality: 'declared',
    external_id: null,
    imported_at: null,
    created_at: T,
    updated_at: T,
  }) as ActivityRow;

const planned = (
  id: string,
  date: string,
  sport: PlannedSessionRow['sport'],
  min: number,
  rpe: number,
  title: string,
  extra: Partial<PlannedSessionRow> = {},
): PlannedSessionRow =>
  ({
    id,
    user_id: 'u',
    sport,
    title,
    scheduled_on: date,
    start_time: '18:00:00',
    planned_duration_min: min,
    planned_distance_m: null,
    target_rpe: rpe,
    running_type: null,
    strength_format: null,
    tennis_type: null,
    structure: [],
    notes: null,
    status: 'planned',
    replaced_by_id: null,
    series_id: null,
    created_at: T,
    updated_at: T,
    ...extra,
  }) as PlannedSessionRow;

const exercise = (id: string, name: string, group: string, equipment: string[]): ExerciseRow =>
  ({
    id,
    user_id: null,
    slug: name.toLowerCase().replace(/[^a-z]+/g, '_'),
    name,
    muscle_group: group,
    secondary_muscles: [],
    required_equipment: equipment,
    level: 'beginner',
    measure: name === 'Gainage' ? 'time' : 'reps',
    description: null,
    instructions: null,
    default_sets: 3,
    default_reps: 10,
    default_rest_s: 90,
    created_at: T,
    updated_at: T,
  }) as ExerciseRow;

export interface SportFixtureOptions {
  /** Fatigue déclarée au check-in du jour (5 : état « à ménager »). */
  fatigueToday?: number | null;
  /** Douleur déclarée aujourd'hui (données de santé). */
  painToday?: number | null;
  /** Sans historique (nouvel utilisateur). */
  noHistory?: boolean;
  /** Nuits et mesures de la montre (Health Connect) sur 70 jours, nuit du jour plus courte. */
  measured?: boolean;
}

export function createSportFixtureData(
  opts: SportFixtureOptions = {},
): SportCoachData & { calls: string[] } {
  const base = createFixtureData();
  const I = SPORT_FIX.ids;
  const today = SPORT_FIX.today;
  const activities: ActivityRow[] = [];
  if (!opts.noHistory) {
    // Lundi 5 octobre → dimanche 29 novembre : course mar/jeu/dim, musculation lun/ven.
    for (let d = '2026-10-05'; d <= '2026-11-30'; d = addDays(d, 1)) {
      const wd = new Date(`${d}T12:00:00Z`).getUTCDay();
      if (wd === 2) activities.push(activity(d, 'running', 45, 5, 8200));
      if (wd === 4) activities.push(activity(d, 'running', 50, 7, 9600));
      if (wd === 0) activities.push(activity(d, 'running', 80, 5, 13800));
      if (wd === 1 || wd === 5) activities.push(activity(d, 'strength_training', 55, 6));
    }
  }
  const sets: ExerciseSetRow[] = activities
    .filter((a) => a.sport === 'strength_training')
    .flatMap((a) =>
      [1, 2, 3].map(
        (n) =>
          ({
            id: `${a.id}-${n}`,
            user_id: 'u',
            activity_id: a.id,
            exercise_id: I.squat,
            position: 1,
            set_number: n,
            reps: 10,
            load_kg: 50,
            duration_s: null,
            rest_s: 90,
            tempo: null,
            is_warmup: false,
            round: null,
            created_at: T,
          }) as ExerciseSetRow,
      ),
    );
  const plannedSessions = [
    planned(I.hautDuCorps, '2026-12-01', 'strength_training', 60, 6, 'Haut du corps', {
      strength_format: 'traditional',
      structure: [
        { kind: 'exercise', exercise_id: I.pompes, sets: 4, reps: 12, rest_s: 60 },
      ] as never,
    }),
    planned(I.fractionne, '2026-12-03', 'running', 50, 8, 'Fractionné 6 × 800 m', {
      running_type: 'intervals',
      structure: [
        { kind: 'warmup', duration_s: 900 },
        {
          kind: 'repeat',
          times: 6,
          steps: [
            { kind: 'run', distance_m: 800, pace_min_s_per_km: 255, pace_max_s_per_km: 265 },
            { kind: 'recovery', duration_s: 120 },
          ],
        },
        { kind: 'cooldown', duration_s: 600 },
      ] as never,
    }),
    planned(I.sortieLongue, '2026-12-06', 'running', 90, 5, 'Sortie longue', {
      running_type: 'long_run',
    }),
  ];
  const exercises = [
    exercise(I.squat, 'Squat', 'quadriceps', ['barbell']),
    exercise(I.pompes, 'Pompes', 'chest', ['bodyweight']),
    exercise(I.gainage, 'Gainage', 'core', ['bodyweight']),
  ];
  const checkins: CheckinRow[] =
    opts.fatigueToday != null
      ? [
          {
            user_id: 'u',
            local_date: today,
            sleep_duration_min: 420,
            sleep_quality: 3,
            fatigue: opts.fatigueToday,
            stress: 2,
            soreness: 2,
            mood: 3,
            motivation: 3,
            notes: null,
            created_at: T,
            updated_at: T,
          } as unknown as CheckinRow,
        ]
      : [];
  const metrics: RecoveryMetricRow[] =
    opts.painToday != null
      ? [
          {
            id: 'm1',
            user_id: 'u',
            local_date: today,
            resting_hr: null,
            hrv_rmssd_ms: null,
            pain_level: opts.painToday,
            pain_area: 'knee',
            data_quality: 'declared',
            source_type: 'manual',
            created_at: T,
            updated_at: T,
          } as unknown as RecoveryMetricRow,
        ]
      : [];
  const days70 = Array.from({ length: 70 }, (_, i) => addDays(today, i - 69));
  const sleeps: SleepRecordRow[] = opts.measured
    ? days70.map(
        (d) =>
          ({
            id: `s-${d}`,
            user_id: 'u',
            local_date: d,
            started_at: `${d}T00:00:00Z`,
            ended_at: `${d}T07:00:00Z`,
            asleep_min: d === today ? 330 : 420,
            awake_min: 20,
            deep_min: 80,
            light_min: 240,
            rem_min: 90,
            source_type: 'health_connect',
            data_quality: 'measured',
            external_id: `hc-${d}`,
            origin: null,
            imported_at: T,
            created_at: T,
            updated_at: T,
          }) as SleepRecordRow,
      )
    : [];
  if (opts.measured) {
    for (const d of days70)
      metrics.push({
        id: `m-${d}`,
        user_id: 'u',
        local_date: d,
        resting_hr: d === today ? 56 : 50,
        hrv_rmssd_ms: d === today ? 48 : 60,
        steps: d === today ? 3200 : 9000,
        pain_level: null,
        pain_area: null,
        data_quality: 'measured',
        source_type: 'health_connect',
        external_id: null,
        origin: null,
        imported_at: T,
        created_at: T,
        updated_at: T,
      } as unknown as RecoveryMetricRow);
  }
  const calls = base.calls;
  const log = <T>(name: string, v: T) => {
    calls.push(name);
    return Promise.resolve(v);
  };
  const within = (d: string, from: string, to: string) => d >= from && d <= to;
  return {
    calls,
    async profile() {
      const p = await base.profile();
      return {
        ...p,
        training: {
          user_id: 'u',
          available_days: [1, 2, 4, 5, 7],
          preferred_slots: ['evening'],
          equipment: ['dumbbells', 'gym_access'],
          load_sensitivity: 'standard',
          level_description: null,
          created_at: T,
          updated_at: T,
        },
      };
    },
    constraints: () => base.constraints(),
    memory: () => base.memory(),
    activities: (from, to) =>
      log(
        'activities',
        activities.filter((a) => within(a.local_date, from, to)),
      ),
    planned: (from, to) =>
      log(
        'planned',
        plannedSessions.filter((p) => within(p.scheduled_on, from, to)),
      ),
    exercises: () => log('exercises', exercises),
    sets: () => log('sets', sets),
    checkins: (from, to) =>
      log(
        'checkins',
        checkins.filter((c) => within(c.local_date, from, to)),
      ),
    metrics: (from, to) =>
      log(
        'metrics',
        metrics.filter((m) => within(m.local_date, from, to)),
      ),
    sleep: (from, to) =>
      log(
        'sleep',
        sleeps.filter((s) => within(s.local_date, from, to)),
      ),
    entries: (from, to) => base.entries(from, to),
  };
}
