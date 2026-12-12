import { COMPLETABLE_NUTRIENTS, type CompletableNutrient, type FoodCompletion, type FoodEntryRow, type FoodItemRow } from '@tandem/api-client';
import { NUTRIENT_LABELS, NUTRIENT_UNITS } from '@tandem/domain';
import { checkEnergy, energyFromMacros, entrySnapshot, fillMissingNutrients } from '@tandem/nutrition-engine';
import { Button, Card, Text } from '@tandem/ui';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { TextField } from '@/components/TextField';
import { FoodSourceBadge, macroLine } from '@/features/nutrition/components';
import { nutritionErrorMessage, useEntries, useFoods, useNutritionMutation } from '@/features/nutrition/hooks';
import { Chevron } from '@/features/nutrition/journal';
import { asFood } from '@/features/nutrition/model';
import { ErrorText, QueryState, SportScreen } from '@/features/sport/components';
import { parseDecimal } from '@/features/sport/format';
import { useSportContext } from '@/features/sport/hooks';

/** Valeurs principales, signalées dans le journal quand elles manquent. */
const MAIN: readonly CompletableNutrient[] = ['energy_kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g'];
const isMissing = (f: FoodItemRow, k: CompletableNutrient) => f[k] === null || f[k] === undefined;

/**
 * Compléter un aliment dont une valeur manque (demande de Remi du 12/12/2026), depuis
 * « Compléter » du journal ou l'écran de quantité. Seules les valeurs inconnues se saisissent ;
 * elles sont gardées pour les prochaines fois et reportées sur les saisies du journal qui en
 * manquaient.
 */
export default function CompleteFoodScreen() {
  const p = useLocalSearchParams<{ foodId?: string; entryId?: string; date?: string }>();
  const ctx = useSportContext();
  const date = p.date ?? ctx.today;
  const entries = useEntries(date, date);
  const entry = p.entryId ? (entries.data ?? []).find((e) => e.id === p.entryId) : undefined;
  const foodId = p.foodId ?? entry?.food_item_id ?? null;
  const foods = useFoods(foodId ? [foodId] : []);
  const food = foodId ? foods.data?.find((f) => f.id === foodId) : undefined;
  const query = {
    isPending: !ctx.ready || (p.entryId ? entries.isPending : false) || (foodId ? foods.isPending : false),
    isError: entries.isError || foods.isError,
    data: { food: food ?? null, entry: entry ?? null },
    refetch: () => {
      void entries.refetch();
      void foods.refetch();
    },
  };
  return (
    <SportScreen title="Compléter l’aliment">
      <QueryState query={query} label="cet aliment">
        {(d) =>
          d.food ? (
            <Form food={d.food} />
          ) : d.entry?.recipe_id ? (
            <Text variant="secondary">
              « {d.entry.name} » est une recette : complète les aliments qui la composent dans Paramètres › Recettes.
            </Text>
          ) : d.entry ? (
            <OrphanNote entry={d.entry} />
          ) : (
            <Text variant="secondary">Cet aliment n’est plus disponible.</Text>
          )
        }
      </QueryState>
    </SportScreen>
  );
}

function OrphanNote({ entry }: { entry: FoodEntryRow }) {
  return (
    <Text variant="secondary">
      « {entry.name} » n’est plus lié à un aliment (supprimé ou estimé sur photo) : touche la saisie dans le
      journal pour corriger la quantité, ou note-la de nouveau avec un aliment complet.
    </Text>
  );
}

