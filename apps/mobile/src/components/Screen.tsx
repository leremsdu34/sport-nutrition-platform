import { Icon, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  KeyboardRevealProvider,
  ScreenScrollProvider,
  useKeyboardAwareScroll,
} from '@/components/keyboard';

import { openQuickAdd } from '@/features/navigation/quick-add';
import { useRootSection } from '@/features/navigation/routes';

import { GradientFill } from '@/components/Gradient';
import { HeroRoundButton, Initials, onHero } from '@/components/HeroParts';

/**
 * Conteneur d'écran : marges 16 px (mobile) / 28 px (≥ 720 px), contenu limité à 1 240 px.
 * Sur l'écran racine d'une rubrique, barre du haut des maquettes : titre, « + », avatar.
 * Le champ en cours de saisie reste visible au-dessus du clavier (voir keyboard.tsx).
 */
export function Screen({ children }: { children: ReactNode }) {
  const root = useRootSection();
  const { frameRef, scrollRef, inset, onScroll, reveal, scroll } = useKeyboardAwareScroll();
  return (
    <SafeAreaView className="flex-1 bg-bg" edges={['top', 'left', 'right']}>
      {root ? <TopBar title={root.title} showAvatar={root.name !== 'profil'} /> : null}
      <View ref={frameRef} className="flex-1" collapsable={false}>
        <ScrollView
          ref={scrollRef}
          onScroll={onScroll}
          scrollEventThrottle={32}
          keyboardShouldPersistTaps="handled"
          contentContainerClassName={`w-full max-w-[1240px] self-center gap-s12 p-s16 md:px-[28px] ${
            root ? 'pt-s4 pb-[110px] md:pb-s40' : 'md:py-[28px]'
          }`}
        >
          <ScreenScrollProvider value={scroll}>
            <KeyboardRevealProvider value={reveal}>{children}</KeyboardRevealProvider>
          </ScreenScrollProvider>
          {inset ? <View style={{ height: inset }} /> : null}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

/** Vrai quand la barre du haut affiche déjà le titre de l'écran. */
export const useHasTopBar = () => useRootSection() !== null;

function TopBar({ title, showAvatar }: { title: string; showAvatar: boolean }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // Bandeau en dégradé (direction « Immersif », 09/12/2026), prolongé sous la barre d'état.
  return (
    <View
      className="relative mb-s4 overflow-hidden rounded-b-sheet"
      style={{ marginTop: -insets.top, paddingTop: insets.top }}
    >
      <GradientFill name="hero" />
      <View className="w-full max-w-[1240px] flex-row items-center gap-[10px] self-center px-s20 pb-s20 pt-s16 md:px-[28px] md:pt-[22px]">
        <Text
          accessibilityRole="header"
          className="flex-1 font-extrabold text-[28px] leading-[34px]"
          style={{ color: onHero }}
          numberOfLines={1}
        >
          {title}
        </Text>
        <HeroRoundButton label="Saisie rapide" onPress={openQuickAdd}>
          <Icon name="plus" size={20} strokeWidth={2.6} color={onHero} />
        </HeroRoundButton>
        {showAvatar ? (
          <HeroRoundButton label="Ouvrir mon profil" onPress={() => router.push('/profil')}>
            <Initials color={onHero} />
          </HeroRoundButton>
        ) : null}
      </View>
    </View>
  );
}
