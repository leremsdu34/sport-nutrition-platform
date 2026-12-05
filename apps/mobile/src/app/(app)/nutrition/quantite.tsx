import type { FoodEntryRow } from '@tandem/api-client';
import { MEAL_SLOT_ORDER, MEAL_SLOTS, type MealSlot, type QuantityUnit } from '@tandem/domain';
import { entryNutrients, entrySnapshot, multiplyNutrients } from '@tandem/nutrition-engine';
import { Button, Card, ChoiceChip, Text } from '@tandem/ui';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { TextField } from '@/components/TextField';
import { FoodSourceBadge, NutrientTable } from '@/features/nutrition/components';
import {
  nutritionErrorMessage,
  useEntries,
  useFavoriteIds,
  useFoods,
  useFoodSources,
  useLibrary,
  useNutritionMutation,
  usePortions,
} from '@/features/nutrition/hooks';
import { mealSlotLabels, unitLabels } from '@/features/nutrition/labels';
import {
  entryInput,
  entryUpdate,
  lineInput,
  resolveLine,
  sourceName,
  unitsFor,
  type LineSource,
} from '@/features/nutrition/model';
import type { AddParams } from '@/features/nutrition/params';
import { usePick } from '@/features/nutrition/pick';
import { ErrorText, QueryState, SportScreen } from '@/features/sport/components';
import { parseDecimal, toInput } from '@/features/sport/format';
import { useSportContext } from '@/features/sport/hooks';

type Params = AddParams & { foodId?: string; recipeId?: string; entryId?: string };

/** Quantité d'un aliment ou d'une recette, valeurs calculées, puis ajout ou modification. */
export default function QuantityScreen() {
  const p = useLocalSearchParams<Params>();
  const ctx = useSportContext();
  const date = p.date ?? ctx.today;
  const entries = useEntries(date, date);
  const entry = p.entryId ? (entries.data ?? []).find((e) => e.id === p.entryId) : undefined;
  const foodId = p.foodId ?? entry?.food_item_id ?? null;
  const recipeId = p.recipeId ?? entry?.recipe_id ?? null;
  const foods = useFoods(foodId ? [foodId] : []);
  const portions = usePortions(foodId ? [foodId] : []);
  const library = useLibrary();

  const source = useMemo<LineSource | null>(() => {
    if (foodId) {
      const food = foods.data?.find((f) => f.id === foodId);
      return food ? { kind: 'food', food, portions: portions.data ?? [] } : null;
    }
    const r = recipeId ? library.data?.recipes.get(recipeId) : undefined;
    return r ? { kind: 'recipe', recipe: r } : null;
  }, [foodId, recipeId, foods.data, portions.data, library.data]);

  const query = {
    isPending:
      (p.entryId ? entries.isPending : false) ||
      (foodId ? foods.isPending || portions.isPending : library.isPending),
    isError: entries.isError || foods.isError || library.isError,
    data: p.entryId && !entries.isPending && !entry ? undefined : { source, entry: entry ?? null },
    refetch: () => {
      void entries.refetch();
      void foods.refetch();
      library.refetch();
    },
  };
  return (
    <SportScreen title={source ? sourceName(source) : (entry?.name ?? 'Quantité')}>
      <QueryState query={query} label="cet aliment">
        {(d) =>
          d.source ? (
            <Editor source={d.source} entry={d.entry} params={p} date={date} />
          ) : d.entry ? (
            <OrphanEntry entry={d.entry} />
          ) : (
            <Text variant="secondary">Cet aliment n’est plus disponible.</Text>
          )
        }
      </QueryState>
    </SportScreen>
  );
}

function defaultQuantity(s: LineSource): { quantity: number; unit: QuantityUnit; portion: string | null } {
  if (s.kind === 'recipe') return { quantity: 1, unit: 'serving', portion: null };
  const first = s.portions[0];
  if (first) return { quantity: 1, unit: 'portion', portion: first.label };
  return { quantity: 100, unit: s.food.basis, portion: null };
}

