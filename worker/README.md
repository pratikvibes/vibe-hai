# Vibe Hai MP3 Worker (Render / Docker)

Vercel serverless functions cannot bundle `ffmpeg`, `yt-dlp`, or the PO Token generator. Deploy the `worker/` directory to **Render** as a **Docker** Web Service:

1. **Render Settings:**
   - **Root Directory:** `worker`
   - **Runtime:** `Docker`
   - **Plan:** **Starter** ($7/mo, always-on) strongly recommended when serving mobile `/stream` playback alongside MP3 downloads. Free instances sleep after idle and take ~30–60s to wake.
   - **Health Check Path:** `/health`
   - **Environment Variables:**
     - `MP3_WORKER_SECRET` = secret generated via `openssl rand -hex 32` (must match Vercel)
     - `MAIN_APP_URL` = your live Vibe Hai URL (e.g. `https://vibe-hai.vercel.app`, used for CORS and the `/` button link)
     - `RAPIDAPI_KEY_1` = key for `youtube-mp36` (`niketagup` — 1st priority)
     - `RAPIDAPI_KEY_3` = key for `youtube-mp3-audio-video-downloader` (`nikzeferis` — 2nd priority)
     - `RAPIDAPI_KEY` = *(optional shortcut)* if both APIs are under the same RapidAPI account, setting just `RAPIDAPI_KEY` covers both automatically
     - `MAX_JOBS` = *(optional, default `2`)* max concurrent MP3 transcodes before queuing/returning `503 busy`
     - `FALLBACK_ALLOWED` = *(optional, default `1`)* set to `0` to disable automatic strict JioSaavn matching after RapidAPI

2. **Built-in MP3 Pipeline:**
   - **Priority 1 (RapidAPI):** Tries `youtube-mp36` -> `youtube-mp3-audio-video-downloader` (`/get_mp3_download_link`), then normalizes bitrate and embeds ID3v2.3 tags + album art with `ffmpeg`.
   - **Priority 2 (Automatic JioSaavn Fallback):** If RapidAPI fails, automatically searches JioSaavn with strict title, artist, and `±6s` duration verification, decrypts the stream, and converts to MP3 with tags + cover art.
   - Verifies signed HMAC tickets from `/api/download/ticket` and `/api/stream/ticket`, and supports `Range` streaming on `/stream`.

3. **Vercel Environment Variables (then Redeploy Vercel):**
   - `MP3_WORKER_URL=https://your-worker.onrender.com`
   - `MP3_WORKER_SECRET=your-same-secret`
   - `MAIN_APP_URL=https://your-web-app.vercel.app`
   - `RAPIDAPI_KEY` (or `RAPIDAPI_KEY_1` / `RAPIDAPI_KEY_3`) *(optional on Vercel; enables RapidAPI + JioSaavn fallback even if worker is unreachable)*
