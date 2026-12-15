# ---- deps: install dependencies (native build tools for better-sqlite3) ----
FROM node:22-alpine AS deps
WORKDIR /app
# npm ships with Node; its "new major version" check is only noise in an image build.
ENV NPM_CONFIG_UPDATE_NOTIFIER=false
RUN apk add --no-cache python3 make g++
COPY package.json package-lock.json ./
RUN npm ci

# ---- builder: generate Prisma client and build the Next.js app ----
FROM node:22-alpine AS builder
WORKDIR /app
# npm ships with Node; its "new major version" check is only noise in an image build.
ENV NPM_CONFIG_UPDATE_NOTIFIER=false
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate
RUN npm run build
# Keep only what the server needs at runtime (the Prisma CLI stays: the entrypoint runs migrations).
RUN npm prune --omit=dev

# ---- runner: minimal runtime image ----
FROM node:22-alpine AS runner
WORKDIR /app
# npm ships with Node; its "new major version" check is only noise in an image build.
ENV NPM_CONFIG_UPDATE_NOTIFIER=false
ENV NODE_ENV=production
ENV PORT=5344

RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma.config.ts ./prisma.config.ts
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/next.config.ts ./next.config.ts
COPY docker-entrypoint.sh ./docker-entrypoint.sh

RUN chmod +x docker-entrypoint.sh \
  && mkdir -p /app/data /app/.next/cache \
  && chown -R nextjs:nodejs /app/data /app/prisma /app/.next/cache

USER nextjs
EXPOSE 5344

ENTRYPOINT ["./docker-entrypoint.sh"]
