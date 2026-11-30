import { View } from 'react-native';
import { Text } from './Text';

const variants = {
  sport: 'bg-sport/15',
  nutrition: 'bg-nutrition/15',
  recovery: 'bg-recovery/15',
  accent: 'bg-accent',
  neutral: 'bg-surface-2',
} as const;

export function Chip({
  label,
  variant = 'neutral',
}: {
  label: string;
  variant?: keyof typeof variants;
}) {
  return (
    <View className={`self-start rounded-pill px-s12 py-s4 ${variants[variant]}`}>
      {/* Texte toujours en encre : jamais de jaune Balle en texte. */}
      <Text variant="label" className="text-ink">
        {label}
      </Text>
    </View>
  );
}
