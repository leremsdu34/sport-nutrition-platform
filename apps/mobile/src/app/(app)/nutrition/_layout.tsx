import { semantic } from '@tandem/ui';
import { Stack } from 'expo-router';

import { useThemeScheme } from '@/features/profile/use-theme-scheme';

/**
 * Pile de la rubrique Nutrition : journal du jour, puis saisie (recherche, scan, quantité),
 * recettes, types de journée et modèles, semaine planifiée et bilan.
 */
export default function NutritionLayout() {
  const s = useThemeScheme();
  return (
    <Stack
      screenOptions={{
        headerBackTitle: 'Nutrition',
        headerTintColor: semantic.nutrition[s],
        headerStyle: { backgroundColor: semantic.bg[s] },
        headerTitleStyle: { fontFamily: 'Archivo_700Bold', color: semantic.ink[s] },
        headerShadowVisible: false,
        headerTitle: '',
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="macros" options={{ headerShown: false }} />
    </Stack>
  );
}
