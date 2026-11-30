import { addDays } from '@tandem/domain';
import { roundTo } from '@tandem/shared';
import { mean, stdDev } from './load-metrics';

/**
 * Lignes de base personnelles (Phase 0 § 11.2), algorithme recovery.baselines 1.0.0 :
 * moyenne des 7 derniers jours comparée à la moyenne et à l'écart-type des 60 jours qui les
 * précèdent. On compare l'utilisateur à lui-même, jamais à une norme de population.
 */
export const RECENT_DAYS = 7;
export const BASELINE_DAYS = 60;
/** Jours de mesure minimaux dans la fenêtre de référence. */
export const MIN_BASELINE_DAYS = { restingHr: 14, hrv: 21, sleep: 14, checkin: 14 } as const;

export interface Baseline {
  /** Moyenne des valeurs des 7 derniers jours (date incluse) ; null sans valeur. */
  recent: number | null;
  /** Valeur du jour ; null si absente. */
  today: number | null;
  mean: number;
  sd: number;
  n: number;
}

/**
 * Ligne de base d'une série datée (une valeur par jour au plus ; si plusieurs, la dernière
 * fournie l'emporte). null si la fenêtre de référence a moins de `minDays` valeurs.
 */
export function personalBaseline(
  points: readonly { date: string; value: number }[],
  date: string,
  minDays: number,
): Baseline | null {
  const byDate = new Map<string, number>();
  for (const p of points) if (Number.isFinite(p.value)) byDate.set(p.date, p.value);
  const recentFrom = addDays(date, -(RECENT_DAYS - 1));
  const baseFrom = addDays(recentFrom, -BASELINE_DAYS);
  const recent: number[] = [];
  const base: number[] = [];
  for (const [d, v] of byDate) {
    if (d >= recentFrom && d <= date) recent.push(v);
    else if (d >= baseFrom && d < recentFrom) base.push(v);
  }
  if (base.length < minDays) return null;
  return {
    recent: recent.length ? roundTo(mean(recent), 2) : null,
    today: byDate.get(date) ?? null,
    mean: roundTo(mean(base), 2),
    sd: roundTo(stdDev(base), 2),
    n: base.length,
  };
}

/**
 * Une ligne par jour à partir de plusieurs sources (saisie manuelle, montre) : pour chaque
 * valeur, la mesure d'un appareil l'emporte sur la déclaration (cahier § 13.5 : priorité des
 * sources). La douleur reste celle déclarée.
 */
export function mergeMetricsByDay<
  T extends {
    local_date: string;
    resting_hr: number | null;
    hrv_rmssd_ms: number | null;
    pain_level: number | null;
    data_quality: 'measured' | 'estimated' | 'declared';
  },
>(rows: readonly T[]): T[] {
  const rank = (q: T['data_quality']) => (q === 'measured' ? 0 : q === 'estimated' ? 1 : 2);
  const byDate = new Map<string, T[]>();
  for (const r of rows) byDate.set(r.local_date, [...(byDate.get(r.local_date) ?? []), r]);
  return [...byDate.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, list]) => {
      const sorted = [...list].sort((a, b) => rank(a.data_quality) - rank(b.data_quality));
      const pick = <K extends 'resting_hr' | 'hrv_rmssd_ms' | 'pain_level'>(k: K) =>
        sorted.find((r) => r[k] != null)?.[k] ?? null;
      const best = sorted[0] as T;
      return {
        ...best,
        resting_hr: pick('resting_hr'),
        hrv_rmssd_ms: pick('hrv_rmssd_ms'),
        pain_level: pick('pain_level'),
      };
    });
}
