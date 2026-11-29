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
RUN pnpm --filter @mechdost/api build \
 && pnpm --filter @mechdost/api deploy --prod --legacy /out

FROM node:24.22.3-bookworm-slim@sha256:dc26ae92c9fb15cf6b1d63e20f0944b2efe0f115b20e00be48fb23fceb061c54 AS run
# Source maps (dist/*.mjs.map, bundled by scripts/build.mjs) give Sentry reports and logs TypeScript file/line frames.
ENV NODE_ENV=production PORT=4000 NODE_OPTIONS=--enable-source-maps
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
