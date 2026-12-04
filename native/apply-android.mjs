// Run after `npx cap add android` (and again after any `cap add`): copies the native player & download saver into the Android project.
//   node native/apply-android.mjs
import fs from 'node:fs'; import path from 'node:path';
const APP_ID = 'com.vibehai.app';
const root = path.resolve(import.meta.dirname, '..');
const app = path.join(root, 'android/app');
if (!fs.existsSync(app)) { console.error('android/ not found. Run: npx cap add android'); process.exit(1); }
const java = path.join(app, 'src/main/java', ...APP_ID.split('.')); fs.mkdirSync(java, { recursive: true });
for (const f of ['MainActivity.java', 'BackgroundPlayerPlugin.java', 'PlaybackService.java'])
  fs.writeFileSync(path.join(java, f), fs.readFileSync(path.join(import.meta.dirname, 'android', f), 'utf8').replaceAll('__APP_ID__', APP_ID));
const dr = path.join(app, 'src/main/res/drawable'); fs.mkdirSync(dr, { recursive: true });
fs.copyFileSync(path.join(import.meta.dirname, 'android/ic_stat_music.xml'), path.join(dr, 'ic_stat_music.xml'));

// manifest: permissions + the service
const mp = path.join(app, 'src/main/AndroidManifest.xml'); let m = fs.readFileSync(mp, 'utf8');
const perms = ['FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_MEDIA_PLAYBACK', 'POST_NOTIFICATIONS', 'WAKE_LOCK', 'REQUEST_IGNORE_BATTERY_OPTIMIZATIONS'];
for (const p of perms) if (!m.includes(`android.permission.${p}"`)) m = m.replace('</manifest>', `    <uses-permission android:name="android.permission.${p}" />\n</manifest>`);
if (!m.includes('android.permission.WRITE_EXTERNAL_STORAGE')) m = m.replace('</manifest>', '    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />\n</manifest>');
if (!m.includes('.PlaybackService')) m = m.replace('</application>', '        <service android:name=".PlaybackService" android:exported="false" android:foregroundServiceType="mediaPlayback" />\n    </application>');
fs.writeFileSync(mp, m);

// gradle: androidx.media for MediaSession + MediaStyle
const gp = path.join(app, 'build.gradle'); let g = fs.readFileSync(gp, 'utf8');
if (!g.includes('androidx.media:media')) g = g.replace(/dependencies\s*\{/, 'dependencies {\n    implementation "androidx.media:media:1.7.0"');
fs.writeFileSync(gp, g);
console.log('Android native player & MP3 download saver installed. Now: npx cap sync android && npx cap open android');
