# syntax=docker/dockerfile:1.7
# Online Training API: Express + Prisma on Node 22.
#   build  -> all deps + compiled dist/ (also used by the `migrate` service: prisma CLI + tsx for the seed)
#   runner -> production deps + dist/ only
ARG NODE_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS build
WORKDIR /app
# openssl: needed by the Prisma engines.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
ENV NPM_CONFIG_FUND=false NPM_CONFIG_AUDIT=false PRISMA_HIDE_UPDATE_MESSAGE=1
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci && npx prisma generate
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM build AS prune
RUN npm prune --omit=dev

FROM ${NODE_IMAGE} AS runner
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
ENV PORT=4000 UPLOAD_DIR=/app/uploads
COPY --from=prune /app/package.json ./
COPY --from=prune /app/node_modules ./node_modules
COPY --from=prune /app/prisma ./prisma
COPY --from=build /app/dist ./dist
RUN mkdir -p /app/uploads && chown -R node:node /app/uploads
USER node
EXPOSE 4000
CMD ["node", "dist/index.js"]
