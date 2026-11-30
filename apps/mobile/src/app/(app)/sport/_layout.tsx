import { semantic } from '@tandem/ui';
import { Stack } from 'expo-router';

import { useThemeScheme } from '@/features/profile/use-theme-scheme';

/** Pile de la rubrique Sport : la semaine, puis calendrier, saisie, historique, exercices. */
export default function SportLayout() {
  const s = useThemeScheme();
  return (
    <Stack
      screenOptions={{
        headerBackTitle: 'Sport',
        headerTintColor: semantic.sport[s],
        headerStyle: { backgroundColor: semantic.bg[s] },
        headerTitleStyle: { fontFamily: 'Archivo_700Bold', color: semantic.ink[s] },
        headerShadowVisible: false,
        headerTitle: '',
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
    </Stack>
  );
}
