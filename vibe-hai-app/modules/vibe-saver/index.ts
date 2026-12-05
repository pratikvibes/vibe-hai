import { requireOptionalNativeModule } from 'expo-modules-core';

export interface VibeSaverModuleType {
  saveFile(cachePath: string, filename: string, mimeType: string): Promise<string>;
  isIgnoringBatteryOptimizations?(): boolean;
}

const VibeSaver = requireOptionalNativeModule<VibeSaverModuleType>('VibeSaver');

export async function saveFile(
  cachePath: string,
  filename: string,
  mimeType = 'audio/mpeg'
): Promise<string | null> {
  if (!VibeSaver) return null;
  return VibeSaver.saveFile(cachePath, filename, mimeType);
}

export default VibeSaver;

/** true = battery optimisation already disabled for Vibe Hai (or the native module is missing). */
export function isBatteryUnrestricted(): boolean {
  try {
    return VibeSaver?.isIgnoringBatteryOptimizations?.() ?? true;
  } catch {
    return true;
  }
}
