# Vibe Hai

Solo music player: search, queue, likes, playlists (custom covers), synced lyrics, Wrapped-style stats and Spotify playlist import.
Next.js 14 + Neon Postgres + YouTube IFrame player. Deploys to Vercel.

## Run
1. `npm install`
2. `cp .env.example .env.local` and fill `DATABASE_URL` (Neon) and `AUTH_SECRET`
3. `npm run migrate`  (creates tables from `schema.sql`)
4. `npm run dev` -> http://localhost:3000

## Deploy (Vercel)
Import the repo, add `DATABASE_URL` and `AUTH_SECRET` as environment variables, deploy. Run `npm run migrate` once locally against the same Neon DB.

## How it works
- Search: `youtube-sr` (no API key) in `/api/search`
- Playback: YouTube IFrame player in the browser; queue is saved to Neon
- Lyrics: LRCLIB, highlighted by playback time
- Spotify import: reads the public embed page, then matches songs to YouTube in batches of 5
- Stats: a song counts after 30 seconds of play
