import { addDays, type MuscleGroup, type SportType } from '@tandem/domain';
import { roundTo } from '@tandem/shared';
import type { ExerciseSessionPoint, SetLike } from './strength';

/**
 * Analyse de progression (cahier § 5 et § 12), algorithme training.progression 1.0.0.
 * Comparaison de périodes de même durée, tendances par régression linéaire et volume par
 * groupe musculaire. Aucune conclusion n'est tirée en dessous d'un minimum de séances.
 */

/** Nombre minimal de séances pour parler de tendance sur un exercice ou une allure. */
export const MIN_TREND_SESSIONS = 3;

export interface PeriodActivityLike {
  id: string;
  sport: SportType;
  local_date: string;
  duration_s: number;
  distance_m: number | null;
  rpe: number | null;
}

export interface PeriodSummary {
  from: string;
  to: string;
  sessions: number;
  durationS: number;
  distanceM: number;
  /** Somme sRPE des séances renseignées (UA) et nombre de séances sans RPE. */
  srpeLoad: number;
  missingRpe: number;
  /** RPE moyen pondéré par la durée ; null sans RPE. */
  avgRpe: number | null;
  activeDays: number;
  bySport: Partial<Record<SportType, { sessions: number; durationS: number; distanceM: number }>>;
}

export function summarizePeriod(
  activities: readonly PeriodActivityLike[],
  from: string,
  to: string,
): PeriodSummary {
  const list = activities.filter((a) => a.local_date >= from && a.local_date <= to);
  const bySport: PeriodSummary['bySport'] = {};
  let rpeWeighted = 0;
  let rpeSeconds = 0;
  let srpe = 0;
  for (const a of list) {
    const s = bySport[a.sport] ?? { sessions: 0, durationS: 0, distanceM: 0 };
    s.sessions += 1;
    s.durationS += a.duration_s;
    s.distanceM += a.distance_m ?? 0;
    bySport[a.sport] = s;
    if (a.rpe != null) {
      rpeWeighted += a.rpe * a.duration_s;
      rpeSeconds += a.duration_s;
      srpe += (a.duration_s / 60) * a.rpe;
    }
  }
  return {
    from,
    to,
    sessions: list.length,
    durationS: list.reduce((n, a) => n + a.duration_s, 0),
    distanceM: roundTo(
      list.reduce((n, a) => n + (a.distance_m ?? 0), 0),
      1,
    ),
    srpeLoad: roundTo(srpe, 1),
    missingRpe: list.filter((a) => a.rpe == null).length,
    avgRpe: rpeSeconds > 0 ? roundTo(rpeWeighted / rpeSeconds, 1) : null,
    activeDays: new Set(list.map((a) => a.local_date)).size,
    bySport,
  };
}

/** Variation relative (cur - prev) / prev ; null si la référence est nulle. */
export function relativeChange(cur: number, prev: number): number | null {
  if (!Number.isFinite(cur) || !Number.isFinite(prev) || prev === 0) return null;
  return roundTo((cur - prev) / prev, 3);
}

