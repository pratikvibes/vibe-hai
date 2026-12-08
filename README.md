# Vibe Hai

A solo music player with the Spotify desktop layout, dark by default, strictly black and white. Search any song as you type, get an automatic queue that follows what you play, like songs, make playlists (up to 500 songs each) with your own cover, read time-synced lyrics, see your Wrapped stats, and import Spotify playlists.

Next.js 14 (App Router) + Neon Postgres + the YouTube IFrame player. Deploys to Vercel with no separate server.

## Environment variables

Two values are needed. Copy `.env.example` to `.env.local` for local work, and add the same two names in Vercel under **Project > Settings > Environment Variables**.

| Name | What it is | Where to get it |
| --- | --- | --- |
| `DATABASE_URL` | Neon pooled connection string, ending in `?sslmode=require` | Neon dashboard > Connect |
| `AUTH_SECRET` | Long random text that signs login cookies | Run `openssl rand -base64 32` |

## Run locally

```bash
npm install
cp .env.example .env.local     # then fill in both values
npm run dev                    # http://localhost:3000
```

Tables are created for you. `npm run dev` does not touch the database, so run `npm run migrate` once the first time (it is safe to run again).

## Deploy on Vercel

1. Push this repo to GitHub.
2. Import it in Vercel and add `DATABASE_URL` and `AUTH_SECRET`.
3. Deploy.

Every build runs `node scripts/migrate.mjs` before `next build`. It reads `schema.sql` and creates any missing table or index, so a brand new Neon database is ready on the first deploy and nothing is overwritten on later ones. If `DATABASE_URL` is missing on Vercel, the build stops with a clear message instead of shipping a broken app.

## Updating the site

```bash
git add .
git commit -m "Update Vibe Hai"
git push
```

Vercel redeploys on every push.

## Updating the Android app

The APK is not rebuilt by `git push`. After changing `vibe-hai-app/`, follow the step-by-step guide in [`vibe-hai-app/README.md`](vibe-hai-app/README.md#5-release-a-new-apk-after-changing-this-folder) (bump version, `eas build`, upload APK, update `NEXT_PUBLIC_APK_*` on Vercel, redeploy).

## Look and feel (v2 "Midnight Vinyl")

- Cool near-black surfaces, warm off-white text, one signal colour: `--accent` (#C8FF3D) at the top of `app/globals.css`. Change it to recolour everything.
- Real routes: `/login`, `/signup`, `/` , `/search?q=`, `/liked`, `/library`, `/playlist/[id]` (+ `/edit`, `/add`, `/new`), `/queue`, `/lyrics`, `/now-playing`, `/wrapped?range=`, `/import`, `/settings/*`, `/more`, `/shortcuts`, `/about`, `/privacy`, `/terms`.
- `components/AppProvider.tsx` holds the player, queue, likes, playlists and dialogs; `components/AppShell.tsx` is the persistent frame. Music keeps playing across page changes.
- `middleware.ts` redirects logged-out visitors to `/login?next=...` (cookie presence only; `/api/auth/me` still validates).
- Phones: tab bar, mini player (swipe up / left / right), full-screen player at `/now-playing`, dialogs as bottom sheets.