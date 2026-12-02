import { addDays, utcToZoned } from '@tandem/domain';
import { roundTo } from '@tandem/shared';

/**
 * Tendance du poids (body.weight_trend 1.0.0). Le poids d'un jour varie de 1 à 2 kg avec l'eau,
 * le sel, les glucides et le transit : une pesée isolée ne dit rien. On lisse donc la série
 * (moyenne mobile exponentielle) et on mesure le rythme sur plusieurs semaines.
 */
export type MeasureQuality = 'measured' | 'estimated' | 'declared';

export const BODY_FAT_METHODS = ['smart_scale', 'skinfold', 'dexa', 'tape', 'other'] as const;
export type BodyFatMethod = (typeof BODY_FAT_METHODS)[number];

/** Une ligne de body_measurements (les valeurs numériques peuvent arriver en texte). */
export interface BodyMeasurementLike {
  measured_at: string;
  weight_kg: number | string | null;
  body_fat_pct?: number | string | null;
  body_fat_method?: string | null;
  muscle_mass_kg?: number | string | null;
  waist_cm?: number | string | null;
  hip_cm?: number | string | null;
  chest_cm?: number | string | null;
  arm_cm?: number | string | null;
  thigh_cm?: number | string | null;
  data_quality: MeasureQuality;
}

export const num = (v: number | string | null | undefined): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const rank = (q: MeasureQuality) => (q === 'measured' ? 0 : q === 'estimated' ? 1 : 2);

export interface DailyWeight {
  date: string;
  weightKg: number;
  quality: MeasureQuality;
  /** Pesées retenues ce jour-là (même qualité). */
  count: number;
}

/**
 * Un poids par jour local : la mesure d'un appareil l'emporte sur la saisie (cahier § 13.5),
 * puis moyenne des pesées de même qualité. Tri par date croissante.
 */
export function dailyWeights(
  measurements: readonly BodyMeasurementLike[],
  timeZone: string,
): DailyWeight[] {
  const byDate = new Map<string, { q: MeasureQuality; values: number[] }>();
  for (const m of measurements) {
    const w = num(m.weight_kg);
    if (w == null) continue;
    const date = utcToZoned(m.measured_at, timeZone).date;
    const cur = byDate.get(date);
    if (!cur || rank(m.data_quality) < rank(cur.q))
      byDate.set(date, { q: m.data_quality, values: [w] });
    else if (cur.q === m.data_quality) cur.values.push(w);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, { q, values }]) => ({
      date,
      weightKg: roundTo(values.reduce((s, v) => s + v, 0) / values.length, 2),
      quality: q,
      count: values.length,
    }));
}

/** Coefficient de lissage par jour : environ 10 jours de mémoire. */
export const TREND_ALPHA = 0.1;

export interface TrendPoint {
  date: string;
  weightKg: number;
  trendKg: number;
}

export const daysBetween = (from: string, to: string) =>
  Math.round(
    (new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86400000,
  );

/**
 * Moyenne mobile exponentielle. Après n jours sans pesée, le coefficient devient
 * 1 - (1 - α)^n : la nouvelle pesée pèse autant que si chaque jour manquant l'avait répétée.
 */
export function weightTrend(days: readonly DailyWeight[], alpha = TREND_ALPHA): TrendPoint[] {
  const out: TrendPoint[] = [];
  let prev: { date: string; trend: number } | null = null;
  for (const d of days) {
    let trend = d.weightKg;
    if (prev) {
      const gap = Math.max(1, daysBetween(prev.date, d.date));
      const a = 1 - (1 - alpha) ** gap;
      trend = prev.trend + a * (d.weightKg - prev.trend);
    }
    prev = { date: d.date, trend };
    out.push({ date: d.date, weightKg: d.weightKg, trendKg: roundTo(trend, 2) });
  }
  return out;
}

export const RATE_WINDOW_DAYS = 28;
export const MIN_RATE_POINTS = 4;
export const MIN_RATE_SPAN_DAYS = 10;

export interface WeightRate {
  kgPerWeek: number;
  /** Rythme rapporté au poids moyen de la fenêtre. */
  pctPerWeek: number;
  points: number;
  from: string;
  to: string;
}

/**
 * Rythme par moindres carrés sur les pesées de la fenêtre (date incluse). null avec moins de
 * 4 pesées ou moins de 10 jours entre la première et la dernière.
 */
export function weightRate(
  days: readonly DailyWeight[],
  asOf: string,
  windowDays = RATE_WINDOW_DAYS,
): WeightRate | null {
  const from = addDays(asOf, -(windowDays - 1));
  const pts = days.filter((d) => d.date >= from && d.date <= asOf);
  if (pts.length < MIN_RATE_POINTS) return null;
  const first = pts[0] as DailyWeight;
  const last = pts[pts.length - 1] as DailyWeight;
  if (daysBetween(first.date, last.date) < MIN_RATE_SPAN_DAYS) return null;
  const xs = pts.map((p) => daysBetween(first.date, p.date));
  const ys = pts.map((p) => p.weightKg);
  const mx = xs.reduce((s, v) => s + v, 0) / xs.length;
  const my = ys.reduce((s, v) => s + v, 0) / ys.length;
  let sxy = 0;
  let sxx = 0;
  xs.forEach((x, i) => {
    sxy += (x - mx) * ((ys[i] as number) - my);
    sxx += (x - mx) ** 2;
  });
  const perDay = sxx > 0 ? sxy / sxx : 0;
  return {
    kgPerWeek: roundTo(perDay * 7, 2),
    pctPerWeek: roundTo(((perDay * 7) / my) * 100, 2),
    points: pts.length,
    from: first.date,
    to: last.date,
  };
}

/** Dernier point de tendance au plus tard à `date` (null si aucun). */
export function trendAt(trend: readonly TrendPoint[], date: string): TrendPoint | null {
  let found: TrendPoint | null = null;
  for (const p of trend) if (p.date <= date) found = p;
  return found;
}

/**
 * Variation de la tendance sur `days` jours : tendance du dernier point moins celle du point
 * le plus proche du début de la période (au plus 7 jours avant ou après). null sinon.
 */
export function trendChange(
  trend: readonly TrendPoint[],
  asOf: string,
  days: number,
): { deltaKg: number; from: string; to: string } | null {
  const last = trendAt(trend, asOf);
  if (!last) return null;
  const start = addDays(asOf, -days);
  const candidates = trend.filter(
    (p) => Math.abs(daysBetween(start, p.date)) <= 7 && p.date < last.date,
  );
  if (!candidates.length) return null;
  const base = candidates.reduce((best, p) =>
    Math.abs(daysBetween(start, p.date)) < Math.abs(daysBetween(start, best.date)) ? p : best,
  );
  return { deltaKg: roundTo(last.trendKg - base.trendKg, 2), from: base.date, to: last.date };
}
