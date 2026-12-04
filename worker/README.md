# Vibe Hai MP3 Worker (Render / Docker)

Vercel serverless functions cannot bundle `ffmpeg`, `yt-dlp`, or the PO Token generator. Deploy the `worker/` directory to **Render** as a **Docker** Web Service:

1. **Render Settings:**
   - **Root Directory:** `worker`
   - **Runtime:** `Docker`
   - **Health Check Path:** `/health`
   - **Environment Variables:**
     - `MP3_WORKER_SECRET` = secret generated via `openssl rand -hex 32`
     - `MAIN_APP_URL` = your live Vibe Hai URL *(optional, used for the `/` button link)*
     - `YTDLP_COOKIES_B64` = *(optional)* base64-encoded YouTube cookies from an alt account if Render's IP hits a strict sign-in check

2. **Built-in Audio Pipeline:**
   - Bundles `yt-dlp` + `ffmpeg` + `bgutil-ytdlp-pot-provider` (auto-starts locally on `127.0.0.1:4416` to mint fresh YouTube PO Tokens).
   - Automatically falls back to JioSaavn studio audio and SoundCloud if Render's shared IP hits a `429` rate limit.

3. **Keep Alive 24/7 (UptimeRobot):**
   - Point an HTTP(s) monitor in UptimeRobot (every 5 minutes) to your Render root URL (`https://your-worker.onrender.com/`) or `/health`. Both return `200 OK`.

4. **Vercel Environment Variables (then Redeploy Vercel):**
   - `MP3_WORKER_URL=https://your-worker.onrender.com`
   - `MP3_WORKER_SECRET=your-same-secret`
