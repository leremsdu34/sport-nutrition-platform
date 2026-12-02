import {
  createBodyService,
  type BodyGoalRow,
  type BodyMeasurementRow,
  type BodyService,
} from '@tandem/api-client';
import { bodyCompositionSummary, type BodySummary } from '@tandem/body-composition-engine';
import { addDays, type EngineResult, type GoalType } from '@tandem/domain';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { profileKeys, useProfile } from '@/features/profile/hooks';
import { useSportContext } from '@/features/sport/hooks';
import { useSessionStore } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export const bodyKeys = {
  all: ['body'] as const,
  measurements: (from: string) => ['body', 'measurements', from] as const,
  goal: ['body', 'goal'] as const,
};

/** Historique lu : un an (graphique sur 4 semaines à 12 mois). */
export const BODY_HISTORY_DAYS = 366;

export function useBodyService(): BodyService | null {
  const userId = useSessionStore((s) => s.session?.user.id);
  return useMemo(() => (supabase && userId ? createBodyService(supabase) : null), [userId]);
}

export function useBodyMeasurements(from: string, enabled: boolean) {
  const s = useBodyService();
  return useQuery({
    queryKey: bodyKeys.measurements(from),
    queryFn: () => s!.listMeasurements(`${from}T00:00:00Z`),
    enabled: s !== null && enabled,
  });
}

export function useBodyGoal(enabled: boolean) {
  const s = useBodyService();
  return useQuery({
    queryKey: bodyKeys.goal,
    queryFn: () => s!.getGoal(),
    enabled: s !== null && enabled,
  });
}

/** Mutation : invalide mesures, cible et dernier poids du profil. */
export function useBodyMutation<TInput>(run: (s: BodyService, input: TInput) => Promise<unknown>) {
  const service = useBodyService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TInput) => {
      if (!service) throw new Error('Session absente');
      return run(service, input);
    },
    onSettled: async () => {
      await qc.invalidateQueries({ queryKey: bodyKeys.all });
      await qc.invalidateQueries({ queryKey: profileKeys.weight });
    },
  });
}

export interface BodyAnalysis {
  summary: EngineResult<BodySummary>;
  measurements: BodyMeasurementRow[];
  goal: BodyGoalRow | null;
  goals: GoalType[];
}

/** Mesures, cible et objectifs du profil, passés au moteur de composition corporelle. */
export function useBodyAnalysis(periodDays: number) {
  const ctx = useSportContext();
  const profile = useProfile();
  const from = addDays(ctx.today, -BODY_HISTORY_DAYS);
  const measurements = useBodyMeasurements(from, ctx.healthConsent);
  const goal = useBodyGoal(ctx.healthConsent);
  const goals = useMemo(
    () =>
      [...(profile.data?.goals ?? [])]
        .sort((a, b) => a.priority - b.priority)
        .map((g) => g.goal_type),
    [profile.data?.goals],
  );
  const data = useMemo<BodyAnalysis | undefined>(() => {
    if (!measurements.data || goal.data === undefined) return undefined;
    const g = goal.data;
    return {
      measurements: measurements.data,
      goal: g,
      goals,
      summary: bodyCompositionSummary({
        measurements: measurements.data,
        timeZone: ctx.timezone,
        asOf: ctx.today,
        goals,
        target: g
          ? {
              weightKg: g.target_weight_kg,
              bodyFatPct: g.target_body_fat_pct,
              waistCm: g.target_waist_cm,
              date: g.target_date,
            }
          : null,
        periodDays,
      }),
    };
  }, [measurements.data, goal.data, goals, ctx.timezone, ctx.today, periodDays]);
  return {
    isPending: measurements.isPending || goal.isPending || profile.isPending,
    isError: measurements.isError || goal.isError,
    data,
    refetch: () => {
      void measurements.refetch();
      void goal.refetch();
    },
  };
}
