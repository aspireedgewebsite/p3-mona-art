FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /studio
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile && pnpm --filter @mona/api build
USER node
EXPOSE 4000
CMD ["sh","-c","pnpm --filter @mona/api migrate && pnpm --filter @mona/api start"]
