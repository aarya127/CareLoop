# syntax=docker/dockerfile:1
# Not the alpine image: the database client can't find OpenSSL there and fails on every query.
FROM node:22-bookworm AS base
RUN corepack enable && corepack prepare pnpm@10.33.4 --activate && npm install -g turbo@2.5.4

FROM base AS pruner
WORKDIR /app
COPY . .
RUN turbo prune @careloop/api --docker

FROM base AS installer
WORKDIR /app
COPY --from=pruner /app/out/json/ .
# Installing also generates the database client, which needs the schema.
COPY --from=pruner /app/out/full/packages/db/prisma ./packages/db/prisma
RUN pnpm install --frozen-lockfile

FROM installer AS builder
WORKDIR /app
COPY --from=pruner /app/out/full/ .
RUN turbo run build --filter=@careloop/api

FROM node:22-bookworm AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 apiuser
# pnpm keeps each package's dependencies in its own folder, so the layout has to stay as built.
COPY --from=builder --chown=apiuser:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=apiuser:nodejs /app/packages ./packages
COPY --from=builder --chown=apiuser:nodejs /app/apps ./apps
WORKDIR /app/apps/api
USER apiuser
EXPOSE 3001
CMD ["node", "dist/main.js"]
