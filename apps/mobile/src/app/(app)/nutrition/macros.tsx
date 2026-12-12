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
} from '@tandem/nutrition-engine';
import { Card, EmptyState, macros as macroColors, ProvenanceBadge, semantic, Text } from '@tandem/ui';
import Svg, { Circle } from 'react-native-svg';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { HeroPill } from '@/components/HeroParts';
import { HeroScreen } from '@/components/HeroScreen';
import { mealEmoji, missingValues } from '@/features/nutrition/components';
import { useDayTypes, useEntries, usePlan } from '@/features/nutrition/hooks';
import { ThinBar } from '@/features/nutrition/journal';
import { useThemeScheme } from '@/features/profile/use-theme-scheme';
import { mealSlotLabels } from '@/features/nutrition/labels';
import { dayTypeFor, quantityText, targetsOf } from '@/features/nutrition/model';
import { QueryState } from '@/features/sport/components';
import { useSportContext } from '@/features/sport/hooks';
import { longDate } from '@/features/sport/labels';

const names: Record<BreakdownNutrient, string> = {
  energy_kcal: 'Énergie',
  protein_g: 'Protéines',
  carbs_g: 'Glucides',
  fat_g: 'Lipides',
  fiber_g: 'Fibres',
};
const short: Record<BreakdownNutrient, string> = { energy_kcal: 'kcal', protein_g: 'P', fat_g: 'L', carbs_g: 'G', fiber_g: 'F' };
const tone: Record<BreakdownNutrient, string> = {
  energy_kcal: 'bg-nutrition',
  protein_g: 'bg-macro-protein',
  carbs_g: 'bg-macro-carbs',
  fat_g: 'bg-macro-fat',
  fiber_g: 'bg-macro-fiber',
};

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
  const router = useRouter();
  const meals = sortedMeals(entries.data ?? []);
  const [picked, setMeal] = useState<string | null>(p.meal ?? null);
  const meal = picked && meals.some(([k]) => k === picked) ? picked : null;
  const label = longDate(date);
  // En-tête « Immersif » comme le journal (demande de Remi du 12/12/2026) : retour, titre, puis
  // les repas du jour en pastilles sur le dégradé.
  return (
    <HeroScreen
      kicker={date === ctx.today ? 'Bilan du jour' : `Bilan du ${label}`}
      title="Macros"
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/nutrition'))}
      hero={
        meals.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-s8">
            <HeroPill label="Journée" a11y="Bilan de la journée" selected={meal === null} onPress={() => setMeal(null)} />
            {meals.map(([k, m]) => (
              <HeroPill
                key={k}
                label={`${mealEmoji[m.slot]} ${mealTitle(m)}`}
                a11y={`Bilan du ${mealTitle(m).toLowerCase()}`}
                selected={meal === k}
                onPress={() => setMeal(k)}
              />
            ))}
          </ScrollView>
        ) : null
      }
    >
      <QueryState query={query} label="ton bilan du jour">
        {(d) => <Content date={date} meal={meal} meals={meals} onMeal={setMeal} {...d} />}
      </QueryState>
    </HeroScreen>
  );
}

function sortedMeals(entries: readonly FoodEntryRow[]) {
  return [...mealsOf(entries)].sort(
    ([, a], [, b]) => MEAL_SLOT_ORDER.indexOf(a.slot) - MEAL_SLOT_ORDER.indexOf(b.slot) || (a.label ?? '').localeCompare(b.label ?? ''),
  );
}

