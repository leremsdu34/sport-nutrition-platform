import type { ReactNode } from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

/** Conteneur d'écran : marges 16 px (mobile) / 28 px (≥ 720 px), contenu limité à 1 240 px. */
export function Screen({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView className="flex-1 bg-bg" edges={['top', 'left', 'right']}>
      <ScrollView contentContainerClassName="w-full max-w-[1240px] self-center gap-s12 p-s16 md:p-[28px]">
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}
