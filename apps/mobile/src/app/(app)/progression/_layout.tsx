import { semantic } from '@tandem/ui';
import { Stack } from 'expo-router';

import { useThemeScheme } from '@/features/profile/use-theme-scheme';

/** Pile de la rubrique Progression : vue d'ensemble, puis poids et composition corporelle. */
export default function ProgressionLayout() {
  const s = useThemeScheme();
  return (
    <Stack
      screenOptions={{
        headerBackTitle: 'Progression',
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
