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

## Look and feel

- Dark theme by default, black and white only. The accent is one CSS variable: change `--accent` and `--accent-ink` at the top of `app/globals.css`.
- No cover blur anywhere. Panels are flat `#121212` on black, playlist headers use a plain grey gradient.
- Desktop (same as Spotify): small earbuds logo, Home button and live search bar across the top; **Your Library** on the left; content in the middle; a side panel on the right; the player bar at the bottom.
- The side panel switches between **Now playing** (cover, lyrics preview, next songs), **Lyrics** and **Queue**. Open them with the icons at the right of the player bar (now playing, lyrics mic, queue). Click the same icon again to close the panel.
- Phone: header with the small icon and search, bottom tab bar, mini player that opens a full-screen player. Lyrics and Queue are pages there.
- Fonts: Archivo for the interface, Bodoni Moda for the avatar letter.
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

- **Live search:** results update about 0.2 s after you stop typing (`/api/search`, `youtube-sr`, no API key). Older answers are dropped so the list never flickers back. Repeated searches are cached for 5 minutes.
- **Queue and autoplay:** playing from search, Liked Songs or a playlist queues that whole list. When fewer than 6 songs are left, `/api/recommend` loads about 12 more at once, so the full "up next" list is already there when a song ends. Picks come from the current artist, the title, and the artists of your last few songs. Slowed/reverb uploads, compilations, shorts, repeats of the same song and one-artist floods are filtered out (logic adapted from the Listen-Together repo in `lib/autoplay.ts`). In the Queue, "Next in queue" is yours, "Autoplay" is suggested; drag to reorder, **Clear queue** removes only yours.
- **Lyrics:** LRCLIB, looked up with cleaned title/artist guesses and the song length so the synced version closest to your video is used. Lines highlight 4 times a second, tap a line to jump there, and scrolling by hand pauses auto-scroll for a moment. If a video has an intro and the words run early or late, use the little +/- 0.5 s buttons above the lyrics (remembered per song).
- **Playlists:** at most **500 songs** each. The limit is checked inside the database insert (also for Spotify import and Add to playlist), so it cannot be passed by double clicks. Each song shows "Date added".
- **Playback:** the YouTube IFrame player runs in the browser. The queue is saved to Neon so it survives a refresh.
- **Spotify import:** reads the public embed page, then matches each song to YouTube in batches of 5, stopping at 500.
- **Wrapped:** a song counts after 30 seconds of play.

## Keyboard shortcuts

`Space` play or pause, `Shift` + `Right` next, `Shift` + `Left` previous, `L` like the current song, `/` jump to search. Arrow keys on the seek bar move 5 seconds. The volume is remembered in the browser.

## Folder map

```
app/            pages, global CSS, icons, API routes (app/api/*)
components/     App (main screen), Auth, Player (bar + phone player), Panels (Now playing, Lyrics, Queue), Views, Icon, Logo
lib/            db connection, auth helpers, YouTube + lyrics (music.ts), autoplay picker (autoplay.ts)
scripts/        migrate.mjs (runs before every build)
schema.sql      database tables
```

## Notes

- Background playback on phones depends on the browser. YouTube may pause when the screen locks.
- Spotify's public embed shows about the first 100 tracks of a playlist.
