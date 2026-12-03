import { Card, CardHeader, Chip, Text } from '@tandem/ui';
import { Link } from 'expo-router';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Screen } from '@/components/Screen';
import { AutoReviewCard } from '@/features/coach/autoReview';
import { CoordinationCard } from '@/features/coordination/AlertCard';
import { TodayNutritionCard } from '@/features/nutrition/TodayCard';
import { ReadinessCard } from '@/features/recovery/components';
import { useRecoveryAnalysis } from '@/features/recovery/hooks';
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
        <TodayRecoveryCard />
      </View>
      {/* Moteur de coordination (Phase 8) : contradictions sport ↔ nutrition ↔ récupération. */}
      {ready ? <CoordinationCard today={today} /> : null}
      {/* Initiative des coachs : bilan de la semaine préparé à la première ouverture. */}
      {ready ? <AutoReviewCard /> : null}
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
        <Card className="gap-s8 md:flex-1">
          <CardHeader
            title="Séance prévue"
            right={
              first?.start_time ? (
                <Chip label={first.start_time.slice(0, 5)} variant="accent" />
              ) : (
                <Chip label="Sport" variant="sport" />
              )
            }
          />
          {planned.isPending ? (
            <Text variant="secondary">…</Text>
          ) : first ? (
            <>
              <Text className="font-display text-[22px] leading-[26px]">
                {first.title ?? sessionTypeLabel(first) ?? sportLabels[first.sport]}
              </Text>
              <Text variant="secondary" className="text-[14px]">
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
            <Text variant="secondary">Rien au programme aujourd’hui.</Text>
          )}
          {done.data?.length ? (
            <Text variant="caption">
              {done.data.length} activité{done.data.length > 1 ? 's' : ''} enregistrée
              {done.data.length > 1 ? 's' : ''} aujourd’hui.
            </Text>
          ) : null}
        </Card>
      </Pressable>
    </Link>
  );
}

/** État du jour (moteur de récupération, Phase 5). */
function TodayRecoveryCard() {
  const analysis = useRecoveryAnalysis();
  const r = analysis.data?.readiness.value;
  return (
    <Link href="/recuperation" asChild>
      <Pressable accessibilityRole="button" className="flex-1 active:opacity-80">
        {r ? (
          <ReadinessCard
            readiness={r}
            footer={
              r.hasCheckinToday ? null : (
                <Text variant="caption">Touche pour faire ton check-in du jour.</Text>
              )
            }
          />
        ) : (
          <Card variant="recovery" className="flex-1 gap-s8">
            <Chip label="Récupération" variant="recovery" />
            <Text variant="heading">État du jour</Text>
            {analysis.isPending ? (
              <ActivityIndicator accessibilityLabel="Chargement : état du jour" />
            ) : (
              <Text variant="secondary">État indisponible pour le moment.</Text>
            )}
          </Card>
        )}
      </Pressable>
    </Link>
  );
}
