import { Icon, TandemMark, Text, semantic, shadows, themeStyle } from '@tandem/ui';
import { useRouter, type Href } from 'expo-router';
import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useThemeScheme } from '@/features/profile/use-theme-scheme';

import { closeQuickAdd, useQuickAdd } from './quick-add';
import { useRootSection } from './routes';
import { TAB_BAR_HEIGHT } from './TabBar';

/** Bouton flottant « Coach » (Balle), au-dessus des onglets sur mobile, sauf sur Coach. */
export function CoachButton() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scheme = useThemeScheme();
  const root = useRootSection();
  if (!root || root.name === 'coach') return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Parler à tes coachs"
      onPress={() =>
        // Depuis Sport : le coach sportif ; ailleurs : le coach alimentaire. Les deux gèrent
        // repas et séances.
        root.name === 'sport' || root.name === 'nutrition'
          ? router.push({ pathname: '/coach', params: { coach: root.name, screen: root.name } })
          : router.push('/coach')
      }
      className="absolute right-s16 h-[52px] flex-row items-center gap-s8 rounded-pill bg-energy pl-[14px] pr-[18px] active:opacity-90"
      style={{
        bottom: TAB_BAR_HEIGHT + Math.max(insets.bottom, 12) + 16,
        boxShadow: shadows.floating,
      }}
    >
      <TandemMark
        width={22}
        left={semantic['on-energy'][scheme]}
        right={semantic['on-energy'][scheme]}
      />
      <Text className="font-bold text-body text-on-energy">Coach</Text>
    </Pressable>
  );
}

type Entry = { title: string; hint: string; href?: Href };

const meal: Entry[] = [
  { title: 'Photo', hint: 'ton assiette, analysée', href: '/nutrition/photo' },
  { title: 'Rechercher', hint: 'CIQUAL, tes aliments', href: '/nutrition/ajouter' },
  { title: 'Code-barres', hint: 'scanner un produit', href: '/nutrition/scanner' },
  { title: 'Recette', hint: 'une de tes recettes', href: '/nutrition/recettes' },
];

const other: Entry[] = [
  { title: 'Séance', hint: 'course, muscu, tennis', href: '/sport/saisie' },
  { title: 'Programmer', hint: 'une séance à venir', href: '/sport/seance' },
  { title: 'Pesée', hint: 'poids, tour de taille', href: '/progression/mesure' },
];

/** Feuille « Ajouter » (saisie rapide des maquettes). */
export function QuickAddSheet() {
  const open = useQuickAdd((s) => s.open);
  const router = useRouter();
  const scheme = useThemeScheme();
  const insets = useSafeAreaInsets();
  const go = (href: Href) => {
    closeQuickAdd();
    router.push(href);
  };
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={closeQuickAdd}>
      {/* Sur le web, la Modal sort du thème : on y réapplique les variables de couleur. */}
      <View style={themeStyle(scheme)} className="flex-1 justify-end">
        <Pressable
          accessibilityLabel="Fermer"
          onPress={closeQuickAdd}
          className="absolute inset-0 bg-scrim/40"
        />
        <View
          accessibilityViewIsModal
          className="w-full max-w-[520px] self-center gap-s12 rounded-t-sheet bg-surface px-s16 pt-[18px]"
          style={{ paddingBottom: Math.max(insets.bottom, 12) + 16 }}
        >
          <View className="flex-row items-center justify-between">
            <Text className="font-display text-[20px] leading-[24px]" accessibilityRole="header">
              Ajouter
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Fermer"
              onPress={closeQuickAdd}
              className="h-[44px] w-[44px] items-center justify-center rounded-pill border border-line bg-surface"
            >
              <Icon name="close" size={18} color={semantic.ink[scheme]} />
            </Pressable>
          </View>
          <Text variant="caption" className="text-[14px]">
            Un repas
          </Text>
          <View className="flex-row flex-wrap gap-s8">
            {meal.map((e) => (
              <Pressable
                key={e.title}
                accessibilityRole="button"
                accessibilityLabel={`${e.title}, ${e.hint}`}
                onPress={() => e.href && go(e.href)}
                className="min-h-[64px] grow basis-[45%] justify-center rounded-[14px] border border-line bg-surface-2 px-[14px] py-[10px] active:opacity-80"
              >
                <Text className="font-bold text-body">{e.title}</Text>
                <Text variant="caption">{e.hint}</Text>
              </Pressable>
            ))}
          </View>
          <Text variant="caption" className="text-[14px]">
            Autre chose
          </Text>
          <View className="flex-row flex-wrap gap-s8">
            {other.map((e) => (
              <Pressable
                key={e.title}
                accessibilityRole="button"
                accessibilityLabel={`${e.title}, ${e.hint}`}
                onPress={() => e.href && go(e.href)}
                className="min-h-[64px] grow basis-[45%] justify-center rounded-[14px] border border-line bg-surface-2 px-[14px] py-[10px] active:opacity-80"
              >
                <Text className="font-bold text-body">{e.title}</Text>
                <Text variant="caption">{e.hint}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}
