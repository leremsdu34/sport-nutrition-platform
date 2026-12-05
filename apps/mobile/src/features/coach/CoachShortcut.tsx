import type { CoachKind } from '@tandem/domain';
import { Button, Text } from '@tandem/ui';
import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { SectionCard } from '@/features/sport/components';

import { SCREEN_PROMPTS } from './labels';

/**
 * Accès au coach IA depuis Nutrition et Sport : le coach de la rubrique s'ouvre avec la
 * question choisie pré-remplie (jamais envoyée seule) et sait d'où l'on vient. Chaque coach
 * gère repas ET séances : on peut tout demander depuis l'une ou l'autre rubrique.
 */
export function CoachShortcut({ coach }: { coach: CoachKind }) {
  const router = useRouter();
  const open = (question?: string) =>
    router.push({
      pathname: '/coach',
      params: { coach, screen: coach, ...(question ? { question } : {}) },
    });
  return (
    <SectionCard
      title="Ton coach IA"
      hint={
        coach === 'sport'
          ? 'Il programme tes séances et les repas qui vont avec. Rien ne change sans ta validation.'
          : 'Il prépare tes repas et peut aussi programmer tes séances. Rien ne change sans ta validation.'
      }
      right={
        <Button
          label="Ouvrir"
          variant={coach}
          size={36}
          accessibilityLabel="Ouvrir le coach IA"
          onPress={() => open()}
        />
      }
    >
      <View className="gap-s8">
        {SCREEN_PROMPTS[coach].map((q) => (
          <Pressable
            key={q}
            accessibilityRole="button"
            accessibilityHint="Ouvre le coach avec cette question, à envoyer."
            onPress={() => open(q)}
            className="min-h-touch justify-center rounded-control bg-surface-2 px-s12 py-s8 active:opacity-80"
          >
            <Text variant="body">{q}</Text>
          </Pressable>
        ))}
      </View>
    </SectionCard>
  );
}
