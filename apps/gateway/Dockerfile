# Build from the repo root: docker build -f apps/gateway/Dockerfile .
FROM node:22-slim
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./
COPY packages ./packages
COPY apps/gateway ./apps/gateway
COPY apps/demo-web/package.json ./apps/demo-web/package.json
RUN pnpm install --frozen-lockfile --filter @recruit/gateway... --filter recruit-agent
COPY knowledge ./knowledge
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
USER node
CMD ["node_modules/.bin/tsx", "apps/gateway/src/main.ts"]
