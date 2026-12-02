import { addDays, utcToZoned } from '@tandem/domain';
import { roundTo } from '@tandem/shared';

import { num, type BodyMeasurementLike } from './weight';

/**
 * Composition (body.composition 1.0.0) : masse grasse et masse maigre déduites du poids et du
 * pourcentage de masse grasse d'une même mesure. Une balance à impédance, une pince à plis et
 * un DEXA ne donnent pas le même chiffre : on ne compare que des mesures de même méthode.
 */
export interface CompositionPoint {
  date: string;
  weightKg: number;
  bodyFatPct: number;
  fatMassKg: number;
  leanMassKg: number;
  muscleMassKg: number | null;
  method: string | null;
}

export function compositionSeries(
  measurements: readonly BodyMeasurementLike[],
  timeZone: string,
): CompositionPoint[] {
  return measurements
    .map((m) => ({ m, w: num(m.weight_kg), bf: num(m.body_fat_pct) }))
    .filter((x): x is typeof x & { w: number; bf: number } => x.w != null && x.bf != null)
    .sort((a, b) => (a.m.measured_at < b.m.measured_at ? -1 : 1))
    .map(({ m, w, bf }) => {
      const fat = (w * bf) / 100;
      return {
        date: utcToZoned(m.measured_at, timeZone).date,
        weightKg: roundTo(w, 2),
        bodyFatPct: roundTo(bf, 1),
        fatMassKg: roundTo(fat, 1),
        leanMassKg: roundTo(w - fat, 1),
        muscleMassKg: num(m.muscle_mass_kg),
        method: m.body_fat_method ?? null,
      };
    });
}

export interface CompositionChange {
  method: string | null;
  from: CompositionPoint;
  to: CompositionPoint;
  days: number;
  fatMassDeltaKg: number;
  leanMassDeltaKg: number;
  bodyFatDeltaPct: number;
}

/**
 * Variation entre la première mesure de la période et la dernière, à méthode identique à la
 * dernière. null avec moins de deux mesures comparables ou moins de 7 jours d'écart.
 */
export function compositionChange(
  points: readonly CompositionPoint[],
  asOf: string,
  days: number,
): CompositionChange | null {
  const from = addDays(asOf, -days);
  const inWindow = points.filter((p) => p.date >= from && p.date <= asOf);
  const last = inWindow[inWindow.length - 1];
  if (!last) return null;
  const first = inWindow.find((p) => p.method === last.method);
  if (!first || first === last) return null;
  const span = Math.round(
    (new Date(`${last.date}T00:00:00Z`).getTime() - new Date(`${first.date}T00:00:00Z`).getTime()) /
      86400000,
  );
  if (span < 7) return null;
  return {
    method: last.method,
    from: first,
    to: last,
    days: span,
    fatMassDeltaKg: roundTo(last.fatMassKg - first.fatMassKg, 1),
    leanMassDeltaKg: roundTo(last.leanMassKg - first.leanMassKg, 1),
    bodyFatDeltaPct: roundTo(last.bodyFatPct - first.bodyFatPct, 1),
  };
}

export const CIRCUMFERENCES = ['waist_cm', 'hip_cm', 'chest_cm', 'arm_cm', 'thigh_cm'] as const;
export type Circumference = (typeof CIRCUMFERENCES)[number];
export const BODY_FIELDS = ['body_fat_pct', 'muscle_mass_kg', ...CIRCUMFERENCES] as const;
export type BodyField = (typeof BODY_FIELDS)[number];

export interface FieldSummary {
  latest: number;
  date: string;
  /** Dernière valeur moins la première de la période (null avec une seule mesure). */
  change: number | null;
  since: string | null;
  points: number;
}

/** Dernière valeur de chaque mensuration ou indicateur, et sa variation sur la période. */
export function fieldSummaries(
  measurements: readonly BodyMeasurementLike[],
  timeZone: string,
  asOf: string,
  days: number,
): Partial<Record<BodyField, FieldSummary>> {
  const from = addDays(asOf, -days);
  const sorted = [...measurements].sort((a, b) => (a.measured_at < b.measured_at ? -1 : 1));
  const out: Partial<Record<BodyField, FieldSummary>> = {};
  for (const f of BODY_FIELDS) {
    const pts = sorted
      .map((m) => ({ date: utcToZoned(m.measured_at, timeZone).date, v: num(m[f]) }))
      .filter((p): p is { date: string; v: number } => p.v != null && p.date <= asOf);
    const last = pts[pts.length - 1];
    if (!last) continue;
    const first = pts.find((p) => p.date >= from);
    const comparable = first && first.date < last.date ? first : null;
    out[f] = {
      latest: last.v,
      date: last.date,
      change: comparable ? roundTo(last.v - comparable.v, 1) : null,
      since: comparable?.date ?? null,
      points: pts.filter((p) => p.date >= from).length,
    };
  }
  return out;
}
