import type { ActivityRow, ExerciseSetRow } from '@tandem/api-client';
import { formatHoursMinutes } from '@tandem/domain';

/**
 * Analyse d'une séance réalisée (get_session_analysis), calculée ici et non par le modèle
 * (demande de Remi du 09/12/2026 : des analyses aussi précises que celles d'un entraîneur).
 * La séance du jour est comparée aux séances semblables précédentes (même sport et même type),
 * avec les écarts déjà calculés : distance, allure, vitesse, FC moyenne et mètres parcourus
 * par battement (plus de route pour moins de cardio = progression).
 */
export const SESSION_ANALYSIS_ALGORITHM = {
  id: 'training.session_analysis',
  version: '1.0.0',
} as const;

/** Séances semblables précédentes rendues, et fenêtre de recherche. */
export const SIMILAR_SESSIONS = 3;
export const SIMILAR_WINDOW_DAYS = 120;

export interface ActivityHeart {
  avg_hr: number | null;
  max_hr: number | null;
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;
const paceText = (sPerKm: number) => {
  const s = Math.round(sPerKm);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}/km`;
};
const clock = (s: number) => {
  const t = Math.round(s);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

/** Type de séance (course, musculation, tennis) : la clé des séances « semblables ». */
export const sessionKind = (a: ActivityRow) =>
  `${a.sport}:${a.running_type ?? a.strength_format ?? a.tennis_type ?? ''}`;

function localTime(a: ActivityRow): string | null {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: a.timezone || 'Europe/Paris',
    }).format(new Date(a.started_at));
  } catch {
    return null;
  }
}

interface Metrics {
  duration_s: number;
  distance_m: number | null;
  pace_s_per_km: number | null;
  speed_kmh: number | null;
  avg_hr: number | null;
  /** Mètres parcourus par battement cardiaque : l'économie de course. */
  m_per_beat: number | null;
}

function metrics(a: ActivityRow, heart: ActivityHeart | undefined): Metrics {
  const d = a.distance_m == null ? null : Number(a.distance_m);
  const hasRoute = d != null && d > 0 && a.duration_s > 0;
  const avgHr = heart?.avg_hr ?? null;
  return {
    duration_s: a.duration_s,
    distance_m: d,
    pace_s_per_km: hasRoute ? a.duration_s / (d / 1000) : null,
    speed_kmh: hasRoute ? d / 1000 / (a.duration_s / 3600) : null,
    avg_hr: avgHr,
    m_per_beat: hasRoute && avgHr ? d / ((a.duration_s / 60) * avgHr) : null,
  };
}

function strength(sets: readonly ExerciseSetRow[], names: ReadonlyMap<string, string>) {
  const byExercise = new Map<string, ExerciseSetRow[]>();
  for (const s of sets) {
    if (s.is_warmup) continue;
    byExercise.set(s.exercise_id, [...(byExercise.get(s.exercise_id) ?? []), s]);
  }
  return [...byExercise.entries()].map(([id, rows]) => {
    const loads = rows.flatMap((r) => (r.load_kg == null ? [] : [Number(r.load_kg)]));
    return {
      exercise: names.get(id) ?? 'exercice',
      exercise_id: id,
      sets: rows.length,
      reps: rows.map((r) => r.reps),
      max_load_kg: loads.length ? Math.max(...loads) : null,
      volume_kg: r1(rows.reduce((t, r) => t + (r.reps ?? 0) * Number(r.load_kg ?? 0), 0)),
    };
  });
}

function describe(
  a: ActivityRow,
  heart: ActivityHeart | undefined,
  sets: readonly ExerciseSetRow[],
  names: ReadonlyMap<string, string>,
) {
  const m = metrics(a, heart);
  const own = sets.filter((s) => s.activity_id === a.id);
  return {
    date: a.local_date,
    start_time: localTime(a),
    sport: a.sport,
    type: a.running_type ?? a.strength_format ?? a.tennis_type,
    title: a.title,
    duration: formatHoursMinutes(a.duration_s / 60),
    duration_clock: clock(a.duration_s),
    distance_km: m.distance_m == null ? null : r2(m.distance_m / 1000),
    pace: m.pace_s_per_km == null ? null : paceText(m.pace_s_per_km),
    speed_kmh: m.speed_kmh == null ? null : r1(m.speed_kmh),
    avg_hr: m.avg_hr,
    max_hr: heart?.max_hr ?? null,
    m_per_beat: m.m_per_beat == null ? null : r2(m.m_per_beat),
    avg_cadence_spm: a.avg_cadence_spm,
    elevation_gain_m: a.elevation_gain_m == null ? null : Math.round(Number(a.elevation_gain_m)),
    energy_kcal: a.energy_kcal == null ? null : Math.round(Number(a.energy_kcal)),
    rpe: a.rpe,
    fatigue_after: a.fatigue_after,
    notes: a.notes,
    ...(own.length ? { strength: strength(own, names) } : {}),
  };
}

/** Écarts de la séance analysée par rapport à une séance précédente (positif = plus). */
function delta(now: Metrics, before: Metrics) {
  const diff = (x: number | null, y: number | null, round: (v: number) => number) =>
    x == null || y == null ? null : round(x - y);
  const pace = diff(now.pace_s_per_km, before.pace_s_per_km, Math.round);
  return {
    duration: (() => {
      const d = Math.round((now.duration_s - before.duration_s) / 60);
      return `${d >= 0 ? '+' : '-'}${formatHoursMinutes(Math.abs(d))}`;
    })(),
    distance_km: diff(now.distance_m, before.distance_m, (v) => r2(v / 1000)),
    /** Secondes par km : négatif = plus rapide. */
    pace_s_per_km: pace,
    speed_kmh: diff(now.speed_kmh, before.speed_kmh, r1),
    avg_hr: diff(now.avg_hr, before.avg_hr, Math.round),
    m_per_beat: diff(now.m_per_beat, before.m_per_beat, r2),
  };
}

export interface SessionAnalysisInput {
  date: string;
  /** Séances réalisées de la fenêtre (le jour analysé et les SIMILAR_WINDOW_DAYS précédents). */
  activities: readonly ActivityRow[];
  heart: ReadonlyMap<string, ActivityHeart>;
  sets: readonly ExerciseSetRow[];
  exerciseNames: ReadonlyMap<string, string>;
}

export function analyzeSessions(input: SessionAnalysisInput) {
  const { date, activities, heart, sets, exerciseNames } = input;
  const ofDay = activities
    .filter((a) => a.local_date === date)
    .sort((a, b) => a.started_at.localeCompare(b.started_at));
  return ofDay.map((a) => {
    const now = metrics(a, heart.get(a.id));
    const similar = activities
      .filter(
        (b) => b.id !== a.id && b.started_at < a.started_at && sessionKind(b) === sessionKind(a),
      )
      .sort((x, y) => y.started_at.localeCompare(x.started_at))
      .slice(0, SIMILAR_SESSIONS);
    return {
      session: describe(a, heart.get(a.id), sets, exerciseNames),
      planned_session_id: a.planned_session_id,
      similar_before: similar.map((b) => ({
        ...describe(b, heart.get(b.id), sets, exerciseNames),
        difference_today_minus_then: delta(now, metrics(b, heart.get(b.id))),
      })),
    };
  });
}
