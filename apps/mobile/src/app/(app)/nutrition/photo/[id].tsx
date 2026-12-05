import type { FoodItemRow, MealPhotoAnalysisRow } from '@tandem/api-client';
import {
  confidenceLabel,
  MEAL_SLOT_ORDER,
  photoRetained,
  quantityChoices,
  type MealSlot,
} from '@tandem/domain';
import { parseMealPhotoItems } from '@tandem/validation';
import { Button, Card, CardHeader, ChoiceChip, EmptyState, ProvenanceBadge, Text, Toggle } from '@tandem/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { TextField } from '@/components/TextField';
import { photoStatusLabels } from '@/features/meal-photo/labels';
import {
  useAnalysis,
  useMealPhotoMutation,
  usePhotoUrl,
} from '@/features/meal-photo/hooks';
import {
  candidateName,
  initialLines,
  lineBasis,
  lineFood,
  lineFoodIds,
  lineFoodName,
  lineNutrients,
  manualLine,
  mealTotals,
  type ReviewLine,
} from '@/features/meal-photo/review';
import { FoodRow, FoodSourceBadge, NutrientTable, macroLine } from '@/features/nutrition/components';
import { nutritionErrorMessage, useEntries, useNutritionService } from '@/features/nutrition/hooks';
import { mealSlotLabels } from '@/features/nutrition/labels';
import { entryInput } from '@/features/nutrition/model';
import { usePick } from '@/features/nutrition/pick';
import { ErrorText, QueryState, SportScreen } from '@/features/sport/components';
import { isoToFr } from '@/features/sport/labels';
import { parseDecimal } from '@/features/sport/format';

/** Correction et validation d'une photo de repas, ou rappel d'une photo déjà traitée. */
export default function MealPhotoReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const analysis = useAnalysis(id);
  const query = {
    isPending: analysis.isPending,
    isError: analysis.isError,
    data: analysis.data ?? undefined,
    refetch: () => void analysis.refetch(),
  };
  return (
    <SportScreen title="Photo du repas">
      <QueryState query={query} label="cette photo">
        {(a) => (
          <>
            <PhotoCard analysis={a} />
            {a.status === 'pending' ? <Review analysis={a} /> : <Decided analysis={a} />}
          </>
        )}
      </QueryState>
    </SportScreen>
  );
}

/** Photo (si encore conservée) et choix de la garder au-delà de 30 jours. */
function PhotoCard({ analysis: a }: { analysis: MealPhotoAnalysisRow }) {
  const retained = !!a.photo_path && photoRetained(a.created_at, a.keep_photo);
  const url = usePhotoUrl(retained ? a.photo_path : null);
  const keep = useMealPhotoMutation((s, v: boolean) => s.setKeepPhoto(a.id, v));
  return (
    <Card className="gap-s8">
      {retained && url.data ? (
        <Image
          source={{ uri: url.data }}
          style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 12 }}
          contentFit="cover"
          accessibilityLabel={a.description ?? 'Photo du repas'}
        />
      ) : retained && url.isPending ? (
        <ActivityIndicator accessibilityLabel="Chargement de la photo" />
      ) : (
        <Text variant="caption">Photo supprimée (conservation de 30 jours).</Text>
      )}
      {a.description ? <Text variant="secondary">{a.description}</Text> : null}
      <Text variant="caption">
        {mealSlotLabels[a.meal_slot]}
        {a.meal_label ? ` · ${a.meal_label}` : ''} · {isoToFr(a.local_date)} · {photoStatusLabels[a.status]}
      </Text>
      {retained ? (
        <Toggle
          label="Garder la photo"
          description="Sinon, elle est supprimée 30 jours après l’analyse."
          value={a.keep_photo}
          disabled={keep.isPending}
          onValueChange={(v) => keep.mutate(v)}
        />
      ) : null}
    </Card>
  );
}

let keySeq = 0;
const nextKey = () => `manual-${++keySeq}`;

