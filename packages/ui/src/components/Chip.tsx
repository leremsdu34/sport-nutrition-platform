import { View } from 'react-native';
import { Text } from './Text';

/** Puces de domaine (maquettes) : fond teinté, texte de la couleur du domaine. */
const variants = {
  sport: { box: 'bg-sport/15', text: 'text-sport' },
  nutrition: { box: 'bg-nutrition/15', text: 'text-nutrition' },
  recovery: { box: 'bg-recovery/15', text: 'text-recovery' },
  // Jamais de jaune Balle en texte : la Balle est un fond, le texte reste foncé.
  accent: { box: 'bg-accent', text: 'text-on-accent' },
  neutral: { box: 'bg-surface-2', text: 'text-ink' },
  /** Sélection d'une puce de filtre : fond encre. */
  ink: { box: 'bg-ink', text: 'text-bg' },
} as const;

export type ChipVariant = keyof typeof variants;

export function Chip({ label, variant = 'neutral' }: { label: string; variant?: ChipVariant }) {
  const v = variants[variant];
  return (
    <View className={`self-start rounded-badge px-s8 py-[3px] ${v.box}`}>
      <Text
        variant="label"
        className={`font-bold uppercase tracking-[0.8px] ${v.text}`}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}
