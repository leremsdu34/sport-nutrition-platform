import { Icon, TandemMark, Text, semantic, shadows } from '@tandem/ui';
import type { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';

import { useThemeScheme } from '@/features/profile/use-theme-scheme';

import { mobileTabs, sections, type Section } from './routes';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

/** Hauteur de la barre d'onglets mobile hors zone de sécurité (pour placer le bouton Coach). */
export const TAB_BAR_HEIGHT = 66;

/**
 * Navigation des maquettes Phase 1 : barre de 4 onglets en bas sur mobile, barre latérale
 * à 6 entrées avec le logo à partir de 720 px.
 */
export function TabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
  wide,
}: TabBarProps & { wide: boolean }) {
  const scheme = useThemeScheme();
  const { width } = useWindowDimensions();
  const focusedName = state.routes[state.index]?.name;

  const items = sections
    .filter((s) => wide || mobileTabs.includes(s.name))
    .map((s) => ({ section: s, route: state.routes.find((r) => r.name === s.name) }))
    .filter((x): x is { section: Section; route: NonNullable<typeof x.route> } => Boolean(x.route));

  const press = (key: string, focused: boolean) => {
    const event = emitter.emit({ type: 'tabPress', target: key, canPreventDefault: true });
    if (!focused && !event.defaultPrevented) navigateToTab(key);
  };

  if (wide) {
    return (
      <View
        role="tablist"
        className="h-full gap-s4 border-r border-line bg-surface px-s12 pb-s16"
        style={{
          width: Math.round(Math.min(228, Math.max(76, width * 0.22))),
          paddingTop: 18 + insets.top,
        }}
      >
        <View className="flex-row items-center gap-s8 px-s8 pb-[14px]">
          <TandemMark width={30} left={semantic.sport[scheme]} right={semantic.nutrition[scheme]} />
          <Text className="font-display text-[20px] leading-[24px]">Tandem</Text>
        </View>
        {items.map(({ section, route }) => {
          const focused = focusedName === section.name;
          return (
            <Pressable
              key={route.key}
              role="tab"
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={descriptors[route.key]?.options.title ?? section.title}
              onPress={() => press(route.key, focused)}
              className={`min-h-touch flex-row items-center gap-s12 rounded-control px-s12 py-[10px] ${
                focused ? 'bg-energy/10' : 'active:bg-surface-2'
              }`}
            >
              <Icon
                name={section.icon}
                color={focused ? semantic.energy[scheme] : semantic['ink-2'][scheme]}
              />
              <Text
                className={`text-body ${focused ? 'font-bold text-energy' : 'font-semibold text-ink-2'}`}
                numberOfLines={1}
              >
                {section.title}
              </Text>
            </Pressable>
          );
        })}
      </View>
    );
  }

  // Mobile : barre flottante blanche, pictogramme et nom, onglet actif en bleu ciel
  // (direction « Immersif », noms gardés à la demande de Remi le 09/12/2026).
  return (
    <View className="bg-bg px-s16 pt-s4" style={{ paddingBottom: Math.max(insets.bottom, 14) }}>
      <View
        role="tablist"
        className="h-[62px] flex-row items-center rounded-[24px] bg-surface px-s8"
        style={{ boxShadow: shadows.floating }}
      >
        {items.map(({ section, route }) => {
          const focused = focusedName === section.name;
          const color = focused ? semantic.energy[scheme] : semantic['ink-2'][scheme];
          return (
            <Pressable
              key={route.key}
              role="tab"
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={section.title}
              onPress={() => press(route.key, focused)}
              className="h-full flex-1 items-center justify-center gap-[3px] active:opacity-70"
            >
              <Icon name={section.icon} color={color} strokeWidth={focused ? 2.2 : 1.8} />
              <Text
                className={`text-label ${focused ? 'font-bold text-energy' : 'font-semibold text-ink-2'}`}
                numberOfLines={1}
              >
                {section.short}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
