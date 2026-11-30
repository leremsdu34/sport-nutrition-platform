import type { ReactNode } from 'react';
import { View } from 'react-native';
import { vars } from 'nativewind';
import { colorVariables, type ColorScheme } from './tokens';

// Objets figés (pas de tableau de styles : voir la note de components/Text.tsx).
const themes = {
  light: vars(colorVariables('light')),
  dark: vars(colorVariables('dark')),
};

/** Variables de couleur d'un schéma, pour un sous-arbre hors du thème (ex. Modal sur le web). */
export const themeStyle = (scheme: ColorScheme) => themes[scheme];

/** Applique les variables de couleur du schéma actif à tout le sous-arbre. */
export function TandemTheme({ scheme, children }: { scheme: ColorScheme; children: ReactNode }) {
  return (
    <View style={themes[scheme]} className="flex-1 bg-bg">
      {children}
    </View>
  );
}