function Form({ food }: { food: FoodItemRow }) {
  const router = useRouter();
  const missing = COMPLETABLE_NUTRIENTS.filter((k) => isMissing(food, k));
  const mainMissing = missing.filter((k) => MAIN.includes(k));
  const otherMissing = missing.filter((k) => !MAIN.includes(k));
  const [values, setValues] = useState<Partial<Record<CompletableNutrient, string>>>({});
  const [others, setOthers] = useState(mainMissing.length === 0);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);

  const parsed = Object.fromEntries(missing.map((k) => [k, parseDecimal(values[k] ?? '')])) as Partial<
    Record<CompletableNutrient, number | null>
  >;
  const merged = Object.fromEntries(
    COMPLETABLE_NUTRIENTS.map((k) => [k, isMissing(food, k) ? (parsed[k] ?? null) : Number(food[k])]),
  ) as Record<CompletableNutrient, number | null>;
  const check = checkEnergy(merged);
  const computed = energyFromMacros(merged);

  const save = useNutritionMutation(async (s, v: FoodCompletion) => {
    const completed = await s.completeFood(food, v);
    // Les saisies qui manquaient de ces valeurs sont recalculées (les autres valeurs restent figées).
    const list = await s.listIncompleteEntriesOf(food.id);
    let updated = 0;
    for (const e of list) {
      const n = fillMissingNutrients(e, asFood(completed));
      if (!n) continue;
      await s.updateEntry(e.id, {
        local_date: e.local_date,
        meal_slot: e.meal_slot,
        meal_label: e.meal_label,
        quantity: Number(e.quantity),
        unit: e.unit,
        portion_label: e.portion_label,
        grams: Number(e.grams),
        ...entrySnapshot(n),
        algorithm_version: e.algorithm_version ?? entrySnapshot(n).algorithm_version,
      });
      updated += 1;
    }
    return updated;
  });

  const submit = () => {
    setError(null);
    if (missing.some((k) => Number.isNaN(parsed[k]))) {
      setError('Vérifie les valeurs : nombres positifs uniquement (virgule acceptée).');
      return;
    }
    const v = Object.fromEntries(
      missing.flatMap((k) => (parsed[k] !== null && parsed[k] !== undefined ? [[k, parsed[k]]] : [])),
    ) as FoodCompletion;
    save.mutate(v, {
      onSuccess: (n) => setDone(n),
      onError: (e) => setError(nutritionErrorMessage(e)),
    });
  };

  const field = (k: CompletableNutrient) => (
    <TextField
      key={k}
      label={`${NUTRIENT_LABELS[k]} (${NUTRIENT_UNITS[k]} pour 100 ${food.basis})`}
      value={values[k] ?? ''}
      onChangeText={(t) => setValues({ ...values, [k]: t })}
      keyboardType="decimal-pad"
      placeholder="inconnu"
    />
  );

  if (done !== null)
    return (
      <Card className="gap-s12">
        <Text variant="heading">C’est noté</Text>
        <Text variant="body" accessibilityLiveRegion="polite">
          Les valeurs de « {food.name} » sont gardées pour les prochaines fois
          {done ? ` et ${done} saisie${done > 1 ? 's' : ''} du journal ${done > 1 ? 'sont' : 'est'} à jour.` : '.'}
        </Text>
        <Button label="Revenir au journal" variant="nutrition" onPress={() => router.back()} />
      </Card>
    );

  return (
    <>
      <Card className="gap-s8">
        <View className="flex-row flex-wrap items-center gap-s8">
          <Text variant="heading" className="flex-1">
            {food.name}
          </Text>
          <FoodSourceBadge source={food.source_code} />
        </View>
        <Text variant="caption">
          {[food.brand, `pour 100 ${food.basis}`, macroLine(food)].filter(Boolean).join(' · ')}
        </Text>
        <Text variant="secondary">
          {missing.length
            ? 'Recopie l’étiquette ou une valeur fiable. Les valeurs connues ne changent pas ; laisse vide ce que tu ne sais pas.'
            : 'Toutes les valeurs de cet aliment sont connues. Mets à jour les saisies du journal qui en manquaient.'}
        </Text>
      </Card>
      {missing.length ? (
        <Card className="gap-s12">
          {mainMissing.length ? (
            <>
              <Text variant="label">Valeurs manquantes</Text>
              {mainMissing.map(field)}
            </>
          ) : null}
          {otherMissing.length ? (
            <>
              <View className="flex-row items-center justify-between">
                <Text variant="label">Autres valeurs inconnues (facultatif)</Text>
                {mainMissing.length ? (
                  <Chevron
                    expanded={others}
                    label={others ? 'Masquer les autres valeurs' : 'Afficher les autres valeurs'}
                    onPress={() => setOthers(!others)}
                  />
                ) : null}
              </View>
              {others ? otherMissing.map(field) : null}
            </>
          ) : null}
          <View className="gap-s8 rounded-control bg-surface-2 p-s12" accessibilityLiveRegion="polite">
            <Text variant="caption">{check.message}</Text>
            {computed !== null && merged.energy_kcal === null ? (
              <Button
                label={`Utiliser ${Math.round(computed)} kcal (calculé)`}
                variant="secondary"
                size={36}
                onPress={() => setValues({ ...values, energy_kcal: String(Math.round(computed)) })}
              />
            ) : null}
          </View>
        </Card>
      ) : null}
      <ErrorText message={error} />
      <Button
        label={missing.length ? 'Enregistrer et garder en mémoire' : 'Mettre à jour mes saisies'}
        variant="nutrition"
        loading={save.isPending}
        onPress={submit}
      />
      {food.owner_user_id ? null : (
        <Text variant="caption">
          Aliment de la base CIQUAL : tes valeurs complètent la base pour toi seul, sans modifier les valeurs
          mesurées.
        </Text>
      )}
    </>
  );
}
