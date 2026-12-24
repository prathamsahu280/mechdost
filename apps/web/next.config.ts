import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';
import { PHASE_PRODUCTION_BUILD } from 'next/constants';
import createNextIntlPlugin from 'next-intl/plugin';
import { buildModeProblem } from './src/lib/build-modes';
import { cspFromEnv } from './src/lib/csp';

/**
 * Security headers for every page (docs/research/security-vulnerabilities.md #21). The CSP is an allow-list built
 * by `src/lib/csp.ts` from the build's settings (ruling 2026-11-09: nonces would make every page dynamic); real
 * sign-in mode adds Turnstile, reCAPTCHA and Firebase Auth.
 */
const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=(self), payment=(self)' },
  {
    key: 'Content-Security-Policy',
    value: cspFromEnv(),
  },
];

/**
 * The product photo bucket on Cloudflare R2 (decision 2026-12-08, runbook photos-to-r2.md): its public https host as a
 * remote pattern for `next/image`, only when `NEXT_PUBLIC_PRODUCT_PHOTO_BASE` is set. The photos use their own loader
 * (stored WebP sizes, no optimizer), so this only keeps an optimizer request to that host from being refused.
 */
function productPhotoPattern(
  base: string | undefined,
): { protocol: 'https'; hostname: string; pathname: string }[] {
  if (!base) return [];
  try {
    const u = new URL(base);
    return u.protocol === 'https:'
      ? [{ protocol: 'https', hostname: u.hostname, pathname: '/product/**' }]
      : [];
  } catch {
    return [];
  }
}

/** An empty build argument means no id (Docker passes unset build args as an empty string). */
function deploymentIdFromEnv(value: string | undefined): string | undefined {
  return value === undefined || value === '' ? undefined : value;
}

const nextConfig: NextConfig = {
  // Build output folder: always `.next` for the deployed image; the API-mode UI audit builds a second, real-mode copy
  // into `.next-api` beside it (runbook ui-test-catalogue § 9.7) so the demo build is not overwritten.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  // Docker image (docs/runbooks/deploy.md): a self-contained server with only the files it needs.
  output: 'standalone',
  // The monorepo root, so workspace packages are traced into the standalone output.
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  poweredByHeader: false,
  // In-memory ISR/fetch cache bounded to 32 MB (default 50 MB; RAM decision 2026-12-01). Pages stay cached on disk and
  // the Cache-Control headers are unchanged; only the hot in-process copy is smaller.
  cacheMaxMemorySize: 32 * 1024 * 1024,
  // Version skew (founder 2026-12-01, checkout error during a deploy): each build carries its commit as the
  // deployment id, so a page opened before a deploy does a full load on its next navigation instead of asking the
  // new server for files and Server Actions it no longer has. The Deploy workflow passes the commit as
  // NEXT_PUBLIC_SENTRY_RELEASE; local and CI builds have none and keep the default behaviour.
  deploymentId: deploymentIdFromEnv(process.env.NEXT_PUBLIC_SENTRY_RELEASE),
  // Sentry's Node SDK stays a runtime dependency of the server, not bundled (instrumentation.ts, decision 2026-11-14).
  serverExternalPackages: ['@sentry/node'],
  // Browser source maps only for the Docker build that uploads them to Sentry; the same step deletes them, so they
  // are never served (apps/web/Dockerfile, docs/runbooks/monitoring.md).
  productionBrowserSourceMaps: process.env.SENTRY_SOURCEMAPS === '1',
  reactStrictMode: true,
  // The two build switches are always defined, so they are inlined as constants and the code for the other mode is
  // dropped from the bundle (an unset NEXT_PUBLIC_ variable is left as a runtime lookup). Unset means demo in `next dev`
  // and in unit tests, as `lib/data-mode.ts` and `lib/auth/mode.ts` read it; a production build refuses (end of this file).
  env: {
    NEXT_PUBLIC_DATA_MODE: process.env.NEXT_PUBLIC_DATA_MODE === 'api' ? 'api' : 'demo',
    NEXT_PUBLIC_AUTH_MODE: process.env.NEXT_PUBLIC_AUTH_MODE === 'firebase' ? 'firebase' : 'demo',
  },
  // CSS is a cached file, not inlined (2026-11-30): `experimental.inlineCss` put the ~150 KB stylesheet into every HTML
  // response TWICE (the <style> tag and the RSC payload, a documented limitation of the flag) and never cached it. Off,
  // the HTML halves (112 → 56 KB gzip on /), the 28 KB gzip sheet is cached for a year (immutable), and on 12 interleaved
  // runs per page (390 px, slow 4G, 4× CPU) /hi LCP fell 3,558 → 2,764 ms, first paint came 0.2–0.8 s earlier on /,
  // /hi and /shop, / and the product page were even (docs/qa/2026-11-30-signed-out-speed-pass.md). Re-test before
  // turning it back on.
  transpilePackages: ['@mechdost/shared', '@mechdost/ui'],
  images: {
    formats: ['image/avif', 'image/webp'],
    // Remote hosts are added explicitly, never wildcards. YouTube thumbnails of video-link posts (spec 23 § 10b): the
    // one image path; product photos on R2 (decision 2026-12-08): only their `/product/**` keys on the configured host.
    remotePatterns: [
      { protocol: 'https', hostname: 'i.ytimg.com', pathname: '/vi/**' },
      ...productPhotoPattern(process.env.NEXT_PUBLIC_PRODUCT_PHOTO_BASE),
    ],
    dangerouslyAllowSVG: false,
  },
  // "My vehicles" became "My Garage" (design 2026-11-29), and My Garage left the account for its own full-screen page
  // (founder 2026-11-29): old links and bookmarks keep working, with ?vehicle= kept (redirects carry the query).
  redirects() {
    return Promise.resolve([
      { source: '/account/vehicles', destination: '/garage', permanent: true },
      { source: '/hi/account/vehicles', destination: '/hi/garage', permanent: true },
      { source: '/account/garage', destination: '/garage', permanent: true },
      { source: '/hi/account/garage', destination: '/hi/garage', permanent: true },
    ]);
  },
  headers() {
    return Promise.resolve([
      { source: '/:path*', headers: securityHeaders },
      // The push worker (spec 10) is re-checked on every visit so a fix reaches browsers at once; its scope is the site.
      {
        source: '/firebase-messaging-sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      // Versioned file names (scripts/copy-map-worker.mjs), so they can be cached forever.
      {
        source: '/vendor/:file*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ]);
  },
};

// Message keys are type-checked via AppConfig (src/global.ts). Literal value typing (createMessagesDeclaration)
// is not used: it types values as the English text, which the Hindi file can never match. Placeholder parity
// between languages is enforced by packages/shared/test/i18n.test.ts instead.
const withNextIntl = createNextIntlPlugin({
  experimental: {
    messages: {
      format: 'json',
      path: '../../packages/shared/src/i18n',
      locales: 'infer',
      sourceLocale: 'en',
      precompile: true,
    },
  },
});

/**
 * A production build has to name both switches (2026-12-24), so a lost setting never publishes the demo. The check sits
 * here, not in a script before the build, because Next has read the `.env` files by now and every way to build passes.
 * `next typegen` (lint, typecheck) loads the config in the same phase but builds nothing.
 */
export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD && !process.argv.includes('typegen')) {
    const problem = buildModeProblem(process.env);
    if (problem !== null) throw new Error(problem);
  }
  return withNextIntl(nextConfig);
}
