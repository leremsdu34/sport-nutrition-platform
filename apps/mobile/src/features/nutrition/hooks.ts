import {
  createNutritionService,
  type FoodItemRow,
  type NutritionService,
} from '@tandem/api-client';
import { addDays } from '@tandem/domain';
import { searchOffCatalog } from '@tandem/integrations';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';

import { useSessionStore } from '@/lib/session';
import { supabase } from '@/lib/supabase';

import { recipeBook, type RecipeBookEntry } from './model';

export const nutritionKeys = {
  all: ['nutrition'] as const,
  sources: ['nutrition', 'sources'] as const,
  search: (q: string) => ['nutrition', 'search', q] as const,
  offSearch: (q: string) => ['nutrition', 'off-search', q] as const,
  foods: (ids: readonly string[]) => ['nutrition', 'foods', [...ids].sort().join(',')] as const,
  ownFoods: ['nutrition', 'own-foods'] as const,
  portions: (ids: readonly string[]) => ['nutrition', 'portions', [...ids].sort().join(',')] as const,
  favorites: ['nutrition', 'favorites'] as const,
  recents: ['nutrition', 'recents'] as const,
  entries: (from: string, to: string) => ['nutrition', 'entries', from, to] as const,
  hydration: (from: string, to: string) => ['nutrition', 'hydration', from, to] as const,
  recipes: ['nutrition', 'recipes'] as const,
  dayTypes: ['nutrition', 'day-types'] as const,
  history: ['nutrition', 'target-history'] as const,
  templates: ['nutrition', 'templates'] as const,
  plan: (from: string, to: string) => ['nutrition', 'plan', from, to] as const,
};

export function useNutritionService(): NutritionService | null {
  const userId = useSessionStore((s) => s.session?.user.id);
  return useMemo(() => (supabase && userId ? createNutritionService(supabase) : null), [userId]);
}

const on = (s: NutritionService | null, extra = true) => s !== null && extra;

export function useFoodSources() {
  const s = useNutritionService();
  return useQuery({
    queryKey: nutritionKeys.sources,
    queryFn: () => s!.listSources(),
    enabled: on(s),
    staleTime: 60 * 60_000,
  });
}

