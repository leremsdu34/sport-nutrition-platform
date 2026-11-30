import { Card, Chip, ProvenanceBadge, Text } from '@tandem/ui';
import { Link } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Screen } from '@/components/Screen';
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
