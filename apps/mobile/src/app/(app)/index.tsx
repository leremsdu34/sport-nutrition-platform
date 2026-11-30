import { Card, Chip, ProvenanceBadge, Text } from '@tandem/ui';
import { View } from 'react-native';

import { Screen } from '@/components/Screen';

/** Prototype d'Accueil (validation NativeWind sur iOS, Android et web, spec Phase 1). */
export default function HomeScreen() {
  return (
    <Screen>
      <Text variant="label">Aujourd’hui</Text>
      <Text variant="title" accessibilityRole="header">
        Qu’est-ce que je fais aujourd’hui ?
      </Text>
      <View className="gap-s12 md:flex-row">
        <Card variant="featured" className="flex-1 gap-s8">
          <Chip label="Sport" variant="sport" />
          <Text variant="heading">Séance prévue</Text>
          <Text variant="secondary">Le calendrier arrive en Phase 4.</Text>
        </Card>
        <Card className="flex-1 gap-s8">
          <Chip label="Nutrition" variant="nutrition" />
          <Text variant="heading">Apports restants</Text>
          <Text variant="display">—</Text>
          <ProvenanceBadge kind="computed" source="moteur à venir" />
        </Card>
        <Card variant="recovery" className="flex-1 gap-s8">
          <Chip label="Récupération" variant="recovery" />
          <Text variant="heading">État du jour</Text>
          <Text variant="secondary">Check-in disponible en Phase 6.</Text>
        </Card>
      </View>
    </Screen>
  );
}
