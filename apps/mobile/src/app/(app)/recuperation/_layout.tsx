import { semantic } from '@tandem/ui';
import { Stack } from 'expo-router';

import { useThemeScheme } from '@/features/profile/use-theme-scheme';

/** Pile de la rubrique Récupération : état du jour, puis check-in et bilan de la semaine. */
export default function RecoveryLayout() {
  const s = useThemeScheme();
  return (
    <Stack
      screenOptions={{
        headerBackTitle: 'Récupération',
        headerTintColor: semantic.recovery[s],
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