function Review({ analysis: a }: { analysis: MealPhotoAnalysisRow }) {
  const router = useRouter();
  const nutrition = useNutritionService();
  const items = useMemo(() => parseMealPhotoItems(a.items), [a.items]);
  const [lines, setLines] = useState<ReviewLine[]>(() => initialLines(items));
  const [open, setOpen] = useState<string | null>(null);
  const [slot, setSlot] = useState<MealSlot>(a.meal_slot);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** Ligne dont on remplace l'aliment par une recherche (sinon : aliment oublié à ajouter). */
  const replacing = useRef<string | null>(null);

  const ids = useMemo(() => lineFoodIds(lines), [lines]);
  const foodsQuery = useQuery({
    queryKey: ['nutrition', 'foods', ids.join(',')],
    queryFn: () => nutrition!.getFoods(ids),
    enabled: nutrition !== null,
    placeholderData: keepPreviousData,
  });
  const foods = useMemo(
    () => new Map<string, FoodItemRow>((foodsQuery.data ?? []).map((f) => [f.id, f])),
    [foodsQuery.data],
  );

  // Retour de la recherche (mode « pick ») : aliment choisi pour une ligne, ou ajouté.
  useFocusEffect(
    useCallback(() => {
      const picked = usePick.getState().take().filter((p) => p.foodItemId);
      if (!picked.length) return;
      const target = replacing.current;
      replacing.current = null;
      setLines((prev) => {
        let out = prev;
        for (const p of picked) {
          if (target && out.some((l) => l.key === target)) {
            out = out.map((l) => (l.key === target ? { ...l, pickedId: p.foodItemId, grams: Math.round(p.grams), removed: false } : l));
          } else {
            out = [...out, manualLine(nextKey(), p.foodItemId as string, p.grams)];
          }
        }
        return out;
      });
    }, []),
  );

  const update = (key: string, f: (l: ReviewLine) => ReviewLine) =>
    setLines((prev) => prev.map((l) => (l.key === key ? f(l) : l)));
  const search = (key: string | null) => {
    replacing.current = key;
    router.push({ pathname: '/nutrition/ajouter', params: { mode: 'pick', noRecipes: '1' } });
  };

  const discard = useMealPhotoMutation((s) => s.discard(a.id));
  const confirm = useMealPhotoMutation((s, entries: Parameters<typeof s.confirm>[1]) => s.confirm(a.id, entries));
  const active = lines.filter((l) => !l.removed);
  const unresolved = active.filter((l) => !lineFood(l, foods));
  const totals = mealTotals(lines, foods);

  const validate = async () => {
    setError(null);
    if (!nutrition) return;
    if (!active.length) {
      setError('Ajoute au moins un aliment, ou écarte cette photo.');
      return;
    }
    if (unresolved.length) {
      setError('Choisis l’aliment des lignes « À préciser », ou retire-les.');
      setOpen(unresolved[0]!.key);
      return;
    }
    if (active.some((l) => !(l.grams > 0 && l.grams <= 2000))) {
      setError('Indique une quantité entre 1 et 2 000 g pour chaque aliment.');
      return;
    }
    setSaving(true);
    try {
      const entries = [];
      for (const l of active) {
        const f = lineFood(l, foods)!;
        // Produit Open Food Facts : copie personnelle (valeurs de l'étiquette), réutilisée ensuite.
        const food =
          f.kind === 'food'
            ? f.food
            : f.kind === 'read'
              ? // Valeurs lues sur la capture d'écran : aliment personnel, réutilisable ensuite.
                await nutrition.createFood({
                  source_code: 'user',
                  barcode: null,
                  name: f.read.name.slice(0, 200),
                  brand: f.read.brand,
                  category: null,
                  basis: f.read.basis,
                  density_g_per_ml: null,
                  ...f.read.nutrients,
                })
              : ((await nutrition.findOwnByBarcode(f.off.barcode)) ??
              (await nutrition.createFood({
                source_code: 'off',
                barcode: f.off.barcode,
                name: f.off.name.slice(0, 200),
                brand: f.off.brand,
                category: null,
                basis: f.off.basis,
                density_g_per_ml: null,
                ...f.off.nutrients,
              })));
        const nutrients = lineNutrients({ ...l, pickedId: food.id }, new Map([[food.id, food]]));
        entries.push(
          entryInput(
            { kind: 'food', food, portions: [] },
            { quantity: l.grams, unit: food.basis, portionLabel: null, resolved: { grams: l.grams, nutrients, warnings: [] } },
            { date: a.local_date, slot, label: slot === 'custom' ? a.meal_label : null },
          ),
        );
      }
      await confirm.mutateAsync(entries);
      router.replace({ pathname: '/nutrition/jour', params: { date: a.local_date } });
    } catch (e) {
      setError(nutritionErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {a.questions.length ? (
        <Card className="gap-s8">
          <CardHeader title="À vérifier" />
          {a.questions.map((q) => (
            <Text key={q} variant="body">
              • {q}
            </Text>
          ))}
          <Text variant="caption">Si oui, ajoute l’aliment avec « Ajouter un aliment oublié ».</Text>
        </Card>
      ) : null}

      <Card className="gap-s8">
        <CardHeader title="Ce que j’ai reconnu" />
        <Text variant="caption">
          Touche une ligne pour changer l’aliment ou la quantité. Les quantités sont des estimations.
        </Text>
        {lines.length ? null : (
          <EmptyState title="Aucun aliment reconnu" body="Ajoute les aliments de ton repas avec la recherche." />
        )}
        {foodsQuery.isPending && ids.length ? <ActivityIndicator accessibilityLabel="Chargement des aliments" /> : null}
        {lines.map((l) => (
          <Line
            key={l.key}
            line={l}
            foods={foods}
            open={open === l.key}
            onToggle={() => setOpen(open === l.key ? null : l.key)}
            onChange={(f) => update(l.key, f)}
            onSearch={() => search(l.key)}
          />
        ))}
        <Button label="Ajouter un aliment oublié" variant="outline" size={36} onPress={() => search(null)} />
      </Card>

      <Card className="gap-s12">
        <Text variant="caption">Repas</Text>
        <View className="flex-row flex-wrap gap-s8">
          {MEAL_SLOT_ORDER.filter((m) => m !== 'custom' || a.meal_label).map((m) => (
            <ChoiceChip key={m} label={mealSlotLabels[m]} selected={slot === m} onPress={() => setSlot(m)} />
          ))}
        </View>
        {totals ? (
          <NutrientTable title={`Total estimé (${active.length} aliment${active.length > 1 ? 's' : ''})`} values={totals} showMicros={false} />
        ) : (
          <Text variant="secondary">Choisis au moins un aliment pour voir les valeurs.</Text>
        )}
        <Text variant="caption">
          Valeurs calculées à partir de la base (CIQUAL, tes aliments ou l’étiquette Open Food Facts) pour les
          quantités indiquées.
        </Text>
      </Card>

      <ErrorText message={error} />
      <Button
        label={`Ajouter au journal${active.length ? ` (${active.length})` : ''}`}
        variant="nutrition"
        loading={saving}
        onPress={() => void validate()}
      />
      <Button
        label="Écarter cette photo"
        variant="outline"
        loading={discard.isPending}
        onPress={() => discard.mutate(undefined, { onSuccess: () => router.back(), onError: (e) => setError(nutritionErrorMessage(e)) })}
      />
    </>
  );
}

/** Une ligne : aliment retenu, quantité, valeurs ; ouverte, les corrections en un geste. */
function Line({
  line: l,
  foods,
  open,
  onToggle,
  onChange,
  onSearch,
}: {
  line: ReviewLine;
  foods: ReadonlyMap<string, FoodItemRow>;
  open: boolean;
  onToggle: () => void;
  onChange: (f: (l: ReviewLine) => ReviewLine) => void;
  onSearch: () => void;
}) {
  const f = lineFood(l, foods);
  const n = lineNutrients(l, foods);
  const basis = lineBasis(f);
  const [custom, setCustom] = useState('');
  const seen = l.label ? `vu : ${l.label}${l.confidence !== null ? ` · ${confidenceLabel(l.confidence)}` : ''}` : 'ajouté par toi';
  const title = l.removed ? `Retiré : ${f ? lineFoodName(f) : (l.label ?? 'aliment')}` : f ? lineFoodName(f) : `À préciser : ${l.label ?? 'aliment'}`;
  const choices = l.estimate
    ? quantityChoices({ grams: l.estimate.grams, grams_low: l.estimate.low, grams_high: l.estimate.high })
    : quantityChoices({ grams: l.grams, grams_low: l.grams * 0.75, grams_high: l.grams * 1.25 });

  return (
    <View className="gap-s8">
      <FoodRow
        title={title}
        detail={[l.removed ? null : `${l.grams} ${basis}`, l.removed || !n ? null : macroLine(n), seen].filter(Boolean).join(' · ')}
        badge={
          f && !l.removed ? (
            f.kind === 'read' ? (
              <ProvenanceBadge kind="declared" source="lu sur la capture" />
            ) : (
              <FoodSourceBadge source={f.kind === 'food' ? f.food.source_code : 'off'} />
            )
          ) : null
        }
        dashed={!f || l.removed}
        onPress={onToggle}
        a11yHint={open ? 'Fermer les corrections' : 'Corriger l’aliment ou la quantité'}
      />
      {open ? (
        <View className="gap-s8 pl-s12">
          {l.removed ? (
            <Button label="Remettre cet aliment" variant="secondary" size={36} onPress={() => onChange((x) => ({ ...x, removed: false }))} />
          ) : (
            <>
              <Text variant="caption">C’est plutôt :</Text>
              <View className="flex-row flex-wrap gap-s8">
                {l.candidates.map((c, i) => (
                  <ChoiceChip
                    key={`${c.kind}-${c.kind === 'food' ? c.food_item_id : c.kind === 'off' ? c.barcode : i}`}
                    label={candidateName(c)}
                    selected={!l.pickedId && l.choice === i}
                    onPress={() => onChange((x) => ({ ...x, choice: i, pickedId: null }))}
                  />
                ))}
                <ChoiceChip label="Autre aliment…" selected={false} onPress={onSearch} />
              </View>
              <Text variant="caption">Quantité ({basis}) :</Text>
              <View className="flex-row flex-wrap gap-s8">
                {choices.map((g) => (
                  <ChoiceChip key={g} label={`${g} ${basis}`} selected={l.grams === g} onPress={() => onChange((x) => ({ ...x, grams: g }))} />
                ))}
              </View>
              <View className="flex-row items-end gap-s8">
                <View className="flex-1">
                  <TextField
                    label={`Autre quantité (${basis})`}
                    value={custom}
                    onChangeText={setCustom}
                    keyboardType="decimal-pad"
                    onSubmitEditing={() => {
                      const g = parseDecimal(custom);
                      if (g && g > 0) onChange((x) => ({ ...x, grams: Math.round(g) }));
                    }}
                  />
                </View>
                <Button
                  label="OK"
                  variant="secondary"
                  size={36}
                  disabled={!parseDecimal(custom)}
                  onPress={() => {
                    const g = parseDecimal(custom);
                    if (g && g > 0) onChange((x) => ({ ...x, grams: Math.round(g) }));
                  }}
                />
              </View>
              <Button label="Retirer cet aliment" variant="outline" size={36} onPress={() => onChange((x) => ({ ...x, removed: true }))} />
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

/** Photo déjà validée ou écartée : rappel des aliments notés, suppression. */
function Decided({ analysis: a }: { analysis: MealPhotoAnalysisRow }) {
  const router = useRouter();
  const entries = useEntries(a.local_date, a.local_date);
  const remove = useMealPhotoMutation((s) => s.deleteAnalysis(a));
  const linked = (entries.data ?? []).filter((e) => e.photo_analysis_id === a.id);
  return (
    <>
      {a.status === 'validated' ? (
        <Card className="gap-s8">
          <CardHeader title="Noté au journal" />
          {entries.isPending ? <ActivityIndicator accessibilityLabel="Chargement" /> : null}
          {linked.map((e) => (
            <FoodRow
              key={e.id}
              title={e.name}
              detail={`${Math.round(Number(e.grams))} g · ${macroLine(e)}`}
              badge={<FoodSourceBadge source={e.source_code} />}
              onPress={() => router.push({ pathname: '/nutrition/quantite', params: { entryId: e.id, date: e.local_date } })}
            />
          ))}
          {!entries.isPending && !linked.length ? (
            <Text variant="caption">Les aliments notés depuis cette photo ont été retirés du journal.</Text>
          ) : null}
        </Card>
      ) : (
        <Text variant="secondary">Cette photo a été écartée : rien n’a été noté.</Text>
      )}
      <ErrorText message={remove.isError ? 'La suppression a échoué. Réessaie.' : null} />
      <Button
        label="Supprimer la photo et l’analyse"
        variant="outline"
        loading={remove.isPending}
        onPress={() => remove.mutate(undefined, { onSuccess: () => router.back() })}
      />
      <Text variant="caption">Les aliments déjà notés restent dans ton journal.</Text>
    </>
  );
}
