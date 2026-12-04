# Vibe Hai: build the Android app from the repo (0 to APK)

The app is a thin Android shell (Capacitor) that loads your live website on Vercel.
The website, API and Neon database stay exactly where they are. A native foreground
service adds the lock-screen / notification player.

```
Phone app (Capacitor WebView)  ->  https://vibe-hai.vercel.app  ->  Neon DB
        |
        +-- PlaybackService (notification, media buttons, keeps app alive)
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
| Your website deployed on Vercel (https) | yes | Vercel dashboard shows **Ready** |
| An Android phone (recommended) or the emulator | yes | |

A system Java 8 is fine to leave installed. Android Studio / Gradle use their own Java.

---

## 2. Website prerequisites (do once)

1. Repo contains these files (already added in this project):
   - `capacitor.config.ts`
   - `lib/native.ts`
   - `components/NativeBridge.tsx` (mounted in `components/AppShell.tsx`)
   - `native/apply-android.mjs`, `native/www/index.html`
   - `native/android/` -> `MainActivity.java`, `BackgroundPlayerPlugin.java`, `PlaybackService.java`, `ic_stat_music.xml`
   - `tsconfig.json` excludes `android` and `native`
2. `package.json` lists `@capacitor/core` and `@capacitor/android` (dependencies) and `@capacitor/cli` (devDependencies). Without them the Vercel build fails with "Can't resolve '@capacitor/core'".
3. In `capacitor.config.ts` the URL is your production domain (https only), e.g. `https://vibe-hai.vercel.app/`.
4. Vercel deployment is **Ready** and the site works in a browser.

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

Run commands **one at a time**. Pasting two commands on one line breaks them
(for example `cd C:\vibe-hai-mainnpm install`).

---

## 5. Create the Android project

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

Expected output:

| Command | You should see |
|---|---|
| `npx cap add android` | `[success] android platform added!` and a new `android` folder |
| `node native/apply-android.mjs` | `Android native player installed.` |
| `npx cap sync android` | `Sync finished` |

Check the app address was picked up:

```bat
type android\app\src\main\assets\capacitor.config.json
```

It must show your real domain in `"url"` (not `YOUR-APP.vercel.app`).

What `apply-android.mjs` does (safe to run again):
- copies the three Java files into `android/app/src/main/java/com/vibehai/app/`
- copies the notification icon into `res/drawable/`
- adds permissions (foreground service, media playback, notifications, wake lock, ignore battery optimisations) and the `PlaybackService` entry to `AndroidManifest.xml`
- adds `androidx.media:media` to `app/build.gradle`

---

## 6. Open it in Android Studio

1. Android Studio -> **Open** -> choose **`C:\vibe-hai-main\android`** (the `android` folder, not the main folder). Window title must say `android`.
2. Click **Trust Project**.
3. Wait for **Gradle sync** (5-15 min the first time). Accept "Update" prompts for Gradle or the Android plugin.
4. Settings -> Build Tools -> Gradle: leave **Gradle JVM criteria** at its default (or set Version to 21 if Java errors appear).
5. Success = Build tab shows **BUILD SUCCESSFUL**, the green Run triangle works, and the config box says **app**.

---

## 7. Run it

### Option A: real phone (recommended)

1. Phone: Settings -> About phone -> tap **Build number** 7 times. (Xiaomi: tap MIUI/OS version. Samsung: About phone -> Software information.)
2. Settings -> Developer options -> turn on **USB debugging**.
3. Connect with a data cable, tap **Allow** on the phone.
4. Pick the phone in the device dropdown, press the green **Run** triangle.

### Option B: virtual phone

1. Device Manager -> **+ -> Create Virtual Device** -> a Pixel, system image **API 35/36**, Finish.
2. Start it, wait for the home screen, then press **Run**.
3. If it will not start, enable virtualization (VT-x / SVM in BIOS) and Windows Hypervisor Platform, then restart.
4. The emulator is fine to test login, playback and the notification. Test screen-lock behaviour on a real phone.

