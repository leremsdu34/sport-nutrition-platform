import {
  createRecoveryService,
  type ActivityHealthRow,
  type ActivityRow,
  type ExerciseSetRow,
  type RecoveryMetricRow,
  type RecoveryService,
  type SleepRecordRow,
} from '@tandem/api-client';
import {
  addDays,
  ageOn,
  type EngineResult,
  type LoadEntry,
  type LoadSensitivity,
  type RecoveryMetricLike,
} from '@tandem/domain';
import {
  applyMeasuredSleep,
  assessReadiness,
  loadMetrics,
  mergeMetricsByDay,
  type LoadMetrics,
  type Readiness,
} from '@tandem/recovery-engine';
import { estimateMaxHr, sessionLoads, sessionsMissingRpe } from '@tandem/training-engine';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useSleepRecords } from '@/features/integrations/hooks';
import { useProfile } from '@/features/profile/hooks';
import {
  sportKeys,
  useActivities,
  useSportContext,
  useTrainingService,
} from '@/features/sport/hooks';
import { useSessionStore } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export const recoveryKeys = {
  all: ['recovery'] as const,
  metrics: (from: string, to: string) => ['recovery', 'metrics', from, to] as const,
};

/** Fenêtre lue pour les lignes de base : 7 jours récents + 60 jours de référence + marge. */
export const RECOVERY_WINDOW_DAYS = 90;

export function useRecoveryService(): RecoveryService | null {
  const userId = useSessionStore((s) => s.session?.user.id);
  return useMemo(() => (supabase && userId ? createRecoveryService(supabase) : null), [userId]);
}

export function useRecoveryMetrics(from: string, to: string, enabled: boolean) {
  const s = useRecoveryService();
  return useQuery({
    queryKey: recoveryKeys.metrics(from, to),
    queryFn: () => s!.listMetrics(from, to),
    enabled: s !== null && enabled,
  });
}

function useActivityHealth(enabled: boolean) {
  const s = useTrainingService();
  return useQuery({
    queryKey: [...sportKeys.all, 'health'],
    queryFn: () => s!.listActivityHealth(),
    enabled: s !== null && enabled,
  });
}

function useAllSets() {
  const s = useTrainingService();
  return useQuery({
    queryKey: sportKeys.sets(),
    queryFn: () => s!.listSets(),
    enabled: s !== null,
  });
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
};

/**
 * Charges de toutes les séances (sRPE, TRIMP si FC, tonnage), calculées par le moteur à partir
 * de l'historique : rien n'est stocké, donc rien ne diverge des activités.
 */
export function computeLoads(
  activities: readonly ActivityRow[],
  sets: readonly ExerciseSetRow[],
  health: readonly ActivityHealthRow[],
  metrics: readonly RecoveryMetricLike[],
  ctx: { birthDate: string | null; biologicalSex: 'female' | 'male' | null; today: string },
): LoadEntry[] {
  const setsBy = new Map<string, ExerciseSetRow[]>();
  for (const s of sets) setsBy.set(s.activity_id, [...(setsBy.get(s.activity_id) ?? []), s]);
  const healthBy = new Map(health.map((h) => [h.activity_id, h]));
  // FC de repos de référence : médiane des 30 derniers jours renseignés.
  const restingHr = median(
    metrics
      .filter((m) => m.resting_hr != null && m.local_date >= addDays(ctx.today, -30))
      .map((m) => m.resting_hr as number),
  );
  const observedMax = Math.max(0, ...health.map((h) => h.max_hr ?? 0));
  return activities.flatMap((a) => {
    const estimated = ctx.birthDate ? estimateMaxHr(ageOn(ctx.birthDate, a.local_date)) : 0;
    const maxHr = Math.max(estimated, observedMax) || null;
    return sessionLoads(a, {
      avgHr: healthBy.get(a.id)?.avg_hr ?? null,
      restingHr,
      maxHr,
      biologicalSex: ctx.biologicalSex,
      sets: setsBy.get(a.id) ?? [],
    });
  });
}

export interface RecoveryAnalysis {
  today: string;
  activities: ActivityRow[];
  loads: LoadEntry[];
  /** Nuits mesurées (Health Connect), la plus longue par jour. */
  sleeps: SleepRecordRow[];
  metrics: RecoveryMetricLike[];
  rawMetrics: RecoveryMetricRow[];
  srpe: LoadMetrics | null;
  trimp: LoadMetrics | null;
  historyStart: string | null;
  readiness: EngineResult<Readiness>;
  sensitivity: LoadSensitivity;
  missingRpe: ActivityRow[];
  healthConsent: boolean;
}

