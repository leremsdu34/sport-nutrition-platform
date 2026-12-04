import type { ActivityRow, DayTypeRow, FoodEntryRow, FoodItemRow, PlanDay, PlannedSessionRow } from '@tandem/api-client';
import { addDays, startOfWeek, weekDates } from '@tandem/domain';
import {
  DAY_TYPE_SUGGESTION_ALGORITHM,
  dayTotals,
  sumNutrients,
  suggestDayType,
  type SessionLike,
} from '@tandem/nutrition-engine';
import { Button, Card, CardHeader, ProvenanceBadge, Text } from '@tandem/ui';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { LevelChip } from '@/features/nutrition/components';
import { DayTypePicker } from '@/features/nutrition/DayTypes';
import {
  useDayTypes,
  useEntries,
  useLibrary,
  useNutritionMutation,
  usePlan,
} from '@/features/nutrition/hooks';
import { carbLevelShort } from '@/features/nutrition/labels';
import { dayTypeFor, storedLineNutrients, type RecipeBookEntry } from '@/features/nutrition/model';
import { ErrorText, QueryState, SportScreen } from '@/features/sport/components';
import { useActivities, usePlanned, useSportContext } from '@/features/sport/hooks';
import { longDate, shortDate, sportLabels } from '@/features/sport/labels';

/**
 * Semaine nutritionnelle (cahier § 7.8 et § 10.3) : séances prévues et réalisées, type de
 * journée de chaque jour, suggestion du moteur avec ses raisons, repas prévus et notés.
 */
export default function WeekScreen() {
  const ctx = useSportContext();
  const params = useLocalSearchParams<{ date?: string }>();
  const [start, setStart] = useState<string | null>(null);
  const weekStart = start ?? startOfWeek(params.date ?? ctx.today, ctx.weekStartsOn);
  const to = addDays(weekStart, 6);
  const planned = usePlanned(weekStart, to);
  const activities = useActivities({ from: weekStart, to });
  const plan = usePlan(weekStart, to);
  const dayTypes = useDayTypes();
  const entries = useEntries(weekStart, to);
  const foodIds = useMemo(
    () => (plan.data ?? []).flatMap((d) => d.items.flatMap((i) => (i.food_item_id ? [i.food_item_id] : []))),
    [plan.data],
  );
  const library = useLibrary(foodIds);
  const all = [planned, activities, plan, dayTypes, entries];
  const query = {
    isPending: !ctx.ready || all.some((q) => q.isPending) || library.isPending,
    isError: all.some((q) => q.isError) || library.isError,
    data:
      planned.data && activities.data && plan.data && dayTypes.data && entries.data && library.data
        ? {
            planned: planned.data,
            activities: activities.data,
            plan: plan.data,
            dayTypes: dayTypes.data,
            entries: entries.data,
            library: library.data,
          }
        : undefined,
    refetch: () => {
      for (const q of all) void q.refetch();
      library.refetch();
    },
  };
  return (
    <SportScreen title="Ma semaine" intro="Ton calendrier nutritionnel suit ton calendrier sportif.">
      <View className="flex-row items-center gap-s8">
        <Button label="‹" variant="outline" size={36} accessibilityLabel="Semaine précédente" onPress={() => setStart(addDays(weekStart, -7))} />
        <Text variant="heading" className="flex-1 text-center" accessibilityLiveRegion="polite">
          Semaine du {shortDate(weekStart)}
        </Text>
        <Button label="›" variant="outline" size={36} accessibilityLabel="Semaine suivante" onPress={() => setStart(addDays(weekStart, 7))} />
      </View>
      <QueryState query={query} label="ta semaine">
        {(d) => (
          <>
            {weekDates(weekStart).map((date) => (
              <DayCard
                key={date}
                date={date}
                today={ctx.today}
                planned={d.planned.filter((p) => p.scheduled_on === date)}
                activities={d.activities.filter((a) => a.local_date === date)}
                plan={d.plan.find((p) => p.day.local_date === date) ?? null}
                dayTypes={d.dayTypes}
                entries={d.entries.filter((e) => e.local_date === date)}
                foods={d.library.foods}
                recipes={d.library.recipes}
              />
            ))}
            <ProvenanceBadge
              kind="computed"
              source={`suggestions ${DAY_TYPE_SUGGESTION_ALGORITHM.id} v${DAY_TYPE_SUGGESTION_ALGORITHM.version}`}
            />
          </>
        )}
      </QueryState>
    </SportScreen>
  );
}

