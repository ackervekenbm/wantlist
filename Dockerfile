# syntax=docker/dockerfile:1

# --- build stage ---
FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
# `.npmrc` turns dependency lifecycle scripts off, so npm's implicit
# `node-gyp rebuild` for better-sqlite3 never runs: no toolchain needed.
RUN npm ci --no-audit --no-fund
COPY . .
# Build facts for the About section (Settings); a local build shows "development build".
ARG COMMIT_SHA
ARG BUILD_TIME
ARG GITHUB_REPOSITORY
# Typecheck and lint (incl. the git-based header check) run in CI, not here.
RUN npm run build:client && npm run build:server

# --- runtime stage ---
FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/app/data
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
# Production dependencies only. better-sqlite3 ships musl prebuilds for amd64
# and arm64, so the native binary comes straight out of the package.
RUN npm ci --omit=dev --no-audit --no-fund
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
# The app runs as the image's unprivileged `node` user (uid 1000). The
# entrypoint starts as root only to hand the data folder to `node` (files a
# root-run image or restore left there), then drops to `node` with su-exec, a
# tiny static helper, not a build toolchain.
RUN apk add --no-cache su-exec && mkdir -p /app/data && chown node:node /app/data
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/wantlist-entrypoint

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1

EXPOSE 3000
ENTRYPOINT ["wantlist-entrypoint"]
CMD ["node", "dist-server/server/index.js"]
