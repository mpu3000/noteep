# The image is made for several processors, but everything here runs on the one that builds it.
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
ARG TARGETARCH
WORKDIR /app
COPY package.json package-lock.json ./
# Native packages ship prebuilt, so no install script has to run.
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN npm run build \
 && cpu=$([ "$TARGETARCH" = amd64 ] && echo x64 || echo "$TARGETARCH") \
 && npm ci --omit=dev --os=linux --cpu="$cpu" --libc=musl --ignore-scripts --no-audit --no-fund \
 && find node_modules/better-sqlite3/prebuilds -type f ! -name "linuxmusl-$cpu.node" -delete \
 && rm -rf node_modules/better-sqlite3/deps node_modules/better-sqlite3/src \
 && find node_modules -type f \( -name '*.d.ts' -o -name '*.d.?ts' -o -name '*.map' \) -delete

FROM node:26-alpine AS node

# The running app needs only Node itself. Dropping npm saves space and leaves less to attack. Without
# setuid programs the user the app runs as can never get back the rights of root.
FROM --platform=$BUILDPLATFORM node:26-alpine AS base
COPY --from=node / /image
RUN cd /image && rm -rf usr/local/lib/node_modules usr/local/include usr/local/share opt/* \
      usr/local/bin/npm usr/local/bin/npx usr/local/bin/corepack \
 && find . -xdev -type f -perm /6000 -exec chmod a-s {} +

FROM scratch
COPY --from=base /image /
WORKDIR /app
COPY --from=build /app/package.json /app/LICENSE ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/shared ./shared
COPY docker/ /usr/local/bin/
ENV PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin NODE_ENV=production DATA_DIR=/data PORT=8091
EXPOSE 8091
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=1s \
  CMD wget -q -O /dev/null "http://127.0.0.1:$PORT/healthz" || exit 1
# Starts as root only to fix the owner of /data, the app itself runs as the user "node".
ENTRYPOINT ["entrypoint"]
