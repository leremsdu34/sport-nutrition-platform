import type { ExerciseRow, PlannedSessionRow } from '@tandem/api-client';
import type { StructureItem } from '@tandem/domain';
import { encodeWorkoutFit, workoutFileName } from '@tandem/integrations';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { sessionTypeLabel } from './components';
import { sportLabels } from './labels';

/**
 * Séance prévue → fichier FIT « workout » pour une montre Garmin. Le fichier est créé sur
 * l'appareil (aucun envoi à un serveur) : téléchargement sur le web, feuille de partage sur
 * mobile. Sur la montre : brancher en USB et copier le fichier dans GARMIN/NewFiles.
 */
export function plannedToFit(p: PlannedSessionRow, exercises: readonly ExerciseRow[]) {
  const name = p.title ?? sessionTypeLabel(p) ?? sportLabels[p.sport];
  const bytes = encodeWorkoutFit({
    name,
    sport: p.sport,
    structure: (Array.isArray(p.structure) ? p.structure : []) as unknown as StructureItem[],
    plannedDurationMin: p.planned_duration_min,
    exerciseNames: new Map(exercises.map((e) => [e.id, e.name])),
  });
  return { bytes, fileName: workoutFileName(name, p.scheduled_on) };
}

export async function exportPlannedToGarmin(
  p: PlannedSessionRow,
  exercises: readonly ExerciseRow[],
): Promise<void> {
  const { bytes, fileName } = plannedToFit(p, exercises);
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(
      new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/octet-stream' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const file = new File(Paths.cache, fileName);
  file.create({ overwrite: true });
  await file.write(bytes);
  if (!(await Sharing.isAvailableAsync()))
    throw new Error('Partage indisponible sur cet appareil.');
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/octet-stream',
    dialogTitle: 'Séance pour ta montre Garmin',
  });
}
