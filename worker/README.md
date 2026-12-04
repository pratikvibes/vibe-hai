# Vibe Hai MP3 Worker (For Vercel Production Hosting)

Vercel serverless functions cannot bundle `ffmpeg` / `yt-dlp` and have short execution timeouts. Deploy this tiny worker to **Railway**, **Render**, **Fly.io**, or any Docker VPS, then set in Vercel:

- `MP3_WORKER_URL=https://your-worker-url`
- `MP3_WORKER_SECRET=your-random-secret`

Without these env vars, Vibe Hai automatically uses its built-in fallback stream proxy + browser MP3 encoder.
