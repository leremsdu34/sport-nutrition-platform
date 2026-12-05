import { addDays } from '@tandem/domain';
import { nutritionReview, REVIEW_ALGORITHM, type NutritionReview } from '@tandem/nutrition-engine';
import { Card, CardHeader, ChoiceChip, ProvenanceBadge, Text } from '@tandem/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { useDayTypes, useEntries, useHydration, usePlan, periodDates } from '@/features/nutrition/hooks';
import { carbLevelShort, mealSlotLabels } from '@/features/nutrition/labels';
import { dayTypeFor, targetsOf } from '@/features/nutrition/model';
import { BarChart, QueryState, SportScreen, Stat } from '@/features/sport/components';
import { useActivities, useSportContext } from '@/features/sport/hooks';

const PERIODS = [7, 14, 30] as const;

/** Bilan nutritionnel (Phase 6) : des faits chiffrés, sans note ni couleur d'alerte. */
export default function ReviewScreen() {
  const ctx = useSportContext();
  const [days, setDays] = useState<(typeof PERIODS)[number]>(7);
  const from = addDays(ctx.today, -(days - 1));
  const entries = useEntries(from, ctx.today);
  const plan = usePlan(from, ctx.today);
  const dayTypes = useDayTypes();
  const water = useHydration(from, ctx.today);
  const activities = useActivities({ from, to: ctx.today });
  const all = [entries, plan, dayTypes, water, activities];
  const data =
    entries.data && plan.data && dayTypes.data && water.data && activities.data
      ? nutritionReview(
          periodDates(ctx.today, days).map((date) => {
            const { type } = dayTypeFor(plan.data?.find((p) => p.day.local_date === date)?.day.day_type_id, dayTypes.data ?? []);
            const ml = (water.data ?? []).filter((w) => w.local_date === date).reduce((s, w) => s + w.volume_ml, 0);
            return {
              date,
              targets: targetsOf(type),
              carbLevel: type?.carb_level ?? null,
              trained: (activities.data ?? []).some((a) => a.local_date === date),
              waterMl: ml || null,
            };
          }),
          entries.data,
        )
      : undefined;
  const query = {
    isPending: !ctx.ready || all.some((q) => q.isPending),
    isError: all.some((q) => q.isError),
    data,
    refetch: () => all.forEach((q) => void q.refetch()),
  };
  return (
    <SportScreen title="Bilan nutritionnel" intro="Moyennes sur les jours saisis : un jour sans saisie ne compte pas comme un jour à 0.">
      <View className="flex-row flex-wrap gap-s8">
        {PERIODS.map((p) => (
          <ChoiceChip key={p} label={`${p} jours`} selected={days === p} onPress={() => setDays(p)} />
        ))}
      </View>
      <QueryState query={query} label="ton bilan">
        {(r) => <Content r={r.value} completeness={r.completeness} />}
      </QueryState>
    </SportScreen>
  );
}

const n0 = (v: number | null | undefined) => (v == null ? '—' : Math.round(v).toLocaleString('fr-FR'));

function Content({ r, completeness }: { r: NutritionReview; completeness: number }) {
  const a = r.average.average;
  return (
    <>
      <Card className="gap-s8">
        <CardHeader title="En bref" right={<ProvenanceBadge kind="computed" source={`${REVIEW_ALGORITHM.id} v${REVIEW_ALGORITHM.version}`} />} />
        {r.highlights.map((h) => (
          <Text key={h} variant="body">
            {h}
          </Text>
        ))}
        <ProvenanceBadge kind="declared" source={`saisies, ${Math.round(completeness * 100)} % des jours`} />
      </Card>
      <View className="flex-row flex-wrap gap-s8">
        <Stat label="Énergie moyenne" value={`${n0(a.energy_kcal)} kcal`} />
        <Stat label="Protéines" value={`${n0(a.protein_g)} g`} />
        <Stat label="Glucides" value={`${n0(a.carbs_g)} g`} />
        <Stat label="Lipides" value={`${n0(a.fat_g)} g`} />
      </View>
      {r.averageTargets.energy_kcal ? (
        <Card className="gap-s8">
          <CardHeader title="Par rapport aux objectifs" />
          <Text variant="body">
            Objectif moyen {n0(r.averageTargets.energy_kcal)} kcal · Protéines {n0(r.averageTargets.protein_g)} g · Glucides{' '}
            {n0(r.averageTargets.carbs_g)} g · Lipides {n0(r.averageTargets.fat_g)} g
          </Text>
          <Text variant="caption">
            Énergie à ±10 % de l’objectif : {r.daysNearEnergyTarget} jour{r.daysNearEnergyTarget > 1 ? 's' : ''} sur{' '}
            {r.daysWithEnergyTarget}. Protéines atteintes : {r.daysProteinReached} sur {r.daysWithProteinTarget}.
          </Text>
        </Card>
      ) : null}
      <Card className="gap-s8">
        <CardHeader title="Énergie par jour" />
        <BarChart
          label="Énergie consommée par jour"
          tone="nutrition"
          format={(v) => `${Math.round(v)} kcal`}
          data={r.days.map((d) => ({
            key: d.date,
            label: d.date.slice(8, 10).replace(/^0/, ''),
            value: d.totals?.energy_kcal ?? 0,
            partial: (d.totals?.incomplete.length ?? 0) > 0,
          }))}
        />
      </Card>
      {r.mealShares.length ? (
        <Card className="gap-s8">
          <CardHeader title="Répartition des repas" />
          {r.mealShares.map((m) => (
            <Text key={m.slot} variant="body">
              {mealSlotLabels[m.slot]} : {Math.round(m.share * 100)} % de l’énergie
            </Text>
          ))}
        </Card>
      ) : null}
      {r.carbsByLevel.some((c) => c.level !== 'none') ? (
        <Card className="gap-s8">
          <CardHeader title="Glucides selon le niveau du jour" />
          {r.carbsByLevel.map((c) => (
            <Text key={c.level} variant="body">
              {c.level === 'none' ? 'Sans niveau' : carbLevelShort[c.level]} : {n0(c.carbs_g)} g en moyenne ({c.days} jour
              {c.days > 1 ? 's' : ''})
            </Text>
          ))}
        </Card>
      ) : null}
      <Card className="gap-s8">
        <CardHeader title="Jours d’entraînement et de repos" />
        <Text variant="body">
          Entraînement : {n0(r.trainingVsRest.trained)} kcal · repos : {n0(r.trainingVsRest.rest)} kcal (moyennes)
        </Text>
        {r.averageWaterMl ? (
          <Text variant="caption">
            Hydratation notée : {(r.averageWaterMl / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} l par jour en
            moyenne.
          </Text>
        ) : null}
      </Card>
    </>
  );
}
