FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
  ffmpeg \
  ca-certificates \
  && apt-get clean && rm -rf /var/lib/apt/lists/*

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
