import { Pressable } from 'react-native';
import { Text } from './Text';

/** Puce sélectionnable (choix simple ou multiple). Cible tactile de 44 px minimum. */
export function ChoiceChip({
  label,
  selected,
  onPress,
  badge,
  disabled = false,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** Petit repère avant le libellé, ex. le rang de priorité « 1 ». */
  badge?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={badge ? `${label}, priorité ${badge}` : label}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-touch flex-row items-center gap-s8 rounded-control border-2 px-s16 ${
        selected ? 'border-line bg-accent' : 'border-line bg-surface'
      } ${disabled ? 'opacity-50' : 'active:opacity-80'}`}
    >
      {badge ? (
        <Text variant="label" className="rounded-pill bg-sport px-s8 py-s4 text-surface">
          {badge}
        </Text>
      ) : null}
      <Text variant="body" className={selected ? 'font-semibold' : ''}>
        {label}
      </Text>
    </Pressable>
  );
}
