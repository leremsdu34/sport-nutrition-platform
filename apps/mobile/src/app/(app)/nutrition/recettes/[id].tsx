import type { FoodItemRow, RecipeDetail } from '@tandem/api-client';
import type { QuantityUnit } from '@tandem/domain';
import { computeRecipe, foodLineNutrients, RECIPE_ALGORITHM } from '@tandem/nutrition-engine';
import { Button, Card, CardHeader, ProvenanceBadge, Text } from '@tandem/ui';
import { recipeInputSchema } from '@tandem/validation';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';

import { TextField } from '@/components/TextField';
import { FoodRow, NutrientTable, macroLine } from '@/features/nutrition/components';
import { nutritionErrorMessage, useFoods, useLibrary, useNutritionMutation } from '@/features/nutrition/hooks';
import { asFood, quantityText } from '@/features/nutrition/model';
import { usePick } from '@/features/nutrition/pick';
import { firstIssue } from '@/features/profile/components';
import { ErrorText, QueryState, SportScreen } from '@/features/sport/components';
import { parseDecimal, toInput } from '@/features/sport/format';

interface Ingredient {
  key: string;
  id?: string;
  food_item_id: string;
  quantity: number;
  unit: QuantityUnit;
  portion_label: string | null;
  grams: number;
}

let seq = 0;
const nextKey = () => `n${++seq}`;

/** Éditeur de recette : ingrédients, parts, poids cuit ; valeurs recalculées à chaque modification. */
export default function RecipeEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const library = useLibrary();
  const isNew = id === 'nouvelle';
  return (
    <SportScreen title={isNew ? 'Nouvelle recette' : 'Recette'}>
      <QueryState query={library} label="la recette">
        {(lib) => {
          const entry = isNew ? null : lib.recipes.get(id);
          if (!isNew && !entry) return <Text variant="secondary">Recette introuvable.</Text>;
          return <Editor detail={entry?.detail ?? null} />;
        }}
      </QueryState>
    </SportScreen>
  );
}

