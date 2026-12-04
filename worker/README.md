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
     - `RAPIDAPI_KEY_2` = key for `youtube-mp3-2025` (`nguyenmanhict-MuTUtGWD7K` — fallback 1)
     - `RAPIDAPI_KEY_3` = key for `youtube-mp3-audio-video-downloader` (`nikzeferis` — fallback 2)
     - `RAPIDAPI_KEY` = *(optional shortcut)* if all 3 APIs are under the same RapidAPI account, setting just `RAPIDAPI_KEY` covers all 3 automatically
     - `MAX_JOBS` = *(optional, default `2`)* max concurrent MP3 transcodes before queuing/returning `503 busy`
     - `FALLBACK_ALLOWED` = *(optional, default `1`)* set to `0` to disable opt-in JioSaavn/Audius/HearThis matching completely
     - `YTDLP_COOKIES_B64` = *(optional)* base64-encoded Netscape YouTube cookies from a **throwaway** account if Render's IP hits `bot_check`

2. **Supplying Throwaway YouTube Cookies (`YTDLP_COOKIES_B64`) if Needed:**
   - Create a brand-new throwaway Google account (never use your personal account).
   - Sign in using a clean private browser window, open `youtube.com`, export Netscape cookies (`cookies.txt`) with a browser extension, and close the private window.
   - Base64-encode cleanly (`base64 -w0 cookies.txt` on Linux or `base64 -i cookies.txt | tr -d '\n'` on macOS) and set `YTDLP_COOKIES_B64` in Render.
   - Check `GET /diag?id=dQw4w9WgXcQ` with `Authorization: Bearer <MP3_WORKER_SECRET>` to confirm RapidAPI providers and `yt-dlp` extraction strategies pass.

3. **Built-in Audio Pipeline:**
   - **Priority 1 (when RapidAPI keys are set):** Tries `youtube-mp36` -> `youtube-mp3-2025` -> `youtube-mp3-audio-video-downloader`, then normalizes bitrate and embeds ID3v2.3 tags + album art with `ffmpeg`.
   - **Priority 2:** Self-updating `yt-dlp` + Node.js challenge solving (`--js-runtimes node`) + local `bgutil-ytdlp-pot-provider` (`127.0.0.1:4416`).
   - **Priority 3 (opt-in `fallback=1`):** Strict `±6s` duration + title matching via JioSaavn, Audius, and HearThis.
   - Verifies signed HMAC tickets from `/api/download/ticket` and `/api/stream/ticket`, and supports `Range` streaming on `/stream`.

4. **Vercel Environment Variables (then Redeploy Vercel):**
   - `MP3_WORKER_URL=https://your-worker.onrender.com`
   - `MP3_WORKER_SECRET=your-same-secret`
   - `MAIN_APP_URL=https://your-web-app.vercel.app`
   - `RAPIDAPI_KEY_1` / `RAPIDAPI_KEY_2` / `RAPIDAPI_KEY_3` (or `RAPIDAPI_KEY`) *(optional on Vercel; enables RapidAPI fallback even if worker is unreachable)*
