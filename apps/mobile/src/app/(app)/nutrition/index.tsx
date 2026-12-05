import type { DayTypeRow, FoodEntryRow, FoodItemRow, PlanItemRow } from '@tandem/api-client';
import { addDays, MEAL_SLOT_ORDER, type MealSlot } from '@tandem/domain';
import {
  comparePlanToActual,
  dayTotals,
  entryNutrients,
  mealKey,
  mealScoreDetail,
  mealSplitOf,
  mealTargets,
  progressAgainstTargets,
  sumNutrients,
  DAY_TOTALS_ALGORITHM,
} from '@tandem/nutrition-engine';
import { Button, Card, CardHeader, ChoiceChip, ListRow, ProvenanceBadge, Text } from '@tandem/ui';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { TextField } from '@/components/TextField';
import { CoachShortcut } from '@/features/coach/CoachShortcut';
import {
  EnergySummary,
  FoodRow,
  FoodSourceBadge,
  LevelChip,
  MacroBar,
  MealGauges,
  MealScoreExplanation,
  MealScoreFace,
  missingValues,
  MissingValuesNote,
  macroLine,
  MacroTotals,
} from '@/features/nutrition/components';
import {
  useDayTypes,
  useEntries,
  useHydration,
  nutritionErrorMessage,
  useLibrary,
  useNutritionMutation,
  usePlan,
} from '@/features/nutrition/hooks';
import { DEFAULT_SLOTS, mealSlotLabels } from '@/features/nutrition/labels';
import {
  dayTypeFor,
  favoriteLinesFromEntries,
  lineName,
  quantityText,
  storedLineNutrients,
  storedLinesToEntries,
  targetsOf,
  type RecipeBookEntry,
} from '@/features/nutrition/model';
import { ErrorText, QueryState, SportScreen } from '@/features/sport/components';
import { useSportContext } from '@/features/sport/hooks';
import { longDate } from '@/features/sport/labels';

/** Nutrition (spec Phase 1) : « Que me reste-t-il à manger ? ». */
export default function NutritionScreen() {
  const ctx = useSportContext();
  // Ouvert depuis la semaine : /nutrition/jour?date=AAAA-MM-JJ.
  const params = useLocalSearchParams<{ date?: string }>();
  const [picked, setDate] = useState<string | null>(params.date ?? null);
  const date = picked ?? ctx.today;
  const entries = useEntries(date, date);
  const plan = usePlan(date, date);
  const dayTypes = useDayTypes();
  const planFoodIds = useMemo(
    () => (plan.data ?? []).flatMap((d) => d.items.flatMap((i) => (i.food_item_id ? [i.food_item_id] : []))),
    [plan.data],
  );
  const library = useLibrary(planFoodIds);
  const query = {
    isPending: !ctx.ready || entries.isPending || plan.isPending || dayTypes.isPending || library.isPending,
    isError: entries.isError || plan.isError || dayTypes.isError || library.isError,
    data:
      entries.data && plan.data && dayTypes.data && library.data
        ? { entries: entries.data, plan: plan.data[0] ?? null, dayTypes: dayTypes.data, library: library.data }
        : undefined,
    refetch: () => {
      void entries.refetch();
      void plan.refetch();
      void dayTypes.refetch();
      library.refetch();
    },
  };
  const label = longDate(date);
  return (
    <SportScreen title="Nutrition" intro="Que me reste-t-il à manger ?">
      <View className="flex-row items-center gap-s8">
        <Button label="‹" variant="outline" size={36} accessibilityLabel="Jour précédent" onPress={() => setDate(addDays(date, -1))} />
        <Text variant="heading" className="flex-1 text-center" accessibilityLiveRegion="polite">
          {date === ctx.today ? 'Aujourd’hui' : label.charAt(0).toUpperCase() + label.slice(1)}
        </Text>
        <Button label="›" variant="outline" size={36} accessibilityLabel="Jour suivant" onPress={() => setDate(addDays(date, 1))} />
      </View>
      {date !== ctx.today ? (
        <Button label="Revenir à aujourd’hui" variant="secondary" size={36} onPress={() => setDate(null)} />
      ) : null}
      <QueryState query={query} label="ton journal">
        {(d) => <Day date={date} {...d} />}
      </QueryState>
      <CoachShortcut coach="nutrition" />
      <Links date={date} />
    </SportScreen>
  );
}

