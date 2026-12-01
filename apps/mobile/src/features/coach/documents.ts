import {
  COACH_DOCUMENT_MAX_BYTES,
  coachDocumentMime,
  type CoachDocumentMime,
} from '@tandem/domain';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';

/**
 * Choix d'un document pour le coach (PDF, image, texte). Une image est réencodée sur
 * l'appareil (JPEG, 2000 px au plus) : plus légère, lisible quel que soit son format d'origine
 * (HEIC compris), sans métadonnées. Le fichier est envoyé une fois, lu par le serveur, puis
 * seul son texte est gardé.
 */
export interface PickedDocument {
  name: string;
  mime: CoachDocumentMime;
  base64: string;
}
export type PickDocumentResult =
  | { status: 'ok'; doc: PickedDocument }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

const MAX_SIDE = 2000;
const ACCEPT = [
  'application/pdf',
  'image/*',
  'text/plain',
  'text/csv',
  'text/markdown',
  '.md',
  '.csv',
  '.txt',
];

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** Base64 d'octets, sans dépendre de btoa (identique sur le web et sur l'appareil). */
export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]! + B64[n & 63]!;
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i]! << 16;
    out += `${B64[(n >> 18) & 63]!}${B64[(n >> 12) & 63]!}==`;
  } else if (rest === 2) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8);
    out += `${B64[(n >> 18) & 63]!}${B64[(n >> 12) & 63]!}${B64[(n >> 6) & 63]!}=`;
  }
  return out;
}

const tooBig = (): PickDocumentResult => ({
  status: 'error',
  message: 'Document trop lourd : 5 Mo au plus.',
});

export async function pickCoachDocument(): Promise<PickDocumentResult> {
  try {
    const res = await DocumentPicker.getDocumentAsync({
      multiple: false,
      copyToCacheDirectory: true,
      type: Platform.OS === 'web' ? ACCEPT : ['application/pdf', 'image/*', 'text/*'],
    });
    const asset = res.canceled ? null : res.assets[0];
    if (!asset) return { status: 'cancelled' };
    const announced = asset.mimeType ?? asset.file?.type ?? '';
    if (announced.startsWith('image/')) {
      const image = await ImageManipulator.manipulate(asset.uri).renderAsync();
      const landscape = image.width >= image.height;
      const ctx = ImageManipulator.manipulate(asset.uri);
      if (Math.max(image.width, image.height) > MAX_SIDE)
        ctx.resize(landscape ? { width: MAX_SIDE } : { height: MAX_SIDE });
      const saved = await (await ctx.renderAsync()).saveAsync({
        compress: 0.8,
        format: SaveFormat.JPEG,
        base64: true,
      });
      if (!saved.base64) return { status: 'error', message: 'Image illisible.' };
      const base64 = saved.base64.replace(/^data:[^,]+,/, '');
      if (base64.length > Math.ceil(COACH_DOCUMENT_MAX_BYTES / 3) * 4) return tooBig();
      const name = asset.name.replace(/\.[a-z0-9]{2,5}$/i, '') + '.jpg';
      return { status: 'ok', doc: { name, mime: 'image/jpeg', base64 } };
    }
    const mime = coachDocumentMime(asset.name, announced);
    if (!mime)
      return {
        status: 'error',
        message: 'Format non pris en charge : PDF, image ou fichier texte (.txt, .csv, .md).',
      };
    if (asset.size != null && asset.size > COACH_DOCUMENT_MAX_BYTES) return tooBig();
    const buffer =
      Platform.OS === 'web' && asset.file
        ? await asset.file.arrayBuffer()
        : await new File(asset.uri).arrayBuffer();
    if (buffer.byteLength > COACH_DOCUMENT_MAX_BYTES) return tooBig();
    return {
      status: 'ok',
      doc: { name: asset.name, mime, base64: bytesToBase64(new Uint8Array(buffer)) },
    };
  } catch (e) {
    console.warn('document', e instanceof Error ? e.message : e);
    return { status: 'error', message: 'Le document n’a pas pu être ouvert.' };
  }
}
