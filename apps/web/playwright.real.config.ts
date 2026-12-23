import { defineConfig, devices } from '@playwright/test';

/**
 * Browser specs moved off demo data (`e2e/real/*.api.ts`; docs/plans/demo-mode-removal.md "Test pattern"): the build
 * customers get, signed in, with the UI audit's pretend API. Every later stage adds its specs to that folder: no new config.
 * Build with `node scripts/state-audit-api-build.mjs` (writes `.next-api`), then
 * `pnpm exec playwright test -c playwright.real.config.ts`. Part of the release pass (`scripts/e2e-release.mjs`).
 */
const port = process.env.REAL_PORT ?? '3110';
export default defineConfig({
  testDir: './e2e/real',
  testMatch: '*.api.ts',
  fullyParallel: true,
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: 'test-results/real',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure', actionTimeout: 15_000 },
  globalSetup: './e2e/state-audit/api-mode/server-mock-shared.ts',
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: `pnpm exec next start --port ${port}`,
    env: { NEXT_DIST_DIR: process.env.STATE_AUDIT_DIST ?? '.next-api' },
    url: `http://localhost:${port}`,
    // Never a server that was already there: it could be another worktree's build.
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
