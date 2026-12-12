import { Button, Text } from '@tandem/ui';
import { useSyncExternalStore } from 'react';
import { Platform, ScrollView, View } from 'react-native';

/**
 * Filet anti-plantage : une erreur JavaScript fatale (hors rendu, ex. dans une promesse ou un
 * minuteur) ferme l'app Android sans rien dire. Ici on la garde et on l'affiche à l'écran, avec
 * son message, pour pouvoir la corriger. Les erreurs de rendu passent par `CrashScreen`, exporté
 * comme ErrorBoundary par la mise en page racine.
 */
type Listener = () => void;
let lastFatal: Error | null = null;
const listeners = new Set<Listener>();

type GlobalHandler = (error: unknown, isFatal?: boolean) => void;
interface ErrorUtilsLike {
  getGlobalHandler: () => GlobalHandler;
  setGlobalHandler: (h: GlobalHandler) => void;
}

const errorUtils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
if (Platform.OS !== 'web' && errorUtils) {
  const previous = errorUtils.getGlobalHandler();
  errorUtils.setGlobalHandler((error, isFatal) => {
    if (!isFatal) {
      previous(error, isFatal);
      return;
    }
    lastFatal = error instanceof Error ? error : new Error(String(error));
    console.error('[Tandem] erreur fatale interceptée', lastFatal);
    for (const l of listeners) l();
  });
}

export function useFatalError(): Error | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => lastFatal,
  );
}

export function CrashScreen({ error, retry }: { error: Error; retry?: () => void }) {
  const detail = [error.name, error.message, (error.stack ?? '').split('\n').slice(0, 8).join('\n')]
    .filter(Boolean)
    .join('\n');
  return (
    <View className="flex-1 bg-bg px-s20 pb-s20 pt-[64px]">
      <Text variant="title">Oups, Tandem a rencontré une erreur</Text>
      <Text className="mt-s8 text-ink-2">
        Fais une capture de cet écran et envoie-la : elle indique exactement ce qui a planté.
      </Text>
      <ScrollView className="mt-s16 flex-1 rounded-[14px] bg-surface p-s12">
        <Text selectable className="text-[12px] leading-[16px]">
          {detail}
        </Text>
      </ScrollView>
      {retry ? (
        <View className="mt-s16">
          <Button label="Réessayer" onPress={retry} />
        </View>
      ) : null}
    </View>
  );
}
