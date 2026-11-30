import { emptyBatch, type NormalizedBatch } from '@tandem/domain';
import { sha256BytesHex } from '@tandem/shared';
import { decodeUtf8, FitDecodeError } from './fit/decoder';
import { parseFitFile } from './fit/activity';
import { parseTcxFile, TcxParseError } from './tcx';

/**
 * Import de fichiers d'activité exportés d'une montre ou de Garmin Connect (FIT, TCX).
 * Le format est reconnu au contenu, pas à l'extension. Un fichier illisible donne une
 * raison de rejet explicite et n'interrompt pas les autres.
 */

/** Taille maximale acceptée (une sortie longue en FIT pèse quelques Mo). */
export const MAX_IMPORT_FILE_BYTES = 25 * 1024 * 1024;
export const IMPORT_FILE_EXTENSIONS = ['.fit', '.tcx'] as const;

export type ActivityFileFormat = 'fit' | 'tcx';

export function detectFileFormat(bytes: Uint8Array): ActivityFileFormat | null {
  if (
    bytes.length >= 12 &&
    bytes[8] === 0x2e && // .
    bytes[9] === 0x46 && // F
    bytes[10] === 0x49 && // I
    bytes[11] === 0x54 // T
  ) {
    return 'fit';
  }
  const head = String.fromCharCode(...bytes.subarray(0, Math.min(bytes.length, 2048)));
  return /TrainingCenterDatabase/.test(head) ? 'tcx' : null;
}

export interface ParsedFile {
  name: string;
  format: ActivityFileFormat | null;
  hash: string;
  batch: NormalizedBatch;
}

export function parseActivityFile(name: string, bytes: Uint8Array): ParsedFile {
  const hash = sha256BytesHex(bytes);
  const rejected = (reason: string): ParsedFile => {
    const batch = emptyBatch();
    batch.rejected.push({ kind: 'file', externalId: null, reason: `${name} : ${reason}` });
    return { name, format: null, hash, batch };
  };
  if (bytes.length > MAX_IMPORT_FILE_BYTES) return rejected('fichier trop volumineux (25 Mo max).');
  const format = detectFileFormat(bytes);
  if (!format && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    // Garmin Connect livre l'« original » dans une archive .zip.
    return rejected(
      'archive .zip : décompresse-la, puis importe le fichier .fit qu’elle contient.',
    );
  }
  if (!format) return rejected('format non reconnu (FIT ou TCX attendu).');
  try {
    const batch =
      format === 'fit'
        ? parseFitFile(bytes, { fileHash: hash, fileName: name })
        : parseTcxFile(decodeUtf8(bytes));
    batch.rejected = batch.rejected.map((r) => ({ ...r, reason: `${name} : ${r.reason}` }));
    return { name, format, hash, batch };
  } catch (e) {
    if (e instanceof FitDecodeError || e instanceof TcxParseError) return rejected(e.message);
    throw e;
  }
}
