import { IMPORT_FILE_EXTENSIONS, MAX_IMPORT_FILE_BYTES } from '@tandem/integrations';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';

export interface PickedFile {
  name: string;
  bytes: Uint8Array;
}

export interface PickResult {
  files: PickedFile[];
  /** Fichiers écartés avant lecture (taille), avec la raison. */
  skipped: { name: string; reason: string }[];
}

/**
 * Sélection de fichiers FIT / TCX (plusieurs à la fois). Le type n'est pas filtré par le
 * sélecteur : les fichiers .fit n'ont pas de type MIME standard ; le format est reconnu au
 * contenu par @tandem/integrations.
 */
export async function pickActivityFiles(): Promise<PickResult | null> {
  const res = await DocumentPicker.getDocumentAsync({
    multiple: true,
    copyToCacheDirectory: true,
    type: Platform.OS === 'web' ? [...IMPORT_FILE_EXTENSIONS, 'application/octet-stream'] : '*/*',
  });
  if (res.canceled) return null;
  const out: PickResult = { files: [], skipped: [] };
  for (const asset of res.assets.slice(0, 50)) {
    if (asset.size != null && asset.size > MAX_IMPORT_FILE_BYTES) {
      out.skipped.push({ name: asset.name, reason: 'fichier trop volumineux (25 Mo max).' });
      continue;
    }
    const buffer =
      Platform.OS === 'web' && asset.file
        ? await asset.file.arrayBuffer()
        : await new File(asset.uri).arrayBuffer();
    out.files.push({ name: asset.name, bytes: new Uint8Array(buffer) });
  }
  return out;
}
