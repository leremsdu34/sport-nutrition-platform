import { Card, Chip, Text } from '@tandem/ui';
import { Link } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Screen } from '@/components/Screen';
import { BriefCard } from '@/features/coach/dailyBriefs';
import { CoordinationCard } from '@/features/coordination/AlertCard';
import { TodayNutritionCard } from '@/features/nutrition/TodayCard';
import { FormMeasures } from '@/features/recovery/components';
import { sessionTypeLabel } from '@/features/sport/components';
import { useActivities, usePlanned, useSportContext } from '@/features/sport/hooks';
import { longDate, sportLabels } from '@/features/sport/labels';

/** Prototype d'Accueil (validation NativeWind sur iOS, Android et web, spec Phase 1). */
export default function HomeScreen() {
  const { today, ready } = useSportContext();
  const date = longDate(today);
  return (
    <Screen>
      {/* Titre « Accueil », saisie rapide et avatar : barre du haut (Screen). */}
      <Text variant="secondary" className="text-[14px]">
        {date.charAt(0).toUpperCase() + date.slice(1)}
      </Text>
      <View className="gap-s12 md:flex-row">
        <TodaySportCard />
        <TodayNutritionCard />
      </View>
      {/* Synthèse quotidienne de l'état de forme : sommeil et récupération mesurés (Health
          Connect) rapprochés des séances passées et prévues, par le coach sportif. */}
      <BriefCard brief="form" variant="recovery">
        <FormMeasures />
      </BriefCard>
      {/* Bilans préparés automatiquement chaque jour par les coachs. */}
      <View className="gap-s12 md:flex-row">
        <BriefCard brief="training" />
        <BriefCard brief="nutrition" />
      </View>
      {/* Moteur de coordination (Phase 8) : contradictions sport ↔ nutrition ↔ récupération. */}
      {ready ? <CoordinationCard today={today} /> : null}
    </Screen>
  );
}

/** Séance du jour (calendrier sportif, Phase 4). */
function TodaySportCard() {
  const ctx = useSportContext();
  const planned = usePlanned(ctx.today, ctx.today);
  const done = useActivities({ from: ctx.today, to: ctx.today });
  const open = (planned.data ?? []).filter((p) => p.status === 'planned');
  const first = open[0];
  return (
    <Link href="/sport" asChild>
      <Pressable accessibilityRole="button" className="active:opacity-80 md:flex-1">
        <Card variant="hero" className="gap-s8 md:flex-1">
          <View className="flex-row flex-wrap items-center justify-between gap-s8">
            <Text variant="card-title" accessibilityRole="header" className="text-surface/80">
              Séance prévue
            </Text>
            {first?.start_time ? (
              <Chip label={first.start_time.slice(0, 5)} variant="accent" />
            ) : null}
          </View>
          {planned.isPending ? (
            <Text className="text-surface">…</Text>
          ) : first ? (
            <>
              <Text className="font-display text-[26px] leading-[30px] text-surface">
                {first.title ?? sessionTypeLabel(first) ?? sportLabels[first.sport]}
              </Text>
              <Text className="text-[14px] text-surface/80">
                {[
                  sportLabels[first.sport],
                  first.planned_duration_min ? `${first.planned_duration_min} min` : null,
                  open.length > 1 ? `+${open.length - 1} autre${open.length > 2 ? 's' : ''}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </>
          ) : (
            <Text className="text-surface/80">Rien au programme aujourd’hui.</Text>
          )}
          {done.data?.length ? (
            <Text variant="caption" className="text-surface/80">
              {done.data.length} activité{done.data.length > 1 ? 's' : ''} enregistrée
              {done.data.length > 1 ? 's' : ''} aujourd’hui.
            </Text>
          ) : null}
        </Card>
      </Pressable>
    </Link>
  );
}
