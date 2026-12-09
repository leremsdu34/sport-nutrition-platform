import { ActivityIndicator, Pressable, type PressableProps } from 'react-native';
import { Text } from './Text';

const variants = {
  sport: { box: 'bg-sport', text: 'text-surface' },
  nutrition: { box: 'bg-nutrition', text: 'text-surface' },
  secondary: { box: 'bg-surface-2', text: 'text-ink' },
  outline: { box: 'bg-surface', text: 'text-ink' },
  destructive: { box: 'bg-error', text: 'text-surface' },
} as const;

export interface ButtonProps extends Omit<PressableProps, 'children'> {
  label: string;
  variant?: keyof typeof variants;
  size?: 44 | 36;
  loading?: boolean;
  className?: string;
}

export function Button({
  label,
  variant = 'sport',
  size = 44,
  loading = false,
  disabled,
  className = '',
  ...props
}: ButtonProps) {
  const v = variants[variant];
  const isDisabled = disabled === true || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      hitSlop={size === 36 ? 4 : 0}
      className={`flex-row items-center justify-center rounded-control border-2 border-line px-s20 ${v.box} ${isDisabled ? 'opacity-50' : 'active:opacity-80'} ${className}`}
      style={{ minHeight: size }}
      {...props}
    >
      {loading ? (
        <ActivityIndicator />
      ) : (
        <Text variant="heading" className={`uppercase tracking-[0.6px] ${v.text}`}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}
