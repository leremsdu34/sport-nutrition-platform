import type { FoodItemRow, TemplateDetail } from '@tandem/api-client';
import { addDays, startOfWeek, weekDates } from '@tandem/domain';
import { sumNutrients } from '@tandem/nutrition-engine';
import { Button, Card, CardHeader, ChoiceChip, EmptyState, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { macroLine } from '@/features/nutrition/components';
import {
  nutritionErrorMessage,
  useDayTypes,
  useLibrary,
  useNutritionMutation,
  useTemplates,
} from '@/features/nutrition/hooks';
import { dayCategoryLabels, mealSlotLabels } from '@/features/nutrition/labels';
import { storedLineNutrients, type RecipeBookEntry } from '@/features/nutrition/model';
import { ErrorText, QueryState, SportScreen } from '@/features/sport/components';
import { useSportContext } from '@/features/sport/hooks';
import { dayLabels, shortDate } from '@/features/sport/labels';

/** Journées types et repas types (cahier § 7.7) : modèles à affecter à une ou plusieurs dates. */
export default function TemplatesScreen() {
  const router = useRouter();
  const templates = useTemplates();
  const foodIds = useMemo(
    () => (templates.data ?? []).flatMap((t) => t.items.flatMap((i) => (i.food_item_id ? [i.food_item_id] : []))),
    [templates.data],
  );
  const library = useLibrary(foodIds);
  const dayTypes = useDayTypes();
  const query = {
    isPending: templates.isPending || library.isPending,
    isError: templates.isError || library.isError,
    data: templates.data && library.data ? { templates: templates.data, library: library.data } : undefined,
    refetch: () => {
      void templates.refetch();
      library.refetch();
    },
  };
  return (
    <SportScreen
      title="Journées et repas types"
      intro="Prépare tes journées habituelles (veille de sortie longue, jour de musculation…) et affecte-les à tes dates."
    >
      <View className="flex-row flex-wrap gap-s8">
        <Button
          label="Nouvelle journée type"
          variant="nutrition"
          size={36}
          onPress={() => router.push({ pathname: '/nutrition/modeles/[id]', params: { id: 'journee' } })}
        />
        <Button
          label="Nouveau repas type"
          variant="outline"
          size={36}
          onPress={() => router.push({ pathname: '/nutrition/modeles/[id]', params: { id: 'repas' } })}
        />
      </View>
      <QueryState query={query} label="tes modèles">
        {({ templates: list, library: lib }) =>
          list.length ? (
            <>
              {list.map((t) => (
                <TemplateCard
                  key={t.template.id}
                  t={t}
                  foods={lib.foods}
                  recipes={lib.recipes}
                  dayTypeName={dayTypes.data?.find((d) => d.id === t.template.day_type_id)?.name ?? null}
                />
              ))}
            </>
          ) : (
            <EmptyState title="Aucun modèle" body="Crée une journée type pour remplir ta semaine en un geste." />
          )
        }
      </QueryState>
    </SportScreen>
  );
}

function TemplateCard({
  t,
  foods,
  recipes,
  dayTypeName,
}: {
  t: TemplateDetail;
  foods: Map<string, FoodItemRow>;
  recipes: Map<string, RecipeBookEntry>;
  dayTypeName: string | null;
}) {
  const router = useRouter();
  const ctx = useSportContext();
  const [applying, setApplying] = useState(false);
  const [dates, setDates] = useState<string[]>([]);
  const [replace, setReplace] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [week, setWeek] = useState(startOfWeek(ctx.today, ctx.weekStartsOn));
  const apply = useNutritionMutation((s, v: Parameters<typeof s.applyTemplate>[0]) => s.applyTemplate(v));
  const duplicate = useNutritionMutation((s, id: string) => s.duplicateTemplate(id));
  const remove = useNutritionMutation((s, id: string) => s.deleteTemplate(id));
  const total = sumNutrients(t.items.flatMap((i) => storedLineNutrients(i, foods, recipes) ?? []));
  const tpl = t.template;
  const onError = (e: unknown) => setError(nutritionErrorMessage(e));
  const days = weekDates(week);

  return (
    <Card className="gap-s8">
      <CardHeader title={`${tpl.is_favorite ? '★ ' : ''}${tpl.name}`} right={tpl.kind === 'day' ? 'Journée' : 'Repas'} />
      <Text variant="caption">
        {[
          tpl.category ? dayCategoryLabels[tpl.category] : null,
          dayTypeName ? `type « ${dayTypeName} »` : null,
          tpl.meal_slot ? mealSlotLabels[tpl.meal_slot] : null,
          `${t.items.length} ligne${t.items.length > 1 ? 's' : ''}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {t.items.length ? <Text variant="body">{macroLine(total)}</Text> : null}
      <View className="flex-row flex-wrap gap-s8">
        <Button label="Appliquer" variant="secondary" size={36} accessibilityLabel={`Appliquer ${tpl.name}`} onPress={() => setApplying(!applying)} />
        <Button
          label="Modifier"
          variant="outline"
          size={36}
          accessibilityLabel={`Modifier ${tpl.name}`}
          onPress={() => router.push({ pathname: '/nutrition/modeles/[id]', params: { id: tpl.id } })}
        />
        <Button label="Dupliquer" variant="outline" size={36} accessibilityLabel={`Dupliquer ${tpl.name}`} onPress={() => duplicate.mutate(tpl.id, { onError })} />
        <Button label="Supprimer" variant="outline" size={36} accessibilityLabel={`Supprimer ${tpl.name}`} onPress={() => remove.mutate(tpl.id, { onError })} />
      </View>
      {applying ? (
        <View className="gap-s8 rounded-control bg-surface-2 p-s12">
          <View className="flex-row items-center gap-s8">
            <Button label="‹" variant="outline" size={36} accessibilityLabel="Semaine précédente" onPress={() => setWeek(addDays(week, -7))} />
            <Text variant="label" className="flex-1 text-center">
              Semaine du {shortDate(week)}
            </Text>
            <Button label="›" variant="outline" size={36} accessibilityLabel="Semaine suivante" onPress={() => setWeek(addDays(week, 7))} />
          </View>
          <View className="flex-row flex-wrap gap-s8">
            {days.map((d) => {
              const wd = new Date(`${d}T00:00:00Z`).getUTCDay() || 7;
              return (
                <ChoiceChip
                  key={d}
                  label={`${dayLabels[wd as keyof typeof dayLabels]} ${d.slice(8, 10)}`}
                  selected={dates.includes(d)}
                  onPress={() => setDates(dates.includes(d) ? dates.filter((x) => x !== d) : [...dates, d])}
                />
              );
            })}
          </View>
          {tpl.kind === 'day' ? (
          <View className="flex-row flex-wrap gap-s8">
            <ChoiceChip label="Remplacer les repas prévus" selected={replace} onPress={() => setReplace(true)} />
            <ChoiceChip label="Ajouter aux repas prévus" selected={!replace} onPress={() => setReplace(false)} />
          </View>
          ) : (
            <Text variant="caption">Le repas s’ajoute aux repas déjà prévus.</Text>
          )}
          <ErrorText message={error} />
          {done ? (
            <Text variant="caption" accessibilityLiveRegion="polite">
              {done}
            </Text>
          ) : null}
          <Button
            label={`Appliquer à ${dates.length} jour${dates.length > 1 ? 's' : ''}`}
            variant="nutrition"
            disabled={!dates.length}
            loading={apply.isPending}
            onPress={() => {
              setError(null);
              apply.mutate(
                { template_id: tpl.id, dates, replace, slot: null },
                {
                  onSuccess: (n) => {
                    setDone(`Repas prévus sur ${n} jour${n > 1 ? 's' : ''}.`);
                    setDates([]);
                  },
                  onError,
                },
              );
            }}
          />
        </View>
      ) : null}
    </Card>
  );
}
