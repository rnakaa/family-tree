# syntax=docker/dockerfile:1
# 画面は静的ファイルとして書き出し、Caddyが配信する（要件 3章）。

# ディープライン（釣りゲーム、Godot）を Web に書き出す。書き出したものは git に入れていないので、ここで作る。
# 元のファイルはすべてリポジトリにあり、要るのは Godot 本体と書き出しの型だけ（どちらも公式の配布物。中身を照合する）。
# 書き出した中身はどのCPUでも同じなので、いつもビルドする側のCPUで動かす。
FROM --platform=$BUILDPLATFORM debian:trixie-slim AS deep-line
ARG GODOT_VERSION=4.7.2
ARG GODOT_SHA256=cadd3204e728a35d3f13adb7fd0d7902636b79f6b95c40c265eb73b6c35329e4
ARG GODOT_TEMPLATES_SHA256=f298490b8d44d934be425a5a65a51bf15f422428b229a06a6e11d9ffea248011
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl unzip libfontconfig1 \
  && rm -rf /var/lib/apt/lists/*
RUN set -eu; cd /tmp; \
  base="https://github.com/godotengine/godot/releases/download/${GODOT_VERSION}-stable"; \
  curl -fsSL --retry 3 -o godot.zip "$base/Godot_v${GODOT_VERSION}-stable_linux.x86_64.zip"; \
  echo "$GODOT_SHA256  godot.zip" | sha256sum -c -; \
  curl -fsSL --retry 3 -o templates.tpz "$base/Godot_v${GODOT_VERSION}-stable_export_templates.tpz"; \
  echo "$GODOT_TEMPLATES_SHA256  templates.tpz" | sha256sum -c -; \
  unzip -q godot.zip; mv "Godot_v${GODOT_VERSION}-stable_linux.x86_64" /usr/local/bin/godot; \
  dir="/root/.local/share/godot/export_templates/${GODOT_VERSION}.stable"; mkdir -p "$dir"; \
  unzip -q -j templates.tpz templates/version.txt 'templates/web_*' -d "$dir"; \
  rm -f godot.zip templates.tpz
WORKDIR /src/games/deep-line
COPY games/deep-line .
# 取り込み（--import）を先に済ませてから書き出す。できなければ、ここで止める。
RUN godot --headless --path . --import && sh export-web.sh \
  && test -s /src/apps/web/public/games/deep-line/index.wasm \
  && test -s /src/apps/web/public/games/deep-line/index.pck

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
COPY --from=deep-line /src/apps/web/public/games/deep-line apps/web/public/games/deep-line
# 地図のタイルの配信元（画面に埋めこむ。変えたら Caddy の CSP も同じ値にする）。
ARG VITE_MAP_TILES=https://tile.openstreetmap.org/{z}/{x}/{y}.png
RUN pnpm --filter @family-tree/web build

# 書き出したファイルを共有ボリュームへ置いて終了する。
FROM alpine:3.21 AS runtime
RUN apk add --no-cache rsync
COPY --from=build /app/apps/web/dist /dist
CMD ["sh", "-c", "rsync -a --delete /dist/ /srv/ && echo '画面のファイルを配置しました'"]