function Editor({
  source,
  entry,
  params,
  date,
}: {
  source: LineSource;
  entry: FoodEntryRow | null;
  params: Params;
  date: string;
}) {
  const router = useRouter();
  const mode = params.mode ?? 'journal';
  const init = entry
    ? { quantity: Number(entry.quantity), unit: entry.unit, portion: entry.portion_label }
    : defaultQuantity(source);
  const [qText, setQText] = useState(toInput(init.quantity));
  const [unit, setUnit] = useState<QuantityUnit>(init.unit);
  const [portion, setPortion] = useState<string | null>(init.portion);
  const initialSlot = (entry?.meal_slot ??
    ((MEAL_SLOTS as readonly string[]).includes(params.slot ?? '') ? params.slot : 'lunch')) as MealSlot;
  const [slot, setSlot] = useState<MealSlot>(initialSlot);
  const [label, setLabel] = useState(entry?.meal_label ?? params.label ?? '');
  const [error, setError] = useState<string | null>(null);


  const quantity = parseDecimal(qText);
  const resolved = quantity && quantity > 0 ? resolveLine(source, quantity, unit, portion) : null;
  const units = unitsFor(source);

  const add = useNutritionMutation((s, input: Parameters<typeof s.addEntries>[0]) => s.addEntries(input));
  const update = useNutritionMutation((s, v: { id: string; input: Parameters<typeof s.updateEntry>[1] }) =>
    s.updateEntry(v.id, v.input),
  );
  const remove = useNutritionMutation((s, id: string) => s.deleteEntry(id));
  const plan = useNutritionMutation((s, input: Parameters<typeof s.addPlanItem>[1]) => s.addPlanItem(date, input));
  const pending = add.isPending || update.isPending || remove.isPending || plan.isPending;

  const back = () => (router.canDismiss() ? router.dismissTo('/nutrition') : router.back());
  const fail = (e: unknown) => setError(nutritionErrorMessage(e));

  const save = () => {
    setError(null);
    if (!quantity || quantity <= 0 || !resolved) {
      setError('Indique une quantité positive.');
      return;
    }
    if (slot === 'custom' && !label.trim()) {
      setError('Donne un nom à cette prise (ex. « Collation 16 h »).');
      return;
    }
    const line = { quantity, unit, portionLabel: portion, resolved };
    const meal = { date, slot, label: slot === 'custom' ? label.trim() : null };
    if (mode === 'pick') {
      usePick.getState().push({
        foodItemId: source.kind === 'food' ? source.food.id : null,
        recipeId: source.kind === 'recipe' ? source.recipe.detail.recipe.id : null,
        quantity,
        unit,
        portionLabel: unit === 'portion' ? portion : null,
        grams: resolved.grams,
        mealSlot: params.slot ?? null,
      });
      router.dismiss(2);
      return;
    }
    if (mode === 'plan') {
      plan.mutate(lineInput(source, { ...line, grams: resolved.grams }, meal), {
        onSuccess: () => router.dismiss(2),
        onError: fail,
      });
      return;
    }
    const input = entryInput(source, line, meal);
    if (entry) {
      update.mutate({ id: entry.id, input: entryUpdate(input) }, { onSuccess: back, onError: fail });
    } else {
      add.mutate([input], { onSuccess: back, onError: fail });
    }
  };

  return (
    <>
      <SourceCard source={source} />
      <Card className="gap-s12">
        <TextField
          label={`Quantité (${unit === 'portion' ? (portion ?? 'portion') : unitLabels[unit]})`}
          value={qText}
          onChangeText={setQText}
          keyboardType="decimal-pad"
        />
        <View className="flex-row flex-wrap gap-s8" accessibilityLabel="Unité">
          {units.map((u) => (
            <ChoiceChip
              key={u}
              label={unitLabels[u]}
              selected={unit === u}
              onPress={() => {
                setUnit(u);
                if (u === 'portion' && source.kind === 'food') setPortion(portion ?? source.portions[0]?.label ?? null);
              }}
            />
          ))}
        </View>
        {unit === 'portion' && source.kind === 'food' ? (
          <View className="flex-row flex-wrap gap-s8" accessibilityLabel="Portion">
            {source.portions.map((po) => (
              <ChoiceChip
                key={po.id}
                label={`${po.label} (${Math.round(Number(po.grams))} ${source.food.basis})`}
                selected={portion === po.label}
                onPress={() => setPortion(po.label)}
              />
            ))}
          </View>
        ) : null}
        {resolved?.warnings.map((w) => (
          <Text key={w} variant="caption">
            {w}
          </Text>
        ))}
        {mode !== 'pick' ? (
          <>
            <Text variant="caption">Repas</Text>
            <View className="flex-row flex-wrap gap-s8">
              {MEAL_SLOT_ORDER.map((m) => (
                <ChoiceChip key={m} label={mealSlotLabels[m]} selected={slot === m} onPress={() => setSlot(m)} />
              ))}
            </View>
            {slot === 'custom' ? (
              <TextField label="Nom de la prise" value={label} onChangeText={setLabel} maxLength={40} placeholder="Collation 16 h" />
            ) : null}
          </>
        ) : null}
      </Card>
      <Card className="gap-s12">
        {resolved?.nutrients ? (
          <NutrientTable
            title={`Pour ${Math.round(resolved.grams)} ${source.kind === 'food' ? source.food.basis : 'g'}`}
            values={resolved.nutrients}
          />
        ) : (
          <Text variant="secondary">Indique une quantité pour voir les valeurs.</Text>
        )}
      </Card>
      <ErrorText message={error} />
      <Button
        label={
          mode === 'pick' ? 'Choisir' : mode === 'plan' ? 'Prévoir ce repas' : entry ? 'Enregistrer' : 'Ajouter au journal'
        }
        variant="nutrition"
        loading={pending}
        onPress={save}
      />
      {entry ? (
        <Button
          label="Retirer du journal"
          variant="outline"
          onPress={() => remove.mutate(entry.id, { onSuccess: back, onError: fail })}
        />
      ) : null}
      {source.kind === 'food' ? <PortionEditor foodId={source.food.id} basis={source.food.basis} /> : null}
    </>
  );
}