/** Période précédente de même durée (dates incluses). */
export function previousPeriod(from: string, to: string): { from: string; to: string } {
  const days = daysBetween(from, to) + 1;
  return { from: addDays(from, -days), to: addDays(from, -1) };
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export interface LinearTrend {
  /** Pente par jour, dans l'unité de y. */
  slopePerDay: number;
  /** Valeur ajustée au premier et au dernier point. */
  start: number;
  end: number;
  n: number;
}

/** Régression linéaire des moindres carrés sur des points datés ; null sous 2 points. */
export function linearTrend(
  points: readonly { date: string; value: number }[],
): LinearTrend | null {
  if (points.length < 2) return null;
  const first = points[0] as { date: string };
  const xs = points.map((p) => daysBetween(first.date, p.date));
  const ys = points.map((p) => p.value);
  const n = points.length;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += ((xs[i] as number) - mx) * ((ys[i] as number) - my);
    sxx += ((xs[i] as number) - mx) ** 2;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const lastX = xs[n - 1] as number;
  return {
    slopePerDay: slope,
    start: roundTo(intercept, 2),
    end: roundTo(intercept + slope * lastX, 2),
    n,
  };
}

export interface ExerciseTrend {
  exerciseId: string;
  sessions: number;
  /** Indicateur suivi : 1RM estimé si disponible, sinon meilleure charge, sinon durée. */
  metric: 'e1rm' | 'load' | 'duration' | 'reps';
  first: number;
  last: number;
  change: number | null;
  trend: LinearTrend | null;
}

/**
 * Progression d'un exercice sur une période, à partir de son historique (exerciseProgress).
 * null sous MIN_TREND_SESSIONS séances.
 */
export function exerciseTrend(
  exerciseId: string,
  points: readonly ExerciseSessionPoint[],
  from: string,
  to: string,
): ExerciseTrend | null {
  const list = points.filter((p) => p.date >= from && p.date <= to);
  if (list.length < MIN_TREND_SESSIONS) return null;
  const pick = (
    metric: ExerciseTrend['metric'],
    get: (p: ExerciseSessionPoint) => number | null,
  ) => {
    const pts = list
      .map((p) => ({ date: p.date, value: get(p) }))
      .filter((p): p is { date: string; value: number } => p.value != null && p.value > 0);
    return pts.length >= MIN_TREND_SESSIONS ? { metric, pts } : null;
  };
  const chosen =
    pick('e1rm', (p) => p.bestEstimated1RmKg) ??
    pick('load', (p) => p.bestLoadKg) ??
    pick('duration', (p) => p.bestDurationS) ??
    pick('reps', (p) => p.totalReps);
  if (!chosen) return null;
  const first = (chosen.pts[0] as { value: number }).value;
  const last = (chosen.pts[chosen.pts.length - 1] as { value: number }).value;
  return {
    exerciseId,
    sessions: chosen.pts.length,
    metric: chosen.metric,
    first: roundTo(first, 1),
    last: roundTo(last, 1),
    change: relativeChange(last, first),
    trend: linearTrend(chosen.pts),
  };
}

export interface MuscleGroupVolume {
  group: MuscleGroup;
  /** Séries de travail dont c'est le groupe principal. */
  sets: number;
  /** Tonnage (kg) de ces séries. */
  volumeKg: number;
}

/**
 * Volume par groupe musculaire principal sur une période (séries de travail). Les muscles
 * secondaires ne sont pas comptés, pour ne pas compter deux fois une même série.
 */
export function muscleGroupVolume(
  sets: readonly (SetLike & { activity_id: string })[],
  exerciseGroups: ReadonlyMap<string, MuscleGroup>,
  activityDates: ReadonlyMap<string, string>,
  from: string,
  to: string,
): MuscleGroupVolume[] {
  const map = new Map<MuscleGroup, MuscleGroupVolume>();
  for (const s of sets) {
    const date = activityDates.get(s.activity_id);
    const group = exerciseGroups.get(s.exercise_id);
    if (s.is_warmup || !date || date < from || date > to || !group) continue;
    const v = map.get(group) ?? { group, sets: 0, volumeKg: 0 };
    v.sets += 1;
    if (s.reps != null && s.load_kg != null)
      v.volumeKg = roundTo(v.volumeKg + s.reps * s.load_kg, 1);
    map.set(group, v);
  }
  return [...map.values()].sort((a, b) => b.sets - a.sets || a.group.localeCompare(b.group));
}

export interface RunningPeriodStats {
  runs: number;
  distanceM: number;
  /** Allure moyenne pondérée par la distance (s/km) ; null sans distance. */
  avgPaceSPerKm: number | null;
  longestM: number | null;
}

/** Statistiques running d'une période (sorties avec distance). */
export function runningPeriodStats(
  activities: readonly PeriodActivityLike[],
  from: string,
  to: string,
): RunningPeriodStats {
  const runs = activities.filter(
    (a) => a.sport === 'running' && a.local_date >= from && a.local_date <= to,
  );
  const withDist = runs.filter((a) => (a.distance_m ?? 0) > 0);
  const dist = withDist.reduce((s, a) => s + (a.distance_m as number), 0);
  const time = withDist.reduce((s, a) => s + a.duration_s, 0);
  return {
    runs: runs.length,
    distanceM: roundTo(dist, 1),
    avgPaceSPerKm: dist > 0 ? roundTo(time / (dist / 1000), 0) : null,
    longestM: withDist.length ? Math.max(...withDist.map((a) => a.distance_m as number)) : null,
  };
}
