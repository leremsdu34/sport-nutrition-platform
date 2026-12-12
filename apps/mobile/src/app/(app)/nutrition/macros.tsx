import type { DayTypeRow, FoodEntryRow } from '@tandem/api-client';
import { MEAL_SLOT_ORDER } from '@tandem/domain';
import {
  BREAKDOWN_NUTRIENTS,
  dayTotals,
  energyShares,
  mealKey,
  mealsOf,
  mealSplitOf,
  mealTargets,
  nutrientBreakdown,
  type BreakdownNutrient,
  type DayTargets,
  type NutrientTotals,
} from '@tandem/nutrition-engine';
import { Card, ChoiceChip, EmptyState, ProvenanceBadge, Text } from '@tandem/ui';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { mealEmoji, missingValues } from '@/features/nutrition/components';
import { useDayTypes, useEntries, usePlan } from '@/features/nutrition/hooks';
import { mealSlotLabels } from '@/features/nutrition/labels';
import { dayTypeFor, quantityText, targetsOf } from '@/features/nutrition/model';
import { QueryState, SportScreen } from '@/features/sport/components';
import { useSportContext } from '@/features/sport/hooks';
import { longDate } from '@/features/sport/labels';

const names: Record<BreakdownNutrient, string> = {
  energy_kcal: 'Énergie',
  protein_g: 'Protéines',
  carbs_g: 'Glucides',
  fat_g: 'Lipides',
  fiber_g: 'Fibres',
};
const short: Record<BreakdownNutrient, string> = { energy_kcal: 'kcal', protein_g: 'P', carbs_g: 'G', fat_g: 'L', fiber_g: 'F' };
const tone: Record<BreakdownNutrient, string> = {
  energy_kcal: 'bg-nutrition',
  protein_g: 'bg-macro-protein',
  carbs_g: 'bg-macro-carbs',
  fat_g: 'bg-macro-fat',
  fiber_g: 'bg-macro-fiber',
};
const MACROS: readonly BreakdownNutrient[] = ['protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'energy_kcal'];

const unit = (k: BreakdownNutrient) => (k === 'energy_kcal' ? 'kcal' : 'g');
const fmt = (v: number | null, k: BreakdownNutrient) =>
  v === null ? '—' : k === 'energy_kcal' ? Math.round(v).toLocaleString('fr-FR') : v.toLocaleString('fr-FR', { maximumFractionDigits: v < 10 ? 1 : 0 });
const pct = (r: number) => `${Math.round(r * 100)} %`;
const mealTitle = (m: { slot: FoodEntryRow['meal_slot']; label: string | null }) =>
  m.slot === 'custom' ? (m.label ?? mealSlotLabels.custom) : mealSlotLabels[m.slot];

/**
 * Bilan des aliments par macro (demande de Remi du 12/12/2026) : les chiffres du jour, puis
 * repas par repas, et pour chaque macro les aliments classés du plus gros apport au plus petit.
 * Un repas touché filtre tout l'écran sur ce repas.
 */
export default function MacroReviewScreen() {
  const p = useLocalSearchParams<{ date?: string; meal?: string }>();
  const ctx = useSportContext();
  const date = p.date ?? ctx.today;
  const entries = useEntries(date, date);
  const plan = usePlan(date, date);
  const dayTypes = useDayTypes();
  const query = {
    isPending: !ctx.ready || entries.isPending || plan.isPending || dayTypes.isPending,
    isError: entries.isError || plan.isError || dayTypes.isError,
    data:
      entries.data && plan.data && dayTypes.data
        ? { entries: entries.data, dayTypeId: plan.data[0]?.day.day_type_id ?? null, dayTypes: dayTypes.data }
        : undefined,
    refetch: () => {
      void entries.refetch();
      void plan.refetch();
      void dayTypes.refetch();
    },
  };
  const label = longDate(date);
  return (
    <SportScreen
      title="Bilan des macros"
      intro={`${date === ctx.today ? 'Aujourd’hui, ' : ''}${label}. Touche un repas pour voir ses chiffres.`}
    >
      <QueryState query={query} label="ton bilan du jour">
        {(d) => <Content date={date} initialMeal={p.meal ?? null} {...d} />}
      </QueryState>
    </SportScreen>
  );
}

function Content({
  date,
  initialMeal,
  entries,
  dayTypeId,
  dayTypes,
}: {
  date: string;
  initialMeal: string | null;
  entries: FoodEntryRow[];
  dayTypeId: string | null;
  dayTypes: DayTypeRow[];
}) {
  const router = useRouter();
  const meals = [...mealsOf(entries)].sort(
    ([, a], [, b]) => MEAL_SLOT_ORDER.indexOf(a.slot) - MEAL_SLOT_ORDER.indexOf(b.slot) || (a.label ?? '').localeCompare(b.label ?? ''),
  );
  const [meal, setMeal] = useState<string | null>(initialMeal && meals.some(([k]) => k === initialMeal) ? initialMeal : null);
  const [macro, setMacro] = useState<BreakdownNutrient>('protein_g');
  const { type } = dayTypeFor(dayTypeId, dayTypes);
  const dayTargets = targetsOf(type);
  const split = mealSplitOf(type?.meal_split);

  if (!entries.length)
    return <EmptyState title="Rien de noté ce jour-là" body="Note un repas avec le « + » : son bilan par macro apparaîtra ici." />;

  const current = meal ? meals.find(([k]) => k === meal)?.[1] : undefined;
  const shown = meal ? entries.filter((e) => mealKey(e.meal_slot, e.meal_label) === meal) : entries;
  const totals = dayTotals(shown);
  const targets = current ? mealTargets(dayTargets, split, current.slot) : dayTargets;
  const breakdown = nutrientBreakdown(shown, BREAKDOWN_NUTRIENTS);
  const selected = breakdown.find((b) => b.key === macro);
  const shares = energyShares(totals);

  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-s8 pr-s16">
        <ChoiceChip label="Journée" selected={meal === null} onPress={() => setMeal(null)} />
        {meals.map(([k, m]) => (
          <ChoiceChip key={k} label={mealTitle(m)} selected={meal === k} onPress={() => setMeal(k)} />
        ))}
      </ScrollView>

      <Card className="gap-s12">
        <View className="flex-row items-center justify-between gap-s8">
          <Text variant="heading">{current ? mealTitle(current) : 'Chiffres du jour'}</Text>
          {targets ? <Text variant="caption">noté / objectif</Text> : null}
        </View>
        <View className="flex-row flex-wrap gap-s8">
          {MACROS.map((k) => (
            <Figure key={k} k={k} totals={totals} targets={targets} />
          ))}
        </View>
        {shares ? (
          <View className="gap-s4">
            <View
              className="h-[8px] flex-row overflow-hidden rounded-pill bg-surface-2"
              accessibilityLabel={`Énergie : protéines ${pct(shares.protein_g)}, glucides ${pct(shares.carbs_g)}, lipides ${pct(shares.fat_g)}`}
            >
              <View className="bg-macro-protein" style={{ width: `${shares.protein_g * 100}%` }} />
              <View className="bg-macro-carbs" style={{ width: `${shares.carbs_g * 100}%` }} />
              <View className="bg-macro-fat" style={{ width: `${shares.fat_g * 100}%` }} />
            </View>
            <Text variant="caption">
              Part de l’énergie : protéines {pct(shares.protein_g)} · glucides {pct(shares.carbs_g)} · lipides{' '}
              {pct(shares.fat_g)}
            </Text>
          </View>
        ) : null}
        {totals.incomplete.length ? (
          <Text variant="caption">Certaines valeurs sont inconnues : les chiffres comptent seulement les valeurs connues.</Text>
        ) : null}
      </Card>

      {meal === null && meals.length > 1 ? (
        <Card className="gap-s8">
          <Text variant="heading">Par repas</Text>
          <View className="flex-row items-center gap-s4 px-s4">
            <View className="flex-1" />
            {(['energy_kcal', 'protein_g', 'carbs_g', 'fat_g'] as const).map((k) => (
              <Text key={k} variant="caption" className="w-[40px] text-right">
                {short[k]}
              </Text>
            ))}
          </View>
          {meals.map(([k, m]) => {
            const t = dayTotals(entries.filter((e) => mealKey(e.meal_slot, e.meal_label) === k));
            return (
              <Pressable
                key={k}
                accessibilityRole="button"
                accessibilityLabel={`${mealTitle(m)} : ${fmt(t.energy_kcal, 'energy_kcal')} kilocalories, protéines ${fmt(
                  t.protein_g,
                  'protein_g',
                )} g, glucides ${fmt(t.carbs_g, 'carbs_g')} g, lipides ${fmt(t.fat_g, 'fat_g')} g`}
                accessibilityHint="Affiche le bilan de ce repas"
                onPress={() => setMeal(k)}
                className="min-h-touch flex-row items-center gap-s4 rounded-control px-s4 active:bg-surface-2"
              >
                <Text variant="body" numberOfLines={1} className="flex-1">
                  {mealEmoji[m.slot]} {mealTitle(m)}
                </Text>
                {(['energy_kcal', 'protein_g', 'carbs_g', 'fat_g'] as const).map((n) => (
                  <Text key={n} variant="label" className="w-[40px] text-right">
                    {fmt(t[n], n)}
                  </Text>
                ))}
              </Pressable>
            );
          })}
        </Card>
      ) : null}

      <Card className="gap-s12">
        <Text variant="heading">Aliments par macro</Text>
        <View className="flex-row flex-wrap gap-s8">
          {MACROS.map((k) => (
            <ChoiceChip key={k} label={names[k]} selected={macro === k} onPress={() => setMacro(k)} />
          ))}
        </View>
        {selected ? (
          <>
            <Text variant="label">
              {names[macro]} : {fmt(selected.total, macro)} {unit(macro)}
              {targets?.[macro] ? ` sur ${fmt(targets[macro], macro)} ${unit(macro)}` : ''}
            </Text>
            {selected.items.length ? (
              <View className="gap-s12">
                {selected.items.map(({ entry: e, value, share }, i) => (
                  <View key={e.id} className="gap-s4" accessible accessibilityLabel={`${i + 1}. ${e.name} : ${fmt(value, macro)} ${unit(macro)}, ${pct(share)}`}>
                    <View className="flex-row items-baseline gap-s8">
                      <Text variant="caption" className="w-[18px]">
                        {i + 1}
                      </Text>
                      <View className="flex-1">
                        <Text variant="body" numberOfLines={1}>
                          {e.name}
                        </Text>
                        <Text variant="caption" numberOfLines={1}>
                          {[meal ? null : mealTitle({ slot: e.meal_slot, label: e.meal_label }), quantityText(e)].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                      <Text variant="label">
                        {fmt(value, macro)} {unit(macro)}
                      </Text>
                      <Text variant="caption" className="w-[40px] text-right">
                        {pct(share)}
                      </Text>
                    </View>
                    <View className="ml-[26px] h-[5px] overflow-hidden rounded-pill bg-surface-2">
                      <View className={`h-full rounded-pill ${tone[macro]}`} style={{ width: `${Math.max(2, share * 100)}%` }} />
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <Text variant="secondary">Aucun aliment noté n’apporte de {names[macro].toLowerCase()}.</Text>
            )}
            {selected.missing.length ? (
              <View className="gap-s8">
                <Text variant="caption">
                  Valeur inconnue, non comptée : {selected.missing.map((e) => e.name).join(', ')}.
                </Text>
                <View className="flex-row flex-wrap gap-s8">
                  {selected.missing
                    .filter((e) => e.food_item_id && missingValues(e).length)
                    .slice(0, 4)
                    .map((e) => (
                      <Pressable
                        key={e.id}
                        accessibilityRole="button"
                        accessibilityLabel={`Compléter ${e.name}`}
                        onPress={() => router.push({ pathname: '/nutrition/completer', params: { entryId: e.id, date } })}
                        className="min-h-touch justify-center rounded-pill border border-line px-s12 active:opacity-80"
                      >
                        <Text variant="caption">Compléter : {e.name}</Text>
                      </Pressable>
                    ))}
                </View>
              </View>
            ) : null}
          </>
        ) : null}
      </Card>
      <View className="flex-row flex-wrap gap-s8">
        <ProvenanceBadge kind="declared" source={`${shown.length} saisie${shown.length > 1 ? 's' : ''}`} />
        {type ? <ProvenanceBadge kind="declared" source={`objectifs : ${type.name}`} /> : null}
      </View>
    </>
  );
}

/** Chiffre d'une macro : noté, objectif et barre (couleur de la macro). */
function Figure({ k, totals, targets }: { k: BreakdownNutrient; totals: NutrientTotals; targets: DayTargets | null }) {
  const v = totals[k];
  const t = targets?.[k] ?? null;
  return (
    <View
      accessible
      accessibilityLabel={`${names[k]} : ${fmt(v, k)} ${unit(k) === 'kcal' ? 'kilocalories' : 'grammes'}${t ? ` sur ${fmt(t, k)}` : ''}`}
      className="min-w-[96px] flex-1 gap-s4 rounded-control bg-surface-2 p-s8"
    >
      <Text variant="caption">{names[k]}</Text>
      <Text variant="heading">
        {fmt(v, k)}
        <Text variant="caption">{t ? ` / ${fmt(t, k)}` : ''} {unit(k)}</Text>
      </Text>
      {t ? (
        <View className="h-[5px] overflow-hidden rounded-pill bg-surface">
          <View className={`h-full rounded-pill ${tone[k]}`} style={{ width: `${Math.min(1, (v ?? 0) / t) * 100}%` }} />
        </View>
      ) : null}
    </View>
  );
}
