import { Text } from '@tandem/ui';
import { TextInput, View, type TextInputProps } from 'react-native';

import { useAutoGrow } from '@/components/autoGrow';
import { useRevealFocusedInput } from '@/components/keyboard';

export function TextField({
  label,
  error,
  onFocus,
  style,
  ...props
}: TextInputProps & { label: string; error?: string | undefined }) {
  const reveal = useRevealFocusedInput();
  // Plusieurs lignes : le champ grandit avec le texte (jusqu'à environ 15 lignes), puis défile.
  const grow = useAutoGrow(props.value, 96, 360);
  return (
    <View className="gap-s4">
      <Text variant="caption">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        className={`min-h-touch rounded-control border bg-surface px-s12 font-sans text-body text-ink ${error ? 'border-error' : 'border-line'}`}
        placeholderTextColor="#8A919C"
        {...props}
        {...(props.multiline
          ? {
              style: [grow.style, style],
              scrollEnabled: grow.scrollEnabled,
              onContentSizeChange: grow.onContentSizeChange,
            }
          : { style })}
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
