/**
 * Musculation (cahier § 5.2) : volume (training.strength_volume 1.0.0) et 1RM estimé
 * (training.estimated_one_rep_max 1.0.0, formule d'Epley).
 */
export interface SetLike {
  exercise_id: string;
  reps: number | null;
  load_kg: number | null;
  duration_s: number | null;
  is_warmup: boolean;
}

/** Volume d'une série : répétitions x charge (0 sans charge ou en échauffement). */
export function setVolume(s: SetLike): number {
  if (s.is_warmup || s.reps == null || s.load_kg == null) return 0;
  return s.reps * s.load_kg;
}

/** Volume total d'une séance en kg (séries de travail chargées). */
export function sessionVolume(sets: readonly SetLike[]): number {
  return sets.reduce((sum, s) => sum + setVolume(s), 0);
}

/** Nombre de séries de travail (échauffement exclu). */
export function workingSets(sets: readonly SetLike[]): number {
  return sets.filter((s) => !s.is_warmup).length;
}

/**
 * 1RM estimé (Epley) : charge x (1 + répétitions / 30). Une seule répétition : la charge.
 * null au-delà de 12 répétitions, où l'estimation devient peu fiable, ou sans charge.
 */
export function estimatedOneRepMax(loadKg: number | null, reps: number | null): number | null {
  if (loadKg == null || reps == null || loadKg <= 0 || reps < 1 || reps > 12) return null;
  return reps === 1 ? loadKg : loadKg * (1 + reps / 30);
}

export interface ExerciseSessionPoint {
  activity_id: string;
  date: string;
  bestLoadKg: number | null;
  bestEstimated1RmKg: number | null;
  volumeKg: number;
  totalReps: number;
  bestDurationS: number | null;
  sets: number;
}

/**
 * Historique de progression d'un exercice : un point par séance, dans l'ordre chronologique.
 * `sessions` associe chaque séance (activité) à sa date locale.
 */
export function exerciseProgress(
  exerciseId: string,
  sets: readonly (SetLike & { activity_id: string })[],
  sessions: ReadonlyMap<string, string>,
): ExerciseSessionPoint[] {
  const byActivity = new Map<string, (SetLike & { activity_id: string })[]>();
  for (const s of sets) {
    if (s.exercise_id !== exerciseId || s.is_warmup || !sessions.has(s.activity_id)) continue;
    const list = byActivity.get(s.activity_id) ?? [];
    list.push(s);
    byActivity.set(s.activity_id, list);
  }
  const maxOf = (xs: (number | null)[]) => {
    const v = xs.filter((x): x is number => x != null);
    return v.length ? Math.max(...v) : null;
  };
  return [...byActivity.entries()]
    .map(([activity_id, list]) => ({
      activity_id,
      date: sessions.get(activity_id) as string,
      bestLoadKg: maxOf(list.map((s) => (s.reps != null && s.reps > 0 ? s.load_kg : null))),
      bestEstimated1RmKg: maxOf(list.map((s) => estimatedOneRepMax(s.load_kg, s.reps))),
      volumeKg: sessionVolume(list),
      totalReps: list.reduce((n, s) => n + (s.reps ?? 0), 0),
      bestDurationS: maxOf(list.map((s) => s.duration_s)),
      sets: list.length,
    }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
