import { createProgressionService, type ProgressionService } from '@tandem/api-client';
import { addDays, type ProgressionLayout } from '@tandem/domain';
import { totalsByDate } from '@tandem/nutrition-engine';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useBodyMeasurements, BODY_HISTORY_DAYS } from '@/features/body/hooks';
import { useDayTypes, useEntries, usePlan } from '@/features/nutrition/hooks';
import { dayTypeFor } from '@/features/nutrition/model';
import { useProfile } from '@/features/profile/hooks';
import { useSportContext } from '@/features/sport/hooks';
import { useSessionStore } from '@/lib/session';
import { supabase } from '@/lib/supabase';

import { latestBodyStats } from './body';

export const progressionKeys = {
  all: ['progression'] as const,
  levels: ['progression', 'levels'] as const,
  goals: ['progression', 'goals'] as const,
};

export function useProgressionService(): ProgressionService | null {
  const userId = useSessionStore((s) => s.session?.user.id);
  return useMemo(() => (supabase && userId ? createProgressionService(supabase) : null), [userId]);
}

export function useActivityLevels() {
  const s = useProgressionService();
  return useQuery({
    queryKey: progressionKeys.levels,
    queryFn: () => s!.listLevels(),
    enabled: s !== null,
  });
}

export function useActivityGoals() {
  const s = useProgressionService();
  return useQuery({
    queryKey: progressionKeys.goals,
    queryFn: () => s!.listGoals(),
    enabled: s !== null,
  });
}

export function useProgressionMutation<TInput>(
  run: (s: ProgressionService, input: TInput) => Promise<unknown>,
) {
  const service = useProgressionService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TInput) => {
      if (!service) throw new Error('Session absente');
      return run(service, input);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: progressionKeys.all }),
  });
}

/** Affichage choisi dans la roue crantée : fil de cartes (défaut) ou onglets. */
export function useProgressionLayout(): ProgressionLayout {
  const p = useProfile().data?.preferences.progression_layout;
  return p === 'tabs' ? 'tabs' : 'feed';
}

/** Taille du profil (m) pour l'IMC ; null si non renseignée. */
export function useHeightM(): number | null {
  const h = useProfile().data?.profile.height_m;
  return h ? Number(h) : null;
}

/** Mesures corporelles de l'année et dernières valeurs (poids, IMC, muscle, gras). */
export function useBodyOverview() {
  const ctx = useSportContext();
  const heightM = useHeightM();
  const from = addDays(ctx.today, -BODY_HISTORY_DAYS);
  const measurements = useBodyMeasurements(from, ctx.healthConsent);
  const rows = measurements.data;
  const stats = useMemo(
    () => (rows ? latestBodyStats(rows, heightM, ctx.timezone) : null),
    [rows, heightM, ctx.timezone],
  );
  return { ...measurements, rows: rows ?? [], stats, heightM, consent: ctx.healthConsent };
}

export interface CalorieDay {
  date: string;
  kcal: number | null;
  target: number | null;
}

/** Calories notées et objectif du type de journée, jour par jour, de `from` à `to`. */
export function useCaloriesByDay(from: string, to: string) {
  const entries = useEntries(from, to);
  const plan = usePlan(from, to);
  const dayTypes = useDayTypes();
  const ready = Boolean(entries.data && plan.data && dayTypes.data);
  const days = useMemo<CalorieDay[]>(() => {
    if (!entries.data || !plan.data || !dayTypes.data) return [];
    const totals = totalsByDate(entries.data);
    const planned = new Map(plan.data.map((p) => [p.day.local_date, p.day.day_type_id]));
    const out: CalorieDay[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const { type } = dayTypeFor(planned.get(d), dayTypes.data);
      const kcal = totals.get(d)?.energy_kcal ?? null;
      out.push({
        date: d,
        kcal: kcal && kcal > 0 ? kcal : null,
        target: type?.energy_kcal ?? null,
      });
    }
    return out;
  }, [entries.data, plan.data, dayTypes.data, from, to]);
  return {
    ready,
    isError: entries.isError || plan.isError || dayTypes.isError,
    days,
    refetch: () => {
      void entries.refetch();
      void plan.refetch();
    },
  };
}
