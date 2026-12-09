import { Card, Icon, Text, semantic } from '@tandem/ui';
import { Link } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Screen } from '@/components/Screen';
import { BriefCard } from '@/features/coach/dailyBriefs';
import { CoordinationCard } from '@/features/coordination/AlertCard';
import { useThemeScheme } from '@/features/profile/use-theme-scheme';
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
  const scheme = useThemeScheme();
  return (
    <Link href="/sport" asChild>
      <Pressable accessibilityRole="button" className="active:opacity-80 md:flex-1">
        <Card variant="hero" className="gap-s12 md:flex-1">
          {/* Carte façon fil d'activités : pictogramme, titre, puis les chiffres clés en grand. */}
          <View className="flex-row items-center gap-s12">
            <View className="h-[40px] w-[40px] items-center justify-center rounded-pill bg-energy/15">
              <Icon name="sport" size={20} color={semantic.energy[scheme]} />
            </View>
            <View className="flex-1">
              <Text variant="caption" accessibilityRole="header">
                Séance prévue · aujourd’hui
              </Text>
              <Text className="font-extrabold text-[20px] leading-[25px]" numberOfLines={2}>
                {planned.isPending
                  ? '…'
                  : first
                    ? (first.title ?? sessionTypeLabel(first) ?? sportLabels[first.sport])
                    : 'Rien au programme'}
              </Text>
            </View>
          </View>
          {first ? (
            <View className="flex-row gap-s24">
              <Stat label="Sport" value={sportLabels[first.sport]} />
              {first.planned_duration_min ? (
                <Stat label="Durée" value={`${first.planned_duration_min} min`} />
              ) : null}
              {first.planned_distance_m ? (
                <Stat
                  label="Distance"
                  value={`${(first.planned_distance_m / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`}
                />
              ) : null}
              {first.start_time ? (
                <Stat label="Heure" value={first.start_time.slice(0, 5)} />
              ) : null}
            </View>
          ) : null}
          {open.length > 1 ? (
            <Text variant="caption">
              +{open.length - 1} autre{open.length > 2 ? 's' : ''} séance
              {open.length > 2 ? 's' : ''} aujourd’hui
            </Text>
          ) : null}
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

/** Chiffre clé d'une carte d'activité : petite étiquette grise, valeur en gras. */
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View className="gap-[2px]">
      <Text variant="label">{label}</Text>
      <Text className="font-bold text-[18px] leading-[22px]" numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}