function Editor({ detail }: { detail: RecipeDetail | null }) {
  const router = useRouter();
  const r = detail?.recipe;
  const [name, setName] = useState(r?.name ?? '');
  const [servings, setServings] = useState(toInput(r ? Number(r.servings) : 1));
  const [cooked, setCooked] = useState(toInput(r?.cooked_weight_g ?? null, 0));
  const [notes, setNotes] = useState(r?.notes ?? '');
  const [items, setItems] = useState<Ingredient[]>(
    () =>
      detail?.ingredients.map((i) => ({
        key: i.id,
        id: i.id,
        food_item_id: i.food_item_id,
        quantity: Number(i.quantity),
        unit: i.unit,
        portion_label: i.portion_label,
        grams: Number(i.grams),
      })) ?? [],
  );
  const [error, setError] = useState<string | null>(null);

  // Ingrédient choisi dans la recherche : repris au retour sur l'éditeur.
  useFocusEffect(
    useCallback(() => {
      const picked = usePick.getState().take().filter((p) => p.foodItemId);
      if (picked.length)
        setItems((prev) => [
          ...prev,
          ...picked.map((p) => ({
            key: nextKey(),
            food_item_id: p.foodItemId as string,
            quantity: p.quantity,
            unit: p.unit === 'serving' ? ('g' as const) : p.unit,
            portion_label: p.portionLabel,
            grams: p.grams,
          })),
        ]);
    }, []),
  );

  const ids = useMemo(() => items.map((i) => i.food_item_id), [items]);
  const foods = useFoods(ids);
  const byId = new Map<string, FoodItemRow>((foods.data ?? []).map((f) => [f.id, f]));
  const nServings = parseDecimal(servings);
  const nCooked = parseDecimal(cooked);
  const usable = items.filter((i) => byId.has(i.food_item_id));
  const result =
    usable.length && nServings && nServings > 0
      ? computeRecipe({
          ingredients: usable.map((i) => ({ food: asFood(byId.get(i.food_item_id) as FoodItemRow), grams: i.grams })),
          servings: nServings,
          cookedWeightG: nCooked && nCooked > 0 ? nCooked : null,
        })
      : null;

  const save = useNutritionMutation((s, v: Parameters<typeof s.saveRecipe>) => s.saveRecipe(...v));
  const remove = useNutritionMutation((s, rid: string) => s.deleteRecipe(rid));

  const submit = () => {
    setError(null);
    const input = recipeInputSchema.safeParse({
      name,
      servings: nServings,
      cooked_weight_g: nCooked,
      notes,
      is_favorite: r?.is_favorite ?? false,
    });
    if (!input.success) {
      setError(firstIssue(input.error));
      return;
    }
    if (!items.length) {
      setError('Ajoute au moins un ingrédient.');
      return;
    }
    save.mutate(
      [
        r?.id ?? null,
        input.data,
        items.map((i) => ({
          id: i.id,
          food_item_id: i.food_item_id,
          quantity: i.quantity,
          unit: i.unit,
          portion_label: i.portion_label,
          grams: i.grams,
          position: 1,
        })),
      ],
      { onSuccess: () => router.back(), onError: (e) => setError(nutritionErrorMessage(e)) },
    );
  };

  const setQuantity = (key: string, text: string) => {
    const q = parseDecimal(text);
    setItems((prev) =>
      prev.map((i) =>
        i.key === key && q && q > 0 ? { ...i, grams: Math.round((i.grams / i.quantity) * q * 10) / 10, quantity: q } : i,
      ),
    );
  };

  return (
    <>
      <Card className="gap-s12">
        <TextField label="Nom" value={name} onChangeText={setName} maxLength={80} />
        <View className="gap-s12 md:flex-row">
          <View className="flex-1">
            <TextField label="Nombre de parts" value={servings} onChangeText={setServings} keyboardType="decimal-pad" />
          </View>
          <View className="flex-1">
            <TextField
              label="Poids cuit total (g, facultatif)"
              value={cooked}
              onChangeText={setCooked}
              keyboardType="decimal-pad"
            />
          </View>
        </View>
        <Text variant="caption">
          Le poids cuit tient compte de l’eau perdue ou absorbée à la cuisson : pèse le plat fini si tu peux.
        </Text>
        <TextField label="Notes (facultatif)" value={notes} onChangeText={setNotes} multiline maxLength={2000} />
      </Card>

      <Card className="gap-s8">
        <CardHeader title="Ingrédients" right={`${items.length}`} />
        {items.map((i) => {
          const f = byId.get(i.food_item_id);
          return (
            <View key={i.key} className="gap-s4">
              <FoodRow
                title={f?.name ?? 'Aliment indisponible'}
                detail={`${quantityText({ ...i })}${f ? ` · ${macroLine(foodLineNutrients(asFood(f), i.grams))}` : ''}`}
                right={
                  <Button
                    label="Retirer"
                    variant="outline"
                    size={36}
                    accessibilityLabel={`Retirer ${f?.name ?? 'cet ingrédient'}`}
                    onPress={() => setItems((prev) => prev.filter((x) => x.key !== i.key))}
                  />
                }
              />
              <TextField
                label={`Quantité (${i.unit === 'portion' ? (i.portion_label ?? 'portion') : i.unit})`}
                defaultValue={toInput(i.quantity)}
                onChangeText={(t) => setQuantity(i.key, t)}
                keyboardType="decimal-pad"
              />
            </View>
          );
        })}
        <Button
          label="Ajouter un ingrédient"
          variant="secondary"
          onPress={() => router.push({ pathname: '/nutrition/ajouter', params: { mode: 'pick', noRecipes: '1' } })}
        />
      </Card>

      {result ? (
        <Card className="gap-s12">
          <CardHeader
            title="Valeurs"
            right={<ProvenanceBadge kind="computed" source={`${RECIPE_ALGORITHM.id} v${RECIPE_ALGORITHM.version}`} />}
          />
          <Text variant="body">
            Par part ({Math.round(result.value.servingWeightG)} g) : {macroLine(result.value.perServing)}
          </Text>
          <Text variant="caption">
            Poids cru {Math.round(result.value.rawWeightG)} g
            {result.value.yieldFactor !== null
              ? ` · poids cuit ${Math.round(result.value.weightG)} g (rendement ${Math.round(result.value.yieldFactor * 100)} %)`
              : ''}
          </Text>
          {result.warnings.map((w) => (
            <Text key={w.code} variant="caption">
              {w.message}
            </Text>
          ))}
          {result.value.per100g ? <NutrientTable title="Pour 100 g" values={result.value.per100g} showMicros={false} /> : null}
        </Card>
      ) : null}

      <ErrorText message={error} />
      <Button label="Enregistrer la recette" variant="nutrition" loading={save.isPending} onPress={submit} />
      {r ? (
        <Button
          label="Supprimer la recette"
          variant="outline"
          loading={remove.isPending}
          onPress={() =>
            remove.mutate(r.id, { onSuccess: () => router.back(), onError: (e) => setError(nutritionErrorMessage(e)) })
          }
        />
      ) : null}
    </>
  );
}
