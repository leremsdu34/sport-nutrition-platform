import type { ProgressionLayout } from '@tandem/domain';
import { ChoiceChip, ListRow, Text, Toggle } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { useProfile, useProfileMutation } from '@/features/profile/hooks';
import { useActivityLevels, useProgressionLayout } from '@/features/progression/hooks';
import { SportScreen } from '@/features/sport/components';
import { levelLabels } from '@/features/sport/labels';

const LAYOUTS: { value: ProgressionLayout; label: string; hint: string }[] = [
  { value: 'feed', label: 'Fil de cartes', hint: 'Tout sur un seul écran, qui défile.' },
  { value: 'tabs', label: 'Onglets', hint: 'Corps, Calories, Course, Muscu : un sujet à la fois.' },
];

/**
 * Paramètres de Progression (roue crantée à gauche du « + », comme Nutrition et Sport ; demande
 * de Remi du 12/12/2026) : affichage, cibles du corps, niveau et objectifs par activité.
 */
export default function ProgressionSettingsScreen() {
  const router = useRouter();
  const layout = useProgressionLayout();
  const levels = useActivityLevels();
  const save = useProfileMutation((s, v: ProgressionLayout) =>
    s.updatePreferences({ progression_layout: v }),
  );
  const trend = useProfile().data?.preferences.weight_trend ?? false;
  const saveTrend = useProfileMutation((s, v: boolean) => s.updatePreferences({ weight_trend: v }));
  const level = (sport: string) => {
    const l = levels.data?.find((x) => x.sport === sport)?.level;
    return l ? `Niveau ${levelLabels[l].toLowerCase()} · ` : '';
  };
  return (
    <SportScreen title="Paramètres progression">
      <View className="gap-s8">
        <Text variant="heading">Affichage</Text>
        <View className="flex-row flex-wrap gap-s8">
          {LAYOUTS.map((l) => (
            <ChoiceChip
              key={l.value}
              label={l.label}
              selected={layout === l.value}
              disabled={save.isPending}
              onPress={() => save.mutate(l.value)}
            />
          ))}
        </View>
        <Text variant="caption">{LAYOUTS.find((l) => l.value === layout)?.hint}</Text>
      </View>
      <View className="gap-s8">
        <Text variant="heading">Suivi poids</Text>
        <Toggle
          label="Afficher la tendance"
          description="Ligne lissée en pointillés derrière les relevés, ici et sur l’accueil."
          value={trend}
          disabled={saveTrend.isPending}
          onValueChange={(v) => saveTrend.mutate(v)}
        />
        <ListRow
          title="Ma cible"
          summary="Poids, masse grasse, tour de taille et date visés"
          onPress={() => router.push('/progression/cible')}
        />
        <ListRow
          title="Tous les relevés"
          summary="Historique des pesées et mensurations, détail et suppression"
          onPress={() => router.push('/progression/corps')}
        />
        <ListRow
          title="Ajouter une mesure"
          summary="Poids, masse grasse, masse musculaire, mensurations"
          onPress={() => router.push('/progression/mesure')}
        />
        <ListRow
          title="Ma taille (pour l’IMC)"
          summary="Dans tes informations personnelles"
          onPress={() => router.push('/profil/informations')}
        />
      </View>
      <View className="gap-s8">
        <Text variant="heading">Calories</Text>
        <ListRow
          title="Objectifs caloriques"
          summary="Repris de tes types de journée en Nutrition"
          onPress={() => router.push('/nutrition/parametres')}
        />
      </View>
      <View className="gap-s8">
        <Text variant="heading">Activités</Text>
        <ListRow
          title="🏃 Course à pied"
          summary={`${level('running')}Niveau et objectifs (temps, distance par semaine)`}
          onPress={() =>
            router.push({ pathname: '/progression/activite', params: { sport: 'running' } })
          }
        />
        <ListRow
          title="🏋️ Musculation"
          summary={`${level('strength_training')}Niveau et objectifs (charges, séances)`}
          onPress={() =>
            router.push({
              pathname: '/progression/activite',
              params: { sport: 'strength_training' },
            })
          }
        />
      </View>
    </SportScreen>
  );
}
