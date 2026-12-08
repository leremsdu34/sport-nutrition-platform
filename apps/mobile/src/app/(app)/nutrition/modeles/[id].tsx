import type { TemplateDetail } from '@tandem/api-client';
import { DAY_CATEGORIES, MEAL_SLOT_ORDER, MEAL_SLOTS, type DayCategory, type MealSlot, type QuantityUnit, type TemplateKind } from '@tandem/domain';
import { sumNutrients } from '@tandem/nutrition-engine';
import { Button, Card, CardHeader, ChoiceChip, Text } from '@tandem/ui';
import { templateInputSchema } from '@tandem/validation';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';

import { TextField } from '@/components/TextField';
import { FoodRow, macroLine } from '@/features/nutrition/components';
import {
  nutritionErrorMessage,
  useDayTypes,
  useLibrary,
  useNutritionMutation,
  useTemplates,
} from '@/features/nutrition/hooks';
import { StarButton } from '@/features/nutrition/journal';
import { dayCategoryLabels, mealSlotLabels } from '@/features/nutrition/labels';
import { lineName, quantityText, storedLineNutrients } from '@/features/nutrition/model';
import { usePick } from '@/features/nutrition/pick';
import { firstIssue } from '@/features/profile/components';
import { ErrorText, QueryState, SportScreen } from '@/features/sport/components';

interface Line {
  key: string;
  id?: string;
  meal_slot: MealSlot;
  meal_label: string | null;
  food_item_id: string | null;
  recipe_id: string | null;
  quantity: number;
  unit: QuantityUnit;
  portion_label: string | null;
  grams: number;
}

let seq = 0;
const nextKey = () => `n${++seq}`;

/** Éditeur de journée type ou de repas type. `journee` / `repas` : nouveau modèle. */
export default function TemplateEditorScreen() {
  // `favori=1` : nouveau repas type ouvert depuis les repas favoris, déjà marqué favori.
  const { id, favori } = useLocalSearchParams<{ id: string; favori?: string }>();
  const templates = useTemplates();
  const isNew = id === 'journee' || id === 'repas';
  return (
    <SportScreen title={isNew ? (id === 'journee' ? 'Nouvelle journée type' : favori ? 'Nouveau repas favori' : 'Nouveau repas type') : 'Modèle'}>
      <QueryState query={templates} label="le modèle">
        {(list) => {
          const t = isNew ? null : list.find((x) => x.template.id === id);
          if (!isNew && !t) return <Text variant="secondary">Modèle introuvable.</Text>;
          return (
            <Editor
              detail={t ?? null}
              kind={t ? t.template.kind : id === 'journee' ? 'day' : 'meal'}
              defaultFavorite={favori === '1'}
            />
          );
        }}
      </QueryState>
    </SportScreen>
  );
}

