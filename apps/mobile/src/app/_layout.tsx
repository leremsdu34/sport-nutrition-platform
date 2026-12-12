import '@/global.css';
// Filet anti-plantage, installé avant tout le reste : une erreur fatale s'affiche au lieu de fermer l'app.
import { CrashScreen, useFatalError } from '@/lib/crash-guard';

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

// Tâche de fond des rappels : définie dès le chargement, même lancé en arrière-plan.
import '@/features/notifications/background';
import { useThemeScheme } from '@/features/profile/use-theme-scheme';
import { queryClient } from '@/lib/query-client';
import { useSessionBootstrap, useSessionStore } from '@/lib/session';

SplashScreen.preventAutoHideAsync();

/** Erreur de rendu n'importe où dans l'app : écran d'erreur lisible plutôt qu'une fermeture. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);
  return <CrashScreen error={error} retry={() => void retry()} />;
}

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
  const fatal = useFatalError();

  useEffect(() => {
    if ((fontsLoaded && ready) || fatal) SplashScreen.hideAsync();
  }, [fontsLoaded, ready, fatal]);

  if (fatal) return <CrashScreen error={fatal} />;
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
      </Stack>
    </TandemTheme>
  );
}
