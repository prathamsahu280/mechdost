# syntax=docker/dockerfile:1.7
# MechDost API image (docs/runbooks/deploy.md). Built in GitHub Actions from the repository root:
#   docker build -f apps/api/Dockerfile .
# Workspace packages are bundled into dist/ by scripts/build.mjs; npm dependencies come from `pnpm deploy --prod`.
# Configuration and secrets arrive at run time from the server's .env (never baked in).

FROM node:24.22.3-bookworm-slim@sha256:dc26ae92c9fb15cf6b1d63e20f0944b2efe0f115b20e00be48fb23fceb061c54 AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "@mechdost/api..."
RUN pnpm --filter @mechdost/api build
# Source maps for Sentry (decision 2026-12-01): only when the Deploy workflow passes the `sentry_auth_token` build
# secret (never a build argument, never in a layer). Debug ids are injected into dist/*.mjs, the maps are uploaded to
# the EU region for this release (the runtime's SENTRY_RELEASE = the commit), and every .map is deleted in the same
# step, so neither the image nor Node at run time ever holds a source map (no --enable-source-maps, ~100-200 MB less
# heap). Without the secret the step only deletes the maps.
ARG SENTRY_ORG
ARG SENTRY_PROJECT_API
ARG SENTRY_RELEASE
ARG SENTRY_URL=https://de.sentry.io
RUN --mount=type=secret,id=sentry_auth_token,required=false \
    set -e; \
    if [ -s /run/secrets/sentry_auth_token ] && [ -n "$SENTRY_ORG" ] && [ -n "$SENTRY_PROJECT_API" ] \
       && [ -n "$SENTRY_RELEASE" ]; then \
      ( export SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token)" SENTRY_URL="$SENTRY_URL"; \
        pnpm --filter @mechdost/api exec sentry-cli sourcemaps inject dist \
        && pnpm --filter @mechdost/api exec sentry-cli sourcemaps upload --org "$SENTRY_ORG" \
           --project "$SENTRY_PROJECT_API" --release "$SENTRY_RELEASE" dist ) \
      || echo 'Sentry source-map upload failed; deploying without it'; \
    fi; \
    find apps/api/dist -name '*.map' -delete
RUN pnpm --filter @mechdost/api deploy --prod --legacy /out

FROM node:24.22.3-bookworm-slim@sha256:dc26ae92c9fb15cf6b1d63e20f0944b2efe0f115b20e00be48fb23fceb061c54 AS run
# No runtime source maps (Node would parse and keep ~20 MB of maps in the heap); Sentry resolves frames from the maps
# uploaded at build time. Heap cap 256 MB inside the 448 MB container limit (deploy/compose.yml); the worker, which
# shares this image, sets its own 160 MB cap there.
ENV NODE_ENV=production PORT=4000 NODE_OPTIONS=--max-old-space-size=256
# poppler-utils (pdftotext, pdftoppm) reads the first three pages of a customer's quote PDF as a limited child process
# (apps/api/src/garage-ai/pdf-reader.ts; docs/runbooks/deploy.md "PDF reader"). It is a Debian package, not an npm
# dependency, and a hostile-input parser: the version is PINNED to the Debian-patched build (bookworm security,
# DSA-6334-1 and later) and a stale pin fails the build loudly. Re-check `apt-cache policy poppler-utils` and
# https://security-tracker.debian.org/tracker/source-package/poppler at every rebuild and bump the ARG in the same
# commit. util-linux (prlimit, used for the memory/CPU limits) is already in the base image.
ARG POPPLER_UTILS_VERSION=22.12.0-2+deb12u3
RUN apt-get update \
 && apt-get install -y --no-install-recommends "poppler-utils=${POPPLER_UTILS_VERSION}" fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/* \
 && pdftoppm -v 2>&1 | head -1 && prlimit --version | head -1
WORKDIR /app
COPY --from=build --chown=node:node /out/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/apps/api/package.json ./package.json
COPY --from=build --chown=node:node /repo/apps/api/dist ./dist
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "dist/server.mjs"]
