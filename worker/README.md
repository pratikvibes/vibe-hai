# Vibe Hai MP3 Worker (Render / Docker)

Vercel serverless functions cannot bundle `ffmpeg` / `yt-dlp`. Deploy the `worker/` directory to **Render** as a **Docker** Web Service:

1. **Render Settings:**
   - **Root Directory:** `worker`
   - **Runtime:** `Docker`
   - **Health Check Path:** `/health`
   - **Environment Variables:**
     - `MP3_WORKER_SECRET` = same secret generated via `openssl rand -hex 32`
     - `MAIN_APP_URL` = `https://vibe-hai.vercel.app` *(optional, used for the `/` landing button)*
     - `YTDLP_COOKIES_B64` = *(optional)* base64-encoded YouTube cookies if Render's IP hits a YouTube bot check on major-label videos

2. **Keep Alive 24/7 (UptimeRobot):**
   - Point an HTTP(s) monitor in UptimeRobot (every 5 minutes) to your Render root URL (`https://your-worker.onrender.com/`) or `/health`. Both return `200 OK`, and `/` shows a button back to `vibe-hai.vercel.app`.

3. **Vercel Environment Variables (then Redeploy Vercel!):**
   - `MP3_WORKER_URL=https://your-worker.onrender.com`
   - `MP3_WORKER_SECRET=your-same-secret`
