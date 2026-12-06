# syntax=docker/dockerfile:1
#
# The migration job's image: Prisma's CLI, the migrations and the job's own
# script, nothing else. It runs `prisma migrate deploy` once against the private
# Cloud SQL database through a tunnel that verifies the server's certificate,
# gives each service's database user its group role, and exits
# (infra/gcp/cloudrun.tf, google_cloud_run_v2_job.migrate; ADR 0009, ADR 0012).
# No app code is in it, and it serves nothing.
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

# ─── runtime ──────────────────────────────────────────────────
FROM node:24-alpine@sha256:8a32c8cf649a49915a66e81e7a609223c708d0adabf288ee3f4077d765542f85 AS runner
WORKDIR /repo

RUN addgroup --system --gid 1001 nodejs  && adduser --system --uid 1001 migrator

COPY --from=deps --chown=migrator:nodejs /repo/node_modules ./node_modules
COPY --from=deps --chown=migrator:nodejs /repo/package.json ./package.json
COPY --chown=migrator:nodejs packages/db/package.json packages/db/prisma.config.ts ./packages/db/
COPY --chown=migrator:nodejs packages/db/prisma/schema.prisma ./packages/db/prisma/schema.prisma
COPY --chown=migrator:nodejs packages/db/prisma/migrations ./packages/db/prisma/migrations
COPY --chown=migrator:nodejs packages/db/src/connection.ts ./packages/db/src/connection.ts
COPY --chown=migrator:nodejs packages/db/scripts/migrate-job.ts ./packages/db/scripts/migrate-job.ts

USER migrator
WORKDIR /repo/packages/db

ENV NODE_ENV=production
ENV PRISMA_HIDE_UPDATE_MESSAGE=1

# A job that starts, migrates and exits has nothing to probe. Said explicitly so
# the absence is a decision (Checkov CKV_DOCKER_2).
HEALTHCHECK NONE

# DATABASE_URL arrives from Secret Manager (database-migrate-url), the server CA
# and the role memberships from Terraform. Exits non-zero on any failed
# migration, refused server or missing membership, which fails the job and stops
# the deploy. tsx is @ride/db's own devDependency, installed above.
CMD ["/repo/node_modules/.bin/tsx", "scripts/migrate-job.ts"]
