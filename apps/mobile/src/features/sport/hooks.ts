import { createTrainingService, type TrainingService } from '@tandem/api-client';
import type { SportType, UnitSystem } from '@tandem/domain';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { useProfile } from '@/features/profile/hooks';
import { useSessionStore } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export const sportKeys = {
  all: ['sport'] as const,
  exercises: ['sport', 'exercises'] as const,
  activities: (f: object) => ['sport', 'activities', f] as const,
  activity: (id: string) => ['sport', 'activity', id] as const,
  planned: (from: string, to: string) => ['sport', 'planned', from, to] as const,
  plannedOne: (id: string) => ['sport', 'planned-one', id] as const,
  plannedIds: (ids: readonly string[]) => ['sport', 'planned-ids', ...ids] as const,
  sets: (exerciseId?: string) => ['sport', 'sets', exerciseId ?? 'all'] as const,
};

export function useTrainingService(): TrainingService | null {
  const userId = useSessionStore((s) => s.session?.user.id);
  return useMemo(() => (supabase && userId ? createTrainingService(supabase) : null), [userId]);
}

/** Réglages utiles au sport, tirés du profil : fuseau, unités, semaine, consentement santé. */
export function useSportContext() {
  const profile = useProfile();
  const p = profile.data;
  const timezone = p?.profile.timezone ?? 'Europe/Paris';
  return {
    ready: !profile.isPending,
    timezone,
    units: (p?.preferences.unit_system ?? 'metric') as UnitSystem,
    weekStartsOn: (p?.preferences.week_starts_on === 7 ? 7 : 1) as 1 | 7,
    healthConsent: p?.healthConsent ?? false,
    birthDate: p?.profile.birth_date ?? null,
    today: useToday(timezone),
  };
}

/**
 * Abonnement à l'horloge : vérifie la date chaque minute et au retour de l'appli au premier
 * plan. Sans lui, un écran resté ouvert depuis la veille (onglets toujours montés) gardait
 * la date d'hier : « Aujourd'hui » de Nutrition montrait hier, et le type de journée choisi
 * s'inscrivait sur hier pendant que l'Accueil, rafraîchi entre-temps, lisait aujourd'hui.
 */
function subscribeClock(onChange: () => void): () => void {
  const timer = setInterval(onChange, 60_000);
  const sub = AppState.addEventListener('change', (s) => {
    if (s === 'active') onChange();
  });
  return () => {
    clearInterval(timer);
    sub.remove();
  };
}

/** Date du jour dans le fuseau, qui change d'elle-même à minuit (le composant se redessine). */
export function useToday(timeZone: string): string {
  return useSyncExternalStore(subscribeClock, () => todayIn(timeZone));
}

/**
 * Date du jour (AAAA-MM-JJ) dans le fuseau de l'utilisateur. Assemblée à partir des parties
 * (le format « en-CA » n'est pas garanti partout) ; à défaut, la date locale du téléphone,
 * jamais la date UTC (avant 1 h à Paris, elle donnait la veille).
 */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    const iso = `${get('year')}-${get('month')}-${get('day')}`;
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  } catch {
    // Fuseau inconnu : date locale ci-dessous.
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const enabled = (s: TrainingService | null, extra = true) => s !== null && extra;

export function useExercises() {
  const s = useTrainingService();
  return useQuery({
    queryKey: sportKeys.exercises,
    queryFn: () => s!.listExercises(),
    enabled: enabled(s),
    staleTime: 5 * 60_000,
  });
}

export function useActivities(f: { from?: string; to?: string; sport?: SportType } = {}) {
  const s = useTrainingService();
  return useQuery({
    queryKey: sportKeys.activities(f),
    queryFn: () => s!.listActivities(f),
    enabled: enabled(s),
  });
}

export function useActivity(id: string | undefined) {
  const s = useTrainingService();
  return useQuery({
    queryKey: sportKeys.activity(id ?? ''),
    queryFn: () => s!.getActivity(id as string),
    enabled: enabled(s, !!id),
  });
}

export function usePlanned(from: string, to: string) {
  const s = useTrainingService();
  return useQuery({
    queryKey: sportKeys.planned(from, to),
    queryFn: () => s!.listPlanned(from, to),
    enabled: enabled(s),
  });
}

export function usePlannedByIds(ids: readonly string[]) {
  const s = useTrainingService();
  return useQuery({
    queryKey: sportKeys.plannedIds(ids),
    queryFn: () => s!.listPlannedByIds(ids),
    enabled: enabled(s, ids.length > 0),
  });
}

export function usePlannedOne(id: string | undefined) {
  const s = useTrainingService();
  return useQuery({
    queryKey: sportKeys.plannedOne(id ?? ''),
    queryFn: () => s!.getPlanned(id as string),
    enabled: enabled(s, !!id),
  });
}

export function useSets(exerciseId?: string) {
  const s = useTrainingService();
  return useQuery({
    queryKey: sportKeys.sets(exerciseId),
    queryFn: () => s!.listSets(exerciseId),
    enabled: enabled(s),
  });
}

/** Mutation sportive : invalide toutes les requêtes du sport une fois terminée. */
export function useSportMutation<TInput, TOut = unknown>(
  run: (s: TrainingService, input: TInput) => Promise<TOut>,
) {
  const service = useTrainingService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TInput) => {
      if (!service) throw new Error('Session absente');
      return run(service, input);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: sportKeys.all }),
  });
}