export interface RecoveryAnalysisInput {
  today: string;
  activities: ActivityRow[];
  sets: readonly ExerciseSetRow[];
  health: readonly ActivityHealthRow[];
  /** Vides sans consentement santé. */
  metrics: RecoveryMetricRow[];
  sleeps: SleepRecordRow[];
  birthDate: string | null;
  biologicalSex: 'female' | 'male' | null;
  sensitivity: LoadSensitivity;
  healthConsent: boolean;
}

/** Calcul pur de la charge et de la forme : partagé par l'écran et les rappels du matin. */
export function analyzeRecovery(i: RecoveryAnalysisInput): RecoveryAnalysis {
  const merged = mergeMetricsByDay(i.metrics);
  const loads = computeLoads(i.activities, i.sets, i.health, merged, {
    birthDate: i.birthDate,
    biologicalSex: i.biologicalSex,
    today: i.today,
  });
  const past = i.activities.filter((a) => a.local_date <= i.today);
  const historyStart = past.length
    ? past.reduce((m, a) => (a.local_date < m ? a.local_date : m), i.today)
    : null;
  const srpe =
    historyStart && loads.some((l) => l.method === 'srpe')
      ? loadMetrics(loads, 'srpe', historyStart, i.today)
      : null;
  const trimp =
    historyStart && loads.some((l) => l.method === 'trimp')
      ? loadMetrics(loads, 'trimp', historyStart, i.today)
      : null;
  const last7 = past.filter((a) => a.local_date >= addDays(i.today, -6));
  const missingRpe = sessionsMissingRpe(last7);
  const readiness = assessReadiness({
    date: i.today,
    checkins: applyMeasuredSleep([], i.sleeps),
    metrics: merged,
    srpe,
    missingRpe: missingRpe.length,
    sensitivity: i.sensitivity,
    measuredOnly: true,
  });
  return {
    today: i.today,
    activities: i.activities,
    loads,
    sleeps: i.sleeps,
    metrics: merged,
    rawMetrics: i.metrics,
    srpe,
    trimp,
    historyStart,
    readiness,
    sensitivity: i.sensitivity,
    missingRpe,
    healthConsent: i.healthConsent,
  };
}

/**
 * Charge et forme (carte État de forme de l'Accueil, écran Charge et forme) : uniquement des
 * données mesurées ou calculées (séances, sommeil et récupération de la montre). Le
 * questionnaire de ressenti n'est plus proposé : les anciens check-ins ne comptent plus.
 */
export function useRecoveryAnalysis() {
  const ctx = useSportContext();
  const profile = useProfile();
  const from = addDays(ctx.today, -RECOVERY_WINDOW_DAYS);
  const activities = useActivities({});
  const sets = useAllSets();
  const health = useActivityHealth(ctx.healthConsent);
  const metrics = useRecoveryMetrics(from, ctx.today, ctx.healthConsent);
  // Nuits mesurées par un appareil (intégrations santé) : elles priment sur la durée déclarée.
  const sleeps = useSleepRecords(from, ctx.today, ctx.healthConsent);

  const pending =
    !ctx.ready ||
    activities.isPending ||
    sets.isPending ||
    (ctx.healthConsent && (health.isPending || metrics.isPending || sleeps.isPending));
  const isError = activities.isError || sets.isError || metrics.isError;

  const data = useMemo<RecoveryAnalysis | undefined>(() => {
    if (pending || isError || !activities.data || !sets.data) return undefined;
    const p = profile.data;
    return analyzeRecovery({
      today: ctx.today,
      activities: activities.data,
      sets: sets.data,
      health: health.data ?? [],
      metrics: ctx.healthConsent ? (metrics.data ?? []) : [],
      sleeps: ctx.healthConsent ? (sleeps.data ?? []) : [],
      birthDate: ctx.birthDate,
      biologicalSex: p?.profile.biological_sex ?? null,
      sensitivity: (p?.training.load_sensitivity ?? 'standard') as LoadSensitivity,
      healthConsent: ctx.healthConsent,
    });
  }, [
    pending,
    isError,
    activities.data,
    sets.data,
    health.data,
    metrics.data,
    sleeps.data,
    profile.data,
    ctx.today,
    ctx.birthDate,
    ctx.healthConsent,
  ]);

  return {
    isPending: pending,
    isError,
    data,
    refetch: () => {
      void activities.refetch();
      void sets.refetch();
      if (ctx.healthConsent) {
        void health.refetch();
        void metrics.refetch();
        void sleeps.refetch();
      }
    },
  };
}
