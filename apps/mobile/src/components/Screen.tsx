import { Icon, Text, semantic } from '@tandem/ui';
import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { openQuickAdd } from '@/features/navigation/quick-add';
import { useRootSection } from '@/features/navigation/routes';
import { useProfile } from '@/features/profile/hooks';
import { useThemeScheme } from '@/features/profile/use-theme-scheme';
import { useSessionStore } from '@/lib/session';

import { useTopBarActions } from '@/features/navigation/top-bar-action';

/**
 * Conteneur d'écran : marges 16 px (mobile) / 28 px (≥ 720 px), contenu limité à 1 240 px.
 * Sur l'écran racine d'une rubrique, barre du haut des maquettes : titre, « + », avatar.
 */
export function Screen({ children }: { children: ReactNode }) {
  const root = useRootSection();
  return (
    <SafeAreaView className="flex-1 bg-bg" edges={['top', 'left', 'right']}>
      {root ? <TopBar title={root.title} showAvatar={root.name !== 'profil'} /> : null}
      <ScrollView
        contentContainerClassName={`w-full max-w-[1240px] self-center gap-s12 p-s16 md:px-[28px] ${
          root ? 'pt-s4 pb-[110px] md:pb-s40' : 'md:py-[28px]'
        }`}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Vrai quand la barre du haut affiche déjà le titre de l'écran. */
export const useHasTopBar = () => useRootSection() !== null;

function TopBar({ title, showAvatar }: { title: string; showAvatar: boolean }) {
  const scheme = useThemeScheme();
  const router = useRouter();
  // Bouton propre à la rubrique (ex. roue crantée de Nutrition), à gauche du « + ».
  const section = useRootSection()?.name;
  const action = useTopBarActions((s) => (section ? s[section] : undefined));
  return (
    <View className="w-full max-w-[1240px] flex-row items-center gap-[10px] self-center px-s16 pb-[10px] pt-[14px] md:px-[28px] md:pb-s12 md:pt-[22px]">
      <Text
        variant="title"
        accessibilityRole="header"
        className="flex-1 md:text-title-wide"
        numberOfLines={1}
      >
        {title}
      </Text>
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={action.onPress}
          className="h-[44px] w-[44px] items-center justify-center rounded-control border-2 border-line bg-surface active:opacity-80"
        >
          <Icon name={action.icon} size={20} color={semantic.ink[scheme]} />
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Saisie rapide"
        onPress={openQuickAdd}
        className="h-[44px] w-[44px] items-center justify-center rounded-control border-2 border-line bg-accent active:opacity-80"
      >
        <Icon name="plus" size={20} strokeWidth={2.6} color={semantic['on-accent'][scheme]} />
      </Pressable>
      {showAvatar ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ouvrir mon profil"
          onPress={() => router.push('/profil')}
          className="h-[44px] w-[44px] items-center justify-center rounded-control border-2 border-line bg-recovery active:opacity-80"
        >
          <Initials />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Initiales du nom affiché, sinon première lettre de l'e-mail. */
function Initials() {
  const email = useSessionStore((s) => s.session?.user.email);
  const name = useProfile().data?.profile.display_name?.trim();
  const initials = name
    ? name
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase())
        .join('')
    : (email?.[0]?.toUpperCase() ?? '?');
  return <Text className="font-bold text-body text-surface">{initials}</Text>;
}
