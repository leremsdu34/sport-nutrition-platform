import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { shadows } from '../tokens';
import { Text } from './Text';

/** Carte façon fil d'activités (09/12/2026) : surface blanche à plat, sans bord, rayon 14. */
const variants = {
  standard: 'bg-surface',
  featured: 'bg-surface border-2 border-sport',
  recovery: 'bg-recovery/10',
  /** Carte phare de l'Accueil : liseré bleu ciel à gauche. */
  hero: 'bg-surface border-l-4 border-energy',
} as const;

export function Card({
  variant = 'standard',
  className = '',
  style,
  ...props
}: ViewProps & { variant?: keyof typeof variants; className?: string }) {
  return (
    <View
      {...props}
      className={`rounded-card p-s20 ${variants[variant]} ${className}`}
      // Objet aplati, jamais un tableau : voir la note de Text.tsx.
      style={StyleSheet.flatten([{ boxShadow: shadows.card }, style])}
    />
  );
}

/** En-tête de carte : titre 15 px à gauche, badge ou légende à droite. */
export function CardHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View className="flex-row flex-wrap items-center justify-between gap-s8">
      <Text variant="card-title" accessibilityRole="header" className="shrink">
        {title}
      </Text>
      {typeof right === 'string' ? <Text variant="caption">{right}</Text> : right}
    </View>
  );
}
