import { requireOptionalNativeModule } from 'expo-modules-core';

export interface VibeSaverModuleType {
  saveFile(cachePath: string, filename: string, mimeType: string): Promise<string>;
  isIgnoringBatteryOptimizations?(): boolean;
  hasBgWebView?(): boolean;
  bgWebViewInit?(html: string, baseUrl: string): void;
  bgWebViewEval?(js: string): void;
  bgWebViewSetWakeLock?(enable: boolean): void;
  bgWebViewDestroy?(): void;
  addListener?(
    eventName: 'onBgWebViewMessage',
    listener: (ev: { data: string }) => void
  ): { remove: () => void };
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

/** true when the installed APK includes the native Kotlin BackgroundWebView override. */
export function hasNativeBgWebView(): boolean {
  try {
    return Boolean(
      VibeSaver &&
        typeof VibeSaver.bgWebViewInit === 'function' &&
        typeof VibeSaver.bgWebViewEval === 'function' &&
        typeof VibeSaver.addListener === 'function' &&
        (typeof VibeSaver.hasBgWebView !== 'function' || VibeSaver.hasBgWebView())
    );
  } catch {
    return false;
  }
}

export function initNativeBgWebView(html: string, baseUrl: string): void {
  try {
    VibeSaver?.bgWebViewInit?.(html, baseUrl);
  } catch {}
}

export function evalNativeBgWebView(js: string): void {
  try {
    VibeSaver?.bgWebViewEval?.(js);
  } catch {}
}

export function setNativeBgWakeLock(enable: boolean): void {
  try {
    VibeSaver?.bgWebViewSetWakeLock?.(enable);
  } catch {}
}

export function destroyNativeBgWebView(): void {
  try {
    VibeSaver?.bgWebViewDestroy?.();
  } catch {}
}

export function addNativeBgWebViewListener(
  cb: (data: string) => void
): { remove: () => void } {
  try {
    if (VibeSaver && typeof VibeSaver.addListener === 'function') {
      return VibeSaver.addListener('onBgWebViewMessage', (ev) => {
        if (ev && typeof ev.data === 'string') cb(ev.data);
      });
    }
  } catch {}
  return { remove: () => {} };
}
