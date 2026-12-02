import type { CoachProposalRow, PlannedSessionRow } from '@tandem/api-client';
import { Button, Text } from '@tandem/ui';
import { useState } from 'react';
import { Platform, View } from 'react-native';

import { exportPlannedToGarmin } from '@/features/sport/garmin';
import { useExercises, usePlannedByIds } from '@/features/sport/hooks';
import { sportLabels } from '@/features/sport/labels';

/** Séances créées ou modifiées par un programme validé (applied_ref et payload). */
export function appliedSessionIds(p: CoachProposalRow): string[] {
  if (p.kind !== 'training_change' || p.status !== 'accepted') return [];
  const applied = (p.applied_ref ?? {}) as { created?: unknown };
  const payload = (p.payload ?? {}) as { updates?: { id?: unknown }[] };
  const ids = [
    ...(Array.isArray(applied.created) ? applied.created : []),
    ...(payload.updates ?? []).map((u) => u.id),
  ].filter((x): x is string => typeof x === 'string');
  return [...new Set(ids)];
}

const shortDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

/**
 * Fichiers pour la montre Garmin des séances d'un programme validé : un fichier FIT par séance,
 * créé sur l'appareil (même encodeur que la fiche de la séance). Sur le web, « Tout télécharger ».
 */
export function GarminFiles({ ids }: { ids: string[] }) {
  const sessions = usePlannedByIds(ids);
  const exercises = useExercises();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = (sessions.data ?? []).filter((s) => s.status === 'planned');
  if (!ids.length || sessions.isLoading || !list.length) return null;

  async function run(key: string, items: PlannedSessionRow[]) {
    setBusy(key);
    setError(null);
    try {
      for (const [i, s] of items.entries()) {
        // Le navigateur bloque des téléchargements trop rapprochés.
        if (i > 0) await new Promise((r) => setTimeout(r, 400));
        await exportPlannedToGarmin(s, exercises.data ?? []);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fichier non créé.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <View className="gap-s8 rounded-control bg-surface-2 p-s12">
      <Text variant="label">Pour ta montre Garmin</Text>
      <Text variant="caption">
        Un fichier FIT par séance, à copier dans GARMIN/NewFiles (montre branchée en USB).
      </Text>
      {list.map((s) => (
        <View key={s.id} className="flex-row items-center justify-between gap-s8">
          <Text variant="body" className="shrink">
            {shortDate(s.scheduled_on)} · {s.title ?? sportLabels[s.sport]}
          </Text>
          <Button
            label="FIT"
            variant="outline"
            size={36}
            accessibilityLabel={`Fichier pour la montre : ${s.title ?? sportLabels[s.sport]}`}
            loading={busy === s.id}
            disabled={busy !== null || exercises.isLoading}
            onPress={() => void run(s.id, [s])}
          />
        </View>
      ))}
      {Platform.OS === 'web' && list.length > 1 ? (
        <Button
          label="Tout télécharger"
          variant="sport"
          loading={busy === 'all'}
          disabled={busy !== null || exercises.isLoading}
          onPress={() => void run('all', list)}
        />
      ) : null}
      {error ? (
        <Text variant="caption" className="text-error" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
