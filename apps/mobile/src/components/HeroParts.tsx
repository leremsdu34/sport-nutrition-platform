import { Text, semantic } from '@tandem/ui';
import type { ReactNode } from 'react';
import { Pressable } from 'react-native';

import { useProfile } from '@/features/profile/hooks';
import { useSessionStore } from '@/lib/session';

/** Texte et pictogrammes posés sur le dégradé : blanc dans les deux schémas. */
export const onHero = semantic.surface.light;

/** Bouton rond translucide de l'en-tête (même taille pour tous : réglages, « + », profil). */
export function HeroRoundButton({
  label,
  onPress,
  children,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="h-[44px] w-[44px] items-center justify-center rounded-pill active:opacity-80"
      style={{ borderWidth: 1.5, borderColor: `${onHero}99`, backgroundColor: `${onHero}33` }}
    >
      {children}
    </Pressable>
  );
}

/** Initiales du nom affiché, sinon première lettre de l'e-mail. */
export function Initials({ color }: { color?: string }) {
  const email = useSessionStore((s) => s.session?.user.email);
  const name = useProfile().data?.profile.display_name?.trim();
  const initials = name
    ? name
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase())
        .join('')
    : (email?.[0]?.toUpperCase() ?? '?');
  return (
    <Text className="font-bold text-body text-surface" style={color ? { color } : undefined}>
      {initials}
    </Text>
  );
}
