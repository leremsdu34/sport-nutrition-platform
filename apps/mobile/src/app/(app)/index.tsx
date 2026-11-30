import { Card, Chip, ProvenanceBadge, Text } from '@tandem/ui';
import { Link } from 'expo-router';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Screen } from '@/components/Screen';
import { ReadinessCard } from '@/features/recovery/components';
import { useRecoveryAnalysis } from '@/features/recovery/hooks';
import { sessionTypeLabel } from '@/features/sport/components';
import { useActivities, usePlanned, useSportContext } from '@/features/sport/hooks';
import { sportLabels } from '@/features/sport/labels';
import { useSessionStore } from '@/lib/session';

/** Prototype d'Accueil (validation NativeWind sur iOS, Android et web, spec Phase 1). */
export default function HomeScreen() {
  const initial = useSessionStore((s) => s.session?.user.email?.[0]?.toUpperCase() ?? '?');
  return (
    <Screen>
      <View className="flex-row items-center justify-between">
        <Text variant="label">Aujourd’hui</Text>
        {/* Accès au profil sur mobile (spec Phase 1 : avatar). */}
        <Link href="/profil" asChild>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ouvrir mon profil"
            className="h-[44px] w-[44px] items-center justify-center rounded-pill bg-sport/15 active:opacity-80 md:hidden"
          >
            <Text variant="heading">{initial}</Text>
          </Pressable>
        </Link>
      </View>
      <Text variant="title" accessibilityRole="header">
        Qu’est-ce que je fais aujourd’hui ?
      </Text>
      <View className="gap-s12 md:flex-row">
        <TodaySportCard />
        <Card className="flex-1 gap-s8">
          <Chip label="Nutrition" variant="nutrition" />
          <Text variant="heading">Apports restants</Text>
          <Text variant="display">—</Text>
          <ProvenanceBadge kind="computed" source="moteur à venir" />
        </Card>
        <TodayRecoveryCard />
      </View>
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
      <Pressable accessibilityRole="button" className="flex-1 active:opacity-80">
        <Card variant="featured" className="flex-1 gap-s8">
          <Chip label="Sport" variant="sport" />
          <Text variant="heading">Séance prévue</Text>
          {planned.isPending ? (
            <Text variant="secondary">…</Text>
          ) : first ? (
            <Text variant="secondary">
              {first.title ?? sessionTypeLabel(first) ?? sportLabels[first.sport]}
              {first.start_time ? ` à ${first.start_time.slice(0, 5)}` : ''}
              {first.planned_duration_min ? ` · ${first.planned_duration_min} min` : ''}
              {open.length > 1 ? ` (+${open.length - 1})` : ''}
            </Text>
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