/** Valeur qui ne suit la saisie qu'après une pause (recherche pendant la frappe). */
export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Recherche dans CIQUAL et tes aliments ; les résultats précédents restent affichés pendant la frappe. */
export function useFoodSearch(query: string) {
  const s = useNutritionService();
  const q = useDebounced(query.trim(), 250);
  return useQuery({
    queryKey: nutritionKeys.search(q),
    queryFn: () => s!.searchFoods(q),
    enabled: on(s, q.length >= 2),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
}

/**
 * Produits du commerce (Open Food Facts) par mots-clés. Appel seulement après une pause
 * dans la frappe (quota d'Open Food Facts), résultats gardés une heure.
 */
export function useOffSearch(query: string) {
  const q = useDebounced(query.trim().toLowerCase(), 700);
  return useQuery({
    queryKey: nutritionKeys.offSearch(q),
    queryFn: () =>
      searchOffCatalog(q, (url, init) => fetch(url, init), { withUserAgent: Platform.OS !== 'web', limit: 10 }),
    enabled: q.length >= 3,
    staleTime: 60 * 60_000,
    retry: false,
  });
}

export function useFoods(ids: readonly string[]) {
  const s = useNutritionService();
  return useQuery({
    queryKey: nutritionKeys.foods(ids),
    queryFn: () => s!.getFoods(ids),
    enabled: on(s),
    staleTime: 5 * 60_000,
  });
}

export function useOwnFoods() {
  const s = useNutritionService();
  return useQuery({ queryKey: nutritionKeys.ownFoods, queryFn: () => s!.listOwnFoods(), enabled: on(s) });
}

export function usePortions(ids: readonly string[]) {
  const s = useNutritionService();
  return useQuery({
    queryKey: nutritionKeys.portions(ids),
    queryFn: () => s!.listPortions(ids),
    enabled: on(s, ids.length > 0),
  });
}

export function useFavoriteIds() {
  const s = useNutritionService();
  return useQuery({ queryKey: nutritionKeys.favorites, queryFn: () => s!.listFavoriteIds(), enabled: on(s) });
}

export function useRecentFoods() {
  const s = useNutritionService();
  return useQuery({ queryKey: nutritionKeys.recents, queryFn: () => s!.recentFoods(), enabled: on(s) });
}

export function useEntries(from: string, to: string) {
  const s = useNutritionService();
  return useQuery({
    queryKey: nutritionKeys.entries(from, to),
    queryFn: () => s!.listEntries(from, to),
    enabled: on(s),
  });
}

export function useHydration(from: string, to: string) {
  const s = useNutritionService();
  return useQuery({
    queryKey: nutritionKeys.hydration(from, to),
    queryFn: () => s!.listHydration(from, to),
    enabled: on(s),
  });
}

export function useDayTypes() {
  const s = useNutritionService();
  return useQuery({ queryKey: nutritionKeys.dayTypes, queryFn: () => s!.listDayTypes(), enabled: on(s) });
}

export function useTargetHistory() {
  const s = useNutritionService();
  return useQuery({ queryKey: nutritionKeys.history, queryFn: () => s!.listTargetHistory(), enabled: on(s) });
}

export function useTemplates() {
  const s = useNutritionService();
  return useQuery({ queryKey: nutritionKeys.templates, queryFn: () => s!.listTemplates(), enabled: on(s) });
}

export function usePlan(from: string, to: string) {
  const s = useNutritionService();
  return useQuery({
    queryKey: nutritionKeys.plan(from, to),
    queryFn: () => s!.listPlan(from, to),
    enabled: on(s),
  });
}

function useRecipes() {
  const s = useNutritionService();
  return useQuery({ queryKey: nutritionKeys.recipes, queryFn: () => s!.listRecipes(), enabled: on(s) });
}

/**
 * Recettes avec leurs valeurs calculées par le moteur, et les aliments utilisés (ingrédients,
 * plus `extraFoodIds` : lignes du plan ou des modèles).
 */
export function useLibrary(extraFoodIds: readonly string[] = []) {
  const recipes = useRecipes();
  const ingredientIds = useMemo(
    () => (recipes.data ?? []).flatMap((r) => r.ingredients.map((i) => i.food_item_id)),
    [recipes.data],
  );
  const ids = useMemo(
    () => [...new Set([...ingredientIds, ...extraFoodIds])],
    [ingredientIds, extraFoodIds],
  );
  const foods = useFoods(ids);
  const data = useMemo(() => {
    if (!recipes.data || !foods.data) return undefined;
    const foodMap = new Map<string, FoodItemRow>(foods.data.map((f) => [f.id, f]));
    const book: Map<string, RecipeBookEntry> = recipeBook(recipes.data, foodMap);
    return { foods: foodMap, recipes: book };
  }, [recipes.data, foods.data]);
  return {
    isPending: recipes.isPending || foods.isPending,
    isError: recipes.isError || foods.isError,
    data,
    refetch: () => {
      void recipes.refetch();
      void foods.refetch();
    },
  };
}

/** Mutation nutrition : invalide toutes les requêtes nutrition une fois terminée. */
export function useNutritionMutation<TInput, TOut = unknown>(
  run: (s: NutritionService, input: TInput) => Promise<TOut>,
) {
  const service = useNutritionService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TInput) => {
      if (!service) throw new Error('Session absente');
      return run(service, input);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: nutritionKeys.all }),
  });
}

/** Dates d'une période qui se termine à `to` (incluse). */
export function periodDates(to: string, days: number): string[] {
  return Array.from({ length: days }, (_, i) => addDays(to, i - days + 1));
}

/** Message lisible pour une erreur de la base (contraintes connues). */
export function nutritionErrorMessage(e: unknown): string {
  const code = (e as { code?: string } | null)?.code;
  if (code === '23503') return 'Cet élément est utilisé ailleurs (recette ou modèle) : retire-le d’abord.';
  if (code === '23505') return 'Cet élément existe déjà.';
  if (code === '23514') return 'Une valeur est hors des limites acceptées.';
  return 'L’enregistrement a échoué. Réessaie.';
}