function Content({
  date,
  meal,
  meals,
  onMeal: setMeal,
  entries,
  dayTypeId,
  dayTypes,
}: {
  date: string;
  meal: string | null;
  meals: ReturnType<typeof sortedMeals>;
  onMeal: (k: string | null) => void;
  entries: FoodEntryRow[];
  dayTypeId: string | null;
  dayTypes: DayTypeRow[];
}) {
  const router = useRouter();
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
      <Card className="gap-s12">
        <View className="flex-row items-center justify-between gap-s8">
          <Text variant="heading">{current ? mealTitle(current) : 'Chiffres du jour'}</Text>
        </View>
        <EnergyLine
          value={totals.energy_kcal}
          target={targets?.energy_kcal ?? null}
          selected={macro === 'energy_kcal'}
          onPress={() => setMacro('energy_kcal')}
        />
        <View className="flex-row justify-between">
          {(['protein_g', 'fat_g', 'carbs_g', 'fiber_g'] as const).map((k) => (
            <MacroDonut
              key={k}
              k={k}
              value={totals[k]}
              target={targets?.[k] ?? null}
              selected={macro === k}
              onPress={() => setMacro(k)}
            />
          ))}
        </View>
        {shares ? (
          <View className="gap-s4">
            <View
              className="h-[6px] flex-row overflow-hidden rounded-pill bg-surface-2"
              accessibilityLabel={`Énergie : protéines ${pct(shares.protein_g)}, lipides ${pct(shares.fat_g)}, glucides ${pct(shares.carbs_g)}`}
            >
              <View className="bg-macro-protein" style={{ width: `${shares.protein_g * 100}%` }} />
              <View className="bg-macro-fat" style={{ width: `${shares.fat_g * 100}%` }} />
              <View className="bg-macro-carbs" style={{ width: `${shares.carbs_g * 100}%` }} />
            </View>
            <Text variant="caption">
              Part de l’énergie : protéines {pct(shares.protein_g)} · lipides {pct(shares.fat_g)} · glucides{' '}
              {pct(shares.carbs_g)}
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
            {(['energy_kcal', 'protein_g', 'fat_g', 'carbs_g'] as const).map((k) => (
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
                {(['energy_kcal', 'protein_g', 'fat_g', 'carbs_g'] as const).map((n) => (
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
        {/* Le nutriment se choisit en touchant son cercle (ou l'énergie) en haut : plus de cases (Remi, 12/12/2026). */}
        <View className="flex-row items-center gap-s8">
          <View className={`h-[10px] w-[10px] rounded-pill ${tone[macro]}`} />
          <Text variant="heading" className="flex-1">
            Aliments · {names[macro]}
          </Text>
        </View>
        {selected ? (
          <>
            <GoalLine k={macro} total={selected.total} target={targets?.[macro] ?? null} />
            {selected.items.length ? (
              <View className="gap-s12">
                {selected.items.map(({ entry: e, value, share }, i) => (
                  <View key={`${macro}-${e.id}`} className="gap-s4" accessible accessibilityLabel={`${i + 1}. ${e.name} : ${fmt(value, macro)} ${unit(macro)}, ${pct(share)}`}>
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
                    <View className="ml-[26px] h-[6px] overflow-hidden rounded-pill bg-surface-2">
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

/** Énergie en une ligne : noté / objectif et barre fine (le grand anneau reste au journal). */
function EnergyLine({
  value,
  target,
  selected,
  onPress,
}: {
  value: number | null;
  target: number | null;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`Énergie : ${fmt(value, 'energy_kcal')} kilocalories${target ? ` sur ${fmt(target, 'energy_kcal')}` : ''}`}
      accessibilityHint="Classe les aliments par énergie"
      onPress={onPress}
      className={`gap-s4 rounded-control p-s8 active:opacity-80 ${selected ? 'bg-surface-2' : ''}`}
    >
      <View className="flex-row items-baseline gap-s4">
        <Text variant="figure" className="text-[24px] leading-[28px]">
          {fmt(value, 'energy_kcal')}
        </Text>
        <Text variant="caption">{target ? `/ ${fmt(target, 'energy_kcal')} kcal` : 'kcal'}</Text>
      </View>
      {target ? <ThinBar ratio={(value ?? 0) / target} /> : null}
    </Pressable>
  );
}

const donutColor = { protein_g: 'protein', fat_g: 'fat', carbs_g: 'carbs', fiber_g: 'fiber' } as const;

/**
 * Petite jauge ronde d'une macro (demande de Remi du 12/12/2026 : cases plus visuelles et moins
 * grosses) : anneau à la couleur de la macro, grammes au centre, nom et objectif dessous.
 */
function MacroDonut({
  k,
  value,
  target,
  selected,
  onPress,
}: {
  k: keyof typeof donutColor;
  value: number | null;
  target: number | null;
  selected: boolean;
  onPress: () => void;
}) {
  const scheme = useThemeScheme();
  const size = 62;
  const stroke = 6;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const ratio = target ? Math.max(0, Math.min(1, (value ?? 0) / target)) : 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${names[k]} : ${fmt(value, k)} grammes${target ? ` sur ${fmt(target, k)}, ${pct((value ?? 0) / target)}` : ''}`}
      accessibilityHint={`Classe les aliments par ${names[k].toLowerCase()}`}
      onPress={onPress}
      className={`items-center gap-s4 rounded-control px-s4 py-s8 active:opacity-80 ${selected ? 'bg-surface-2' : ''}`}
    >
      <View style={{ width: size, height: size }} className="items-center justify-center">
        <Svg width={size} height={size} style={{ position: 'absolute' }}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={semantic['surface-2'][scheme]} strokeWidth={stroke} fill="none" />
          {ratio > 0 ? (
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={macroColors[donutColor[k]][scheme]}
              strokeWidth={stroke}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={`${c * ratio} ${c}`}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          ) : null}
        </Svg>
        <Text variant="label" className={selected ? 'text-ink' : ''}>{fmt(value, k)}</Text>
      </View>
      <Text variant={selected ? 'label' : 'caption'} numberOfLines={1}>
        {names[k]}
      </Text>
      <Text variant="caption" numberOfLines={1} className="text-[11px] leading-[14px]">
        {target ? `/ ${fmt(target, k)} g` : 'g'}
      </Text>
    </Pressable>
  );
}

/**
 * Ligne de l'objectif en tête du classement (demande de Remi du 12/12/2026) : objectif, noté,
 * reste ou dépassement, et la barre à la couleur de la macro.
 */
function GoalLine({ k, total, target }: { k: BreakdownNutrient; total: number | null; target: number | null }) {
  const v = total ?? 0;
  const u = unit(k);
  if (!target)
    return (
      <Text variant="caption">
        Noté : {fmt(total, k)} {u} · pas d’objectif pour ce repas. Touche un cercle pour changer de macro.
      </Text>
    );
  const rest = target - v;
  return (
    <View
      accessible
      accessibilityLabel={`Objectif ${fmt(target, k)} ${u}, noté ${fmt(v, k)}, ${rest >= 0 ? `reste ${fmt(rest, k)}` : `${fmt(-rest, k)} au-delà`}`}
      className="gap-s4 rounded-control bg-surface-2 p-s12"
    >
      <View className="flex-row items-baseline justify-between gap-s8">
        <Text variant="label">
          Objectif {fmt(target, k)} {u}
        </Text>
        <Text variant="caption">
          noté {fmt(v, k)} · {rest >= 0 ? `reste ${fmt(rest, k)}` : `+${fmt(-rest, k)}`} {u}
        </Text>
      </View>
      <View className="h-[6px] overflow-hidden rounded-pill bg-surface">
        <View className={`h-full rounded-pill ${tone[k]}`} style={{ width: `${Math.min(1, v / target) * 100}%` }} />
      </View>
    </View>
  );
}
