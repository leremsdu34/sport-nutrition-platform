import { Button, EmptyState } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { FoodRow, macroLine } from '@/features/nutrition/components';
import { nutritionErrorMessage, useLibrary, useNutritionMutation } from '@/features/nutrition/hooks';
import { ErrorText, QueryState, SportScreen } from '@/features/sport/components';

/** Recettes (cahier § 7.4) : valeurs par part et pour 100 g, calculées par le moteur. */
export default function RecipesScreen() {
  const router = useRouter();
  const library = useLibrary();
  const [error, setError] = useState<string | null>(null);
  const duplicate = useNutritionMutation((s, id: string) => s.duplicateRecipe(id));
  const favorite = useNutritionMutation((s, v: { id: string; on: boolean }) => s.setRecipeFavorite(v.id, v.on));
  const onError = (e: unknown) => setError(nutritionErrorMessage(e));
  return (
    <SportScreen title="Recettes">
      <Button label="Créer une recette" variant="nutrition" onPress={() => router.push('/nutrition/recettes/nouvelle')} />
      <ErrorText message={error} />
      <QueryState query={library} label="tes recettes">
        {(lib) => {
          const list = [...lib.recipes.values()];
          if (!list.length)
            return <EmptyState title="Aucune recette" body="Une recette se note ensuite en une fois, par part ou au poids." />;
          return (
            <View className="gap-s8">
              {list.map(({ detail: { recipe, ingredients }, nutrition }) => (
                <View key={recipe.id} className="gap-s4">
                  <FoodRow
                    title={`${recipe.is_favorite ? '★ ' : ''}${recipe.name}`}
                    detail={[
                      `${ingredients.length} ingrédient${ingredients.length > 1 ? 's' : ''}`,
                      `${Number(recipe.servings)} part${Number(recipe.servings) > 1 ? 's' : ''}`,
                      nutrition ? `par part ${macroLine(nutrition.perServing)}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    onPress={() => router.push({ pathname: '/nutrition/recettes/[id]', params: { id: recipe.id } })}
                  />
                  <View className="flex-row flex-wrap gap-s8">
                    <Button
                      label={recipe.is_favorite ? 'Retirer des favoris' : 'Favori'}
                      variant="outline"
                      size={36}
                      accessibilityLabel={`${recipe.is_favorite ? 'Retirer des favoris' : 'Mettre en favori'} : ${recipe.name}`}
                      onPress={() => favorite.mutate({ id: recipe.id, on: !recipe.is_favorite }, { onError })}
                    />
                    <Button
                      label="Dupliquer"
                      variant="outline"
                      size={36}
                      accessibilityLabel={`Dupliquer ${recipe.name}`}
                      onPress={() =>
                        duplicate.mutate(recipe.id, {
                          onSuccess: (id) => router.push({ pathname: '/nutrition/recettes/[id]', params: { id } }),
                          onError,
                        })
                      }
                    />
                  </View>
                </View>
              ))}
            </View>
          );
        }}
      </QueryState>
    </SportScreen>
  );
}
