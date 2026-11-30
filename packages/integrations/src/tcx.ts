import { emptyBatch, type NormalizedBatch, type SportType } from '@tandem/domain';

/**
 * Fichier TCX (Training Center XML, Garmin) → lot normalisé, une activité par <Activity>.
 * Lecture par expressions régulières tolérantes aux préfixes d'espace de noms (ns3:, x:…) :
 * pas de DOMParser sur mobile, et le format est stable et peu profond.
 *
 * Règles (documentées dans docs/integrations/README.md) :
 *  - durée = somme des TotalTimeSeconds des tours ; distance = somme des DistanceMeters ;
 *  - FC moyenne = moyenne des tours pondérée par leur durée ; FC max = maximum des tours ;
 *  - dénivelé positif = somme des montées entre points, avec une hystérésis de 2 m (le bruit
 *    de l'altimètre n'est pas compté) ;
 *  - cadence de course (AvgRunCadence, une jambe) × 2 = pas par minute.
 */

export class TcxParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TcxParseError';
  }
}

const tagRe = (tag: string, flags = '') =>
  new RegExp(`<(?:[\\w-]+:)?${tag}\\b([^>]*)>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, flags);

function all(xml: string, tag: string): { attrs: string; body: string }[] {
  return [...xml.matchAll(tagRe(tag, 'g'))].map((m) => ({ attrs: m[1] ?? '', body: m[2] ?? '' }));
}
function first(xml: string, tag: string): string | null {
  const m = tagRe(tag).exec(xml);
  return m ? (m[2] ?? '').trim() : null;
}
function firstNumber(xml: string, tag: string): number | null {
  const v = first(xml, tag);
  if (v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function attr(attrs: string, name: string): string | null {
  const m = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`).exec(attrs);
  return m ? (m[1] ?? null) : null;
}
/** Valeur d'un bloc <AverageHeartRateBpm><Value>…</Value></…>. */
function hrValue(xml: string, tag: string): number | null {
  const block = first(xml, tag);
  return block === null ? null : firstNumber(block, 'Value');
}

export function tcxSportToTandem(sport: string | null): SportType {
  switch ((sport ?? '').toLowerCase()) {
    case 'running':
      return 'running';
    case 'biking':
      return 'cycling';
    default:
      return 'other';
  }
}

/** Dénivelé positif avec hystérésis (m). */
export function elevationGain(altitudes: readonly number[], threshold = 2): number | null {
  if (altitudes.length < 2) return null;
  let gain = 0;
  let ref = altitudes[0] as number;
  for (const a of altitudes.slice(1)) {
    if (a - ref >= threshold) {
      gain += a - ref;
      ref = a;
    } else if (ref - a >= threshold) {
      ref = a;
    }
  }
  return Math.round(gain);
}

export function parseTcxFile(xml: string): NormalizedBatch {
  if (!/<(?:[\w-]+:)?TrainingCenterDatabase\b/.test(xml)) {
    throw new TcxParseError('Ce fichier n’est pas un fichier TCX.');
  }
  const batch = emptyBatch();
  for (const activity of all(xml, 'Activity')) {
    const sportAttr = attr(activity.attrs, 'Sport');
    const id = first(activity.body, 'Id');
    const creator = first(activity.body, 'Creator');
    const deviceName = creator ? first(creator, 'Name') : null;
    const unitId = creator ? first(creator, 'UnitId') : null;
    const externalId = `tcx:${unitId ?? 'x'}:${id ?? '?'}`;
    const laps = all(activity.body, 'Lap');
    const startAttr = laps[0] ? attr(laps[0].attrs, 'StartTime') : null;
    const start = id ?? startAttr;
    const startMs = start ? Date.parse(start) : NaN;
    if (!laps.length || Number.isNaN(startMs)) {
      batch.rejected.push({
        kind: 'activity',
        externalId,
        reason: 'Activité TCX sans tour ni début.',
      });
      continue;
    }

    let duration = 0;
    let distance = 0;
    let hasDistance = false;
    let calories = 0;
    let hasCalories = false;
    let hrWeighted = 0;
    let hrDuration = 0;
    let maxHr: number | null = null;
    let cadWeighted = 0;
    let cadDuration = 0;
    const altitudes: number[] = [];
    for (const lap of laps) {
      // Le bloc <Track> contient aussi des DistanceMeters (cumul par point) : on l'écarte
      // avant de lire les totaux du tour.
      const summary = lap.body.replace(tagRe('Track', 'g'), '');
      const t = firstNumber(summary, 'TotalTimeSeconds') ?? 0;
      duration += t;
      const d = firstNumber(summary, 'DistanceMeters');
      if (d !== null) {
        distance += d;
        hasDistance = true;
      }
      const c = firstNumber(summary, 'Calories');
      if (c !== null) {
        calories += c;
        hasCalories = true;
      }
      const avg = hrValue(summary, 'AverageHeartRateBpm');
      if (avg !== null && t > 0) {
        hrWeighted += avg * t;
        hrDuration += t;
      }
      const max = hrValue(summary, 'MaximumHeartRateBpm');
      if (max !== null) maxHr = Math.max(maxHr ?? 0, max);
      const cad = firstNumber(summary, 'AvgRunCadence');
      if (cad !== null && t > 0) {
        cadWeighted += cad * t;
        cadDuration += t;
      }
      for (const tp of all(lap.body, 'Trackpoint')) {
        const alt = firstNumber(tp.body, 'AltitudeMeters');
        if (alt !== null) altitudes.push(alt);
      }
    }
    if (duration < 60) {
      batch.rejected.push({
        kind: 'activity',
        externalId,
        reason: 'Séance de moins d’une minute.',
      });
      continue;
    }
    const sport = tcxSportToTandem(sportAttr);
    batch.activities.push({
      source: 'file_import',
      externalId: externalId.slice(0, 128),
      origin: deviceName ? deviceName.slice(0, 80) : null,
      sport,
      sourceSport: `tcx:${sportAttr ?? '?'}`,
      title: null,
      startedAt: new Date(startMs).toISOString(),
      durationS: Math.round(duration),
      distanceM: hasDistance && distance > 0 ? Math.round(distance * 10) / 10 : null,
      elevationGainM: elevationGain(altitudes),
      avgCadenceSpm:
        sport === 'running' && cadDuration > 0 ? Math.round((cadWeighted / cadDuration) * 2) : null,
      energyKcal: hasCalories ? Math.round(calories) : null,
      avgHr: hrDuration > 0 ? Math.round(hrWeighted / hrDuration) : null,
      maxHr,
    });
  }
  if (!batch.activities.length && !batch.rejected.length) {
    batch.rejected.push({
      kind: 'file',
      externalId: null,
      reason: 'Aucune activité dans ce fichier TCX.',
    });
  }
  return batch;
}
