# Vibe Hai: build the Android app from the repo (0 to APK)

The app is a thin Android shell (Capacitor) that loads your live website on Vercel.
The website, API and Neon database stay on Vercel/Neon, your MP3 worker (`worker/`) runs on Render, and the native Android plugin adds lock-screen playback plus direct MP3 & ZIP saving into `Downloads/Vibe Hai/`.

```
Phone app (Capacitor WebView)  ->  https://vibe-hai.vercel.app  ->  Neon DB + Render MP3 Worker
        |
        +-- PlaybackService (lock-screen notification, media buttons, background keep-alive)
        +-- BackgroundPlayerPlugin.save* (writes tagged MP3 & ZIP files straight to Downloads/Vibe Hai/)
```

---

## 1. Requirements

| Item | Needed | How to check / get |
|---|---|---|
| Windows 10/11 PC, 8 GB RAM, 10+ GB free disk | yes | |
| Node.js **24 or newer** (Capacitor CLI needs it) | yes | `node -v` -> https://nodejs.org (LTS) |
| Git | yes | `git --version` |
| Android Studio (includes its own Java) | yes | https://developer.android.com/studio |
| Android SDK Platform 35 and 36 | yes | Android Studio -> SDK Manager |
| Android SDK Build-Tools, Platform-Tools, Command-line Tools | yes | SDK Manager -> SDK Tools |
| Google USB Driver (Windows, for a real phone) | optional | SDK Manager -> SDK Tools |
| Website deployed on Vercel (https) + MP3 worker on Render | yes | Vercel dashboard shows **Ready** |
| An Android phone (recommended) or the emulator | yes | |

A system Java 8 is fine to leave installed. Android Studio / Gradle use their own bundled JDK.

---

## 2. Website & Worker prerequisites (do once)

1. Repo contains these Android files:
   - `capacitor.config.ts`
   - `lib/native.ts`, `lib/mp3.ts`, `components/DownloadCenter.tsx`
   - `components/NativeBridge.tsx` (mounted in `components/AppShell.tsx`)
   - `native/apply-android.mjs`, `native/www/index.html`
   - `native/android/` -> `MainActivity.java`, `BackgroundPlayerPlugin.java`, `PlaybackService.java`, `ic_stat_music.xml`
   - `tsconfig.json` excludes `android` and `native`
2. `package.json` lists `@capacitor/core` and `@capacitor/android` (dependencies) and `@capacitor/cli` (devDependencies). Without them the Vercel build fails with `"Can't resolve '@capacitor/core'"`.
3. In `capacitor.config.ts`, `URL_` points to your live https domain (`https://vibe-hai.vercel.app/`).
4. In Vercel -> Project Settings -> Environment Variables, add `MP3_WORKER_URL` (your Render URL) and `MP3_WORKER_SECRET` (same secret as Render), then redeploy Vercel so in-app MP3 & ZIP downloads work reliably on mobile.

---

## 3. Install Android Studio and the SDK

1. Download and install Android Studio. First launch: **Standard** setup, accept all licenses.
2. Open **More Actions -> SDK Manager** (or Settings -> Languages & Frameworks -> Android SDK).
3. **SDK Platforms:** tick **Android 16 (API 36)** and **Android 15 (API 35)**.
4. **SDK Tools:** tick
   - Android SDK Build-Tools
   - Android SDK Platform-Tools
   - Android SDK Command-line Tools (latest)
   - Google USB Driver
   - Android Emulator (only if you will use the virtual phone)
5. **Apply -> accept licenses -> OK.** Wait for the downloads (about 0.5 GB, 1.7 GB on disk).

---

## 4. Get the project into a simple folder

Paths with spaces or brackets (like `New folder (3)`) can break Android builds. Use a short path.

```bat
cd C:\
xcopy "C:\Users\<you>\Downloads\<folder>\vibe-hai-main" "C:\vibe-hai-main" /E /I /Y
cd C:\vibe-hai-main
```

Or clone it:

