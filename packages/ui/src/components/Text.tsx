import { Text as RNText, type TextProps } from 'react-native';

import { textClasses, type TextVariant } from './text-classes';

export type { TextVariant };
export { textClasses };

export function Text({
  variant = 'body',
  className = '',
  style,
  ...props
}: TextProps & { variant?: TextVariant; className?: string }) {
  return (
    <RNText
      {...props}
      // Pas de tableau de styles ici : NativeWind (web) ajoute ses classes dans le tableau
      // existant, et le React Compiler le conserve d'un rendu à l'autre, d'où des classes
      // qui s'accumulent (onglet resté bleu, puce gardant son ancienne couleur).
      className={`tabular-nums ${textClasses(variant, className)}`}
      style={style}
    />
  );
}
