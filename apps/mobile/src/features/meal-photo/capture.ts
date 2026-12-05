import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
} from 'expo-image-picker';
import { Platform } from 'react-native';

/**
 * Prise ou choix d'une photo, puis réduction sur l'appareil (1280 px de large au plus, JPEG
 * compressé) : moins de données envoyées, analyse plus rapide. Les métadonnées (position GPS,
 * appareil) ne sont pas conservées par le réencodage.
 */
export type PhotoSource = 'camera' | 'library';
export type CapturedPhoto = { base64: string; mime: 'image/jpeg'; uri: string };
export type CaptureResult =
  | { status: 'ok'; photo: CapturedPhoto }
  | { status: 'cancelled' }
  | { status: 'denied' }
  | { status: 'error' };

const MAX_SIDE = 1280;
/** Capture d'écran : plus de pixels et moins de compression, pour que le texte reste lisible. */
const SCREENSHOT = { maxSide: 2048, compress: 0.85 };

export async function capturePhoto(source: PhotoSource, screenshot = false): Promise<CaptureResult> {
  const maxSide = screenshot ? SCREENSHOT.maxSide : MAX_SIDE;
  try {
    if (source === 'camera' && Platform.OS !== 'web') {
      const perm = await requestCameraPermissionsAsync();
      if (!perm.granted) return { status: 'denied' };
    }
    const options = { mediaTypes: ['images' as const], quality: 1, exif: false, allowsEditing: false };
    const picked =
      source === 'camera' ? await launchCameraAsync(options) : await launchImageLibraryAsync(options);
    const asset = picked.canceled ? null : picked.assets[0];
    if (!asset) return { status: 'cancelled' };
    const landscape = asset.width >= asset.height;
    const tooBig = Math.max(asset.width, asset.height) > maxSide;
    const context = ImageManipulator.manipulate(asset.uri);
    if (tooBig) context.resize(landscape ? { width: maxSide } : { height: maxSide });
    const image = await context.renderAsync();
    const resized = await image.saveAsync({ compress: screenshot ? SCREENSHOT.compress : 0.7, format: SaveFormat.JPEG, base64: true });
    if (!resized.base64) return { status: 'error' };
    // Sur le web, le base64 peut arriver sous forme d'URL data:.
    const base64 = resized.base64.replace(/^data:[^,]+,/, '');
    return { status: 'ok', photo: { base64, mime: 'image/jpeg', uri: resized.uri } };
  } catch (e) {
    console.warn('photo', e instanceof Error ? e.message : e);
    return { status: 'error' };
  }
}
