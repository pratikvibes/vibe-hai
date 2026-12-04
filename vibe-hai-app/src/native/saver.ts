import { requireOptionalNativeModule } from 'expo-modules-core';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

type VibeSaverNative = {
  saveFile(cachePath: string, filename: string, mimeType: string): Promise<string>;
};

const NativeSaver = requireOptionalNativeModule<VibeSaverNative>('VibeSaver');

export function sanitizeFilename(raw: string): string {
  const cleaned = (raw || 'Vibe Hai')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || 'Vibe Hai').slice(0, 140);
}

/**
 * Saves a cached MP3 file to public Downloads/Vibe Hai/ via the native MediaStore module
 * on Android 10+, or public external Downloads on older Android. Falls back to share sheet
 * only when running in a generic Expo Go shell without the native module compiled in.
 */
export async function saveToPublicDownloads(
  localUri: string,
  filename: string,
  mimeType = 'audio/mpeg'
): Promise<string> {
  const clean = sanitizeFilename(filename);
  const path = localUri.replace(/^file:\/\//, '');

  if (NativeSaver?.saveFile) {
    const publicPath = await NativeSaver.saveFile(path, clean, mimeType);
    try {
      await FileSystem.deleteAsync(localUri, { idempotent: true });
    } catch {}
    return publicPath;
  }

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(localUri, {
      mimeType,
      dialogTitle: `Save ${clean}`,
    });
    return clean;
  }
  return localUri;
}
