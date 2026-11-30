import { dayTotals, progressAgainstTargets } from '@tandem/nutrition-engine';
import { Card, CardHeader, ProvenanceBadge, Text } from '@tandem/ui';
import { Link } from 'expo-router';
import { Pressable } from 'react-native';

import { useSportContext } from '@/features/sport/hooks';

import { EnergySummary, MacroBar } from './components';
import { useDayTypes, useEntries, usePlan } from './hooks';
import { dayTypeFor, targetsOf } from './model';

/** Carte « Apports du jour » de l'Accueil : ce qu'il reste à manger, sans jugement. */
export function TodayNutritionCard() {
  const ctx = useSportContext();
  const entries = useEntries(ctx.today, ctx.today);
  const plan = usePlan(ctx.today, ctx.today);
  const dayTypes = useDayTypes();
  const ready = entries.data && plan.data && dayTypes.data;
  const { type } = dayTypeFor(plan.data?.[0]?.day.day_type_id, dayTypes.data ?? []);
  const progress = ready ? progressAgainstTargets(dayTotals(entries.data ?? []), targetsOf(type)) : [];
  return (
    <Link href="/nutrition" asChild>
      <Pressable accessibilityRole="button" className="active:opacity-80 md:flex-1">
        <Card className="gap-s8 md:flex-1">
          <CardHeader title="Apports du jour" right={<ProvenanceBadge kind="computed" />} />
          {ready ? (
            <>
              <EnergySummary p={progress.find((p) => p.key === 'energy_kcal')} />
              {progress
                .filter((p) => p.key === 'protein_g' || p.key === 'carbs_g' || p.key === 'fat_g')
                .map((p) => (
                  <MacroBar key={p.key} p={p} />
                ))}
              {type ? <Text variant="caption">{type.name}</Text> : null}
            </>
          ) : (
            <Text variant="secondary">…</Text>
          )}
        </Card>
      </Pressable>
    </Link>
  );
}