function Editor({
  detail,
  kind,
  defaultFavorite = false,
}: {
  detail: TemplateDetail | null;
  kind: TemplateKind;
  defaultFavorite?: boolean;
}) {
  const router = useRouter();
  const t = detail?.template;
  const dayTypes = useDayTypes();
  const [name, setName] = useState(t?.name ?? '');
  const [category, setCategory] = useState<DayCategory | null>(t?.category ?? null);
  const [dayTypeId, setDayTypeId] = useState<string | null>(t?.day_type_id ?? null);
  const [slot, setSlot] = useState<MealSlot | null>(t?.meal_slot ?? (kind === 'meal' ? 'breakfast' : null));
  const [favorite, setFavorite] = useState(t?.is_favorite ?? defaultFavorite);
  const [lines, setLines] = useState<Line[]>(
    () =>
      detail?.items.map((i) => ({
        key: i.id,
        id: i.id,
        meal_slot: i.meal_slot,
        meal_label: i.meal_label,
        food_item_id: i.food_item_id,
        recipe_id: i.recipe_id,
        quantity: Number(i.quantity),
        unit: i.unit,
        portion_label: i.portion_label,
        grams: Number(i.grams),
      })) ?? [],
  );
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      const picked = usePick.getState().take();
      if (picked.length)
        setLines((prev) => [
          ...prev,
          ...picked.map((p) => ({
            key: nextKey(),
            meal_slot: ((MEAL_SLOTS as readonly string[]).includes(p.mealSlot ?? '') ? p.mealSlot : 'lunch') as MealSlot,
            meal_label: null,
            food_item_id: p.foodItemId,
            recipe_id: p.recipeId,
            quantity: p.quantity,
            unit: p.unit,
            portion_label: p.portionLabel,
            grams: p.grams,
          })),
        ]);
    }, []),
  );

  const foodIds = useMemo(() => lines.flatMap((l) => (l.food_item_id ? [l.food_item_id] : [])), [lines]);
  const library = useLibrary(foodIds);
  const lib = library.data;
  const save = useNutritionMutation((s, v: Parameters<typeof s.saveTemplate>) => s.saveTemplate(...v));

  const submit = () => {
    setError(null);
    const r = templateInputSchema.safeParse({
      kind,
      name,
      category: kind === 'day' ? category : null,
      day_type_id: kind === 'day' ? dayTypeId : null,
      meal_slot: kind === 'meal' ? slot : null,
      notes: null,
      is_favorite: favorite,
    });
    if (!r.success) {
      setError(firstIssue(r.error));
      return;
    }
    save.mutate(
      [
        t?.id ?? null,
        r.data,
        lines.map((l) => ({
          id: l.id,
          meal_slot: kind === 'meal' ? (slot ?? l.meal_slot) : l.meal_slot,
          meal_label: l.meal_label,
          food_item_id: l.food_item_id,
          recipe_id: l.recipe_id,
          position: 1,
          quantity: l.quantity,
          unit: l.unit,
          portion_label: l.portion_label,
          grams: l.grams,
        })),
      ],
      { onSuccess: () => router.back(), onError: (e) => setError(nutritionErrorMessage(e)) },
    );
  };

  const slots: readonly MealSlot[] = kind === 'meal' ? [slot ?? 'breakfast'] : MEAL_SLOT_ORDER.filter((s) => s !== 'custom');
  const pick = (s: MealSlot) =>
    router.push({ pathname: '/nutrition/ajouter', params: { mode: 'pick', slot: s } });

  return (
    <>
      <Card className="gap-s12">
        <TextField label="Nom" value={name} onChangeText={setName} maxLength={60} placeholder="Veille de sortie longue" />
        {kind === 'day' ? (
          <>
            <Text variant="caption">Catégorie</Text>
            <View className="flex-row flex-wrap gap-s8">
              {DAY_CATEGORIES.map((c) => (
                <ChoiceChip key={c} label={dayCategoryLabels[c]} selected={category === c} onPress={() => setCategory(category === c ? null : c)} />
              ))}
            </View>
            <Text variant="caption">Type de journée associé (objectifs)</Text>
            <View className="flex-row flex-wrap gap-s8">
              {(dayTypes.data ?? []).map((d) => (
                <ChoiceChip key={d.id} label={d.name} selected={dayTypeId === d.id} onPress={() => setDayTypeId(dayTypeId === d.id ? null : d.id)} />
              ))}
            </View>
          </>
        ) : (
          <>
            <Text variant="caption">Repas</Text>
            <View className="flex-row flex-wrap gap-s8">
              {MEAL_SLOT_ORDER.filter((s) => s !== 'custom').map((s) => (
                <ChoiceChip key={s} label={mealSlotLabels[s]} selected={slot === s} onPress={() => setSlot(s)} />
              ))}
            </View>
          </>
        )}
        <View className="flex-row items-center justify-between gap-s8">
          <Text variant="body">{favorite ? 'Dans tes favoris' : 'Favori'}</Text>
          <StarButton on={favorite} label="ce modèle" onPress={() => setFavorite(!favorite)} />
        </View>
      </Card>

      {slots.map((s) => {
        const items = lines.filter((l) => (kind === 'meal' ? true : l.meal_slot === s));
        const total = lib ? sumNutrients(items.flatMap((l) => storedLineNutrients(l, lib.foods, lib.recipes) ?? [])) : null;
        return (
          <Card key={s} className="gap-s8">
            <CardHeader title={mealSlotLabels[s]} right={items.length && total ? `${Math.round(total.energy_kcal ?? 0)} kcal` : undefined} />
            {items.map((l) => (
              <FoodRow
                key={l.key}
                title={lib ? lineName(l, lib.foods, lib.recipes) : '…'}
                detail={[
                  quantityText(l),
                  lib ? (() => {
                    const n = storedLineNutrients(l, lib.foods, lib.recipes);
                    return n ? macroLine(n) : null;
                  })() : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                right={
                  <Button
                    label="Retirer"
                    variant="outline"
                    size={36}
                    onPress={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}
                  />
                }
              />
            ))}
            <Button label="Ajouter" variant="secondary" size={36} accessibilityLabel={`Ajouter au ${mealSlotLabels[s].toLowerCase()}`} onPress={() => pick(s)} />
          </Card>
        );
      })}
      <ErrorText message={error} />
      <Button label="Enregistrer le modèle" variant="nutrition" loading={save.isPending} onPress={submit} />
    </>
  );
}
