import { Icon, Text, type IconName } from '@tandem/ui';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GradientFill } from '@/components/Gradient';
import { HeroRoundButton, Initials, onHero } from '@/components/HeroParts';
import {
  KeyboardRevealProvider,
  ScreenScrollProvider,
  useKeyboardAwareScroll,
} from '@/components/keyboard';
import { openQuickAdd } from '@/features/navigation/quick-add';

export interface HeroAction {
  icon: IconName;
  label: string;
  onPress: () => void;
}

/**
 * Écran « Immersif » (direction choisie par Remi le 09/12/2026) : en-tête en dégradé bleu
 * ciel sous la barre d'état (surtitre, titre, boutons ronds translucides, chiffres clés),
 * puis le contenu dans une feuille arrondie qui chevauche l'en-tête. Le champ en cours de
 * saisie reste visible au-dessus du clavier (voir keyboard.tsx).
 */
export function HeroScreen({
  kicker,
  onKickerPress,
  kickerHint,
  title,
  actions = [],
  hero,
  onBack,
  children,
}: {
  /** Écran ouvert depuis un autre (ex. bilan des macros) : bouton de retour à gauche du titre. */
  onBack?: () => void;
  kicker: string;
  /** Surtitre touchable (ex. Sport : la date ramène au jour actuel). */
  onKickerPress?: () => void;
  /** Ce que fait le toucher du surtitre, pour les lecteurs d'écran. */
  kickerHint?: string;
  title: string;
  /** Boutons placés à gauche du « + » (ex. roue crantée de Nutrition). */
  actions?: HeroAction[];
  hero?: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { frameRef, scrollRef, inset, onScroll, reveal, scroll } = useKeyboardAwareScroll();
  const kickerText = (
    <Text
      className="font-medium text-[14px] leading-[18px]"
      style={{ color: onHero, opacity: 0.85 }}
      numberOfLines={1}
    >
      {kicker}
    </Text>
  );
  return (
    <View ref={frameRef} className="flex-1 bg-bg" collapsable={false}>
      <ScrollView
        ref={scrollRef}
        onScroll={onScroll}
        scrollEventThrottle={32}
        keyboardShouldPersistTaps="handled"
        className="flex-1 bg-bg"
        contentContainerClassName="grow"
      >
        <View className="relative overflow-hidden" style={{ paddingTop: insets.top + 16 }}>
          <GradientFill name="hero" />
          <View className="w-full max-w-[1240px] gap-s20 self-center px-s20 pb-[62px] md:px-[28px]">
            <View className="flex-row items-center gap-[10px]">
              {onBack ? (
                <HeroRoundButton label="Retour" onPress={onBack}>
                  <View style={{ transform: [{ rotate: '180deg' }] }}>
                    <Icon name="chevron" size={20} strokeWidth={2.6} color={onHero} />
                  </View>
                </HeroRoundButton>
              ) : null}
              <View className="flex-1">
                {onKickerPress ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityHint={kickerHint}
                    onPress={onKickerPress}
                    hitSlop={8}
                    className="self-start"
                  >
                    {kickerText}
                  </Pressable>
                ) : (
                  kickerText
                )}
                <Text
                  accessibilityRole="header"
                  className="font-extrabold text-[28px] leading-[34px]"
                  style={{ color: onHero }}
                  numberOfLines={1}
                >
                  {title}
                </Text>
              </View>
              {actions.map((a) => (
                <HeroRoundButton key={a.label} label={a.label} onPress={a.onPress}>
                  <Icon name={a.icon} size={20} color={onHero} />
                </HeroRoundButton>
              ))}
              <HeroRoundButton label="Saisie rapide" onPress={openQuickAdd}>
                <Icon name="plus" size={20} strokeWidth={2.6} color={onHero} />
              </HeroRoundButton>
              <HeroRoundButton label="Ouvrir mon profil" onPress={() => router.push('/profil')}>
                <Initials color={onHero} />
              </HeroRoundButton>
            </View>
            {hero}
          </View>
        </View>
        <View className="-mt-[34px] grow rounded-t-sheet bg-bg">
          <View className="w-full max-w-[1240px] gap-s12 self-center px-s16 pb-[130px] pt-s16 md:px-[28px] md:pb-s40">
            <ScreenScrollProvider value={scroll}>
              <KeyboardRevealProvider value={reveal}>{children}</KeyboardRevealProvider>
            </ScreenScrollProvider>
            {inset ? <View style={{ height: inset }} /> : null}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

export { onHero } from '@/components/HeroParts';
