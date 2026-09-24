# syntax=docker/dockerfile:1
# 画面は静的ファイルとして書き出し、Caddyが配信する（要件 3章）。
FROM node:22-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/tree-layout/package.json packages/tree-layout/
COPY packages/plaza/package.json packages/plaza/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

FROM deps AS build
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/web apps/web
RUN pnpm --filter @family-tree/web build

# 書き出したファイルを共有ボリュームへ置いて終了する。
FROM alpine:3.21 AS runtime
RUN apk add --no-cache rsync
COPY --from=build /app/apps/web/dist /dist
CMD ["sh", "-c", "rsync -a --delete /dist/ /srv/ && echo '画面のファイルを配置しました'"]
