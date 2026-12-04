/* Android app details. No APK ships with the site: when the file is ready, upload it anywhere
   (GitHub Releases, Drive, your host) and set NEXT_PUBLIC_APK_URL. Until then the page shows "coming soon". */
export const APP = {
  name: 'Vibe Hai',
  version: process.env.NEXT_PUBLIC_APK_VERSION || '1.0.0',
  size: process.env.NEXT_PUBLIC_APK_SIZE || '',          // e.g. "18 MB"
  updated: process.env.NEXT_PUBLIC_APK_UPDATED || '',    // e.g. "Dec 2026"
  minAndroid: '7.0',
  apkUrl: process.env.NEXT_PUBLIC_APK_URL || '',
};
