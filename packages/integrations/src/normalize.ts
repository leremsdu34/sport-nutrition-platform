import {
  DEFAULT_SOURCE_PRIORITY,
  emptyBatch,
  type ImportMetric,
  type NormalizedActivity,
  type NormalizedBatch,
  type SourceType,
} from '@tandem/domain';

/**
 * Couche de normalisation commune (cahier § 13.3) : bornes identiques aux contraintes de la
 * base, priorité des sources, fusion de lots. Fonctions pures et déterministes.
 */

export function median(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

const inRange = (v: number | null, min: number, max: number) =>
  v !== null && Number.isFinite(v) && v >= min && v <= max ? v : null;

/**
 * Ramène une activité dans les bornes de la base (migration 0003) : une valeur hors bornes
 * devient inconnue (null) plutôt que d'être tronquée, et la séance reste importable.
 */
export function sanitizeActivity(a: NormalizedActivity): NormalizedActivity {
  const avgHr = inRange(a.avgHr, 30, 240);
  let maxHr = inRange(a.maxHr, 30, 240);
  if (maxHr !== null && avgHr !== null && maxHr < avgHr) maxHr = null;
  return {
    ...a,
    title: a.title?.trim() ? a.title.trim().slice(0, 80) : null,
    origin: a.origin ? a.origin.slice(0, 120) : null,
    distanceM: inRange(a.distanceM, 0.1, 1_000_000),
    elevationGainM: inRange(a.elevationGainM, 0, 20_000),
    avgCadenceSpm: inRange(a.avgCadenceSpm, 60, 260),
    energyKcal: inRange(a.energyKcal, 0, 20_000),
    avgHr,
    maxHr,
  };
}

/** Rang d'une source pour une famille de données : 0 = la plus fiable ; inconnue = dernière. */
export function sourceRank(
  metric: ImportMetric,
  source: SourceType,
  priorities: Partial<Record<ImportMetric, readonly SourceType[]>> = {},
): number {
  const order = priorities[metric] ?? DEFAULT_SOURCE_PRIORITY[metric];
  const i = order.indexOf(source);
  return i === -1 ? order.length : i;
}

/**
 * Lit les priorités enregistrées par l'utilisateur (data_sources.metric_priorities) :
 * seules les listes valides sont retenues, le reste garde l'ordre par défaut.
 */
export function parsePriorities(
  raw: unknown,
  known: readonly SourceType[],
): Partial<Record<ImportMetric, SourceType[]>> {
  const out: Partial<Record<ImportMetric, SourceType[]>> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const metric of Object.keys(DEFAULT_SOURCE_PRIORITY) as ImportMetric[]) {
    const list = (raw as Record<string, unknown>)[metric];
    if (!Array.isArray(list)) continue;
    const valid = list.filter((s): s is SourceType => known.includes(s as SourceType));
    if (valid.length && new Set(valid).size === valid.length) out[metric] = valid;
  }
  return out;
}

/** Concatène des lots (plusieurs fichiers importés ensemble). */
export function mergeBatches(batches: readonly NormalizedBatch[]): NormalizedBatch {
  const out = emptyBatch();
  for (const b of batches) {
    out.activities.push(...b.activities);
    out.sleep.push(...b.sleep);
    out.daily.push(...b.daily);
    out.weights.push(...b.weights);
    out.rejected.push(...b.rejected);
  }
  return out;
}

export const batchSize = (b: NormalizedBatch) =>
  b.activities.length + b.sleep.length + b.daily.length + b.weights.length;
