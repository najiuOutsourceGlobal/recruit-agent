# Build from the repo root: docker build -f apps/demo-web/Dockerfile .
FROM node:22-slim
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages ./packages
COPY apps/gateway/package.json ./apps/gateway/package.json
COPY apps/demo-web ./apps/demo-web
RUN pnpm install --frozen-lockfile --filter @recruit/demo-web
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @recruit/demo-web build
ENV NODE_ENV=production
EXPOSE 3000
WORKDIR /app/apps/demo-web
USER node
CMD ["node_modules/.bin/next", "start", "-p", "3000", "-H", "0.0.0.0"]
