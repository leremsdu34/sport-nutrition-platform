import { Text } from '@tandem/ui';
import { TextInput, View, type TextInputProps } from 'react-native';

import { useRevealFocusedInput } from '@/components/keyboard';

export function TextField({
  label,
  error,
  onFocus,
  ...props
}: TextInputProps & { label: string; error?: string | undefined }) {
  const reveal = useRevealFocusedInput();
  return (
    <View className="gap-s4">
      <Text variant="caption">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        className={`min-h-touch rounded-control border bg-surface px-s12 font-sans text-body text-ink ${error ? 'border-error' : 'border-line'}`}
        placeholderTextColor="#8A919C"
        {...props}
        onFocus={(e) => {
          reveal();
          onFocus?.(e);
        }}
      />
      {error ? (
        <Text variant="caption" className="text-error" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
