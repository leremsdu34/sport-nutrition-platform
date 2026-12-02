import { exportFileName, type PrivacyExport } from '@tandem/domain';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

/**
 * Export RGPD → fichier JSON créé sur l'appareil : téléchargement sur le web, feuille de
 * partage sur mobile (enregistrer dans Fichiers, envoyer par e-mail…). Le fichier du cache est
 * effacé après le partage.
 */
export async function saveExport(doc: PrivacyExport): Promise<void> {
  const name = exportFileName(doc.generated_at);
  const text = JSON.stringify(doc, null, 2);
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(text);
  try {
    if (!(await Sharing.isAvailableAsync()))
      throw new Error('Partage indisponible sur cet appareil.');
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: 'Mes données Tandem',
      UTI: 'public.json',
    });
  } finally {
    try {
      file.delete();
    } catch {
      // Déjà effacé : rien à faire.
    }
  }
}
