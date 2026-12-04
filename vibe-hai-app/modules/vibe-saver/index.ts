import { requireOptionalNativeModule } from 'expo-modules-core';

export interface VibeSaverModuleType {
  saveFile(cachePath: string, filename: string, mimeType: string): Promise<string>;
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
