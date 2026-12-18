# syntax=docker/dockerfile:1.7
# Image dipin ke versi patch Node 24 terbaru. Perbarui lewat Renovate/Dependabot.
ARG NODE_IMAGE=node:24.24.0-bookworm-slim

FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production TZ=Asia/Jakarta
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
COPY --chown=node:node db ./db
USER node
EXPOSE 8080
# Layanan API. Migrasi dijalankan dengan image yang sama sebagai Cloud Run Job:
#   command: node  args: dist/src/db/migrate.js
CMD ["node", "--enable-source-maps", "dist/src/index.js"]
