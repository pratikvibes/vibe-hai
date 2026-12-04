import type { CapacitorConfig } from '@capacitor/cli';

/* The app is a thin Android shell that loads your live Vercel site.
   Set CAP_SERVER_URL (or edit the fallback below) to your production URL: https only. */
const URL_ = process.env.CAP_SERVER_URL || 'https://vibe-hai.vercel.app/';
const host = URL_.replace(/^https?:\/\//, '').replace(/\/.*$/, '');

const config: CapacitorConfig = {
  appId: 'com.vibehai.app',
  appName: 'Vibe Hai',
  webDir: 'native/www',               // placeholder folder, the real UI comes from server.url
  backgroundColor: '#000000',
  server: {
    url: URL_,
    cleartext: false,                  // https only
    allowNavigation: [host, '*.youtube.com', '*.youtube-nocookie.com', '*.ytimg.com', '*.googlevideo.com'],
  },
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false, // turn on only while debugging
  },
};
export default config;