/** Aliment ou recette : provenance, licence, favori, valeurs pour 100. */
function SourceCard({ source }: { source: LineSource }) {
  const router = useRouter();
  const sources = useFoodSources();
  const favorites = useFavoriteIds();
  const toggle = useNutritionMutation((s, v: { id: string; on: boolean }) => s.setFavorite(v.id, v.on));
  if (source.kind === 'recipe') {
    const n = source.recipe.nutrition;
    return (
      <Card className="gap-s8">
        <FoodSourceBadge source="user" isRecipe />
        <Text variant="caption">
          Recette : {Number(source.recipe.detail.recipe.servings)} part
          {Number(source.recipe.detail.recipe.servings) > 1 ? 's' : ''}
          {n ? `, ${Math.round(n.servingWeightG)} g par part` : ''}.
        </Text>
      </Card>
    );
  }
  const f = source.food;
  const meta = sources.data?.find((s) => s.code === f.source_code);
  const fav = (favorites.data ?? []).includes(f.id);
  return (
    <Card className="gap-s8">
      <View className="flex-row flex-wrap items-center gap-s8">
        <FoodSourceBadge source={f.source_code} />
        {f.confidence !== null && f.source_code === 'ciqual' ? (
          <Text variant="caption">Confiance {Math.round(Number(f.confidence) * 100)} %</Text>
        ) : null}
      </View>
      {f.brand ? <Text variant="secondary">{f.brand}</Text> : null}
      {f.category ? <Text variant="caption">{f.category}</Text> : null}
      {meta && f.source_code !== 'user' ? (
        <Text variant="caption">
          {meta.attribution} ({meta.license}).
          {f.source_code === 'off' ? ' Valeurs de l’étiquette.' : ''}
        </Text>
      ) : null}
      {f.owner_user_id ? (
        <Button
          label="Modifier les valeurs"
          variant="outline"
          size={36}
          onPress={() => router.push({ pathname: '/nutrition/aliment', params: { id: f.id } })}
        />
      ) : null}
      <Button
        label={fav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
        variant="outline"
        size={36}
        loading={toggle.isPending}
        onPress={() => toggle.mutate({ id: f.id, on: !fav })}
      />
    </Card>
  );
}

function PortionEditor({ foodId, basis }: { foodId: string; basis: 'g' | 'ml' }) {
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [gText, setGText] = useState('');
  const add = useNutritionMutation((s, v: { label: string; grams: number }) =>
    s.addPortion({ food_item_id: foodId, label: v.label, grams: v.grams }),
  );
  const g = parseDecimal(gText);
  if (!open)
    return <Button label="Enregistrer une portion" variant="secondary" size={36} onPress={() => setOpen(true)} />;
  return (
    <Card className="gap-s8">
      <TextField label="Nom de la portion" value={label} onChangeText={setLabel} placeholder="1 bol" maxLength={40} />
      <TextField label={`Poids (${basis})`} value={gText} onChangeText={setGText} keyboardType="decimal-pad" />
      <ErrorText message={add.isError ? 'Portion non enregistrée. Vérifie le nom et le poids.' : null} />
      <Button
        label="Enregistrer la portion"
        variant="secondary"
        disabled={!label.trim() || !g || g <= 0}
        loading={add.isPending}
        onPress={() =>
          add.mutate(
            { label: label.trim(), grams: g as number },
            {
              onSuccess: () => {
                setOpen(false);
                setLabel('');
                setGText('');
              },
            },
          )
        }
      />
    </Card>
  );
}

/** Saisie dont l'aliment a disparu : on peut encore ajuster la quantité (valeurs figées remises à l'échelle). */
function OrphanEntry({ entry }: { entry: FoodEntryRow }) {
  const router = useRouter();
  const [gText, setGText] = useState(toInput(Number(entry.grams)));
  const update = useNutritionMutation((s, grams: number) => {
    const scaled = multiplyNutrients(entryNutrients(entry), grams / Number(entry.grams));
    return s.updateEntry(entry.id, {
      local_date: entry.local_date,
      meal_slot: entry.meal_slot,
      meal_label: entry.meal_label,
      quantity: grams,
      unit: 'g',
      portion_label: null,
      grams,
      ...entrySnapshot(scaled),
    });
  });
  const remove = useNutritionMutation((s, id: string) => s.deleteEntry(id));
  const g = parseDecimal(gText);
  return (
    <Card className="gap-s12">
      <Text variant="secondary">
        L’aliment d’origine a été supprimé. Les valeurs notées sont conservées et suivent la quantité.
      </Text>
      <TextField label="Quantité (g)" value={gText} onChangeText={setGText} keyboardType="decimal-pad" />
      <NutrientTable title="Valeurs notées" values={entryNutrients(entry)} />
      <Button
        label="Enregistrer"
        variant="nutrition"
        disabled={!g || g <= 0}
        loading={update.isPending}
        onPress={() => update.mutate(g as number, { onSuccess: () => router.back() })}
      />
      <Button label="Retirer du journal" variant="outline" onPress={() => remove.mutate(entry.id, { onSuccess: () => router.back() })} />
    </Card>
  );
}
