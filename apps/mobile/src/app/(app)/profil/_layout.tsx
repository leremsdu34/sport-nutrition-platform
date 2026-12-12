import { semantic } from '@tandem/ui';
import { Stack } from 'expo-router';

import { useThemeScheme } from '@/features/profile/use-theme-scheme';

/** Pile du profil : la liste des rubriques, puis un écran par rubrique. */
export default function ProfileLayout() {
  const s = useThemeScheme();
  return (
    <Stack
      screenOptions={{
        headerBackTitle: 'Profil',
        headerTintColor: semantic.sport[s],
        headerStyle: { backgroundColor: semantic.bg[s] },
        headerTitleStyle: { fontFamily: 'Archivo_700Bold', color: semantic.ink[s] },
        headerShadowVisible: false,
        // Le titre est déjà affiché en grand dans l'écran.
        headerTitle: '',
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="informations" options={{ title: 'Informations' }} />
      <Stack.Screen name="objectifs" options={{ title: 'Objectifs' }} />
      <Stack.Screen name="sport" options={{ title: 'Sport' }} />
      <Stack.Screen name="alimentation" options={{ title: 'Alimentation' }} />
      <Stack.Screen name="sante" options={{ title: 'Santé et contraintes' }} />
      <Stack.Screen name="sources" options={{ title: 'Sources de données' }} />
      <Stack.Screen name="parametres" options={{ title: 'Paramètres' }} />
      <Stack.Screen name="accueil" options={{ title: 'Accueil' }} />
      <Stack.Screen name="memoire" options={{ title: 'Mémoire du coach' }} />
      <Stack.Screen name="decisions" options={{ title: 'Journal des décisions' }} />
      <Stack.Screen name="donnees" options={{ title: 'Mes données' }} />
    </Stack>
  );
}
