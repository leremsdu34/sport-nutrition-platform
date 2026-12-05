import {
  analyzeMealPhoto,
  createMealPhotoService,
  createNutritionService,
  estimateFood,
  MealPhotoRequestError,
  type MealPhotoService,
} from '@tandem/api-client';
import type { MealPhotoRequest } from '@tandem/validation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { nutritionKeys } from '@/features/nutrition/hooks';
import { useConsents, useProfileMutation } from '@/features/profile/hooks';
import { useSessionStore } from '@/lib/session';
import { supabase } from '@/lib/supabase';

export const mealPhotoKeys = {
  all: ['meal-photo'] as const,
  list: ['meal-photo', 'list'] as const,
  one: (id: string) => ['meal-photo', 'one', id] as const,
  url: (path: string) => ['meal-photo', 'url', path] as const,
};

export function useMealPhotoService(): MealPhotoService | null {
  const userId = useSessionStore((s) => s.session?.user.id);
  return useMemo(() => (supabase && userId ? createMealPhotoService(supabase) : null), [userId]);
}

export function usePhotoConsent() {
  const consents = useConsents();
  const set = useProfileMutation((s, granted: boolean) => s.setConsent('photos', granted));
  return {
    isPending: consents.isPending,
    granted: consents.data?.find((c) => c.consent_type === 'photos')?.granted === true,
    grant: () => set.mutate(true),
    granting: set.isPending,
  };
}

export function useAnalyses() {
  const s = useMealPhotoService();
  return useQuery({ queryKey: mealPhotoKeys.list, queryFn: () => s!.listAnalyses(), enabled: s !== null });
}

export function useAnalysis(id: string | undefined) {
  const s = useMealPhotoService();
  return useQuery({
    queryKey: mealPhotoKeys.one(id ?? 'none'),
    queryFn: () => s!.getAnalysis(id!),
    enabled: s !== null && !!id,
  });
}

/** URL temporaire de la photo (5 min), renouvelée avant expiration. */
export function usePhotoUrl(path: string | null) {
  const s = useMealPhotoService();
  return useQuery({
    queryKey: mealPhotoKeys.url(path ?? 'none'),
    queryFn: () => s!.photoUrl(path!),
    enabled: s !== null && !!path,
    staleTime: 4 * 60_000,
  });
}

/** Envoi de la photo à l'analyse : renvoie l'analyse en attente de validation. */
export function useAnalyzePhoto() {
  const session = useSessionStore((s) => s.session);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (request: MealPhotoRequest) => {
      if (!session) throw new MealPhotoRequestError('UNAUTHENTICATED', 'Connecte-toi pour analyser une photo.', 401);
      return analyzeMealPhoto({
        supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL as string,
        anonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY as string,
        accessToken: session.access_token,
        request,
        // Toujours appeler fetch hors de l'objet d'options (sinon « Illegal invocation » sur le web).
        fetch: (url, init) => globalThis.fetch(url, init),
      });
    },
    onSuccess: (row) => {
      qc.setQueryData(mealPhotoKeys.one(row.id), row);
      void qc.invalidateQueries({ queryKey: mealPhotoKeys.list });
    },
  });
}

/** Mutation de la photo de repas : relit l'historique et le journal une fois terminée. */
export function useMealPhotoMutation<TInput, TOut = unknown>(
  run: (s: MealPhotoService, input: TInput) => Promise<TOut>,
) {
  const service = useMealPhotoService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TInput) => {
      if (!service) throw new Error('Session absente');
      return run(service, input);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: mealPhotoKeys.all });
      void qc.invalidateQueries({ queryKey: ['nutrition'] });
    },
  });
}

export function photoErrorMessage(e: unknown): string {
  if (e instanceof MealPhotoRequestError) return e.message;
  return 'L’analyse n’a pas abouti. Vérifie ta connexion et réessaie.';
}

export const AI_ESTIMATE_CATEGORY = 'Valeurs estimées par l’IA';

/**
 * Aliment introuvable : composition estimée par l'IA, enregistrée tout de suite comme aliment
 * personnel (catégorie « Valeurs estimées par l'IA », modifiable depuis l'écran de quantité).
 */
export function useEstimateFood() {
  const session = useSessionStore((s) => s.session);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (query: string) => {
      if (!session || !supabase)
        throw new MealPhotoRequestError('UNAUTHENTICATED', 'Connecte-toi pour estimer un aliment.', 401);
      const e = await estimateFood({
        supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL as string,
        anonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY as string,
        accessToken: session.access_token,
        query,
        fetch: (url, init) => globalThis.fetch(url, init),
      });
      return createNutritionService(supabase).createFood({
        source_code: 'user',
        barcode: null,
        name: e.name,
        brand: e.brand,
        category: AI_ESTIMATE_CATEGORY,
        basis: e.basis,
        density_g_per_ml: null,
        energy_kcal: e.energy_kcal,
        protein_g: e.protein_g,
        carbs_g: e.carbs_g,
        sugars_g: e.sugars_g,
        fat_g: e.fat_g,
        sat_fat_g: e.sat_fat_g,
        fiber_g: e.fiber_g,
        salt_g: e.salt_g,
        alcohol_g: null,
        micros: {},
      });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: nutritionKeys.all }),
  });
}
