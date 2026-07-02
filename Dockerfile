# ---------- Stage 1: build dependencies ----------
FROM node:22-slim AS builder
WORKDIR /app

# build tools — needed only if better-sqlite3 prebuilt binary isn't available
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
 && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev --no-audit --no-fund

# ---------- Stage 2: runtime ----------
FROM node:22-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000 \
    DB_PATH=/app/data/salon.db

# create non-root user
RUN groupadd --system --gid 1001 salon \
 && useradd --system --uid 1001 --gid salon --home-dir /app --shell /usr/sbin/nologin salon

# copy installed deps from builder
COPY --from=builder /app/node_modules ./node_modules

# copy source
COPY --chown=salon:salon package.json ./
COPY --chown=salon:salon src ./src
COPY --chown=salon:salon public ./public
COPY --chown=salon:salon docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

# data dir (will be mounted as a volume)
RUN mkdir -p /app/data \
 && chown -R salon:salon /app/data \
 && chmod +x /usr/local/bin/docker-entrypoint.sh

USER salon

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/api/health', r => process.exit(r.statusCode===200?0:1)).on('error', () => process.exit(1))"

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "src/server.js"]
