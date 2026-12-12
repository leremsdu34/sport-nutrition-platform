import type { BodyMeasurementRow } from '@tandem/api-client';
import { utcToZoned } from '@tandem/domain';

/** Grandeurs du suivi corporel affichées dans Progression et sur l'accueil. */
export type BodyMetric = 'weight' | 'bmi' | 'muscle' | 'fat';

export interface DatedValue {
  date: string;
  value: number;
}

export const bodyMetricLabels: Record<BodyMetric, string> = {
  weight: 'Poids',
  bmi: 'IMC',
  muscle: 'Muscle',
  fat: 'Gras',
};

/** IMC = poids / taille² (taille du profil, en mètres). */
export const bmiOf = (weightKg: number, heightM: number) =>
  Math.round((weightKg / (heightM * heightM)) * 10) / 10;

/** Catégories de l'OMS pour l'adulte. */
export function bmiCategory(bmi: number): string {
  if (bmi < 18.5) return 'maigreur';
  if (bmi < 25) return 'normal';
  if (bmi < 30) return 'surpoids';
  return 'obésité';
}

const valueOf = (m: BodyMeasurementRow, metric: BodyMetric, heightM: number | null) => {
  switch (metric) {
    case 'weight':
      return m.weight_kg;
    case 'bmi':
      return m.weight_kg != null && heightM ? bmiOf(m.weight_kg, heightM) : null;
    case 'muscle':
      return m.muscle_mass_kg;
    case 'fat':
      return m.body_fat_pct;
  }
};

/**
 * Une valeur par jour de relevé (la dernière mesure du jour), dans l'ordre chronologique :
 * la courbe passe par chaque point réel.
 */
export function bodySeries(
  rows: readonly BodyMeasurementRow[],
  metric: BodyMetric,
  heightM: number | null,
  timeZone: string,
): DatedValue[] {
  const byDay = new Map<string, number>();
  const sorted = [...rows].sort((a, b) => (a.measured_at < b.measured_at ? -1 : 1));
  for (const m of sorted) {
    const v = valueOf(m, metric, heightM);
    if (v == null) continue;
    byDay.set(utcToZoned(m.measured_at, timeZone).date, Number(v));
  }
  return [...byDay.entries()].map(([date, value]) => ({ date, value }));
}

export interface BodyStat {
  metric: BodyMetric;
  value: number | null;
  /** Écart avec le relevé précédent ; null sans relevé précédent. */
  delta: number | null;
  date: string | null;
}

/** Dernière valeur de chaque grandeur et écart avec le relevé précédent. */
export function latestBodyStats(
  rows: readonly BodyMeasurementRow[],
  heightM: number | null,
  timeZone: string,
): Record<BodyMetric, BodyStat> {
  const stat = (metric: BodyMetric): BodyStat => {
    const s = bodySeries(rows, metric, heightM, timeZone);
    const last = s[s.length - 1];
    const prev = s[s.length - 2];
    return {
      metric,
      value: last?.value ?? null,
      delta: last && prev ? Math.round((last.value - prev.value) * 10) / 10 : null,
      date: last?.date ?? null,
    };
  };
  return { weight: stat('weight'), bmi: stat('bmi'), muscle: stat('muscle'), fat: stat('fat') };
}

/**
 * Tendance optionnelle de la courbe : lissage exponentiel (α = 0,35) des relevés. Une ligne
 * de fond, jamais à la place des points réels (demande de Remi du 12/12/2026).
 */
export function smoothed(points: readonly DatedValue[], alpha = 0.35): DatedValue[] {
  let acc: number | null = null;
  return points.map((p) => {
    acc = acc == null ? p.value : acc + alpha * (p.value - acc);
    return { date: p.date, value: Math.round(acc * 100) / 100 };
  });
}

/** Pas « rond » des graduations (1, 2, 2,5, 5 × 10ⁿ) pour environ `ticks` intervalles. */
export function niceStep(range: number, ticks = 4): number {
  const raw = Math.max(range, 1e-6) / ticks;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}

/**
 * Échelle verticale serrée sur les valeurs (marge de 15 %), arrondie à un pas lisible : peu de
 * relevés proches donnent une échelle fine, une longue série une échelle plus large.
 */
export function niceScale(values: readonly number[], ticks = 4) {
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const pad = (hi - lo) * 0.15 || Math.max(0.5, Math.abs(hi) * 0.01);
  lo -= pad;
  hi += pad;
  const step = niceStep(hi - lo, ticks);
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 1000; v += step) out.push(Math.round(v * 1000) / 1000);
  return { lo, hi, step, ticks: out };
}
