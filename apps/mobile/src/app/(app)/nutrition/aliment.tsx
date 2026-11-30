import type { FoodItemRow } from '@tandem/api-client';
import { CORE_NUTRIENTS, NUTRIENT_LABELS, NUTRIENT_UNITS, type CoreNutrient } from '@tandem/domain';
import { checkEnergy, energyFromMacros } from '@tandem/nutrition-engine';
import { Button, Card, ChoiceChip, ProvenanceBadge, Text } from '@tandem/ui';
import { foodItemInputSchema } from '@tandem/validation';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { TextField } from '@/components/TextField';
import { nutritionErrorMessage, useNutritionMutation, useOwnFoods } from '@/features/nutrition/hooks';
import { addParams, type AddParams } from '@/features/nutrition/params';
import { useFoodDraft, type FoodDraft } from '@/features/nutrition/pick';
import { firstIssue } from '@/features/profile/components';
import { ErrorText, QueryState, SportScreen } from '@/features/sport/components';
import { parseDecimal, toInput } from '@/features/sport/format';

type Params = AddParams & { id?: string; draft?: string };

const FIELDS: readonly CoreNutrient[] = CORE_NUTRIENTS;

/** Créer ou modifier un aliment personnel ; vérifier un produit scanné avant de l'enregistrer. */
export default function FoodFormScreen() {
  const p = useLocalSearchParams<Params>();
  const own = useOwnFoods();
  const draft = p.draft ? useFoodDraft.getState().draft : null;
  if (p.id) {
    return (
      <SportScreen title="Modifier l’aliment">
        <QueryState query={own} label="tes aliments">
          {(foods) => {
            const f = foods.find((x) => x.id === p.id);
            return f ? <Form params={p} existing={f} draft={null} /> : <Text variant="secondary">Aliment introuvable.</Text>;
          }}
        </QueryState>
      </SportScreen>
    );
  }
  return (
    <SportScreen title={draft?.source === 'off' ? 'Vérifier le produit' : 'Créer un aliment'}>
      <Form params={p} existing={null} draft={draft} />
    </SportScreen>
  );
}

function Form({ params, existing, draft }: { params: Params; existing: FoodItemRow | null; draft: FoodDraft | null }) {
  const router = useRouter();
  const [name, setName] = useState(existing?.name ?? draft?.name ?? '');
  const [brand, setBrand] = useState(existing?.brand ?? draft?.brand ?? '');
  const [basis, setBasis] = useState<'g' | 'ml'>(existing?.basis ?? draft?.basis ?? 'g');
  const [values, setValues] = useState<Record<CoreNutrient, string>>(
    () =>
      Object.fromEntries(
        FIELDS.map((k) => [k, toInput(existing ? existing[k] : (draft?.nutrients?.[k] ?? null), 2)]),
      ) as Record<CoreNutrient, string>,
  );
  const [error, setError] = useState<string | null>(null);
  const parsed = Object.fromEntries(FIELDS.map((k) => [k, parseDecimal(values[k])])) as Record<CoreNutrient, number | null>;
  const check = checkEnergy(parsed);
  const computed = energyFromMacros(parsed);

  const save = useNutritionMutation(async (s, input: Parameters<typeof s.createFood>[0]) =>
    existing ? s.updateFood(existing.id, input) : s.createFood(input),
  );

  const submit = () => {
    setError(null);
    if (FIELDS.some((k) => Number.isNaN(parsed[k]))) {
      setError('Vérifie les valeurs : nombres positifs uniquement (virgule acceptée).');
      return;
    }
    const r = foodItemInputSchema.safeParse({
      source_code: existing?.source_code === 'off' || draft?.source === 'off' ? 'off' : 'user',
      barcode: existing?.barcode ?? draft?.barcode ?? null,
      name,
      brand,
      category: existing?.category ?? null,
      basis,
      density_g_per_ml: existing?.density_g_per_ml ?? null,
      ...parsed,
      micros: existing ? (existing.micros as Record<string, number>) : (draft?.nutrients?.micros ?? {}),
    });
    if (!r.success) {
      setError(firstIssue(r.error));
      return;
    }
    save.mutate(r.data, {
      onSuccess: (food) => {
        useFoodDraft.setState({ draft: null });
        if (existing) router.back();
        else router.replace({ pathname: '/nutrition/quantite', params: { ...addParams(params), foodId: food.id } });
      },
      onError: (e) => setError(nutritionErrorMessage(e)),
    });
  };

  return (
    <>
      {draft?.source === 'off' ? (
        <Card className="gap-s8">
          <ProvenanceBadge kind="declared" source="étiquette, Open Food Facts" />
          <Text variant="secondary">
            Valeurs trouvées pour le code {draft.barcode}. Compare-les à l’étiquette avant d’enregistrer.
          </Text>
          {draft.missing.length ? (
            <Text variant="caption">Valeurs manquantes : {draft.missing.join(', ')}. Complète-les si tu les as.</Text>
          ) : null}
          {draft.perServingOnly ? (
            <Text variant="caption">
              Ce produit n’indique ses valeurs que par portion : saisis les valeurs pour 100 {basis}.
            </Text>
          ) : null}
          <Text variant="caption">Données Open Food Facts, licence ODbL.</Text>
        </Card>
      ) : null}
      <Card className="gap-s12">
        <TextField label="Nom" value={name} onChangeText={setName} maxLength={200} />
        <TextField label="Marque (facultatif)" value={brand} onChangeText={setBrand} maxLength={80} />
        <Text variant="caption">Valeurs pour 100</Text>
        <View className="flex-row gap-s8">
          <ChoiceChip label="100 g" selected={basis === 'g'} onPress={() => setBasis('g')} />
          <ChoiceChip label="100 ml" selected={basis === 'ml'} onPress={() => setBasis('ml')} />
        </View>
        <Text variant="caption">Laisse vide une valeur inconnue : elle ne sera pas comptée comme 0.</Text>
        {FIELDS.map((k) => (
          <TextField
            key={k}
            label={`${NUTRIENT_LABELS[k]} (${NUTRIENT_UNITS[k]})`}
            value={values[k]}
            onChangeText={(t) => setValues({ ...values, [k]: t })}
            keyboardType="decimal-pad"
          />
        ))}
        <View className="gap-s8 rounded-control bg-surface-2 p-s12" accessibilityLiveRegion="polite">
          <Text variant="caption">{check.message}</Text>
          {computed !== null && parsed.energy_kcal === null ? (
            <Button
              label={`Utiliser ${Math.round(computed)} kcal (calculé)`}
              variant="secondary"
              size={36}
              onPress={() => setValues({ ...values, energy_kcal: String(Math.round(computed)) })}
            />
          ) : null}
        </View>
      </Card>
      <ErrorText message={error} />
      <Button label={existing ? 'Enregistrer' : 'Enregistrer l’aliment'} variant="nutrition" loading={save.isPending} onPress={submit} />
    </>
  );
}
