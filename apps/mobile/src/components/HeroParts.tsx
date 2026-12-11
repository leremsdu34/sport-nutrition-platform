import { Text, semantic } from '@tandem/ui';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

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
}: {
  label: string;
  a11y: string;
  onPress: () => void;
  disabled?: boolean;
  grow?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityLiveRegion={grow ? 'polite' : undefined}
      onPress={onPress}
      disabled={disabled}
      className={`h-[40px] items-center justify-center rounded-pill px-s16 active:opacity-80 ${grow ? 'flex-1' : 'w-[48px]'}`}
      style={{ backgroundColor: `${onHero}2E`, borderWidth: 1, borderColor: `${onHero}66` }}
    >
      <Text
        className="font-bold text-[16px] leading-[20px]"
        style={{ color: onHero }}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** Chiffre clé posé sur l'en-tête en dégradé (tuile translucide). */
export function HeroStat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <View
      className="min-w-0 flex-1 gap-[2px] rounded-control px-s12 py-s8"
      style={{ backgroundColor: `${onHero}2E`, borderWidth: 1, borderColor: `${onHero}59` }}
      accessible
      accessibilityLabel={`${label} : ${value}${note ? `, ${note}` : ''}`}
    >
      <Text
        className="text-[12px] leading-[16px]"
        style={{ color: onHero, opacity: 0.9 }}
        numberOfLines={1}
      >
        {label}
      </Text>
      <Text
        className="font-extrabold text-[19px] leading-[24px]"
        style={{ color: onHero }}
        numberOfLines={1}
      >
        {value}
      </Text>
      {note ? (
        <Text
          className="text-[12px] leading-[16px]"
          style={{ color: onHero, opacity: 0.9 }}
          numberOfLines={1}
        >
          {note}
        </Text>
      ) : null}
    </View>
  );
}
