# syntax=docker/dockerfile:1

FROM --platform=$BUILDPLATFORM node:20-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./

# Skip Electron binary download and native desktop postinstall hooks during Web build
RUN npm ci --ignore-scripts

COPY tsconfig.json tsconfig.node.json vite.renderer.config.ts tailwind.config.js postcss.config.js ./
COPY scripts ./scripts
COPY src ./src
COPY extension ./extension
COPY sha3_wasm_bg.7b9ca65ddd.wasm ./

RUN npm run build:web

FROM node:20-alpine AS runtime

WORKDIR /app

ENV NODE_ENV=production \
    QUOTA2API_RUNTIME=web \
    QUOTA2API_HOST=0.0.0.0 \
    QUOTA2API_PORT=8080 \
    QUOTA2API_DATA_DIR=/data \
    QUOTA2API_STATIC_DIR=/app/out/renderer \
    QUOTA2API_PROXY_AUTO_START=true

COPY --from=builder /app/out/web/server.cjs ./out/web/server.cjs
COPY --from=builder /app/out/renderer ./out/renderer
COPY --from=builder /app/out/extension ./out/extension
COPY --from=builder /app/sha3_wasm_bg.7b9ca65ddd.wasm ./sha3_wasm_bg.7b9ca65ddd.wasm
COPY --from=builder /app/package.json ./package.json

RUN mkdir -p /data && chown -R node:node /app /data

USER node

EXPOSE 8080

VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.QUOTA2API_PORT || 8080) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "out/web/server.cjs"]
