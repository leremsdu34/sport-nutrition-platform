import { breakpoints } from '@tandem/ui';
import { Tabs } from 'expo-router';
import { View, useWindowDimensions } from 'react-native';

import { useAutoDailyBriefs } from '@/features/coach/dailyBriefs';
import { useAutoSessionAnalyses } from '@/features/coach/sessionAnalysis';
import { useHealthConnectAutoSync } from '@/features/integrations/autoSync';
import { CoachButton, QuickAddSheet } from '@/features/navigation/Overlays';
import { TabBar } from '@/features/navigation/TabBar';
import { useReminders } from '@/features/notifications/hooks';
import { LegalGate } from '@/features/privacy/LegalGate';

/**
 * Navigation (spec et maquettes Phase 1) : 4 onglets en bas sur mobile, avec le bouton
 * flottant Coach et l'avatar Profil ; barre latérale à 6 entrées dès 720 px.
 */
export default function AppLayout() {
  const wide = useWindowDimensions().width >= breakpoints.sidebar;
  useReminders();
  useAutoDailyBriefs();
  useAutoSessionAnalyses();
  useHealthConnectAutoSync();

  return (
    <LegalGate>
      <View className="flex-1 bg-bg">
        <Tabs
          tabBar={(props) => <TabBar {...props} wide={wide} />}
          screenOptions={{ headerShown: false, tabBarPosition: wide ? 'left' : 'bottom' }}
        >
          <Tabs.Screen name="index" options={{ title: 'Accueil' }} />
          <Tabs.Screen name="sport" options={{ title: 'Sport' }} />
          <Tabs.Screen name="nutrition" options={{ title: 'Nutrition' }} />
          <Tabs.Screen name="progression" options={{ title: 'Progression' }} />
          <Tabs.Screen name="coach" options={{ title: 'Coach IA' }} />
          <Tabs.Screen name="profil" options={{ title: 'Profil' }} />
        </Tabs>
        {wide ? null : <CoachButton />}
        <QuickAddSheet />
      </View>
    </LegalGate>
  );
}