function Day({
  date,
  entries,
  plan,
  dayTypes,
  library,
}: {
  date: string;
  entries: FoodEntryRow[];
  plan: { day: { id: string; day_type_id: string | null }; items: PlanItemRow[] } | null;
  dayTypes: DayTypeRow[];
  library: { foods: Map<string, FoodItemRow>; recipes: Map<string, RecipeBookEntry> };
}) {
  const router = useRouter();
  const { type, fromPlan } = dayTypeFor(plan?.day.day_type_id, dayTypes);
  const targets = targetsOf(type);
  const split = mealSplitOf(type?.meal_split);
  const totals = dayTotals(entries);
  const progress = progressAgainstTargets(totals, targets);
  const energy = progress.find((p) => p.key === 'energy_kcal');
  const [choosing, setChoosing] = useState(false);
  const [explained, setExplained] = useState<string | null>(null);
  const setType = useNutritionMutation((s, id: string | null) => s.setPlanDayType(date, id));
  const log = useNutritionMutation((s, inputs: Parameters<typeof s.addEntries>[0]) => s.addEntries(inputs));

  const planned = plan?.items ?? [];
  const loggedPlanIds = new Set(entries.map((e) => e.plan_item_id).filter(Boolean));
  const comparison = planned.length
    ? comparePlanToActual(
        planned.flatMap((i) => {
          const n = storedLineNutrients(i, library.foods, library.recipes);
          return n ? [{ meal_slot: i.meal_slot, meal_label: i.meal_label, nutrients: n }] : [];
        }),
        entries,
      ).value
    : null;

  // Prises affichées : les prises habituelles, plus toute prise saisie ou prévue.
  const meals = new Map<string, { slot: MealSlot; label: string | null }>();
  for (const s of DEFAULT_SLOTS) meals.set(s, { slot: s, label: null });
  for (const x of [...entries, ...planned]) meals.set(mealKey(x.meal_slot, x.meal_label), { slot: x.meal_slot, label: x.meal_label });
  const sorted = [...meals].sort(([, a], [, b]) => MEAL_SLOT_ORDER.indexOf(a.slot) - MEAL_SLOT_ORDER.indexOf(b.slot));

  const logPlanned = (items: PlanItemRow[]) => {
    const inputs = storedLinesToEntries(items, library, (i) => ({
      date,
      slot: i.meal_slot,
      label: i.meal_label,
      planItemId: i.id ?? null,
    }));
    if (inputs.length) log.mutate(inputs);
  };

  return (
    <>
      <Card className="gap-s12">
        <CardHeader
          title={type ? type.name : 'Aucun type de journée'}
          right={<LevelChip level={type?.carb_level ?? null} />}
        />
        <Text variant="caption">
          {type
            ? fromPlan
              ? 'Type choisi pour ce jour.'
              : 'Ton type par défaut s’applique.'
            : 'Crée un type de journée pour te fixer des objectifs.'}
        </Text>
        <EnergySummary p={energy} />
        <MacroTotals totals={totals} />
        {progress
          .filter((p) => p.key !== 'energy_kcal')
          .map((p) => (
            <MacroBar key={p.key} p={p} />
          ))}
        <MissingValuesNote
          items={entries.map((e) => ({ key: e.id, name: e.name, missing: missingValues(e) }))}
          onOpen={(entryId) => router.push({ pathname: '/nutrition/quantite', params: { entryId, date } })}
        />
        <View className="flex-row flex-wrap gap-s8">
          <ProvenanceBadge kind="computed" source={`${DAY_TOTALS_ALGORITHM.id} v${DAY_TOTALS_ALGORITHM.version}`} />
          {totals.count ? <ProvenanceBadge kind="declared" source={`${totals.count} saisie${totals.count > 1 ? 's' : ''}`} /> : null}
        </View>
        {dayTypes.length ? (
          <Button
            label={choosing ? 'Fermer' : 'Changer le type de journée'}
            variant="outline"
            size={36}
            onPress={() => setChoosing(!choosing)}
          />
        ) : (
          <Button label="Créer un type de journée" variant="nutrition" onPress={() => router.push('/nutrition/journees')} />
        )}
        {choosing ? (
          <View className="flex-row flex-wrap gap-s8">
            {dayTypes.map((t) => (
              <ChoiceChip
                key={t.id}
                label={t.name}
                selected={type?.id === t.id}
                onPress={() => {
                  setType.mutate(t.id);
                  setChoosing(false);
                }}
              />
            ))}
            {fromPlan ? (
              <ChoiceChip label="Type par défaut" selected={false} onPress={() => setType.mutate(null)} />
            ) : null}
          </View>
        ) : null}
      </Card>

      {comparison && comparison.hasPlan ? (
        <Card className="gap-s8">
          <CardHeader title="Prévu et réel" right={<ProvenanceBadge kind="computed" />} />
          <Text variant="body">
            Prévu {Math.round(comparison.planned?.energy_kcal ?? 0)} kcal · noté{' '}
            {Math.round(comparison.actual?.energy_kcal ?? 0)} kcal
          </Text>
          <Text variant="caption">
            {comparison.meals.filter((m) => m.status === 'as_planned').length} repas comme prévu,{' '}
            {comparison.meals.filter((m) => m.status === 'different').length} différent
            {comparison.meals.filter((m) => m.status === 'different').length > 1 ? 's' : ''},{' '}
            {comparison.meals.filter((m) => m.status === 'planned_not_logged').length} pas encore noté
            {comparison.meals.filter((m) => m.status === 'planned_not_logged').length > 1 ? 's' : ''}. Un écart
            n’a pas à être rattrapé les jours suivants.
          </Text>
        </Card>
      ) : null}

      {sorted.map(([key, m]) => {
        const items = entries.filter((e) => mealKey(e.meal_slot, e.meal_label) === key);
        const todo = planned.filter((i) => mealKey(i.meal_slot, i.meal_label) === key && !loggedPlanIds.has(i.id));
        const t = sumNutrients(items.map(entryNutrients));
        const title = m.slot === 'custom' ? (m.label ?? mealSlotLabels.custom) : mealSlotLabels[m.slot];
        const mt = mealTargets(targets, split, m.slot);
        const mp = mt ? progressAgainstTargets(t, mt) : null;
        const detail = mp ? mealScoreDetail(mp, items.length > 0) : null;
        return (
          <Card key={key} className="gap-s8">
            <CardHeader
              title={title}
              right={
                <View className="flex-row items-center gap-s8">
                  {items.length ? <Text variant="caption">{Math.round(t.energy_kcal ?? 0)} kcal</Text> : null}
                  <MealScoreFace
                    score={detail?.score ?? null}
                    onPress={() => setExplained(explained === key ? null : key)}
                  />
                </View>
              }
            />
            {detail && mp && explained === key ? <MealScoreExplanation detail={detail} progress={mp} /> : null}
            {mp ? <MealGauges progress={mp} /> : items.length ? <MacroTotals totals={t} compact /> : null}
            {items.map((e) => (
              <FoodRow
                key={e.id}
                title={e.name}
                detail={[e.brand, quantityText(e), macroLine(e)].filter(Boolean).join(' · ')}
                badge={<FoodSourceBadge source={e.source_code} isRecipe={!!e.recipe_id} />}
                onPress={() =>
                  router.push({ pathname: '/nutrition/quantite', params: { entryId: e.id, date } })
                }
                a11yHint="Modifier ou retirer"
              />
            ))}
            {todo.map((i) => (
              <FoodRow
                key={i.id}
                dashed
                title={lineName(i, library.foods, library.recipes)}
                detail={`Prévu · ${quantityText(i)}`}
                right={<Button label="Noter" variant="secondary" size={36} onPress={() => logPlanned([i])} />}
              />
            ))}
            {todo.length > 1 ? (
              <Button label="Noter tout le repas prévu" variant="secondary" size={36} onPress={() => logPlanned(todo)} />
            ) : null}
            {items.length ? <SaveMealFavorite entries={items} slot={m.slot} title={title} /> : null}
            <Button
              label="Ajouter"
              variant="outline"
              size={36}
              accessibilityLabel={`Ajouter au ${title.toLowerCase()}`}
              onPress={() =>
                router.push({
                  pathname: '/nutrition/ajouter',
                  params: { date, slot: m.slot, ...(m.label ? { label: m.label } : {}) },
                })
              }
            />
          </Card>
        );
      })}
      <Button
        label="Ajouter une autre prise"
        variant="outline"
        onPress={() => router.push({ pathname: '/nutrition/ajouter', params: { date, slot: 'custom' } })}
      />
      <ErrorText message={log.isError || setType.isError ? 'L’enregistrement a échoué. Réessaie.' : null} />
      <Hydration date={date} targetMl={type?.water_ml ?? null} />
    </>
  );
}

