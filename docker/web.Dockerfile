FROM node:24-bookworm-slim
WORKDIR /studio
RUN corepack enable
COPY . .
ENV API_URL=http://api:4000
RUN pnpm install --frozen-lockfile && pnpm --filter @mona/web build && chown -R node:node /studio/apps/web/.next
USER node
EXPOSE 3000
CMD ["pnpm","--filter","@mona/web","start"]
