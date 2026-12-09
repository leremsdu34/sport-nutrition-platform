import { Icon, gradients, semantic, type GradientName, type IconName } from '@tandem/ui';
import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useThemeScheme } from '@/features/profile/use-theme-scheme';

/**
 * Fond en dégradé (direction « Immersif », 09/12/2026), dessiné avec react-native-svg pour
 * fonctionner à l'identique sur iOS, Android et le web sans module natif supplémentaire.
 * À placer en premier enfant d'une vue `relative overflow-hidden`.
 */
export function GradientFill({ name, radius = 0 }: { name: GradientName; radius?: number }) {
  const scheme = useThemeScheme();
  const id = `g${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const stops = gradients[name][scheme];
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            {stops.map((c, i) => (
              <Stop key={c} offset={i / (stops.length - 1)} stopColor={c} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" rx={radius} ry={radius} fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/** Pastille carrée arrondie en dégradé avec un pictogramme blanc (cartes de synthèse). */
export function GradientBadge({
  name,
  icon,
  size = 48,
}: {
  name: GradientName;
  icon: IconName;
  size?: number;
}) {
  return (
    <View
      className="items-center justify-center overflow-hidden"
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.32) }}
    >
      <GradientFill name={name} />
      {/* Vue intermédiaire : sur le web, le pictogramme passe ainsi au-dessus du fond. */}
      <View>
        <Icon name={icon} size={Math.round(size * 0.48)} color={semantic.surface.light} />
      </View>
    </View>
  );
}
