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
- Fonts (set in `app/layout.tsx`): **Bricolage Grotesque** for the interface, **Unbounded** for titles and big numbers, **DotGothic16** for the pixel LCD of the CD player. To change one, swap the import in `layout.tsx`; the CSS variables are `--fs` (interface), `--fd` (display) and `--fl` (LCD) at the top of `app/globals.css`.
- **90s CD player** (`components/CdPlayer.tsx`): the Now playing panel (and the phone's full-screen player) shows a portable CD player. The song's cover is printed on the disc, the disc spins while music plays and drops in when the song changes, and the green LCD shows track number, time and progress. Prev / play / next work on the player itself. The small cover in the player bar and the phone mini player spin as discs too. Its styles are the "90s CD player" block in `globals.css` and everything is sized in container units, so it scales anywhere.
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
- **Queue and autoplay:** playing a song from search queues **only that song**, so the other search results never fill your queue. Playing from Liked Songs or a playlist still queues that whole list. When fewer than 6 songs are left, `/api/recommend` loads about 12 more at once. About 3 of every 4 come from **your taste** and 1 stays close to the song playing:
  - *Your taste* is built from your likes, your most played songs (last 60 days) and your latest plays (`lib/taste.ts`). Each time, a few songs from different artists are picked from that list and YouTube's own "Mix" (radio) of each is added, plus popular songs of those artists. So the queue changes from refill to refill instead of circling one artist.
  - *Close to now* is YouTube's Mix of the playing song plus its artist.
  - The real artist is worked out from the title (`Song - Artist | Composer` and `Artist - Song` both work), because the uploader is often a lyrics channel.
  - Filtered out: slowed/reverb uploads, compilations, shorts, clips under 90 s, repeats of the same song, songs you played recently, and more than 2 songs of one artist. The same artist never plays twice in a row.
  - A brand new account (no likes or plays yet) simply uses the playing song until your taste builds up.
  In the Queue, "Next in queue" is yours, "Autoplay" is suggested; drag to reorder, **Clear queue** removes only yours.
- **Lyrics:** LRCLIB, looked up with cleaned title/artist guesses and the song length so the synced version closest to your video is used. Lines highlight 4 times a second, tap a line to jump there, and scrolling by hand pauses auto-scroll for a moment. If a video has an intro and the words run early or late, use the little +/- 0.5 s buttons above the lyrics (remembered per song).
- **Playlists:** at most **500 songs** each. The limit is checked inside the database insert (also for Spotify import and Add to playlist), so it cannot be passed by double clicks. Each song shows "Date added".
- **Playback:** the YouTube IFrame player runs in the browser. The queue is saved to Neon so it survives a refresh.
- **Switching browser tabs:** music keeps playing. The page plays a silent looping sound next to the YouTube player (`lib/keepalive.ts`) so the browser treats it as a media page and does not freeze it, and if the browser still pauses the video while the tab is hidden, the player resumes it (unless you paused it yourself, or a headset was unplugged).
- **Spotify import:** reads the public embed page, then matches each song to YouTube in batches of 5, stopping at 500.
- **Wrapped:** a song counts after 30 seconds of play.

## Keyboard shortcuts

`Space` play or pause, `Shift` + `Right` next, `Shift` + `Left` previous, `L` like the current song, `/` jump to search. Arrow keys on the seek bar move 5 seconds. The volume is remembered in the browser.

## Folder map

```
app/            pages, global CSS, icons, API routes (app/api/*)
components/     App (main screen), Auth, Player (bar + phone player), CdPlayer (90s CD player), Panels (Now playing, Lyrics, Queue), Views, Icon, Logo
lib/            db connection, auth helpers, YouTube + lyrics (music.ts), autoplay picker (autoplay.ts), taste + artist detection (taste.ts), background playback (keepalive.ts)
scripts/        migrate.mjs (runs before every build)
schema.sql      database tables
```

## Notes

- Background playback on phones depends on the browser. On desktop, switching tabs is handled (see above). On phones, YouTube may still pause when the screen locks; adding the site to the home screen (it is installable) works best.
- Spotify's public embed shows about the first 100 tracks of a playlist.
