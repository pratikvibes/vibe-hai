# Vibe Hai Android App (Expo)

Native Android client for Vibe Hai built with Expo, React Native TrackPlayer, and a custom Kotlin MediaStore saver (`modules/vibe-saver`). Designed for **sideloaded APK distribution** (`com.vibehai.app`, scheme `vibehai://`).

## 1. Prerequisites

- Node.js 20+
- An active Vibe Hai web deployment (Next.js) and Render MP3/stream worker (`MP3_WORKER_URL`, `MP3_WORKER_SECRET`)
- For EAS cloud APK builds: `npm i -g eas-cli` and an Expo account
- For local Gradle builds: JDK 17 and Android SDK (API 35)

## 2. Environment Setup

Copy `.env.example` to `.env` and point `EXPO_PUBLIC_API_URL` at your production Vibe Hai backend:

```bash
cp .env.example .env
# Edit .env:
# EXPO_PUBLIC_API_URL=https://your-vibe-hai-domain.vercel.app
```

You can also override the server URL inside the app via **Login / Sign up -> Server URL** or **Settings -> Server URL**.

Install dependencies:

```bash
npm install
npm run typecheck
```

## 3. Build a Sideloaded Release APK

> **Note**: Both `react-native-track-player` and `modules/vibe-saver` include native Android code, so a custom dev/release build (not Expo Go) is required for full background playback and public `Downloads/Vibe Hai/` saving.

### Option A — EAS Cloud Build (Recommended)

```bash
npx eas login
npx eas build -p android --profile preview
```

`preview` in `eas.json` builds a signed Android **APK** (`buildType: "apk"`). Download the `.apk` from the EAS build URL or host it and set `NEXT_PUBLIC_APK_URL`, `NEXT_PUBLIC_APK_VERSION`, `NEXT_PUBLIC_APK_SIZE`, and `NEXT_PUBLIC_APK_UPDATED` on the web server so in-app update checks and `/download` work.

### Option B — Local Android Studio / Gradle Build

```bash
npx expo prebuild --platform android
cd android
./gradlew assembleRelease
```

The release APK is written to:
`android/app/build/outputs/apk/release/app-release.apk`

For local release signing, add a release keystore in `android/app/build.gradle` / `gradle.properties` (never commit `.keystore` or `.jks` files).

## 4. Installing on Android (Sideloading)

1. Transfer the `.apk` to your Android phone (or download it from `/download`).
2. Tap the `.apk` and allow **Install unknown apps** when prompted.
3. On first playback, allow **Notifications** (Android 13+) and optionally disable **Battery optimization** when prompted so background playback continues uninterrupted when the screen turns off.
4. Downloaded MP3s are written straight to `Downloads/Vibe Hai/` on device storage.
