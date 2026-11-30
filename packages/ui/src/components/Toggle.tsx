import { Pressable, View } from 'react-native';
import { Text } from './Text';

/** Interrupteur accessible, couleurs issues des jetons (pas de Switch natif à colorer en dur). */
export function Toggle({
  label,
  description,
  value,
  onValueChange,
  disabled = false,
}: {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={description}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      className={`min-h-touch flex-row items-center gap-s12 py-s8 ${disabled ? 'opacity-50' : ''}`}
    >
      <View className="flex-1 gap-s4">
        <Text variant="body">{label}</Text>
        {description ? <Text variant="caption">{description}</Text> : null}
      </View>
      <View
        className={`h-[28px] w-[48px] justify-center rounded-pill px-[3px] ${
          value ? 'items-end bg-sport' : 'items-start bg-line'
        }`}
      >
        <View className="h-[22px] w-[22px] rounded-pill bg-surface" />
      </View>
    </Pressable>
  );
}