```bat
cd C:\
git clone https://github.com/<you>/vibe-hai.git vibe-hai-main
cd vibe-hai-main
```

Run commands **one at a time**. Pasting two commands on one line breaks them.

---

## 5. Create (or refresh) the Android project

Check Node first:

```bat
node -v
```

It must print `v24.x` or higher. If not, install the latest LTS from nodejs.org, then close and reopen Command Prompt.

Then, inside `C:\vibe-hai-main`:

```bat
npm install
npx cap add android
node native/apply-android.mjs
npx cap sync android
```

*(If the `android` folder already exists from an earlier build, pull the latest code and run `npm install`, `node native/apply-android.mjs`, `npx cap sync android`—no need to re-run `cap add android`.)*

Expected output:

| Command | You should see |
|---|---|
| `npx cap add android` | `[success] android platform added!` and a new `android` folder |
| `node native/apply-android.mjs` | `Android native player & MP3 download saver installed.` |
| `npx cap sync android` | `Sync finished` |

Verify the live app URL was picked up:

```bat
type android\app\src\main\assets\capacitor.config.json
```

It must show your real HTTPS domain in `"url"` (e.g. `https://vibe-hai.vercel.app/`).

What `native/apply-android.mjs` does (safe to run again):
- copies the three Java files (`MainActivity`, `BackgroundPlayerPlugin`, `PlaybackService`) into `android/app/src/main/java/com/vibehai/app/`
- copies the notification icon into `res/drawable/`
- adds permissions (foreground service, media playback, notifications, wake lock, ignore battery optimisations, and `WRITE_EXTERNAL_STORAGE` capped at Android 9 `maxSdkVersion="28"`) and the `PlaybackService` entry to `AndroidManifest.xml`
- adds `androidx.media:media` to `app/build.gradle`

---

## 6. Open it in Android Studio

1. Android Studio -> **Open** -> choose **`C:\vibe-hai-main\android`** (the `android` folder, not the repo root). Window title must say `android`.
2. Click **Trust Project**.
3. Wait for **Gradle sync** (5-15 min the first time). Accept "Update" prompts for Gradle or the Android Gradle Plugin if asked.
4. Settings -> Build Tools -> Gradle: leave **Gradle JVM** at its default (or set Version to 21 if Java errors appear).
5. Success = Build tab shows **BUILD SUCCESSFUL**, the green Run triangle works, and the run config dropdown says **app**.

---

## 7. Run it

### Option A: real phone (recommended)

1. Phone: Settings -> About phone -> tap **Build number** 7 times. (Xiaomi: tap MIUI/OS version. Samsung: About phone -> Software information.)
2. Settings -> Developer options -> turn on **USB debugging**.
3. Connect with a data cable and tap **Allow** on the phone.
4. Pick your phone in the device dropdown and press the green **Run** triangle.

### Option B: virtual phone

1. Device Manager -> **+ -> Create Virtual Device** -> pick a Pixel, system image **API 35/36**, Finish.
2. Start it, wait for the home screen, then press **Run**.
3. If it will not start, enable virtualization (VT-x / SVM in BIOS) and Windows Hypervisor Platform, then restart.

---

## 8. Test background playback & MP3 downloads

### Background playback
1. Log in, play a song, tap **Allow** on the notification prompt, then **Allow** on the battery prompt.
2. Press Home: music keeps playing and a notification with cover, title and buttons appears.
3. Lock the screen: it keeps playing and advances through the queue.
4. Use Previous / Pause / Next from the notification and lock screen.
5. Swipe the app away from recents: music stops (by design).

### MP3 & Playlist ZIP downloads
1. Tap the **MP3 download** button on the player, a search result, or a playlist menu and pick **128k / 192k / 320k**.
2. On Android 10–16, no storage permission popup is needed—the app saves tagged `.mp3` files (with album art) and playlist `.zip` files straight into **`Downloads/Vibe Hai/`** via Android `MediaStore`.
3. On Android 8–9, tap **Allow** once if prompted for storage access.
4. Open your phone's **Files** app (`Downloads -> Vibe Hai`) or any music player app: the downloaded MP3 appears immediately with title, artist, and album cover.

