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
     - `MAX_JOBS` = *(optional, default `2`)* max concurrent MP3 transcodes before queuing/returning `503 busy`
     - `FALLBACK_ALLOWED` = *(optional, default `1`)* set to `0` to disable opt-in JioSaavn/Audius/HearThis matching completely
     - `YTDLP_COOKIES_B64` = *(optional)* base64-encoded Netscape YouTube cookies from a **throwaway** account if Render's IP hits `bot_check`

2. **Supplying Throwaway YouTube Cookies (`YTDLP_COOKIES_B64`) if Needed:**
   - Create a brand-new throwaway Google account (never use your personal account).
   - Sign in using a clean private browser window, open `youtube.com`, export Netscape cookies (`cookies.txt`) with a browser extension, and close the private window.
   - Base64-encode cleanly (`base64 -w0 cookies.txt` on Linux or `base64 -i cookies.txt | tr -d '\n'` on macOS) and set `YTDLP_COOKIES_B64` in Render.
   - Check `GET /diag?id=dQw4w9WgXcQ` with `Authorization: Bearer <MP3_WORKER_SECRET>` to confirm YouTube extraction strategies pass.

3. **Built-in Audio Pipeline:**
   - Self-updates `yt-dlp` via `start.sh` on boot, every 12 hours, and via `POST /admin/update-ytdlp` (`Authorization: Bearer <MP3_WORKER_SECRET>`).
   - Bundles `ffmpeg` + Node.js player challenge solving (`--js-runtimes node`) + local `bgutil-ytdlp-pot-provider` on `127.0.0.1:4416`.
   - Verifies signed HMAC tickets from `/api/download/ticket` and `/api/stream/ticket`, supports `Range` streaming on `/stream`, and enforces strict `±6s` duration + title matching on opt-in fallbacks (`fallback=1`).

4. **Vercel Environment Variables (then Redeploy Vercel):**
   - `MP3_WORKER_URL=https://your-worker.onrender.com`
   - `MP3_WORKER_SECRET=your-same-secret`
   - `MAIN_APP_URL=https://your-web-app.vercel.app`