/** Enregistre le repas noté comme repas favori, pour le noter ensuite en une fois. */
function SaveMealFavorite({ entries, slot, title }: { entries: FoodEntryRow[]; slot: MealSlot; title: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(title);
  const [saved, setSaved] = useState<string | null>(null);
  const lines = favoriteLinesFromEntries(entries);
  const save = useNutritionMutation((s, n: string) =>
    s.saveTemplate(
      null,
      { kind: 'meal', name: n, category: null, day_type_id: null, meal_slot: slot, notes: null, is_favorite: true },
      lines,
    ),
  );
  if (!lines.length) return null;
  if (saved)
    return (
      <Text variant="caption" accessibilityLiveRegion="polite">
        « {saved} » est dans tes repas favoris : retrouve-le dans Ajouter › Repas favoris.
      </Text>
    );
  if (!open)
    return <Button label="Enregistrer en repas favori" variant="secondary" size={36} onPress={() => setOpen(true)} />;
  const skipped = entries.length - lines.length;
  return (
    <View className="gap-s8">
      <TextField label="Nom du repas favori" value={name} onChangeText={setName} maxLength={60} placeholder="Déjeuner du dimanche" />
      {skipped ? (
        <Text variant="caption">
          {skipped} élément{skipped > 1 ? 's' : ''} estimé{skipped > 1 ? 's' : ''} sur photo sans aliment associé ne
          {skipped > 1 ? ' seront' : ' sera'} pas repris.
        </Text>
      ) : null}
      <View className="flex-row flex-wrap gap-s8">
        <Button
          label="Enregistrer"
          variant="nutrition"
          size={36}
          loading={save.isPending}
          disabled={!name.trim()}
          onPress={() => save.mutate(name.trim(), { onSuccess: () => setSaved(name.trim()) })}
        />
        <Button label="Annuler" variant="outline" size={36} onPress={() => setOpen(false)} />
      </View>
      <ErrorText message={save.isError ? nutritionErrorMessage(save.error) : null} />
    </View>
  );
}

/** Hydratation déclarée, facultative. */
function Hydration({ date, targetMl }: { date: string; targetMl: number | null }) {
  const logs = useHydration(date, date);
  const add = useNutritionMutation((s, ml: number) => s.addHydration({ local_date: date, volume_ml: ml }));
  const undo = useNutritionMutation((s, id: string) => s.deleteHydration(id));
  const total = (logs.data ?? []).reduce((s, l) => s + l.volume_ml, 0);
  const last = logs.data?.at(-1);
  return (
    <Card className="gap-s8">
      <CardHeader title="Hydratation" right={<ProvenanceBadge kind="declared" />} />
      <Text variant="body" accessibilityLiveRegion="polite">
        {(total / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} l
        {targetMl ? ` sur ${(targetMl / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} l` : ''}
      </Text>
      <View className="flex-row flex-wrap gap-s8">
        <Button label="+ 250 ml" variant="secondary" size={36} onPress={() => add.mutate(250)} />
        <Button label="+ 500 ml" variant="secondary" size={36} onPress={() => add.mutate(500)} />
        {last ? (
          <Button label="Annuler le dernier" variant="outline" size={36} onPress={() => undo.mutate(last.id)} />
        ) : null}
      </View>
    </Card>
  );
}

function Links({ date }: { date: string }) {
  const router = useRouter();
  return (
    <View className="gap-s8">
      <ListRow title="Ma semaine" summary="Types de journée, repas prévus et séances" onPress={() => router.push({ pathname: '/nutrition/semaine', params: { date } })} />
      <ListRow title="Recettes" summary="Valeurs calculées par part et pour 100 g" onPress={() => router.push('/nutrition/recettes')} />
      <ListRow title="Types de journée et objectifs" summary="Repos, course, musculation, tennis, carb cycling" onPress={() => router.push('/nutrition/journees')} />
      <ListRow title="Journées et repas types" summary="Modèles à réutiliser dans ta semaine" onPress={() => router.push('/nutrition/modeles')} />
      <ListRow title="Bilan" summary="Moyennes, régularité, répartition des repas" onPress={() => router.push('/nutrition/bilan')} />
      <ListRow title="Mes aliments" summary="Aliments créés et produits scannés" onPress={() => router.push('/nutrition/aliments')} />
    </View>
  );
}
