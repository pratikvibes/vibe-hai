FROM node:22-bookworm-slim AS pot_builder

RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
  && git clone --single-branch --branch 2.0.2 --depth 1 https://github.com/Brainicism/bgutil-ytdlp-pot-provider.git /pot \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /pot/server
RUN npm ci --no-audit --no-fund && npx tsc && npm prune --omit=dev

FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
  ffmpeg \
  python3 \
  curl \
  ca-certificates \
  && curl -sSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
  && chmod a+rwx /usr/local/bin/yt-dlp \
  && mkdir -p /root/.config/yt-dlp/plugins \
  && curl -sSL https://github.com/Brainicism/bgutil-ytdlp-pot-provider/releases/download/2.0.2/bgutil-ytdlp-pot-provider.zip \
     -o /root/.config/yt-dlp/plugins/bgutil-ytdlp-pot-provider.zip \
  && chmod a+r /root/.config/yt-dlp/plugins/bgutil-ytdlp-pot-provider.zip \
  && apt-get clean && rm -rf /var/lib/apt/lists/*

COPY --from=pot_builder /pot/server/build /opt/bgutil-pot/build
COPY --from=pot_builder /pot/server/node_modules /opt/bgutil-pot/node_modules
COPY --from=pot_builder /pot/server/package.json /opt/bgutil-pot/package.json

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund \
  && npx playwright install chromium --with-deps \
  && rm -rf /var/lib/apt/lists/*
COPY server.mjs converters.mjs start.sh ./
RUN chmod +x /app/start.sh

ENV PORT=8080
EXPOSE 8080
CMD ["./start.sh"]
