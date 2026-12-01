import {
  type ImportAction,
  type ImportMetric,
  type NormalizedActivity,
  type SourceType,
  type SportType,
} from '@tandem/domain';
import { sanitizeActivity, sourceRank } from './normalize';

/**
 * Détection des doublons et plan d'import des activités (cahier § 13.4 et 13.5).
 * Algorithme integrations.activity_dedup 1.0.0 :
 *  1. déjà importée (même source, même identifiant externe) → « known », rien n'est refait ;
 *  2. deux séances se recouvrent si l'intersection couvre au moins 50 % de la plus courte et
 *     si les sports sont compatibles (identiques, ou l'un des deux est « autre ») ;
 *  3. recouvrement avec une saisie manuelle → « merge » proposé : les mesures de l'appareil
 *     complètent la saisie, l'effort perçu, les notes et la séance prévue sont conservés ;
 *  4. recouvrement avec une séance importée d'une autre source → la source la plus prioritaire
 *     l'emporte : « merge » si la nouvelle est prioritaire, sinon « merge » en complément seul
 *     (champs vides) ou « ignore » si elle n'apporte rien ;
 *  5. doublon à l'intérieur du lot (deux applications ont écrit la même séance) → seule la
 *     plus prioritaire, puis la plus complète, est retenue ;
 *  6. sinon « create ».
 * Le plan est une proposition : l'utilisateur peut changer chaque décision avant l'import.
 */

export const OVERLAP_THRESHOLD = 0.5;

export interface ExistingActivity {
  id: string;
  sport: SportType;
  started_at: string;
  duration_s: number;
  source_type: SourceType;
  external_id: string | null;
  title: string | null;
  distance_m: number | null;
  elevation_gain_m: number | null;
  avg_cadence_spm: number | null;
  energy_kcal: number | null;
  /** null sans donnée ou sans consentement santé. */
  avg_hr: number | null;
  max_hr: number | null;
}

export interface KnownImport {
  source_type: SourceType;
  external_id: string;
}

/** Champs de mesure qu'une fusion peut modifier (jamais l'effort perçu, les notes, le plan). */
export const MERGE_FIELDS = [
  'duration_s',
  'distance_m',
  'elevation_gain_m',
  'avg_cadence_spm',
  'energy_kcal',
  'avg_hr',
  'max_hr',
] as const;
export type MergeField = (typeof MERGE_FIELDS)[number];

export const MERGE_FIELD_LABELS: Record<MergeField, string> = {
  duration_s: 'durée',
  distance_m: 'distance',
  elevation_gain_m: 'dénivelé',
  avg_cadence_spm: 'cadence',
  energy_kcal: 'calories',
  avg_hr: 'FC moyenne',
  max_hr: 'FC max',
};

export interface ActivityPlanItem {
  activity: NormalizedActivity;
  action: ImportAction;
  /** Activité existante visée par une fusion (ou doublon ignoré). */
  target: ExistingActivity | null;
  /** Fusion en complément seul : seuls les champs vides de l'activité existante sont remplis. */
  fillOnly: boolean;
  /** Champs qui changeraient avec la fusion proposée. */
  changes: MergeField[];
  /** Recouvrement (0..1) avec la cible. */
  overlap: number | null;
  reason: string;
}

const incomingValue = (a: NormalizedActivity, f: MergeField): number | null =>
  ({
    duration_s: a.durationS,
    distance_m: a.distanceM,
    elevation_gain_m: a.elevationGainM,
    avg_cadence_spm: a.avgCadenceSpm,
    energy_kcal: a.energyKcal,
    avg_hr: a.avgHr,
    max_hr: a.maxHr,
  })[f];

/** Champs modifiés par une fusion (comparaison à l'unité près). */
export function mergeChanges(
  a: NormalizedActivity,
  target: ExistingActivity,
  fillOnly: boolean,
): MergeField[] {
  return MERGE_FIELDS.filter((f) => {
    const v = incomingValue(a, f);
    if (v === null) return false;
    const cur = target[f];
    if (cur === null) return true;
    return !fillOnly && Math.round(cur) !== Math.round(v);
  });
}

const interval = (startIso: string, durationS: number) => {
  const s = Date.parse(startIso);
  return [s, s + durationS * 1000] as const;
};

/** Part de la séance la plus courte couverte par l'autre (0..1). */
export function overlapRatio(
  a: { startedAt: string; durationS: number },
  b: { startedAt: string; durationS: number },
): number {
  const [s1, e1] = interval(a.startedAt, a.durationS);
  const [s2, e2] = interval(b.startedAt, b.durationS);
  const inter = Math.min(e1, e2) - Math.max(s1, s2);
  const shortest = Math.min(e1 - s1, e2 - s2);
  return inter > 0 && shortest > 0 ? inter / shortest : 0;
}

