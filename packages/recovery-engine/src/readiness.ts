import {
  addDays,
  type CheckinLike,
  type EngineResult,
  type LoadSensitivity,
  type ReadinessLevel,
  type RecoveryMetricLike,
} from '@tandem/domain';
import { inputsHash, roundTo } from '@tandem/shared';
import { READINESS_ALGORITHM } from './algorithms';
import { MIN_BASELINE_DAYS, personalBaseline, type Baseline } from './baselines';
import { quantile, type LoadMetrics } from './load-metrics';

/**
 * État du jour (Phase 0 § 11.3), algorithme recovery.readiness 1.1.0 (1.1 : nuit mesurée).
 * Trois niveaux (favorable, à surveiller, à ménager) déduits de règles lisibles ; chaque règle
 * déclenchée est listée avec ses valeurs. Pas de score opaque. Les seuils dépendent de la
 * sensibilité choisie par l'utilisateur et, pour la charge, de son propre historique.
 * Le moteur ne pose aucun diagnostic : il invite à adapter, et à consulter si une douleur dure.
 */

export interface SensitivityParams {
  /** Rapport aigu/chronique au-delà duquel la hausse est signalée (plancher). */
  ratio: number;
  /** Variation hebdomadaire signalée (charge 7 j / moyenne des 4 semaines précédentes). */
  weeklyChange: number;
  /** Monotonie signalée (Foster). */
  monotony: number;
  /** Écart à la ligne de base, en écarts-types. */
  sdFactor: number;
  /** Baisse de sommeil (minutes) par rapport à l'habitude. */
  sleepDropMin: number;
}

export const SENSITIVITY_PARAMS: Record<LoadSensitivity, SensitivityParams> = {
  conservative: { ratio: 1.2, weeklyChange: 1.2, monotony: 1.8, sdFactor: 0.75, sleepDropMin: 30 },
  standard: { ratio: 1.3, weeklyChange: 1.3, monotony: 2.0, sdFactor: 1, sleepDropMin: 45 },
  relaxed: { ratio: 1.5, weeklyChange: 1.5, monotony: 2.5, sdFactor: 1.5, sleepDropMin: 60 },
};

/** Jours de rapports aigu/chronique nécessaires pour individualiser le seuil. */
export const MIN_RATIO_HISTORY = 28;

export type SignalLevel = 'ok' | 'info' | 'watch' | 'ease';
export type SignalCode =
  | 'checkin_ok'
  | 'checkin_missing'
  | 'fatigue_high'
  | 'stress_high'
  | 'soreness_high'
  | 'pain'
  | 'sleep_quality_low'
  | 'sleep_short'
  | 'sleep_debt'
  | 'resting_hr_up'
  | 'hrv_down'
  | 'load_spike'
  | 'weekly_jump'
  | 'monotony_high'
  | 'load_recovery_mismatch'
  | 'fatigue_without_load'
  | 'missing_rpe'
  | 'ratio_pending';

export interface Signal {
  code: SignalCode;
  level: SignalLevel;
  /** Explication en français, tutoiement, avec les valeurs utilisées. */
  message: string;
  source: 'declared' | 'measured' | 'computed';
  values?: Record<string, number>;
}

export interface ReadinessInput {
  date: string;
  checkins: readonly CheckinLike[];
  metrics: readonly RecoveryMetricLike[];
  /** Indicateurs sRPE au jour `date` ; null sans historique de charge. */
  srpe: LoadMetrics | null;
  /** Séances des 7 derniers jours sans RPE. */
  missingRpe: number;
  sensitivity: LoadSensitivity;
  /**
   * Plus de questionnaire de ressenti (l'app ne le propose plus) : pas de signal « check-in
   * manquant », l'état repose sur les mesures (sommeil, FC de repos, VFC) et la charge.
   */
  measuredOnly?: boolean;
}

export interface Readiness {
  /** null : pas assez d'éléments aujourd'hui pour se prononcer. */
  level: ReadinessLevel | null;
  signals: Signal[];
  hasCheckinToday: boolean;
  /** Seuil de rapport aigu/chronique effectivement appliqué. */
  ratioThreshold: number;
  baselines: {
    restingHr: Baseline | null;
    hrv: Baseline | null;
    sleep: Baseline | null;
  };
}

const fr = (n: number, d = 1) => String(roundTo(n, d)).replace('.', ',');
const hm = (min: number) => {
  const m = Math.round(min);
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
};

