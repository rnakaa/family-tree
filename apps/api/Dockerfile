# syntax=docker/dockerfile:1
# APIとWorkerで共用するイメージ。起動コマンドだけ変えて使う（要件 11章）。
FROM node:22-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
COPY packages/tree-layout/package.json packages/tree-layout/
COPY packages/plaza/package.json packages/plaza/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

FROM deps AS build
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/api apps/api
RUN pnpm --filter @family-tree/api build

# 動かすのに要るものだけ（開発の道具は、公開するイメージに入れない）。
FROM base AS prod-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
COPY packages/tree-layout/package.json packages/tree-layout/
COPY packages/plaza/package.json packages/plaza/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --prod --frozen-lockfile --filter @family-tree/api

FROM base AS runtime
# pg_dump はバックアップに使う。tini で PID 1 のシグナル処理を任せる。
RUN apk add --no-cache postgresql17-client tini
ENV NODE_ENV=production
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY apps/api/drizzle ./apps/api/drizzle
COPY apps/api/package.json ./apps/api/package.json
COPY package.json pnpm-workspace.yaml ./

# 非rootで動かす。
RUN addgroup -g 10001 app && adduser -D -u 10001 -G app app \
  && mkdir -p /backups && chown app:app /backups
USER app
WORKDIR /app/apps/api

EXPOSE 3000
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/server.js"]
