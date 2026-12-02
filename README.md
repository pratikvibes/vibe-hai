# Vibe Hai

A solo music player with a Spotify-style layout, dark by default, in black and white. Search any song, build a queue, like songs, make playlists with your own cover, read synced lyrics, see your Wrapped stats, and import Spotify playlists.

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

## Look and feel

- Dark theme by default, black and white brand colours. The accent is one CSS variable: change `--accent` and `--accent-ink` at the top of `app/globals.css` (for example `#1ed760` and `#000` for Spotify green).
- The cover of the current song is blurred into the background of the whole app, the top of the main panel, the phone mini player and the full-screen player. It cross-fades when the song changes.
- Desktop: left sidebar (navigation and Your Library with Liked Songs and your playlists), search bar and content in the middle, "Now playing" panel on the right, player bar at the bottom with shuffle, previous, play, next, repeat, seek bar, lyrics, queue, mute and volume.
- Phone: header with the small earbuds icon, bottom tab bar, a mini player that opens a full-screen player with the big cover.
- Fonts: Archivo for the interface, Bodoni Moda for the avatar letter (both loaded through `next/font`, nothing to install).
- Animations respect the "reduce motion" setting.

## Logo and icons

| File | Used for |
| --- | --- |
| `public/logo-wordmark.png` | Big "Vibe Hai" cable logo (login, side rail) |
| `public/logo-mark.png` | Big earphone logo (loading screen, empty states) |
| `public/logo-icon.png` | Small earbuds icon with transparent background, used everywhere on phones |
| `app/icon.svg` | Browser tab icon: the text "VB" |
| `app/apple-icon.png`, `public/icon-192.png`, `public/icon-512.png` | Home screen icons (black background, because phones fill transparent icons anyway) |

To change a logo, replace the file and keep the same name. The big and small versions switch automatically at 900px wide (`components/Logo.tsx`).

## How it works

- **Search:** `youtube-sr` in `/api/search`, no API key.
- **Playback:** the YouTube IFrame player runs in the browser. The queue is saved to Neon so it survives a refresh.
- **Lyrics:** LRCLIB, highlighted by playback time. Tap a line to jump to it.
- **Spotify import:** reads the public embed page, then matches each song to YouTube in batches of 5.
- **Wrapped:** a song counts after 30 seconds of play.

## Keyboard shortcuts

`Space` play or pause, `Shift` + `Right` next, `Shift` + `Left` previous, `L` like the current song, `/` jump to search. Arrow keys on the seek bar move 5 seconds. The volume is remembered in the browser.

## Folder map

```
app/            pages, global CSS, icons, API routes (app/api/*)
components/     App (main screen), Auth, Player (bar, right panel, phone player), Views, Icon, Logo
lib/            db connection, auth helpers, YouTube and lyrics helpers
scripts/        migrate.mjs (runs before every build)
schema.sql      database tables
```

## Notes

- Background playback on phones depends on the browser. YouTube may pause when the screen locks.
- Spotify's public embed shows about the first 100 tracks of a playlist.