/** Seuil de rapport aigu/chronique : plancher de sensibilité, relevé par l'habitude (p90). */
export function personalRatioThreshold(
  ratioHistory: readonly number[],
  params: SensitivityParams,
): number {
  const recent = ratioHistory.slice(-84);
  if (recent.length < MIN_RATIO_HISTORY) return params.ratio;
  const p90 = quantile(recent, 0.9) as number;
  return roundTo(Math.max(params.ratio, Math.min(p90, params.ratio * 1.25)), 2);
}

function lastDays<T extends { local_date: string }>(rows: readonly T[], date: string, n: number) {
  const from = addDays(date, -(n - 1));
  const byDate = new Map<string, T>();
  for (const r of rows)
    if (r.local_date >= from && r.local_date <= date) byDate.set(r.local_date, r);
  return Array.from({ length: n }, (_, i) => byDate.get(addDays(from, i)) ?? null);
}

export function assessReadiness(input: ReadinessInput): EngineResult<Readiness> {
  const { date, srpe } = input;
  const p = SENSITIVITY_PARAMS[input.sensitivity];
  const signals: Signal[] = [];
  const today = input.checkins.find((c) => c.local_date === date) ?? null;
  const metricToday = input.metrics.find((m) => m.local_date === date) ?? null;
  const metricSource = (m: RecoveryMetricLike | null) =>
    m?.data_quality === 'measured' ? 'measured' : 'declared';
  // Une ligne « nuit mesurée seule » n'est pas un check-in : pas de ressenti déclaré.
  const declaredToday = today != null && !today.measured_only;
  const sleepSource = (c: CheckinLike | null | undefined) =>
    c?.sleep_source === 'measured' ? 'measured' : 'declared';

  // ---------- Ressenti du jour (déclaré) ----------
  if (today) {
    if (today.fatigue != null && today.fatigue >= 4) {
      signals.push({
        code: 'fatigue_high',
        level: today.fatigue === 5 ? 'ease' : 'watch',
        message:
          today.fatigue === 5
            ? 'Tu te déclares épuisé (5/5) : privilégie le repos ou une séance très légère.'
            : 'Fatigue marquée (4/5) : garde une intensité modérée aujourd’hui.',
        source: 'declared',
        values: { fatigue: today.fatigue },
      });
    }
    if (today.stress != null && today.stress >= 4) {
      signals.push({
        code: 'stress_high',
        level: 'watch',
        message: `Stress élevé (${today.stress}/5) : il pèse aussi sur la récupération.`,
        source: 'declared',
        values: { stress: today.stress },
      });
    }
    if (today.soreness != null && today.soreness >= 4) {
      signals.push({
        code: 'soreness_high',
        level: 'watch',
        message: `Courbatures fortes (${today.soreness}/5) : évite de recharger les mêmes muscles.`,
        source: 'declared',
        values: { soreness: today.soreness },
      });
    }
    if (today.sleep_quality != null && today.sleep_quality <= 2) {
      signals.push({
        code: 'sleep_quality_low',
        level: 'watch',
        message: `Nuit de mauvaise qualité (${today.sleep_quality}/5).`,
        source: 'declared',
        values: { sleepQuality: today.sleep_quality },
      });
    }
  } else if (!input.measuredOnly) {
    signals.push({
      code: 'checkin_missing',
      level: 'info',
      message:
        'Pas encore de check-in aujourd’hui : 20 secondes suffisent pour affiner l’état du jour.',
      source: 'declared',
    });
  }

  // ---------- Douleur déclarée (donnée de santé) ----------
  if (metricToday?.pain_level != null && metricToday.pain_level >= 4) {
    const severe = metricToday.pain_level >= 7;
    signals.push({
      code: 'pain',
      level: severe ? 'ease' : 'watch',
      message: severe
        ? `Douleur importante déclarée (${metricToday.pain_level}/10) : ne force pas sur la zone. Si elle persiste ou s’aggrave, consulte un professionnel de santé.`
        : `Douleur déclarée (${metricToday.pain_level}/10) : adapte la séance pour ne pas l’aggraver.`,
      source: 'declared',
      values: { pain: metricToday.pain_level },
    });
  }

  // ---------- Sommeil : comparé à ton habitude ----------
  const sleep = personalBaseline(
    input.checkins
      .filter((c) => c.sleep_duration_min != null)
      .map((c) => ({ date: c.local_date, value: c.sleep_duration_min as number })),
    date,
    MIN_BASELINE_DAYS.sleep,
  );
  if (sleep) {
    if (sleep.today != null && sleep.today <= sleep.mean - 60) {
      signals.push({
        code: 'sleep_short',
        level: 'watch',
        message: `Nuit courte : ${hm(sleep.today)}, contre ${hm(sleep.mean)} d’habitude.`,
        source: sleepSource(today),
        values: { last: sleep.today, usual: sleep.mean },
      });
    } else if (sleep.recent != null && sleep.recent <= sleep.mean - p.sleepDropMin) {
      signals.push({
        code: 'sleep_debt',
        level: 'watch',
        message: `Tu dors en moyenne ${hm(sleep.recent)} sur 7 jours, contre ${hm(sleep.mean)} d’habitude.`,
        source: lastDays(input.checkins, date, 7).some((c) => c?.sleep_source === 'measured')
          ? 'measured'
          : 'declared',
        values: { recent: sleep.recent, usual: sleep.mean },
      });
    }
  }

  // ---------- FC de repos et VFC : comparées à ta ligne de base ----------
  const rhrPoints = input.metrics
    .filter((m) => m.resting_hr != null)
    .map((m) => ({ date: m.local_date, value: m.resting_hr as number }));
  const restingHr = personalBaseline(rhrPoints, date, MIN_BASELINE_DAYS.restingHr);
  const rhrLimit = restingHr ? restingHr.mean + Math.max(p.sdFactor * restingHr.sd, 3) : null;
  const rhrNow = restingHr ? (restingHr.today ?? restingHr.recent) : null;
  const rhrUp = restingHr != null && rhrNow != null && rhrLimit != null && rhrNow > rhrLimit;
  const hrv = personalBaseline(
    input.metrics
      .filter((m) => m.hrv_rmssd_ms != null && (m.hrv_rmssd_ms as number) > 0)
      .map((m) => ({ date: m.local_date, value: Math.log(m.hrv_rmssd_ms as number) })),
    date,
    MIN_BASELINE_DAYS.hrv,
  );
  const hrvDown =
    hrv != null &&
    hrv.recent != null &&
    hrv.recent < hrv.mean - p.sdFactor * Math.max(hrv.sd, 0.05);
  if (rhrUp && restingHr && rhrNow != null) {
    signals.push({
      code: 'resting_hr_up',
      level: hrvDown ? 'ease' : 'watch',
      message: `FC de repos à ${fr(rhrNow, 0)} bpm, au-dessus de ta référence (${fr(restingHr.mean, 0)} bpm).`,
      source: metricSource(metricToday),
      values: { now: rhrNow, baseline: restingHr.mean, sd: restingHr.sd },
    });
  }
  if (hrvDown && hrv && hrv.recent != null) {
    signals.push({
      code: 'hrv_down',
      level: rhrUp ? 'ease' : 'watch',
      message: `VFC moyenne sur 7 jours (${fr(Math.exp(hrv.recent), 0)} ms) sous ta référence (${fr(Math.exp(hrv.mean), 0)} ms).`,
      source: metricSource(metricToday),
      values: {
        recentMs: roundTo(Math.exp(hrv.recent), 0),
        baselineMs: roundTo(Math.exp(hrv.mean), 0),
      },
    });
  }

  // ---------- Charge (sRPE) ----------
  const ratioThreshold = srpe ? personalRatioThreshold(srpe.ratioHistory, p) : p.ratio;
  if (srpe) {
    if (srpe.ratio == null && srpe.weekLoad > 0) {
      signals.push({
        code: 'ratio_pending',
        level: 'info',
        message: `Le rapport charge récente / habituelle apparaîtra après 28 jours d’historique (${srpe.daysOfHistory} aujourd’hui).`,
        source: 'computed',
        values: { days: srpe.daysOfHistory },
      });
    }
    if (srpe.ratio != null && srpe.ratio > ratioThreshold) {
      signals.push({
        code: 'load_spike',
        level: 'watch',
        message: `Ta charge des 7 derniers jours vaut ${fr(srpe.ratio, 2)} fois ta charge habituelle (28 jours), au-dessus de ton repère de ${fr(ratioThreshold, 2)}.`,
        source: 'computed',
        values: { ratio: srpe.ratio, threshold: ratioThreshold },
      });
    }
    if (srpe.weeklyChange != null && srpe.weeklyChange > p.weeklyChange) {
      signals.push({
        code: 'weekly_jump',
        level: 'watch',
        message: `Charge de la semaine en hausse de ${fr((srpe.weeklyChange - 1) * 100, 0)} % par rapport à tes 4 semaines précédentes.`,
        source: 'computed',
        values: { weeklyChange: srpe.weeklyChange },
      });
    }
    if (srpe.monotony != null && srpe.monotony > p.monotony) {
      signals.push({
        code: 'monotony_high',
        level: 'watch',
        message: `Semaine très uniforme (monotonie ${fr(srpe.monotony, 1)}) : alterner jours durs et jours faciles aide à récupérer.`,
        source: 'computed',
        values: { monotony: srpe.monotony },
      });
    }
  }

  // ---------- Incohérences entre charge et récupération ----------
  const last3 = lastDays(input.checkins, date, 3);
  const fatigue3 = last3.map((c) => c?.fatigue ?? null);
  const rising =
    fatigue3.every((f) => f != null) &&
    (fatigue3[0] as number) < (fatigue3[1] as number) &&
    (fatigue3[1] as number) < (fatigue3[2] as number);
  const rhr3 = lastDays(input.metrics, date, 3).map((m) => m?.resting_hr ?? null);
  const rhrHigh3 = rhrLimit != null && rhr3.every((v) => v != null && v > rhrLimit);
  const loadUp =
    srpe != null &&
    ((srpe.ratio != null && srpe.ratio >= 1.1) ||
      (srpe.weeklyChange != null && srpe.weeklyChange >= 1.1));
  if (loadUp && (rising || rhrHigh3)) {
    signals.push({
      code: 'load_recovery_mismatch',
      level: 'ease',
      message: rising
        ? 'Ta charge monte et ta fatigue augmente depuis 3 jours : une journée plus légère t’aidera à absorber le travail.'
        : 'Ta charge monte et ta FC de repos reste élevée depuis 3 jours : une journée plus légère t’aidera à absorber le travail.',
      source: 'computed',
    });
  }
  const tired3 = fatigue3.every((f) => f != null && f >= 4);
  const loadLow = srpe != null && (srpe.weekLoad === 0 || (srpe.ratio != null && srpe.ratio < 0.9));
  if (tired3 && loadLow) {
    signals.push({
      code: 'fatigue_without_load',
      level: 'watch',
      message:
        'Fatigue marquée depuis 3 jours alors que ta charge d’entraînement baisse : sommeil, stress ou autre cause ? Si ça dure, parles-en à un professionnel de santé.',
      source: 'computed',
    });
  }

  if (input.missingRpe > 0) {
    signals.push({
      code: 'missing_rpe',
      level: 'info',
      message: `${input.missingRpe} séance${input.missingRpe > 1 ? 's' : ''} des 7 derniers jours sans effort perçu : leur charge n’est pas comptée.`,
      source: 'computed',
      values: { sessions: input.missingRpe },
    });
  }

  // ---------- Synthèse ----------
  const has = (l: SignalLevel) => signals.some((s) => s.level === l);
  const hasDataToday = today != null || metricToday != null;
  let level: ReadinessLevel | null;
  if (has('ease')) level = 'ease';
  else if (has('watch')) level = 'watch';
  else level = hasDataToday ? 'favorable' : null;

  if (level === 'favorable' && today?.measured_only) {
    signals.unshift({
      code: 'checkin_ok',
      level: 'ok',
      message:
        today.sleep_duration_min != null
          ? `Ta nuit mesurée (${hm(today.sleep_duration_min)}) et tes données n’indiquent rien d’inhabituel. Fais ton check-in pour affiner.`
          : 'Rien d’inhabituel dans tes données mesurées du jour.',
      source: 'measured',
    });
  } else if (level === 'favorable' && today) {
    const parts = [
      today.fatigue != null ? `fatigue ${today.fatigue}/5` : null,
      today.sleep_duration_min != null ? `sommeil ${hm(today.sleep_duration_min)}` : null,
      today.soreness != null ? `courbatures ${today.soreness}/5` : null,
    ].filter(Boolean);
    signals.unshift({
      code: 'checkin_ok',
      level: 'ok',
      message: parts.length
        ? `Ton check-in est rassurant (${parts.join(', ')}) et rien d’inhabituel n’apparaît.`
        : 'Rien d’inhabituel dans tes données du jour.',
      source: 'declared',
    });
  }

  const expected = [
    declaredToday,
    today?.sleep_duration_min != null,
    restingHr != null,
    hrv != null,
    srpe?.ratio != null,
  ];
  // Provenance : données du jour utilisées (check-in déclaré, mesures) et signaux émis.
  const sources = new Set<string>(signals.map((s) => s.source));
  if (declaredToday) sources.add('declared');
  if (today?.sleep_source === 'measured' && today.sleep_duration_min != null)
    sources.add('measured');
  if (metricToday) sources.add(metricSource(metricToday));
  sources.delete('computed');
  const dataQuality =
    sources.size > 1 ? 'mixed' : sources.has('measured') ? 'measured' : 'declared';

  return {
    value: {
      level,
      signals,
      hasCheckinToday: declaredToday,
      ratioThreshold,
      baselines: { restingHr, hrv, sleep },
    },
    algorithm: READINESS_ALGORITHM,
    inputsHash: inputsHash(input),
    dataQuality,
    completeness: roundTo(expected.filter(Boolean).length / expected.length, 2),
    warnings: [],
  };
}