/** Séances du jour pour le moteur : réalisées, et prévues pas encore réalisées. */
function sessionsOf(planned: PlannedSessionRow[], activities: ActivityRow[]): SessionLike[] {
  const doneIds = new Set(activities.map((a) => a.planned_session_id).filter(Boolean));
  return [
    ...activities.map((a) => ({ sport: a.sport, durationMin: Math.round(a.duration_s / 60), rpe: a.rpe, done: true })),
    ...planned
      .filter((p) => p.status === 'planned' && !doneIds.has(p.id))
      .map((p) => ({ sport: p.sport, durationMin: p.planned_duration_min, rpe: p.target_rpe, done: false })),
  ];
}

function DayCard({
  date,
  today,
  planned,
  activities,
  plan,
  dayTypes,
  entries,
  foods,
  recipes,
}: {
  date: string;
  today: string;
  planned: PlannedSessionRow[];
  activities: ActivityRow[];
  plan: PlanDay | null;
  dayTypes: DayTypeRow[];
  entries: FoodEntryRow[];
  foods: Map<string, FoodItemRow>;
  recipes: Map<string, RecipeBookEntry>;
}) {
  const router = useRouter();
  const sessions = sessionsOf(planned, activities);
  const { type, fromPlan } = dayTypeFor(plan?.day.day_type_id, dayTypes);
  const suggestion = dayTypes.length ? suggestDayType(sessions, dayTypes).value : null;
  const showSuggestion = suggestion?.dayTypeId && suggestion.dayTypeId !== type?.id;
  const [why, setWhy] = useState(false);
  const setType = useNutritionMutation((s, id: string | null) => s.setPlanDayType(date, id));
  const clear = useNutritionMutation((s, id: string) => s.clearPlanDay(id));
  const items = plan?.items ?? [];
  const plannedKcal = items.length
    ? sumNutrients(items.flatMap((i) => storedLineNutrients(i, foods, recipes) ?? [])).energy_kcal
    : null;
  const actual = entries.length ? dayTotals(entries).energy_kcal : null;
  const label = longDate(date);
  const suggested = dayTypes.find((t) => t.id === suggestion?.dayTypeId);

  return (
    <Card className={`gap-s8 ${date === today ? 'border-2 border-nutrition' : ''}`}>
      <CardHeader
        title={label.charAt(0).toUpperCase() + label.slice(1)}
        right={<LevelChip level={type?.carb_level ? carbLevelShort[type.carb_level] : null} />}
      />
      <Text variant="caption">
        {sessions.length
          ? sessions
              .map((s) => `${sportLabels[s.sport]}${s.durationMin ? ` ${s.durationMin} min` : ''}${s.done ? ' (réalisée)' : ''}`)
              .join(' · ')
          : 'Pas de séance'}
      </Text>
      <DayTypePicker date={date} current={type} fromPlan={fromPlan} types={dayTypes} />
      {type?.energy_kcal ? <Text variant="caption">Objectif {type.energy_kcal} kcal</Text> : null}
      <Text variant="caption">
        {items.length
          ? `${items.length} aliment${items.length > 1 ? 's' : ''} prévu${items.length > 1 ? 's' : ''}${plannedKcal !== null ? ` (${Math.round(plannedKcal)} kcal)` : ''}`
          : 'Aucun repas prévu'}
        {actual !== null ? ` · noté ${Math.round(actual)} kcal` : ''}
      </Text>
      {showSuggestion && suggested ? (
        <View className="gap-s8 rounded-control border border-dashed border-nutrition p-s12">
          <Text variant="body">Suggestion : {suggested.name}</Text>
          {why ? (
            suggestion.reasons.map((r) => (
              <Text key={r} variant="caption">
                {r}
              </Text>
            ))
          ) : null}
          <View className="flex-row flex-wrap gap-s8">
            <Button
              label="Valider"
              variant="nutrition"
              size={36}
              accessibilityLabel={`Valider ${suggested.name} pour ce jour`}
              loading={setType.isPending}
              onPress={() => setType.mutate(suggested.id)}
            />
            <Button label={why ? 'Masquer' : 'Pourquoi ?'} variant="outline" size={36} onPress={() => setWhy(!why)} />
          </View>
        </View>
      ) : null}
      <View className="flex-row flex-wrap gap-s8">
        <Button
          label="Journal"
          variant="outline"
          size={36}
          accessibilityLabel={`Ouvrir le journal du ${label}`}
          onPress={() => router.push({ pathname: '/nutrition/jour', params: { date } })}
        />
        <Button
          label="Prévoir un repas"
          variant="secondary"
          size={36}
          onPress={() => router.push({ pathname: '/nutrition/ajouter', params: { date, mode: 'plan', slot: 'lunch' } })}
        />
        {plan && items.length ? (
          <Button label="Vider le plan" variant="outline" size={36} onPress={() => clear.mutate(plan.day.id)} />
        ) : null}
      </View>
      <ErrorText message={setType.isError || clear.isError ? 'L’enregistrement a échoué. Réessaie.' : null} />
    </Card>
  );
}
