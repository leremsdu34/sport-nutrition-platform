import { ListRow, Text, Toggle } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { useProfile, useProfileMutation } from '@/features/profile/hooks';
import { SportScreen } from '@/features/sport/components';

/**
 * Paramètres de l'accueil (roue crantée à gauche du « + », comme les autres écrans ; demande
 * de Remi du 12/12/2026) : ce qu'affiche la carte « Suivi poids ».
 */
export default function HomeSettingsScreen() {
  const router = useRouter();
  const showChart = useProfile().data?.preferences.home_body_chart ?? true;
  const save = useProfileMutation((s, v: boolean) => s.updatePreferences({ home_body_chart: v }));
  return (
    <SportScreen title="Paramètres de l’accueil">
      <View className="gap-s8">
        <Text variant="heading">Carte « Suivi poids »</Text>
        <Toggle
          label="Afficher la courbe de poids"
          description="Les 3 derniers mois, un point par pesée. Poids, IMC, muscle et gras restent affichés."
          value={showChart}
          disabled={save.isPending}
          onValueChange={(v) => save.mutate(v)}
        />
        <ListRow
          title="Suivi détaillé du corps"
          summary="Courbes, cible et relevés dans Progression"
          onPress={() => router.push({ pathname: '/progression', params: { vue: 'corps' } })}
        />
      </View>
      <View className="gap-s8">
        <Text variant="heading">Autres réglages</Text>
        <ListRow
          title="Paramètres généraux"
          summary="Unités, thème, rappels, coach"
          onPress={() => router.push('/profil/parametres')}
        />
      </View>
    </SportScreen>
  );
}
