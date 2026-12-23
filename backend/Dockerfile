# Multi-stage production build for NestJS Fastify API
FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

FROM base AS builder
WORKDIR /app
COPY pnpm-lock.yaml* package.json tsconfig.json tsconfig.build.json nest-cli.json ./
COPY prisma/ ./prisma/
COPY src/ ./src/
COPY assets/ ./assets/

RUN pnpm install --frozen-lockfile --config.dangerously-allow-all-builds=true || pnpm install --config.dangerously-allow-all-builds=true
RUN pnpm prisma:generate
RUN pnpm build

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV API_PORT=4000

# Run as non-root user and prepare writable storage directory for company logos
RUN addgroup --system --gid 1001 nestjs && adduser --system --uid 1001 nestjs \
  && mkdir -p /app/storage/company-logos \
  && chown -R nestjs:nestjs /app/storage

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/assets ./assets

USER nestjs

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4000/api/v1/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/src/main"]
