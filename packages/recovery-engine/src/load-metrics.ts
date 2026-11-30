import { addDays, type LoadEntry, type LoadMethod } from '@tandem/domain';
import { roundTo } from '@tandem/shared';

/**
 * Indicateurs de charge quotidiens (cahier § 6, Phase 0 § 11.2), algorithme
 * recovery.load_metrics 1.0.0. Calculés méthode par méthode, jamais toutes méthodes confondues.
 *
 *  - charge aiguë et chronique : moyennes mobiles exponentielles (EWMA) sur 7 et 28 jours,
 *    λ = 2 / (N + 1) (Williams et al., 2017), initialisées à 0 au premier jour d'historique ;
 *  - rapport aigu/chronique : signal de hausse rapide, pas un seuil de blessure ; affiché
 *    seulement après 28 jours d'historique (avant, la charge chronique est sous-estimée) ;
 *  - monotonie (Foster, 1998) : moyenne / écart-type des charges des 7 derniers jours ;
 *    contrainte = charge de la semaine x monotonie ;
 *  - variation hebdomadaire : charge des 7 derniers jours / moyenne des 4 blocs de 7 jours
 *    précédents, après 35 jours d'historique.
 */
export const ACUTE_DAYS = 7;
export const CHRONIC_DAYS = 28;
export const MIN_DAYS_FOR_RATIO = 28;
export const MIN_DAYS_FOR_WEEKLY_CHANGE = 35;

/** Série quotidienne d'une méthode entre deux dates incluses (jours sans séance = 0). */
export function dailySeries(
  entries: readonly LoadEntry[],
  method: LoadMethod,
  from: string,
  to: string,
): { date: string; load: number }[] {
  const byDate = new Map<string, number>();
  for (const e of entries) {
    if (e.method !== method || e.local_date < from || e.local_date > to) continue;
    byDate.set(e.local_date, (byDate.get(e.local_date) ?? 0) + e.value);
  }
  const out: { date: string; load: number }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    out.push({ date: d, load: roundTo(byDate.get(d) ?? 0, 1) });
  }
  return out;
}

/** EWMA d'une série (valeur à chaque jour), λ = 2 / (days + 1), départ à 0. */
export function ewma(values: readonly number[], days: number): number[] {
  if (!Number.isInteger(days) || days < 1) throw new RangeError('fenêtre invalide');
  const lambda = 2 / (days + 1);
  const out: number[] = [];
  let prev = 0;
  for (const v of values) {
    prev = lambda * v + (1 - lambda) * prev;
    out.push(prev);
  }
  return out;
}

export function mean(xs: readonly number[]): number {
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0;
}

/** Écart-type de population. */
export function stdDev(xs: readonly number[]): number {
  if (xs.length === 0) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length);
}

export interface LoadMetrics {
  method: LoadMethod;
  date: string;
  /** Jours entre le premier jour d'historique et la date, inclus. */
  daysOfHistory: number;
  acute: number;
  chronic: number;
  /** null avant MIN_DAYS_FOR_RATIO jours ou si la charge chronique est nulle. */
  ratio: number | null;
  /** Charge des 7 derniers jours (somme). */
  weekLoad: number;
  /** null sans charge sur 7 jours ou si toutes les journées sont identiques. */
  monotony: number | null;
  strain: number | null;
  /** Charge 7 j / moyenne des 4 blocs précédents ; null avant 35 jours ou sans référence. */
  weeklyChange: number | null;
  /** Rapports aigu/chronique des jours précédents (≥ 28 j d'historique), pour l'individualiser. */
  ratioHistory: number[];
}

/**
 * Indicateurs d'une méthode au jour `date`, à partir de l'historique commençant à
 * `historyStart` (premier jour de données de l'utilisateur).
 */
export function loadMetrics(
  entries: readonly LoadEntry[],
  method: LoadMethod,
  historyStart: string,
  date: string,
): LoadMetrics {
  const start = historyStart <= date ? historyStart : date;
  const series = dailySeries(entries, method, start, date);
  const loads = series.map((s) => s.load);
  const acuteS = ewma(loads, ACUTE_DAYS);
  const chronicS = ewma(loads, CHRONIC_DAYS);
  const n = loads.length;
  const acute = acuteS[n - 1] ?? 0;
  const chronic = chronicS[n - 1] ?? 0;
  const ratioAt = (i: number) =>
    i + 1 >= MIN_DAYS_FOR_RATIO && (chronicS[i] ?? 0) > 0
      ? (acuteS[i] as number) / (chronicS[i] as number)
      : null;
  const ratioHistory: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const r = ratioAt(i);
    if (r != null) ratioHistory.push(roundTo(r, 2));
  }
  const last7 = loads.slice(-7);
  const weekLoad = last7.reduce((s, x) => s + x, 0);
  const sd = stdDev(last7);
  const monotony = n >= 7 && weekLoad > 0 && sd > 0 ? mean(last7) / sd : null;

  let weeklyChange: number | null = null;
  if (n >= MIN_DAYS_FOR_WEEKLY_CHANGE) {
    const prev = [1, 2, 3, 4].map((k) =>
      loads.slice(n - 7 * (k + 1), n - 7 * k).reduce((s, x) => s + x, 0),
    );
    const ref = mean(prev);
    weeklyChange = ref > 0 ? roundTo(weekLoad / ref, 2) : null;
  }
  const ratio = ratioAt(n - 1);
  return {
    method,
    date,
    daysOfHistory: n,
    acute: roundTo(acute, 1),
    chronic: roundTo(chronic, 1),
    ratio: ratio == null ? null : roundTo(ratio, 2),
    weekLoad: roundTo(weekLoad, 1),
    monotony: monotony == null ? null : roundTo(monotony, 2),
    strain: monotony == null ? null : roundTo(weekLoad * monotony, 0),
    weeklyChange,
    ratioHistory,
  };
}

/** Charge par semaine (somme d'une méthode) pour les débuts de semaine donnés. */
export function weeklyLoads(
  entries: readonly LoadEntry[],
  method: LoadMethod,
  weekStarts: readonly string[],
): { weekStart: string; load: number; sessions: number }[] {
  return weekStarts.map((w) => {
    const end = addDays(w, 6);
    const list = entries.filter(
      (e) => e.method === method && e.local_date >= w && e.local_date <= end,
    );
    return {
      weekStart: w,
      load: roundTo(
        list.reduce((s, e) => s + e.value, 0),
        1,
      ),
      sessions: list.length,
    };
  });
}

/** Quantile (interpolation linéaire) d'une liste ; null si vide. */
export function quantile(xs: readonly number[], q: number): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return (s[lo] as number) + ((s[hi] as number) - (s[lo] as number)) * (pos - lo);
}
