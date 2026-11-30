import { breakpoints, semantic } from '@tandem/ui';
import { Tabs } from 'expo-router';
import { useWindowDimensions } from 'react-native';

import { useThemeScheme } from '@/features/profile/use-theme-scheme';

/**
 * Navigation (spec Phase 1) : 5 onglets en bas sur mobile ; barre latérale à 7 entrées
 * dès 720 px. Sur mobile, Coach et Profil sont hors onglets (bouton flottant, avatar).
 */
export default function AppLayout() {
  const wide = useWindowDimensions().width >= breakpoints.sidebar;
  const s = useThemeScheme();
  const wideOnly = wide ? {} : { href: null };
  // Profil : hors onglets sur mobile mais joignable (avatar de l'Accueil), d'où un bouton masqué
  // plutôt que href: null, qui rendrait la route inaccessible.
  const hiddenOnMobile = wide ? {} : { tabBarButton: () => null };

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarPosition: wide ? 'left' : 'bottom',
        tabBarVariant: wide ? 'material' : 'uikit',
        tabBarActiveTintColor: semantic.sport[s],
        tabBarInactiveTintColor: semantic['ink-2'][s],
        tabBarStyle: { backgroundColor: semantic.surface[s], borderColor: semantic.line[s] },
        tabBarLabelStyle: { fontFamily: 'Archivo_600SemiBold', fontSize: 11.5 },
        tabBarIcon: () => null,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Accueil' }} />
      <Tabs.Screen name="sport" options={{ title: 'Sport' }} />
      <Tabs.Screen name="nutrition" options={{ title: 'Nutrition' }} />
      <Tabs.Screen name="recuperation" options={{ title: 'Récupération' }} />
      <Tabs.Screen name="progression" options={{ title: 'Progression' }} />
      <Tabs.Screen name="coach" options={{ title: 'Coach IA', ...wideOnly }} />
      <Tabs.Screen name="profil" options={{ title: 'Profil', ...hiddenOnMobile }} />
    </Tabs>
  );
}
