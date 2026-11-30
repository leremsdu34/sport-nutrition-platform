import { addDays, type PlannedSessionStatus, type SportType } from '@tandem/domain';

/**
 * Calendrier : comparaison prévu / réalisé (cahier § 5.4), algorithme
 * training.plan_adherence 1.0.0, et proposition de rapprochement d'une activité saisie
 * avec une séance prévue (l'utilisateur confirme).
 */
export interface PlannedLike {
  id: string;
  sport: SportType;
  scheduled_on: string;
  planned_duration_min: number | null;
  status: PlannedSessionStatus;
}

export interface DoneLike {
  id: string;
  sport: SportType;
  local_date: string;
  duration_s: number;
  planned_session_id: string | null;
}

export interface DayComparison {
  date: string;
  planned: PlannedLike[];
  done: DoneLike[];
  /** Séances prévues passées non réalisées et non annulées. */
  missed: PlannedLike[];
  /** Activités sans séance prévue associée. */
  unplanned: DoneLike[];
}

export interface PeriodComparison {
  days: DayComparison[];
  /** Séances au programme (hors remplacées : leur remplaçante compte à leur place). */
  plannedCount: number;
  completedCount: number;
  cancelledCount: number;
  missedCount: number;
  /** Séances prévues à venir (date ≥ aujourd'hui, non réalisées). */
  upcomingCount: number;
  unplannedCount: number;
  plannedMinutes: number;
  doneMinutes: number;
  /** Réalisées / (au programme - annulées - à venir) ; null s'il n'y a rien à évaluer. */
  completionRate: number | null;
  bySport: Partial<Record<SportType, { planned: number; done: number; doneMinutes: number }>>;
}

export function comparePeriod(
  dates: readonly string[],
  planned: readonly PlannedLike[],
  done: readonly DoneLike[],
  today: string,
): PeriodComparison {
  const inPeriod = new Set(dates);
  const p = planned.filter((s) => inPeriod.has(s.scheduled_on) && s.status !== 'replaced');
  const d = done.filter((a) => inPeriod.has(a.local_date));
  const linked = new Set(d.map((a) => a.planned_session_id).filter(Boolean));

  const isMissed = (s: PlannedLike) =>
    s.status === 'planned' && s.scheduled_on < today && !linked.has(s.id);
  const isUpcoming = (s: PlannedLike) =>
    s.status === 'planned' && s.scheduled_on >= today && !linked.has(s.id);

  const days = dates.map((date) => {
    const dp = p.filter((s) => s.scheduled_on === date);
    const dd = d.filter((a) => a.local_date === date);
    return {
      date,
      planned: dp,
      done: dd,
      missed: dp.filter(isMissed),
      unplanned: dd.filter((a) => a.planned_session_id == null),
    };
  });

  const bySport: PeriodComparison['bySport'] = {};
  const bucket = (sport: SportType) => (bySport[sport] ??= { planned: 0, done: 0, doneMinutes: 0 });
  for (const s of p) if (s.status !== 'cancelled') bucket(s.sport).planned += 1;
  for (const a of d) {
    bucket(a.sport).done += 1;
    bucket(a.sport).doneMinutes += a.duration_s / 60;
  }

  const completedCount = p.filter((s) => s.status === 'completed' || linked.has(s.id)).length;
  const cancelledCount = p.filter((s) => s.status === 'cancelled').length;
  const missedCount = p.filter(isMissed).length;
  const upcomingCount = p.filter(isUpcoming).length;
  const evaluable = p.length - cancelledCount - upcomingCount;
  return {
    days,
    plannedCount: p.length,
    completedCount,
    cancelledCount,
    missedCount,
    upcomingCount,
    unplannedCount: d.filter((a) => a.planned_session_id == null).length,
    plannedMinutes: p
      .filter((s) => s.status !== 'cancelled')
      .reduce((m, s) => m + (s.planned_duration_min ?? 0), 0),
    doneMinutes: d.reduce((m, a) => m + a.duration_s / 60, 0),
    completionRate: evaluable > 0 ? completedCount / evaluable : null,
    bySport,
  };
}

/**
 * Séance prévue la plus proche d'une activité saisie : même sport, même date, encore au
 * programme ; à durée égale, la première créée. Proposition seulement : l'utilisateur confirme.
 */
export function suggestPlannedMatch(
  activity: { sport: SportType; local_date: string; duration_s: number },
  planned: readonly PlannedLike[],
): PlannedLike | null {
  const candidates = planned.filter(
    (s) =>
      s.status === 'planned' &&
      s.sport === activity.sport &&
      s.scheduled_on === activity.local_date,
  );
  let best: PlannedLike | null = null;
  let bestGap = Infinity;
  for (const s of candidates) {
    const gap =
      s.planned_duration_min == null
        ? Number.MAX_SAFE_INTEGER
        : Math.abs(s.planned_duration_min * 60 - activity.duration_s);
    if (gap < bestGap) {
      best = s;
      bestGap = gap;
    }
  }
  return best;
}

export interface WeekTotal {
  weekStart: string;
  count: number;
  durationS: number;
  distanceM: number;
}

/** Totaux hebdomadaires (graphiques de progression) pour les semaines données, dans l'ordre. */
export function weeklyTotals(
  weekStarts: readonly string[],
  activities: readonly { local_date: string; duration_s: number; distance_m: number | null }[],
): WeekTotal[] {
  return weekStarts.map((weekStart, i) => {
    const end = weekStarts[i + 1] ?? addDays(weekStart, 7);
    const list = activities.filter((a) => a.local_date >= weekStart && a.local_date < end);
    return {
      weekStart,
      count: list.length,
      durationS: list.reduce((s, a) => s + a.duration_s, 0),
      distanceM: list.reduce((s, a) => s + (a.distance_m ?? 0), 0),
    };
  });
}
