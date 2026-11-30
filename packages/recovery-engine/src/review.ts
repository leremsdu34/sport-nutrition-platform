import type { CheckinLike, EngineResult, RecoveryMetricLike } from '@tandem/domain';
import { inputsHash, roundTo } from '@tandem/shared';
import { WEEKLY_REVIEW_ALGORITHM } from './algorithms';
import { mean } from './load-metrics';

/**
 * Bilan hebdomadaire chiffré (cahier § 12, Phase 0 roadmap Phase 5), algorithme
 * recovery.weekly_review 1.0.0. Des faits calculés, formulés sans jugement ni culpabilisation ;
 * l'interprétation personnalisée reviendra au coach IA (Phase 8), à partir de ces chiffres.
 */
export interface TrainingWeekLike {
  sessions: number;
  durationS: number;
  distanceM: number;
  srpeLoad: number;
  missingRpe: number;
  avgRpe: number | null;
  activeDays: number;
}

export interface PlanWeekLike {
  plannedCount: number;
  completedCount: number;
  missedCount: number;
  completionRate: number | null;
  /** Séances annulées et à venir : exclues du « prévu à ce jour ». */
  cancelledCount?: number;
  upcomingCount?: number;
}

export interface WeeklyReviewInput {
  weekStart: string;
  weekEnd: string;
  training: TrainingWeekLike;
  /** Charge sRPE des 4 semaines précédentes (de la plus ancienne à la plus récente). */
  previousSrpe: readonly number[];
  plan: PlanWeekLike | null;
  /** Semaine en cours : pas de comparaison de charge avec des semaines complètes. */
  partial?: boolean;
  checkins: readonly CheckinLike[];
  previousCheckins: readonly CheckinLike[];
  metrics: readonly RecoveryMetricLike[];
}

export interface RecoveryWeek {
  checkins: number;
  avgFatigue: number | null;
  avgStress: number | null;
  avgSoreness: number | null;
  avgSleepMin: number | null;
  avgSleepQuality: number | null;
  avgRestingHr: number | null;
  painDays: number;
}

export interface Highlight {
  code: string;
  tone: 'positive' | 'neutral' | 'attention';
  text: string;
}

export interface WeeklyReview {
  weekStart: string;
  weekEnd: string;
  training: TrainingWeekLike;
  /** Charge sRPE / moyenne des 4 semaines précédentes ; null sans référence. */
  loadVsUsual: number | null;
  recovery: RecoveryWeek;
  previousRecovery: RecoveryWeek;
  highlights: Highlight[];
}

const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? roundTo(mean(v), 1) : null;
};
const fr = (n: number, d = 0) => String(roundTo(n, d)).replace('.', ',');
const hm = (min: number) => {
  const m = Math.round(min);
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
};
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

export function summarizeRecovery(
  checkins: readonly CheckinLike[],
  metrics: readonly RecoveryMetricLike[],
): RecoveryWeek {
  return {
    checkins: checkins.length,
    avgFatigue: avg(checkins.map((c) => c.fatigue)),
    avgStress: avg(checkins.map((c) => c.stress)),
    avgSoreness: avg(checkins.map((c) => c.soreness)),
    avgSleepMin: avg(checkins.map((c) => c.sleep_duration_min)),
    avgSleepQuality: avg(checkins.map((c) => c.sleep_quality)),
    avgRestingHr: avg(metrics.map((m) => m.resting_hr)),
    painDays: metrics.filter((m) => m.pain_level != null && m.pain_level >= 4).length,
  };
}

