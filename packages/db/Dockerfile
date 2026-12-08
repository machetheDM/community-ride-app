# syntax=docker/dockerfile:1
#
# The database jobs' image: Prisma's CLI, the migrations, and the nightly prune.
# By default it runs `prisma migrate deploy` once against the private Cloud SQL
# database and exits (infra/gcp/cloudrun.tf, google_cloud_run_v2_job.migrate;
# ADR 0009). The pruning job runs the same image with another command,
# `tsx scripts/prune.ts` (infra/gcp/prune.tf). No app code is in it, and it
# serves nothing.
#
#   docker build -f packages/db/Dockerfile -t community-ride-migrate .
#
# Node 24 pinned by digest (PRACTICES DSO-3).

FROM node:24-alpine@sha256:8a32c8cf649a49915a66e81e7a609223c708d0adabf288ee3f4077d765542f85 AS deps
WORKDIR /repo

COPY package.json package-lock.json ./
COPY packages/db/package.json ./packages/db/

# Only @ride/db's own dependencies, Prisma's CLI among them (a devDependency
# there, which is why --include=dev). The schema engine is fetched here, at
# build time, never when the job runs.
RUN npm ci --workspace @ride/db --include-workspace-root=false --include=dev

# The prune's source, then its generated client. Generated here, never committed
# (AGENTS.md), and after the copy so a client generated on the host for another
# platform is overwritten rather than shipped.
COPY packages/db/src ./packages/db/src
COPY packages/db/prisma.config.ts ./packages/db/
COPY packages/db/prisma/schema.prisma ./packages/db/prisma/schema.prisma
RUN cd packages/db && /repo/node_modules/.bin/prisma generate

# ─── runtime ──────────────────────────────────────────────────
FROM node:24-alpine@sha256:8a32c8cf649a49915a66e81e7a609223c708d0adabf288ee3f4077d765542f85 AS runner
WORKDIR /repo

RUN addgroup --system --gid 1001 nodejs  && adduser --system --uid 1001 migrator

COPY --from=deps --chown=migrator:nodejs /repo/node_modules ./node_modules
COPY --from=deps --chown=migrator:nodejs /repo/package.json ./package.json
COPY --chown=migrator:nodejs packages/db/package.json packages/db/prisma.config.ts ./packages/db/
COPY --chown=migrator:nodejs packages/db/prisma/schema.prisma ./packages/db/prisma/schema.prisma
COPY --chown=migrator:nodejs packages/db/prisma/migrations ./packages/db/prisma/migrations
# The prune: its source with the client generated above, and its entry point.
COPY --from=deps --chown=migrator:nodejs /repo/packages/db/src ./packages/db/src
COPY --chown=migrator:nodejs packages/db/scripts/prune.ts ./packages/db/scripts/prune.ts

USER migrator
WORKDIR /repo/packages/db

ENV NODE_ENV=production
ENV PRISMA_HIDE_UPDATE_MESSAGE=1

# A job that starts, migrates and exits has nothing to probe. Said explicitly so
# the absence is a decision (Checkov CKV_DOCKER_2).
HEALTHCHECK NONE

# DATABASE_URL arrives from Secret Manager (database-migrate-url, or for the prune
# database-prune-url). Exits non-zero on any failed migration, which fails the job
# and stops the deploy.
CMD ["/repo/node_modules/.bin/prisma", "migrate", "deploy"]
