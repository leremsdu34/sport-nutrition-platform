import '@/global.css';

import {
  Archivo_400Regular,
  Archivo_500Medium,
  Archivo_600SemiBold,
  Archivo_700Bold,
  Archivo_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/archivo';
import { TandemTheme } from '@tandem/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { useThemeScheme } from '@/features/profile/use-theme-scheme';
import { queryClient } from '@/lib/query-client';
import { useSessionBootstrap, useSessionStore } from '@/lib/session';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Archivo_400Regular,
    Archivo_500Medium,
    Archivo_600SemiBold,
    Archivo_700Bold,
    Archivo_800ExtraBold,
    // Archivo étendu (wdth 118) des titres et grands chiffres : instance statique de la
    // police variable Archivo (OFL), les paquets @expo-google-fonts n'ont pas l'axe de largeur.
    ArchivoExpanded_800ExtraBold: require('../../assets/fonts/ArchivoExpanded-ExtraBold.ttf'),
  });
  useSessionBootstrap();
  const { session, ready } = useSessionStore();

  useEffect(() => {
    if (fontsLoaded && ready) SplashScreen.hideAsync();
  }, [fontsLoaded, ready]);

  if (!fontsLoaded || !ready) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <ThemedStack session={session !== null} />
    </QueryClientProvider>
  );
}

function ThemedStack({ session }: { session: boolean }) {
  const scheme = useThemeScheme();
  return (
    <TandemTheme scheme={scheme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={session}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={!session}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        {/* Lisible connecté ou non (lien depuis l'inscription). */}
        <Stack.Screen name="confidentialite" />
        {/* Page publique de suppression du compte (lien de la fiche Google Play). */}
        <Stack.Screen name="suppression-compte" />
      </Stack>
    </TandemTheme>
  );
}
