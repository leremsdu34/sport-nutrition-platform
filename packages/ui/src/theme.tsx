import type { ReactNode } from 'react';
import { View } from 'react-native';
import { vars } from 'nativewind';
import { colorVariables, type ColorScheme } from './tokens';

const themes = {
  light: vars(colorVariables('light')),
  dark: vars(colorVariables('dark')),
};

/** Applique les variables de couleur du schéma actif à tout le sous-arbre. */
export function TandemTheme({ scheme, children }: { scheme: ColorScheme; children: ReactNode }) {
  return (
    <View style={[themes[scheme], { flex: 1 }]} className="bg-bg">
      {children}
    </View>
  );
}
