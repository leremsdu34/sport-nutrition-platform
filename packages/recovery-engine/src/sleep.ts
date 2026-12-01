import { DEFAULT_SOURCE_PRIORITY, type CheckinLike, type SourceType } from '@tandem/domain';

/** Nuit mesurée par un appareil (table sleep_records). */
export interface SleepRecordLike {
  local_date: string;
  asleep_min: number;
  source_type: SourceType;
}

/**
 * Durée de sommeil retenue par jour (cahier § 13.5 : priorité des sources) : la nuit mesurée
 * l'emporte sur la durée déclarée au check-in ; entre appareils, l'ordre de priorité des
 * sources de sommeil. Le ressenti du check-in (qualité, fatigue…) reste celui déclaré.
 * Un jour sans check-in mais avec une nuit mesurée donne une ligne « measured_only ».
 */
export function applyMeasuredSleep<T extends CheckinLike>(
  checkins: readonly T[],
  sleeps: readonly SleepRecordLike[],
  priority: readonly SourceType[] = DEFAULT_SOURCE_PRIORITY.sleep,
): CheckinLike[] {
  const rank = (s: SourceType) => {
    const i = priority.indexOf(s);
    return i === -1 ? priority.length : i;
  };
  const best = new Map<string, SleepRecordLike>();
  for (const s of sleeps) {
    const cur = best.get(s.local_date);
    // À priorité égale (deux nuits d'une même source, sieste), la plus longue.
    if (
      !cur ||
      rank(s.source_type) < rank(cur.source_type) ||
      (rank(s.source_type) === rank(cur.source_type) && s.asleep_min > cur.asleep_min)
    ) {
      best.set(s.local_date, s);
    }
  }
  const out: CheckinLike[] = checkins.map((c) => {
    const m = best.get(c.local_date);
    if (!m) return { ...c, sleep_source: 'declared' as const };
    best.delete(c.local_date);
    return { ...c, sleep_duration_min: m.asleep_min, sleep_source: 'measured' as const };
  });
  for (const m of best.values()) {
    out.push({
      local_date: m.local_date,
      sleep_duration_min: m.asleep_min,
      sleep_quality: null,
      fatigue: null,
      stress: null,
      soreness: null,
      sleep_source: 'measured',
      measured_only: true,
    });
  }
  return out.sort((a, b) =>
    a.local_date < b.local_date ? -1 : a.local_date > b.local_date ? 1 : 0,
  );
}
