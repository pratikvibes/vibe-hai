# Vibe Hai Converter Render Worker (Docker)

Dedicated render & transcode worker for Vibe Hai using only the 3-site converter pipeline (`y2mate.gs`, `mp3convert.org`, `youtubemp3free.com`) with stealth Playwright Chromium fallback and `ffmpeg` MP3/ID3v2.3 packaging.

1. **Docker Settings:**
   - **Root Directory:** `worker`
   - **Runtime:** `Docker`
   - **Health Check Path:** `/health`
   - **Environment Variables:**
     - `MP3_WORKER_SECRET` = secret generated via `openssl rand -hex 32` (must match main app)
     - `MAIN_APP_URL` = your live Vibe Hai URL (used for CORS)
     - `MAX_JOBS` = *(optional, default `2`)* max concurrent MP3 transcodes
     - `MAX_RENDER_JOBS` = *(optional, default `2`)* max concurrent Playwright browser jobs
     - `BROWSER_WS_ENDPOINT` = *(optional)* external Chromium CDP WebSocket URL instead of local Chromium

2. **Built-in 45s Converter Pipeline:**
   - **Wave 1 (HTTP):** Races `y2mate.gs`, `mp3convert.org`, and `youtubemp3free.com` in parallel with dynamic script parsing and cookie persistence.
   - **Wave 2 & 3 (Stealth Playwright + Retry):** Solves bot/Turnstile gates in isolated Chromium contexts with Turnstile-safe ad blocking and in-page audio transfer within a 45-second budget, then transcodes with `ffmpeg` and embeds ID3v2.3 tags + cover art.
   - Verifies signed HMAC tickets from `/api/download/ticket` and `/api/stream/ticket`, and serves `Range` streaming on `/stream`.