---

## 8. Test background playback

1. Log in, play a song, tap **Allow** on the notification prompt, then **Allow** on the battery prompt.
2. Press Home: music keeps playing, a notification with cover, title and buttons appears.
3. Lock the screen for a few minutes: it keeps playing and moves to the next song.
4. Use Previous / Pause / Next from the notification and lock screen.
5. Swipe the app away from recents: music stops (by design).

If it stops when the screen locks:
- Phone Settings -> Apps -> Vibe Hai -> Battery -> **Unrestricted**.
- On Xiaomi / Oppo / Vivo / Samsung also allow **Autostart** and remove the app from "sleeping apps".
- YouTube's player may pause itself on some phones or Android versions; this is outside the app's control.

---

## 9. Make an APK to share

1. Android Studio -> **Build -> Generate App Bundles or APKs -> Generate APKs**.
2. Debug APK (for friends): `android\app\build\outputs\apk\debug\app-debug.apk`.
3. For a release build: **Build -> Generate Signed App Bundle / APK -> APK -> Create new keystore**, save the `.jks` file **outside git** and back it up (losing it means you cannot update the app).
4. Friends must allow "Install unknown apps" to install the file.

---

## 10. Updating later

| You change | What to do |
|---|---|
| Website code (pages, API, CSS) | `git push` -> Vercel deploys -> the app updates by itself, no new APK |
| `capacitor.config.ts`, Java files, manifest, permissions | `npx cap sync android` (and `node native/apply-android.mjs` after any `cap add`), then rebuild in Android Studio |
| New Capacitor plugin | `npm i <plugin>` -> `npx cap sync android` -> rebuild |

---

## 11. Security rules

- Database credentials live only in Vercel environment variables. Never put `DATABASE_URL`, session secrets or keys in the app or in `NEXT_PUBLIC_*`.
- The app only talks to your API, never to Neon directly. Every API route must check the session and ownership on the server.
- Keep `cleartext: false` (https only) and `allowNavigation` limited to your domain and YouTube.
- Never commit `*.keystore`, `*.jks`, `.env`, `android/local.properties`.
- Run `npm audit` and upgrade Next.js (14.2.18 shows a known vulnerability warning).

---

## 12. Troubleshooting

| Problem | Fix |
|---|---|
| `Can't resolve '@capacitor/core'` on Vercel | Add Capacitor packages to `package.json`, commit `package.json` and `package-lock.json`, push |
| `The Capacitor CLI requires NodeJS >=24` | Install Node LTS 24+, reopen Command Prompt |
| `npx cap add android` could not determine executable | You are in the wrong folder or ran it before `npm install` |
| `android/ not found` from apply script | Run `npx cap add android` first, from the project root |
| Android Studio shows web project, no Gradle options | You opened `vibe-hai-main`; open `vibe-hai-main\android` instead |
| Java errors / "requires Java 17" | Use Android Studio's bundled JDK; ignore system Java 8 |
| Phone not listed in Run dropdown | Another cable/port, install Google USB Driver, re-allow USB debugging |
| Blank or Android error page on start | Phone has no internet, or wrong URL in `capacitor.config.ts` (re-run `npx cap sync android`) |
| Login does not stick | Test cookies on a real phone; consider token auth if the WebView drops them |
| Music stops on lock | See section 8 (battery, autostart, YouTube limits) |

---

## 13. Play Store notes

- Declare the **media playback** foreground service in Play Console.
- Google restricts `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`; if rejected, remove it from `native/apply-android.mjs` (the app then opens the battery settings page instead).
- YouTube's terms allow background play only for Premium inside its own apps. Shipping YouTube background playback in a store app can lead to rejection or breakage. Licensed audio sources avoid this.
- Add icons, splash screen, privacy policy URL and the data-safety form before publishing.
