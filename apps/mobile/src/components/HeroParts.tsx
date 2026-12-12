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

/** Pastille translucide de l'en-tête « Immersif » (navigation entre jours ou semaines). */
export function HeroPill({
  label,
  a11y,
  onPress,
  disabled = false,
  grow = false,
  selected,
}: {
  label: string;
  a11y: string;
  onPress: () => void;
  disabled?: boolean;
  grow?: boolean;
  /** Pastille de choix (ex. repas du bilan) : pleine quand elle est choisie. */
  selected?: boolean;
}) {
  const fill = selected === undefined ? 'w-[48px]' : '';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityLiveRegion={grow ? 'polite' : undefined}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      disabled={disabled}
      className={`h-[40px] items-center justify-center rounded-pill px-s16 active:opacity-80 ${grow ? 'flex-1' : fill}`}
      style={{ backgroundColor: selected ? onHero : `${onHero}2E`, borderWidth: 1, borderColor: `${onHero}66` }}
    >
      <Text
        className="font-bold text-[16px] leading-[20px]"
        style={{ color: selected ? semantic.nutrition.light : onHero }}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}
