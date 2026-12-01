import type { FoodItemRow } from '@tandem/api-client';
import { Button, ChoiceChip, EmptyState, Text } from '@tandem/ui';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { TextField } from '@/components/TextField';
import { FoodRow, FoodSourceBadge, macroLine } from '@/features/nutrition/components';
import {
  useFavoriteIds,
  useFoods,
  useFoodSearch,
  useLibrary,
  useOwnFoods,
  useRecentIds,
} from '@/features/nutrition/hooks';
import { mealSlotLabels } from '@/features/nutrition/labels';
import { addParams, type AddParams } from '@/features/nutrition/params';
import { SportScreen } from '@/features/sport/components';
import { MEAL_SLOTS, type MealSlot } from '@tandem/domain';

type Tab = 'recents' | 'favorites' | 'mine' | 'recipes';
const tabLabels: Record<Tab, string> = {
  recents: 'Récents',
  favorites: 'Favoris',
  mine: 'Mes aliments',
  recipes: 'Recettes',
};

/** Ajouter un aliment (cahier § 7.1) : recherche, récents, favoris, recettes, scan, création. */
export default function AddFoodScreen() {
  const params = useLocalSearchParams<AddParams>();
  const router = useRouter();
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<Tab>('recents');
  const search = useFoodSearch(q);
  const slot = (MEAL_SLOTS as readonly string[]).includes(params.slot ?? '') ? (params.slot as MealSlot) : null;
  const shared = addParams(params);
  const tabs: Tab[] = params.noRecipes ? ['recents', 'favorites', 'mine'] : ['recents', 'favorites', 'mine', 'recipes'];

  const openFood = (f: FoodItemRow) =>
    router.push({ pathname: '/nutrition/quantite', params: { ...shared, foodId: f.id } });
  const title =
    params.mode === 'pick'
      ? 'Choisir un aliment'
      : `Ajouter${slot ? ` · ${slot === 'custom' ? (params.label ?? 'autre prise') : mealSlotLabels[slot]}` : ''}`;

  return (
    <SportScreen title={title}>
      <TextField
        label="Rechercher un aliment"
        value={q}
        onChangeText={setQ}
        placeholder="riz, yaourt, pomme…"
        autoCorrect={false}
        returnKeyType="search"
      />
      <View className="flex-row flex-wrap gap-s8">
        {params.mode === 'pick' || params.mode === 'plan' ? null : (
          <Button
            label="Photo du repas"
            variant="nutrition"
            size={36}
            onPress={() => router.push({ pathname: '/nutrition/photo', params: shared } as Href)}
          />
        )}
        <Button
          label="Scanner un code-barres"
          variant="nutrition"
          size={36}
          onPress={() => router.push({ pathname: '/nutrition/scanner', params: shared } as Href)}
        />
        <Button
          label="Créer un aliment"
          variant="outline"
          size={36}
          onPress={() => router.push({ pathname: '/nutrition/aliment', params: shared } as Href)}
        />
      </View>
      {q.trim().length >= 2 ? (
        search.isPending ? (
          <ActivityIndicator accessibilityLabel="Recherche en cours" />
        ) : search.isError ? (
          <Text variant="secondary" accessibilityRole="alert">
            La recherche a échoué. Réessaie.
          </Text>
        ) : search.data?.length ? (
          <View className="gap-s8" accessibilityLabel={`${search.data.length} résultats`}>
            {search.data.map((f) => (
              <FoodItem key={f.id} food={f} onPress={() => openFood(f)} />
            ))}
            <Text variant="caption">
              Pas trouvé ? Scanne le produit ou crée l’aliment avec les valeurs de l’étiquette.
            </Text>
          </View>
        ) : (
          <EmptyState title="Aucun aliment trouvé" body="Essaie un autre mot, scanne le produit ou crée l’aliment." />
        )
      ) : (
        <>
          <View className="flex-row flex-wrap gap-s8">
            {tabs.map((t) => (
              <ChoiceChip key={t} label={tabLabels[t]} selected={tab === t} onPress={() => setTab(t)} />
            ))}
          </View>
          {tab === 'recipes' ? <RecipeList shared={shared} /> : <FoodList tab={tab} onPick={openFood} />}
        </>
      )}
    </SportScreen>
  );
}

function FoodItem({ food: f, onPress }: { food: FoodItemRow; onPress: () => void }) {
  return (
    <FoodRow
      title={f.name}
      detail={[f.brand, `pour 100 ${f.basis}`, macroLine(f)].filter(Boolean).join(' · ')}
      badge={<FoodSourceBadge source={f.source_code} />}
      onPress={onPress}
    />
  );
}

function FoodList({ tab, onPick }: { tab: Exclude<Tab, 'recipes'>; onPick: (f: FoodItemRow) => void }) {
  const recents = useRecentIds();
  const favorites = useFavoriteIds();
  const own = useOwnFoods();
  const ids = useMemo(
    () => (tab === 'recents' ? (recents.data ?? []) : tab === 'favorites' ? (favorites.data ?? []) : []),
    [tab, recents.data, favorites.data],
  );
  const foods = useFoods(ids);
  if (tab === 'mine') {
    if (own.isPending) return <ActivityIndicator accessibilityLabel="Chargement de tes aliments" />;
    return own.data?.length ? (
      <View className="gap-s8">
        {own.data.map((f) => (
          <FoodItem key={f.id} food={f} onPress={() => onPick(f)} />
        ))}
      </View>
    ) : (
      <EmptyState title="Aucun aliment personnel" body="Crée un aliment ou scanne un produit : il apparaîtra ici." />
    );
  }
  if (foods.isPending || recents.isPending || favorites.isPending)
    return <ActivityIndicator accessibilityLabel="Chargement" />;
  const byId = new Map((foods.data ?? []).map((f) => [f.id, f]));
  const list = ids.flatMap((id) => (byId.get(id) ? [byId.get(id) as FoodItemRow] : []));
  if (!list.length)
    return (
      <EmptyState
        title={tab === 'recents' ? 'Pas encore de saisie' : 'Aucun favori'}
        body={
          tab === 'recents'
            ? 'Les aliments que tu notes apparaîtront ici.'
            : 'Ajoute une étoile à un aliment pour le retrouver ici.'
        }
      />
    );
  return (
    <View className="gap-s8">
      {list.map((f) => (
        <FoodItem key={f.id} food={f} onPress={() => onPick(f)} />
      ))}
    </View>
  );
}

function RecipeList({ shared }: { shared: Record<string, string> }) {
  const router = useRouter();
  const library = useLibrary();
  if (library.isPending) return <ActivityIndicator accessibilityLabel="Chargement des recettes" />;
  const recipes = [...(library.data?.recipes.values() ?? [])];
  if (!recipes.length)
    return (
      <View className="gap-s8">
        <EmptyState title="Aucune recette" body="Crée une recette pour la noter en une fois." />
        <Button label="Créer une recette" variant="outline" onPress={() => router.push('/nutrition/recettes/nouvelle')} />
      </View>
    );
  return (
    <View className="gap-s8">
      {recipes.map((r) => (
        <FoodRow
          key={r.detail.recipe.id}
          title={r.detail.recipe.name}
          detail={r.nutrition ? `par part · ${macroLine(r.nutrition.perServing)}` : 'Valeurs indisponibles'}
          badge={<FoodSourceBadge source="user" isRecipe />}
          {...(r.nutrition
            ? {
                onPress: () =>
                  router.push({
                    pathname: '/nutrition/quantite',
                    params: { ...shared, recipeId: r.detail.recipe.id },
                  }),
              }
            : {})}
        />
      ))}
    </View>
  );
}
