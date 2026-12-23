# syntax=docker/dockerfile:1
#
# Production image for the merchant and admin portal, targeting Cloud Run.
# Same shape as apps/api/Dockerfile, which explains each choice at length.
#
# Built from the REPOSITORY ROOT: the portal imports workspace packages
# (@ride/db, @ride/analytics, @ride/poster-reader, @ride/push-service,
# @ride/telemetry) as raw TypeScript.
#
#   docker build -f apps/merchant-portal/Dockerfile -t community-ride-portal .
#
# Node 24 pinned by digest on every FROM line, so Checkov (CKV_DOCKER_7) and
# Dependabot can both see it (PRACTICES DSO-3).

# ─── deps ─────────────────────────────────────────────────────
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS deps
WORKDIR /repo

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/merchant-portal/package.json ./apps/merchant-portal/
COPY apps/customer-app/package.json ./apps/customer-app/
COPY apps/driver-app/package.json ./apps/driver-app/
COPY packages/db/package.json ./packages/db/
COPY packages/types/package.json ./packages/types/
COPY packages/maps-service/package.json ./packages/maps-service/
COPY packages/push-service/package.json ./packages/push-service/
COPY packages/analytics/package.json ./packages/analytics/
COPY packages/poster-reader/package.json ./packages/poster-reader/
COPY packages/telemetry/package.json ./packages/telemetry/
COPY packages/help-desk/package.json ./packages/help-desk/

RUN npm ci

# ─── build ────────────────────────────────────────────────────
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS builder
WORKDIR /repo

# The whole deps tree, not only the root node_modules: npm nests some packages
# under the workspace that needs them (the portal's @types/react-dom sits in
# apps/merchant-portal/node_modules), and the type-check in `next build` fails
# without them. .dockerignore keeps the host's node_modules out of `COPY . .`.
COPY --from=deps /repo ./
COPY . .

RUN npx prisma generate --schema=packages/db/prisma/schema.prisma

# Placeholders so the build completes. Nothing secret: real values arrive at
# runtime from Secret Manager, and the database address is unreachable so a page
# that queries at build time fails here instead of shipping frozen data.
ENV NEXT_TELEMETRY_DISABLED=1
ENV DATABASE_URL="postgresql://build:build@127.0.0.1:59999/build"

RUN npm run build --workspace @ride/merchant-portal

# ─── runtime ──────────────────────────────────────────────────
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs  && adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /repo/apps/merchant-portal/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /repo/apps/merchant-portal/.next/static ./apps/merchant-portal/.next/static
# Next leaves public/ out of the standalone output, so without this line the install
# icons that src/app/manifest.ts names answer 404 (scripts/tests/image-public-folder.test.mjs).
COPY --from=builder --chown=nextjs:nodejs /repo/apps/merchant-portal/public ./apps/merchant-portal/public

USER nextjs

ENV PORT=8080
ENV HOSTNAME=0.0.0.0
EXPOSE 8080

# Node, not curl or wget: neither is in node:24-alpine. The sign-in page renders
# without a session; the portal has no /api/health of its own.
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3   CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/merchant-portal/server.js"]