export const sportsCompatible = (a: SportType, b: SportType) =>
  a === b || a === 'other' || b === 'other';

/** Nombre de mesures renseignées : départage deux doublons de même priorité. */
const richness = (a: NormalizedActivity) =>
  [a.distanceM, a.elevationGainM, a.avgCadenceSpm, a.energyKcal, a.avgHr, a.maxHr].filter(
    (v) => v !== null,
  ).length;

export function planActivityImport(
  incoming: readonly NormalizedActivity[],
  existing: readonly ExistingActivity[],
  known: readonly KnownImport[],
  priorities: Partial<Record<ImportMetric, readonly SourceType[]>> = {},
): ActivityPlanItem[] {
  const knownKeys = new Set([
    ...known.map((k) => `${k.source_type}|${k.external_id}`),
    ...existing.filter((e) => e.external_id).map((e) => `${e.source_type}|${e.external_id}`),
  ]);
  const rank = (s: SourceType) => sourceRank('activities', s, priorities);

  // Ordre de traitement : priorité de la source, puis richesse, puis début (déterministe).
  const ordered = incoming
    .map(sanitizeActivity)
    .map((a, i) => ({ a, i }))
    .sort(
      (x, y) =>
        rank(x.a.source) - rank(y.a.source) ||
        richness(y.a) - richness(x.a) ||
        (x.a.startedAt < y.a.startedAt ? -1 : x.a.startedAt > y.a.startedAt ? 1 : 0) ||
        x.i - y.i,
    );

  const plans = new Map<number, ActivityPlanItem>();
  const retained: NormalizedActivity[] = [];
  const seen = new Set<string>();
  for (const { a, i } of ordered) {
    const key = `${a.source}|${a.externalId}`;
    const base = { activity: a, target: null, fillOnly: false, changes: [], overlap: null };
    if (knownKeys.has(key) || seen.has(key)) {
      plans.set(i, { ...base, action: 'known', reason: 'Déjà importée.' });
      continue;
    }
    seen.add(key);

    const twin = retained.find(
      (r) => sportsCompatible(r.sport, a.sport) && overlapRatio(r, a) >= OVERLAP_THRESHOLD,
    );
    if (twin) {
      plans.set(i, {
        ...base,
        action: 'ignore',
        overlap: overlapRatio(twin, a),
        reason: `Même séance qu’une autre du lot (${twin.origin ?? 'autre application'}).`,
      });
      continue;
    }

    let best: { e: ExistingActivity; r: number } | null = null;
    for (const e of existing) {
      if (!sportsCompatible(e.sport, a.sport)) continue;
      const r = overlapRatio({ startedAt: e.started_at, durationS: e.duration_s }, a);
      if (r >= OVERLAP_THRESHOLD && (!best || r > best.r)) best = { e, r };
    }
    retained.push(a);
    if (!best) {
      plans.set(i, { ...base, action: 'create', reason: 'Nouvelle séance.' });
      continue;
    }
    const { e, r } = best;
    if (e.source_type === 'manual') {
      plans.set(i, {
        ...base,
        action: 'merge',
        target: e,
        overlap: r,
        changes: mergeChanges(a, e, false),
        reason: 'Correspond à une séance saisie à la main : les mesures la complètent.',
      });
      continue;
    }
    const preferred = rank(a.source) < rank(e.source_type);
    const fillOnly = !preferred;
    const changes = mergeChanges(a, e, fillOnly);
    plans.set(i, {
      ...base,
      action: changes.length ? 'merge' : 'ignore',
      target: e,
      fillOnly,
      overlap: r,
      changes,
      reason: preferred
        ? 'Même séance déjà importée d’une source moins précise : ses mesures sont remplacées.'
        : changes.length
          ? 'Même séance déjà importée d’une source plus précise : seuls les champs vides sont complétés.'
          : 'Même séance déjà importée d’une source plus précise.',
    });
  }
  return incoming.map((_, i) => plans.get(i) as ActivityPlanItem);
}

export interface PlanSummary {
  create: number;
  merge: number;
  ignore: number;
  known: number;
}

export function summarizePlan(plan: readonly { action: ImportAction }[]): PlanSummary {
  const s: PlanSummary = { create: 0, merge: 0, ignore: 0, known: 0 };
  for (const p of plan) s[p.action]++;
  return s;
}
