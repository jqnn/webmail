# Alpine's own Node.js is about half the size of the official image. Comes with
# the languages of the world, otherwise dates would only appear in English.
FROM alpine:3.25 AS base
# The upgrade brings security fixes that are newer than the Alpine image.
RUN apk upgrade --no-cache && apk add --no-cache nodejs icu-data-full
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS build
RUN apk add --no-cache libstdc++
COPY --from=oven/bun:1-alpine /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock bunfig.toml prisma.config.js ./
COPY prisma ./prisma
RUN bun install --frozen-lockfile
COPY . .
# Not needed in the end: the database driver for other kinds of Linux, and the
# tool with which Next.js would resize images.
RUN STANDALONE=1 SKIP_ENV_VALIDATION=1 bun run build \
  && mv .next/standalone /package \
  && mv .next/static /package/.next/static \
  && rm -rf /package/node_modules/@libsql/linux-*-gnu \
    /package/node_modules/sharp /package/node_modules/@img \
  && cp -r server /package/ \
  && mkdir -p /package/prisma \
  && cp -r prisma/path.js prisma/migrations /package/prisma/

FROM base
WORKDIR /app
ENV NODE_ENV=production \
  HOSTNAME=0.0.0.0 \
  PORT=3000 \
  DATABASE_URL=file:/data/webmail.db \
  DATA_DIR=/data
COPY --from=build /package ./
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD ["node", "server/health.mjs"]
# Shown in the settings. Comes last so that a new number does not rebuild
# anything.
ARG VERSION=
ENV WEBMAIL_VERSION=$VERSION
# Gives up its root rights as soon as /data is prepared, see the file.
CMD ["node", "server/start.mjs"]
