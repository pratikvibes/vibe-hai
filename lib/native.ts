import { registerPlugin, Capacitor, type PluginListenerHandle } from '@capacitor/core';

/* JS side of the Android "BackgroundPlayer" plugin (native/android/BackgroundPlayerPlugin.java).
   Everything here is a no-op in a normal browser: check isNative() first. */
export interface BackgroundPlayerPlugin {
  update(o: { title: string; artist: string; thumb: string; playing: boolean; position: number; duration: number }): Promise<void>;
  stop(): Promise<void>;
  status(): Promise<{ notifications: boolean; battery: boolean }>;
  requestNotifications(): Promise<{ granted: boolean }>;
  requestBattery(): Promise<void>;
  openNotificationSettings(): Promise<void>;
  openBatterySettings(): Promise<void>;
  saveBegin(o: { filename: string; mimeType?: string }): Promise<{ id: string; path: string }>;
  saveChunk(o: { id: string; data: string }): Promise<void>;
  saveEnd(o: { id: string }): Promise<{ ok: boolean; path: string }>;
  saveAbort(o: { id: string }): Promise<void>;
  addListener(ev: 'action', cb: (e: { action: 'play' | 'pause' | 'next' | 'prev' | 'seek'; position?: number }) => void): Promise<PluginListenerHandle>;
}

export const BackgroundPlayer = registerPlugin<BackgroundPlayerPlugin>('BackgroundPlayer');
export const isNative = () => typeof window !== 'undefined' && Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
