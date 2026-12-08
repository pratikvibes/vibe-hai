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
# EXPO_PUBLIC_API_URL=https://vibehai.us.ci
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

## 5. Release a New APK After Changing This Folder

Changing code in `vibe-hai-app/` does **not** rebuild the APK on its own (unlike Vercel for the website). Follow these steps every time you want to ship an updated app.

### Step 1: Make and test your changes

```bash
cd vibe-hai-app
npm install
npm run typecheck
```

### Step 2: Bump the version

Open `app.json` and raise both numbers (Android will not install an update with the same or a lower `versionCode`):

```json
"version": "1.0.1",
"android": { "versionCode": 2 }
```

Use `versionCode` 2, 3, 4 ... and keep `version` in step with it (1.0.1, 1.0.2 ...).

### Step 3: Commit and push

```bash
git add .
git commit -m "App 1.0.1: describe your change"
git push
```

### Step 4: Log in to Expo

Either log in with a browser (works on your own computer):

```bash
eas login
```

Or, in GitHub Codespaces (where the browser login cannot reach `localhost`), use an access token:

1. On expo.dev open **Account Settings -> Access Tokens** (team accounts: create a **robot** with the Developer or Admin role) and copy the token.
2. Run `export EXPO_TOKEN=your_token` in the terminal and check with `eas whoami`.

Never paste the token in chat or commit it. Delete it on expo.dev when you are done.

### Step 5: Build the APK

```bash
cd vibe-hai-app
eas build -p android --profile preview
```

First time only: if it says the EAS project is not configured, run `eas init --account <your-account-name> --non-interactive` and build again. Say **yes** if it offers to generate a keystore, and **keep using the same one** for every update, otherwise phones will refuse to install the new APK over the old one.

Watch the build on expo.dev (**Projects -> your project -> Builds**). When every step is green, download the `.apk` (it takes roughly 10 to 20 minutes on the free plan).

### Step 6: Host the APK

Do not use the Expo build link on the website because it expires.

1. In your GitHub repo open **Releases -> Draft a new release**.
2. Set the tag to match the version (for example `v1.0.1`), drag in the `.apk`, and click **Publish release**.
3. Right-click the uploaded file and copy the link address.

### Step 7: Point the website at the new APK

In Vercel open **Settings -> Environment Variables** and update:

```
NEXT_PUBLIC_APK_URL=<the new GitHub release link>
NEXT_PUBLIC_APK_VERSION=1.0.1
NEXT_PUBLIC_APK_SIZE=45 MB
NEXT_PUBLIC_APK_UPDATED=December 2026
NEXT_PUBLIC_APK_MIN_VERSION=1.0.0   # optional: set to the newest version to force old apps to update
```

Then go to **Deployments -> ... -> Redeploy**. These values are read at build time, so a redeploy is required.

### Step 8: Verify

1. Open `https://vibehai.us.ci/download` and tap **Download APK**.
2. Install it over the old app on a phone (it keeps the user's login and data).
3. Check that the app opens and plays music.

### Quick checklist

- [ ] Code changed and `npm run typecheck` passes
- [ ] `version` and `versionCode` raised in `app.json`
- [ ] Pushed to GitHub
- [ ] `eas build -p android --profile preview` finished green
- [ ] APK uploaded to a GitHub Release
- [ ] Vercel `NEXT_PUBLIC_APK_*` variables updated and redeployed
- [ ] `/download` tested on a phone

> Tip: JavaScript-only fixes can later be shipped without a new APK by adding `expo-updates` and using `eas update`. Native changes (permissions, `modules/vibe-saver`) always need a full rebuild.