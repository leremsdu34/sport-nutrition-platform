import type { SportType } from '@tandem/domain';
import { estimatedOneRepMax, type SetLike } from './strength';

/**
 * Records personnels (cahier § 5.1 et 5.2), algorithme training.personal_records 1.0.0.
 * Saisie manuelle = une distance et une durée par séance : un record de distance est la séance
 * la plus rapide dont la distance est comprise entre la distance de référence et +3 %.
 * Aucun temps de passage n'est extrapolé.
 */
export const RUNNING_RECORD_DISTANCES = [
  { key: '5k', meters: 5000 },
  { key: '10k', meters: 10000 },
  { key: 'half', meters: 21097.5 },
  { key: 'marathon', meters: 42195 },
] as const;
export type RunningRecordKey = (typeof RUNNING_RECORD_DISTANCES)[number]['key'];
export const RECORD_DISTANCE_TOLERANCE = 0.03;

export interface ActivityLike {
  id: string;
  sport: SportType;
  local_date: string;
  duration_s: number;
  distance_m: number | null;
  elevation_gain_m: number | null;
}

export interface RunningRecord {
  key: RunningRecordKey;
  activityId: string;
  date: string;
  durationS: number;
  distanceM: number;
}

export interface RunningRecords {
  distances: RunningRecord[];
  longest: { activityId: string; date: string; distanceM: number } | null;
  mostElevation: { activityId: string; date: string; elevationM: number } | null;
}

/** Ordre stable : meilleure valeur, puis date la plus ancienne (le premier à l'avoir établi). */
const earlier = (a: { date: string; id: string }, b: { date: string; id: string }) =>
  a.date < b.date || (a.date === b.date && a.id < b.id);

export function runningRecords(activities: readonly ActivityLike[]): RunningRecords {
  const runs = activities.filter((a) => a.sport === 'running');
  const distances: RunningRecord[] = [];
  for (const ref of RUNNING_RECORD_DISTANCES) {
    let best: ActivityLike | null = null;
    for (const a of runs) {
      if (a.distance_m == null) continue;
      if (a.distance_m < ref.meters || a.distance_m > ref.meters * (1 + RECORD_DISTANCE_TOLERANCE))
        continue;
      if (
        !best ||
        a.duration_s < best.duration_s ||
        (a.duration_s === best.duration_s &&
          earlier({ date: a.local_date, id: a.id }, { date: best.local_date, id: best.id }))
      )
        best = a;
    }
    if (best) {
      distances.push({
        key: ref.key,
        activityId: best.id,
        date: best.local_date,
        durationS: best.duration_s,
        distanceM: best.distance_m as number,
      });
    }
  }

  const pick = (value: (a: ActivityLike) => number | null) => {
    let best: ActivityLike | null = null;
    let bestValue = 0;
    for (const a of runs) {
      const v = value(a);
      if (v == null || v <= 0) continue;
      if (
        !best ||
        v > bestValue ||
        (v === bestValue &&
          earlier({ date: a.local_date, id: a.id }, { date: best.local_date, id: best.id }))
      ) {
        best = a;
        bestValue = v;
      }
    }
    return best ? { activityId: best.id, date: best.local_date, value: bestValue } : null;
  };
  const longest = pick((a) => a.distance_m);
  const climb = pick((a) => a.elevation_gain_m);
  return {
    distances,
    longest: longest
      ? { activityId: longest.activityId, date: longest.date, distanceM: longest.value }
      : null,
    mostElevation: climb
      ? { activityId: climb.activityId, date: climb.date, elevationM: climb.value }
      : null,
  };
}

export interface StrengthRecord {
  exerciseId: string;
  /** Charge maximale soulevée sur au moins une répétition. */
  maxLoad: { loadKg: number; reps: number; activityId: string; date: string } | null;
  /** Meilleur 1RM estimé (Epley), séries de 1 à 12 répétitions. */
  bestEstimated1Rm: { valueKg: number; activityId: string; date: string } | null;
  /** Meilleure série en répétitions (utile au poids du corps). */
  maxReps: { reps: number; activityId: string; date: string } | null;
  /** Meilleur temps tenu (exercices chronométrés). */
  maxDuration: { durationS: number; activityId: string; date: string } | null;
}

/** Records par exercice, séries d'échauffement exclues. `dates` : activité → date locale. */
export function strengthRecords(
  sets: readonly (SetLike & { activity_id: string })[],
  dates: ReadonlyMap<string, string>,
): StrengthRecord[] {
  const out = new Map<string, StrengthRecord>();
  const better = (v: number, cur: number | undefined, date: string, curDate: string | undefined) =>
    cur === undefined || v > cur || (v === cur && curDate !== undefined && date < curDate);

  for (const s of sets) {
    const date = dates.get(s.activity_id);
    if (s.is_warmup || date === undefined) continue;
    const r: StrengthRecord = out.get(s.exercise_id) ?? {
      exerciseId: s.exercise_id,
      maxLoad: null,
      bestEstimated1Rm: null,
      maxReps: null,
      maxDuration: null,
    };
    if (s.load_kg != null && s.load_kg > 0 && s.reps != null && s.reps > 0) {
      if (
        better(s.load_kg, r.maxLoad?.loadKg, date, r.maxLoad?.date) ||
        (s.load_kg === r.maxLoad?.loadKg && s.reps > r.maxLoad.reps)
      )
        r.maxLoad = { loadKg: s.load_kg, reps: s.reps, activityId: s.activity_id, date };
    }
    const e1rm = estimatedOneRepMax(s.load_kg, s.reps);
    if (e1rm != null && better(e1rm, r.bestEstimated1Rm?.valueKg, date, r.bestEstimated1Rm?.date))
      r.bestEstimated1Rm = { valueKg: e1rm, activityId: s.activity_id, date };
    if (s.reps != null && s.reps > 0 && better(s.reps, r.maxReps?.reps, date, r.maxReps?.date))
      r.maxReps = { reps: s.reps, activityId: s.activity_id, date };
    if (
      s.duration_s != null &&
      better(s.duration_s, r.maxDuration?.durationS, date, r.maxDuration?.date)
    )
      r.maxDuration = { durationS: s.duration_s, activityId: s.activity_id, date };
    out.set(s.exercise_id, r);
  }
  return [...out.values()].sort((a, b) => (a.exerciseId < b.exerciseId ? -1 : 1));
}
