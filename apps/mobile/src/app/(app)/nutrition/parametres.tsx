import { ListRow } from '@tandem/ui';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';

import { SportScreen } from '@/features/sport/components';

/**
 * Paramètres de la rubrique Nutrition (roue crantée du journal) : tout ce qui ne sert pas à
 * noter le repas du moment, pour garder le journal léger.
 */
export default function NutritionSettingsScreen() {
  const router = useRouter();
  const { date } = useLocalSearchParams<{ date?: string }>();
  return (
    <SportScreen title="Paramètres nutrition">
      <View className="gap-s8">
        <ListRow
          title="Ma semaine"
          summary="Types de journée, repas prévus et séances"
          onPress={() =>
            router.push({ pathname: '/nutrition/semaine', params: date ? { date } : {} })
          }
        />
        <ListRow
          title="Repas favoris"
          summary="Ajouter, modifier ou supprimer tes repas et aliments favoris"
          onPress={() => router.push('/nutrition/favoris')}
        />
        <ListRow
          title="Recettes"
          summary="Valeurs calculées par part et pour 100 g"
          onPress={() => router.push('/nutrition/recettes')}
        />
        <ListRow
          title="Types de journée et objectifs"
          summary="Repos, course, musculation, tennis, carb cycling"
          onPress={() => router.push('/nutrition/journees')}
        />
        <ListRow
          title="Journées et repas types"
          summary="Modèles à réutiliser dans ta semaine"
          onPress={() => router.push('/nutrition/modeles')}
        />
        <ListRow
          title="Bilan"
          summary="Moyennes, régularité, répartition des repas"
          onPress={() => router.push('/nutrition/bilan')}
        />
        <ListRow
          title="Mes aliments"
          summary="Aliments créés et produits scannés"
          onPress={() => router.push('/nutrition/aliments')}
        />
      </View>
    </SportScreen>
  );
}
