import type { FoodItemRow, TemplateDetail } from '@tandem/api-client';
import { sumNutrients } from '@tandem/nutrition-engine';
import { Button, Card, EmptyState, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { macroLine } from '@/features/nutrition/components';
import {
  nutritionErrorMessage,
  useFavoriteIds,
  useFoods,
  useLibrary,
  useNutritionMutation,
  useTemplates,
} from '@/features/nutrition/hooks';
import { mealSlotLabels } from '@/features/nutrition/labels';
import { lineName, storedLineNutrients, type RecipeBookEntry } from '@/features/nutrition/model';
import { ErrorText, QueryState, SportScreen } from '@/features/sport/components';

/**
 * Repas favoris (paramètres Nutrition) : les repas enregistrés pour être notés en une fois, et
 * les aliments étoilés. Ajouter, modifier, supprimer.
 */
export default function FavoritesScreen() {
  const router = useRouter();
  const templates = useTemplates();
  const meals = useMemo(
    () => (templates.data ?? []).filter((t) => t.template.kind === 'meal'),
    [templates.data],
  );
  const foodIds = useMemo(
    () => meals.flatMap((m) => m.items.flatMap((i) => (i.food_item_id ? [i.food_item_id] : []))),
    [meals],
  );
  const library = useLibrary(foodIds);
  const query = {
    isPending: templates.isPending || library.isPending,
    isError: templates.isError || library.isError,
    data: templates.data && library.data ? library.data : undefined,
    refetch: () => {
      void templates.refetch();
      library.refetch();
    },
  };
  return (
    <SportScreen
      title="Repas favoris"
      intro="Tes repas habituels, à noter en une fois avec le « + » d’un repas (onglet Repas)."
    >
      <Button
        label="Nouveau repas favori"
        variant="nutrition"
        size={36}
        onPress={() =>
          router.push({ pathname: '/nutrition/modeles/[id]', params: { id: 'repas', favori: '1' } })
        }
      />
      <QueryState query={query} label="tes repas favoris">
        {(lib) =>
          meals.length ? (
            <View className="gap-s8">
              {meals.map((m) => (
                <MealFavoriteCard
                  key={m.template.id}
                  t={m}
                  foods={lib.foods}
                  recipes={lib.recipes}
                />
              ))}
            </View>
          ) : (
            <EmptyState
              title="Aucun repas favori"
              body="Crée-en un ici, ou note un repas dans ton journal, touche son nom puis « Enregistrer en repas favori »."
            />
          )
        }
      </QueryState>
      <FoodFavorites />
    </SportScreen>
  );
}

function MealFavoriteCard({
  t,
  foods,
  recipes,
}: {
  t: TemplateDetail;
  foods: Map<string, FoodItemRow>;
  recipes: Map<string, RecipeBookEntry>;
}) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const remove = useNutritionMutation((s, id: string) => s.deleteTemplate(id));
  const tpl = t.template;
  const total = sumNutrients(t.items.flatMap((i) => storedLineNutrients(i, foods, recipes) ?? []));
  const names = t.items
    .map((i) => lineName(i, foods, recipes))
    .filter(Boolean)
    .join(', ');
  return (
    <Card className="gap-s8">
      <View className="gap-s4">
        <Text variant="heading">
          {tpl.is_favorite ? '★ ' : ''}
          {tpl.name}
        </Text>
        <Text variant="caption">
          {[tpl.meal_slot ? mealSlotLabels[tpl.meal_slot] : null, names || 'Aucun aliment']
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {t.items.length ? <Text variant="caption">{macroLine(total)}</Text> : null}
      </View>
      {confirm ? (
        <View className="gap-s8 rounded-control bg-surface-2 p-s8">
          <Text variant="caption">
            Supprimer « {tpl.name} » ? Les repas déjà notés restent dans ton journal.
          </Text>
          <View className="flex-row flex-wrap gap-s8">
            <Button
              label="Supprimer"
              variant="secondary"
              size={36}
              loading={remove.isPending}
              accessibilityLabel={`Confirmer la suppression de ${tpl.name}`}
              onPress={() => remove.mutate(tpl.id)}
            />
            <Button label="Annuler" variant="outline" size={36} onPress={() => setConfirm(false)} />
          </View>
        </View>
      ) : (
        <View className="flex-row flex-wrap gap-s8">
          <Button
            label="Modifier"
            variant="outline"
            size={36}
            accessibilityLabel={`Modifier ${tpl.name}`}
            onPress={() =>
              router.push({ pathname: '/nutrition/modeles/[id]', params: { id: tpl.id } })
            }
          />
          <Button
            label="Supprimer"
            variant="outline"
            size={36}
            accessibilityLabel={`Supprimer ${tpl.name}`}
            onPress={() => setConfirm(true)}
          />
        </View>
      )}
      <ErrorText message={remove.isError ? nutritionErrorMessage(remove.error) : null} />
    </Card>
  );
}

/** Aliments étoilés (favoris) : on peut les retirer ; l'étoile s'ajoute depuis la saisie d'un aliment. */
function FoodFavorites() {
  const ids = useFavoriteIds();
  const foods = useFoods(ids.data ?? []);
  const unstar = useNutritionMutation((s, id: string) => s.setFavorite(id, false));
  const byId = new Map((foods.data ?? []).map((f) => [f.id, f]));
  const list = (ids.data ?? []).flatMap((id) =>
    byId.get(id) ? [byId.get(id) as FoodItemRow] : [],
  );
  return (
    <View className="gap-s8">
      <Text variant="heading" accessibilityRole="header">
        Aliments favoris
      </Text>
      {ids.isPending || foods.isPending ? (
        <ActivityIndicator accessibilityLabel="Chargement des aliments favoris" />
      ) : list.length ? (
        list.map((f) => (
          <View
            key={f.id}
            className="min-h-touch flex-row items-center gap-s12 rounded-control bg-surface-2 px-s12 py-s8"
          >
            <View className="flex-1 gap-s4">
              <Text variant="body">{f.name}</Text>
              <Text variant="caption">
                {[f.brand, `pour 100 ${f.basis}`, macroLine(f)].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Button
              label="Retirer"
              variant="outline"
              size={36}
              accessibilityLabel={`Retirer ${f.name} des favoris`}
              onPress={() => unstar.mutate(f.id)}
            />
          </View>
        ))
      ) : (
        <Text variant="secondary">
          Aucun aliment favori. Ajoute une étoile à un aliment au moment de le noter.
        </Text>
      )}
      <ErrorText message={unstar.isError ? nutritionErrorMessage(unstar.error) : null} />
    </View>
  );
}
