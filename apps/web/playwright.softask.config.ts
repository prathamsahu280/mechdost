import { defineConfig, devices } from '@playwright/test';

/**
 * The notification soft-ask sheet (`e2e/state-audit/softask.shots.ts`, `SOFTASK_SHOTS=<dir>` for screenshots). Same mocked API and
 * signed-in session as the other API-mode runs; the server runs the build made by `node scripts/softask-build.mjs` (push on)
 * from `NEXT_DIST_DIR` (default `.next-softask`) on `SOFTASK_PORT` (default 3111).
 */
const port = process.env.SOFTASK_PORT ?? '3111';
export default defineConfig({
  testDir: './e2e/state-audit',
  testMatch: '**/softask.shots.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  outputDir: 'test-results/softask-raw',
  reporter: [['list']],
  use: { baseURL: `http://localhost:${port}`, trace: 'off', screenshot: 'off', ...devices['Desktop Chrome'] },
  globalSetup: './e2e/state-audit/api-mode/server-mock-setup.ts',
  projects: [{ name: 'softask' }],
  webServer: {
    command: `pnpm exec next start --port ${port}`,
    env: { NEXT_DIST_DIR: process.env.NEXT_DIST_DIR ?? '.next-softask' },
    url: `http://localhost:${port}`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