export function weeklyReview(input: WeeklyReviewInput): EngineResult<WeeklyReview> {
  const t = input.training;
  const recovery = summarizeRecovery(input.checkins, input.metrics);
  const previousRecovery = summarizeRecovery(input.previousCheckins, []);
  const prevWithLoad = input.previousSrpe.filter((x) => x > 0);
  const usual = prevWithLoad.length >= 2 ? mean(input.previousSrpe) : 0;
  const loadVsUsual = usual > 0 && !input.partial ? roundTo(t.srpeLoad / usual, 2) : null;
  const h: Highlight[] = [];

  if (t.sessions === 0) {
    h.push({
      code: 'no_session',
      tone: 'neutral',
      text: 'Aucune séance enregistrée cette semaine. Une semaine plus calme fait aussi partie d’un programme.',
    });
  } else {
    const hours = t.durationS / 3600;
    h.push({
      code: 'volume',
      tone: 'neutral',
      text: `${plural(t.sessions, 'séance')} sur ${plural(t.activeDays, 'jour')}, ${hours >= 1 ? `${fr(hours, 1)} h` : `${fr(t.durationS / 60)} min`} d’entraînement${t.distanceM > 0 ? `, ${fr(t.distanceM / 1000, 1)} km` : ''}.`,
    });
  }
  if (loadVsUsual != null && t.srpeLoad > 0) {
    const pct = (loadVsUsual - 1) * 100;
    h.push({
      code: 'load_vs_usual',
      tone: Math.abs(pct) < 15 ? 'positive' : 'neutral',
      text:
        Math.abs(pct) < 15
          ? `Charge (sRPE ${fr(t.srpeLoad)} UA) proche de ton habitude des 4 semaines précédentes.`
          : `Charge (sRPE ${fr(t.srpeLoad)} UA) ${pct > 0 ? 'en hausse' : 'en baisse'} de ${fr(Math.abs(pct))} % par rapport à tes 4 semaines précédentes.`,
    });
  }
  const due = input.plan
    ? input.plan.plannedCount - (input.plan.cancelledCount ?? 0) - (input.plan.upcomingCount ?? 0)
    : 0;
  if (input.plan && due > 0) {
    const p = input.plan;
    const done = Math.min(p.completedCount, due);
    h.push({
      code: 'plan',
      tone: done / due >= 0.8 ? 'positive' : 'neutral',
      text: `${done} séance${done > 1 ? 's' : ''} réalisée${done > 1 ? 's' : ''} sur ${due} prévue${due > 1 ? 's' : ''}${input.partial ? ' à ce jour' : ''}${p.missedCount > 0 ? ` (${p.missedCount} non faite${p.missedCount > 1 ? 's' : ''})` : ''}.`,
    });
  }
  if (recovery.checkins > 0) {
    const parts = [
      recovery.avgFatigue != null ? `fatigue moyenne ${fr(recovery.avgFatigue, 1)}/5` : null,
      recovery.avgSleepMin != null ? `sommeil moyen ${hm(recovery.avgSleepMin)}` : null,
    ].filter(Boolean);
    if (parts.length) {
      const worse =
        recovery.avgFatigue != null &&
        previousRecovery.avgFatigue != null &&
        recovery.avgFatigue - previousRecovery.avgFatigue >= 1;
      h.push({
        code: 'recovery',
        tone: worse ? 'attention' : 'neutral',
        text: `${plural(recovery.checkins, 'check-in')} : ${parts.join(', ')}${worse ? `, en hausse par rapport à la semaine précédente (${fr(previousRecovery.avgFatigue as number, 1)}/5)` : ''}.`,
      });
    }
  } else {
    h.push({
      code: 'no_checkin',
      tone: 'neutral',
      text: 'Pas de check-in cette semaine : la récupération n’est évaluée que par la charge.',
    });
  }
  if (recovery.painDays > 0) {
    h.push({
      code: 'pain',
      tone: 'attention',
      text: `Douleur notable déclarée sur ${plural(recovery.painDays, 'jour')}. Si elle persiste, consulte un professionnel de santé.`,
    });
  }
  if (t.missingRpe > 0) {
    h.push({
      code: 'missing_rpe',
      tone: 'neutral',
      text: `${plural(t.missingRpe, 'séance')} sans effort perçu : leur charge n’est pas comptée.`,
    });
  }

  const expected = [
    t.sessions === 0 || t.missingRpe === 0,
    recovery.checkins >= 4,
    loadVsUsual != null,
  ];
  return {
    value: {
      weekStart: input.weekStart,
      weekEnd: input.weekEnd,
      training: t,
      loadVsUsual,
      recovery,
      previousRecovery,
      highlights: h,
    },
    algorithm: WEEKLY_REVIEW_ALGORITHM,
    inputsHash: inputsHash(input),
    dataQuality: input.metrics.some((m) => m.data_quality === 'measured') ? 'mixed' : 'declared',
    completeness: roundTo(expected.filter(Boolean).length / expected.length, 2),
    warnings: [],
  };
}
