import { Text as RNText, type TextProps } from 'react-native';

const variants = {
  display: 'font-extrabold text-display text-ink',
  title: 'font-extrabold text-title text-ink',
  heading: 'font-bold text-heading text-ink',
  body: 'font-sans text-body text-ink',
  secondary: 'font-sans text-body text-ink-2',
  caption: 'font-medium text-caption text-ink-2',
  label: 'font-semibold text-label text-ink-2',
} as const;

export type TextVariant = keyof typeof variants;

export function Text({
  variant = 'body',
  className = '',
  style,
  ...props
}: TextProps & { variant?: TextVariant; className?: string }) {
  return (
    <RNText
      {...props}
      className={`${variants[variant]} ${className}`}
      style={[{ fontVariant: ['tabular-nums'] }, style]}
    />
  );
}
