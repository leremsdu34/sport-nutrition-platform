import {
  createRecoveryService,
  type ActivityHealthRow,
  type ActivityRow,
  type CheckinRow,
  type ExerciseSetRow,
  type RecoveryMetricRow,
  type RecoveryService,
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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
  checkins: (from: string, to: string) => ['recovery', 'checkins', from, to] as const,
  metrics: (from: string, to: string) => ['recovery', 'metrics', from, to] as const,
};

/** Fenêtre lue pour les lignes de base : 7 jours récents + 60 jours de référence + marge. */
export const RECOVERY_WINDOW_DAYS = 90;

export function useRecoveryService(): RecoveryService | null {
  const userId = useSessionStore((s) => s.session?.user.id);
  return useMemo(() => (supabase && userId ? createRecoveryService(supabase) : null), [userId]);
}

export function useCheckins(from: string, to: string) {
  const s = useRecoveryService();
  return useQuery({
    queryKey: recoveryKeys.checkins(from, to),
    queryFn: () => s!.listCheckins(from, to),
    enabled: s !== null,
  });
}

export function useRecoveryMetrics(from: string, to: string, enabled: boolean) {
  const s = useRecoveryService();
  return useQuery({
    queryKey: recoveryKeys.metrics(from, to),
    queryFn: () => s!.listMetrics(from, to),
    enabled: s !== null && enabled,
  });
}

/** Mutation de récupération : invalide check-ins et mesures. */
export function useRecoveryMutation<TInput>(
  run: (s: RecoveryService, input: TInput) => Promise<unknown>,
) {
  const service = useRecoveryService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TInput) => {
      if (!service) throw new Error('Session absente');
      return run(service, input);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: recoveryKeys.all }),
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
  checkins: CheckinRow[];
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

/** Données et calculs de la rubrique Récupération (et de la carte de l'Accueil). */
export function useRecoveryAnalysis() {
  const ctx = useSportContext();
  const profile = useProfile();
  const from = addDays(ctx.today, -RECOVERY_WINDOW_DAYS);
  const activities = useActivities({});
  const sets = useAllSets();
  const health = useActivityHealth(ctx.healthConsent);
  const checkins = useCheckins(from, ctx.today);
  const metrics = useRecoveryMetrics(from, ctx.today, ctx.healthConsent);
  // Nuits mesurées par un appareil (intégrations santé) : elles priment sur la durée déclarée.
  const sleeps = useSleepRecords(from, ctx.today, ctx.healthConsent);

  const pending =
    !ctx.ready ||
    activities.isPending ||
    sets.isPending ||
    checkins.isPending ||
    (ctx.healthConsent && (health.isPending || metrics.isPending || sleeps.isPending));
  const isError = activities.isError || sets.isError || checkins.isError || metrics.isError;

  const data = useMemo<RecoveryAnalysis | undefined>(() => {
    if (pending || isError || !activities.data || !sets.data || !checkins.data) return undefined;
    const p = profile.data;
    const rawMetrics = ctx.healthConsent ? (metrics.data ?? []) : [];
    const merged = mergeMetricsByDay(rawMetrics);
    const loads = computeLoads(activities.data, sets.data, health.data ?? [], merged, {
      birthDate: ctx.birthDate,
      biologicalSex: p?.profile.biological_sex ?? null,
      today: ctx.today,
    });
    const past = activities.data.filter((a) => a.local_date <= ctx.today);
    const historyStart = past.length
      ? past.reduce((m, a) => (a.local_date < m ? a.local_date : m), ctx.today)
      : null;
    const srpe =
      historyStart && loads.some((l) => l.method === 'srpe')
        ? loadMetrics(loads, 'srpe', historyStart, ctx.today)
        : null;
    const trimp =
      historyStart && loads.some((l) => l.method === 'trimp')
        ? loadMetrics(loads, 'trimp', historyStart, ctx.today)
        : null;
    const sensitivity = (p?.training.load_sensitivity ?? 'standard') as LoadSensitivity;
    const last7 = past.filter((a) => a.local_date >= addDays(ctx.today, -6));
    const missingRpe = sessionsMissingRpe(last7);
    const readiness = assessReadiness({
      date: ctx.today,
      checkins: applyMeasuredSleep(checkins.data, ctx.healthConsent ? (sleeps.data ?? []) : []),
      metrics: merged,
      srpe,
      missingRpe: missingRpe.length,
      sensitivity,
    });
    return {
      today: ctx.today,
      activities: activities.data,
      loads,
      checkins: checkins.data,
      metrics: merged,
      rawMetrics,
      srpe,
      trimp,
      historyStart,
      readiness,
      sensitivity,
      missingRpe,
      healthConsent: ctx.healthConsent,
    };
  }, [
    pending,
    isError,
    activities.data,
    sets.data,
    health.data,
    checkins.data,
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
      void checkins.refetch();
      if (ctx.healthConsent) {
        void health.refetch();
        void metrics.refetch();
        void sleeps.refetch();
      }
    },
  };
}