If background playback stops when the screen locks:
- Phone Settings -> Apps -> Vibe Hai -> Battery -> **Unrestricted**.
- On Xiaomi / Oppo / Vivo / Samsung also allow **Autostart** and remove the app from "sleeping apps".

---

## 9. Make an APK to share

1. Android Studio -> **Build -> Generate App Bundles or APKs -> Generate APKs**.
2. Debug APK (for sharing directly): `android\app\build\outputs\apk\debug\app-debug.apk`.
3. For a signed release APK: **Build -> Generate Signed App Bundle / APK -> APK -> Create new keystore**, save the `.jks` file **outside git** and back it up (losing it means you cannot update the app).
4. Friends must allow **"Install unknown apps"** to install the APK.

---

## 10. Updating later

| You change | What to do |
|---|---|
| Website UI, API routes, Render worker, CSS | `git push` -> Vercel & Render redeploy automatically -> the phone app updates by itself, **no new APK needed** |
| `capacitor.config.ts` or anything inside `native/` (like `BackgroundPlayerPlugin.java`) | `git pull` -> `node native/apply-android.mjs` -> `npx cap sync android` -> rebuild APK in Android Studio |
| New Capacitor npm plugin | `npm i <plugin>` -> `npx cap sync android` -> rebuild APK |

> **Important:** Because native MP3/ZIP file saving (`saveBegin` / `saveChunk` / `saveEnd`) lives inside `native/android/BackgroundPlayerPlugin.java`, you **must rebuild the APK once** after pulling these changes!

---

## 11. Security rules

- Database credentials and `MP3_WORKER_SECRET` live only in Vercel/Render environment variables. Never put `DATABASE_URL`, session secrets or worker secrets in `capacitor.config.ts` or `NEXT_PUBLIC_*`.
- The app only talks to your Vercel API, never to Neon directly. Every API route checks the session on the server.
- Keep `cleartext: false` (https only) and `allowNavigation` limited to your domain and YouTube.
- Never commit `*.keystore`, `*.jks`, `.env`, or `android/local.properties`.

---

## 12. Troubleshooting

| Problem | Fix |
|---|---|
| `"Rebuild your Android APK (run apply-android.mjs)..."` when downloading MP3 | You are running an older APK without the new native file saver. Run `node native/apply-android.mjs`, `npx cap sync android`, and rebuild in Android Studio |
| MP3 download fails with server error | Make sure `worker/` is running on Render and `MP3_WORKER_URL` + `MP3_WORKER_SECRET` are set on Vercel |
| `Can't resolve '@capacitor/core'` on Vercel | Ensure `@capacitor/core` and `@capacitor/android` are in `package.json` dependencies, commit, and push |
| `The Capacitor CLI requires NodeJS >=24` | Install Node LTS 24+, reopen Command Prompt |
| `android/ not found` from apply script | Run `npx cap add android` first, from the project root |
| Android Studio shows web project, no Gradle options | You opened `vibe-hai-main`; open `vibe-hai-main\android` instead |
| Java errors / "requires Java 17" | Use Android Studio's bundled JDK; ignore system Java 8 |
| Blank or Android error page on start | Phone has no internet, or wrong URL in `capacitor.config.ts` (re-run `npx cap sync android`) |
| Music stops on lock | See section 8 (battery, autostart) |

---

## 13. Play Store notes

- Declare the **media playback** foreground service in Play Console.
- Google restricts `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`; if rejected, remove it from `native/apply-android.mjs` (the app then opens the battery settings page instead).
- YouTube's terms allow background play only for Premium inside its own apps. Shipping YouTube background playback or YouTube downloaders in a Play Store app can lead to rejection. Keep store builds to licensed audio sources.
- Add icons, splash screen, privacy policy URL and the data-safety form before publishing.
