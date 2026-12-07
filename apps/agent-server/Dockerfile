# syntax=docker/dockerfile:1.7

FROM node:22.23.1-bookworm-slim@sha256:6c74791e557ce11fc957704f6d4fe134a7bc8d6f5ca4403205b2966bd488f6b3 AS build

WORKDIR /workspace

RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/agent-server/package.json apps/agent-server/package.json
COPY packages/uuid/package.json packages/uuid/package.json
COPY packages/agent-protocol/package.json packages/agent-protocol/package.json

RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile \
      --filter @ek-aiot/agent-protocol \
      --filter @ek-aiot/agent-server

COPY packages/uuid packages/uuid
COPY apps/agent-server apps/agent-server
COPY packages/agent-protocol packages/agent-protocol

RUN pnpm --filter @ek-aiot/agent-protocol build \
    && pnpm --filter @ek-aiot/agent-server build \
    && pnpm --filter @ek-aiot/agent-server deploy --legacy --prod /opt/agent-server

FROM node:22.23.1-bookworm-slim@sha256:6c74791e557ce11fc957704f6d4fe134a7bc8d6f5ca4403205b2966bd488f6b3 AS runtime

ARG VERSION
ARG SOURCE
ARG REVISION

RUN test -n "$VERSION" && test -n "$SOURCE" && test -n "$REVISION"

LABEL org.opencontainers.image.title="EK AIoT Agent Server" \
      org.opencontainers.image.version="$VERSION" \
      org.opencontainers.image.source="$SOURCE" \
      org.opencontainers.image.revision="$REVISION"

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=5178

WORKDIR /app

COPY --from=build --chown=node:node /opt/agent-server/ ./

USER node

EXPOSE 5178
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/health/ready').then((response) => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "dist/main.js"]
