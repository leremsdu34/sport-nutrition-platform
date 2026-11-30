import { View, type ViewProps } from 'react-native';

const variants = {
  standard: 'bg-surface',
  featured: 'bg-surface border-2 border-sport',
  recovery: 'bg-recovery/10',
} as const;

export function Card({
  variant = 'standard',
  className = '',
  ...props
}: ViewProps & { variant?: keyof typeof variants; className?: string }) {
  return <View {...props} className={`rounded-card p-s16 ${variants[variant]} ${className}`} />;
}
