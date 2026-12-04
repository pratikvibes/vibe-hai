#!/bin/sh
set -e

echo "[start] Updating yt-dlp (up to 60s)..."
timeout 60 yt-dlp -U || echo "[start] yt-dlp self-update skipped or failed; continuing with bundled binary"
yt-dlp --version || true

exec node server.mjs
