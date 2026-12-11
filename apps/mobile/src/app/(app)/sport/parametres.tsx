import { ListRow, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { SportScreen } from '@/features/sport/components';

/**
 * Paramètres de la rubrique Sport (roue crantée, comme en Nutrition ; demande de Remi du
 * 11/12/2026) : les rubriques qui étaient sous le coach, et les réglages sur lesquels
 * s'appuie le coach entraînement. L'écran Sport garde la journée et le coach.
 */
export default function SportSettingsScreen() {
  const router = useRouter();
  return (
    <SportScreen title="Paramètres sport">
      <View className="gap-s8">
        <Text variant="heading">Suivi</Text>
        <ListRow
          title="Calendrier"
          summary="Vue mensuelle, déplacer ou annuler une séance"
          onPress={() => router.push('/sport/calendrier')}
        />
        <ListRow
          title="Historique et progression"
          summary="Toutes tes activités, volumes par semaine"
          onPress={() => router.push('/sport/historique')}
        />
        <ListRow
          title="Records"
          summary="Running et musculation"
          onPress={() => router.push('/sport/records')}
        />
        <ListRow
          title="Exercices"
          summary="Bibliothèque, consignes et progression par exercice"
          onPress={() => router.push('/sport/exercices')}
        />
      </View>
      <View className="gap-s8">
        <Text variant="heading">Coach entraînement</Text>
        <ListRow
          title="Mes sports et mon niveau"
          summary="Sports pratiqués, niveau décrit, disponibilités, matériel"
          onPress={() => router.push('/profil/sport')}
        />
        <ListRow
          title="Sources de données"
          summary="Montre, Health Connect, Apple Santé, fichiers FIT / TCX"
          onPress={() => router.push('/profil/sources')}
        />
        <ListRow
          title="Mémoire du coach"
          summary="Ce que le coach retient sur toi, modifiable à tout moment"
          onPress={() => router.push('/profil/memoire')}
        />
        <ListRow
          title="Journal des décisions"
          summary="Séances proposées par le coach et tes réponses"
          onPress={() => router.push('/profil/decisions')}
        />
        <ListRow
          title="Coach IA et données"
          summary="Activer ou couper le coach, accords donnés"
          onPress={() => router.push('/profil/donnees')}
        />
      </View>
    </SportScreen>
  );
}
