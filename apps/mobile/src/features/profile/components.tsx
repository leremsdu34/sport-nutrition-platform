import type { ProfileBundle } from '@tandem/api-client';
import { Button, Card, ChoiceChip, ErrorState, Text } from '@tandem/ui';
import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { ConfigMissing } from '@/components/ConfigMissing';
import { Screen, useHasTopBar } from '@/components/Screen';
import { supabase } from '@/lib/supabase';

import { useProfile } from './hooks';

/** Écran du profil : charge le profil puis rend son contenu (chargement, erreur gérés). */
export function ProfileLoader({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: (bundle: ProfileBundle) => ReactNode;
}) {
  const query = useProfile();
  const hasTopBar = useHasTopBar();
  return (
    <Screen>
      {hasTopBar ? null : (
        <Text variant="title" accessibilityRole="header">
          {title}
        </Text>
      )}
      {intro ? <Text variant="secondary">{intro}</Text> : null}
      {!supabase ? (
        <ConfigMissing />
      ) : query.isPending ? (
        <ActivityIndicator accessibilityLabel="Chargement du profil" />
      ) : query.isError ? (
        <Card>
          <ErrorState
            message="Impossible de charger ton profil."
            onRetry={() => void query.refetch()}
          />
        </Card>
      ) : (
        children(query.data)
      )}
    </Screen>
  );
}

export function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <Card className="gap-s12">
      <View className="gap-s4">
        <Text variant="card-title" accessibilityRole="header">
          {title}
        </Text>
        {hint ? <Text variant="caption">{hint}</Text> : null}
      </View>
      {children}
    </Card>
  );
}

/** Groupe de puces : choix simple (value) ou multiple (values). */
export function ChipGroup<T extends string | number>({
  options,
  labels,
  selected,
  onToggle,
}: {
  options: readonly T[];
  labels: Record<T, string>;
  selected: readonly T[];
  onToggle: (value: T) => void;
}) {
  return (
    <View className="flex-row flex-wrap gap-s8">
      {options.map((o) => (
        <ChoiceChip
          key={String(o)}
          label={labels[o]}
          selected={selected.includes(o)}
          onPress={() => onToggle(o)}
        />
      ))}
    </View>
  );
}

/** Bouton d'enregistrement avec retour d'état lisible par les lecteurs d'écran. */
export function SaveBar({
  onSave,
  pending,
  status,
  error,
  label = 'Enregistrer',
}: {
  onSave: () => void;
  pending: boolean;
  status: 'idle' | 'success' | 'error';
  error?: string | null;
  label?: string;
}) {
  return (
    <View className="gap-s8">
      {error ? (
        <Text variant="caption" className="text-error" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {status === 'error' && !error ? (
        <Text variant="caption" className="text-error" accessibilityRole="alert">
          L’enregistrement a échoué. Réessaie.
        </Text>
      ) : null}
      {status === 'success' ? (
        <Text variant="caption" className="text-ok" accessibilityLiveRegion="polite">
          C’est enregistré.
        </Text>
      ) : null}
      <Button label={label} onPress={onSave} loading={pending} />
    </View>
  );
}

/** Premier message d'erreur d'une validation Zod échouée. */
export function firstIssue(error: { issues: { message: string }[] }): string {
  return error.issues[0]?.message ?? 'Valeur invalide';
}
