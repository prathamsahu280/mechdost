import { defineConfig, devices } from '@playwright/test';

/**
 * Mechanic Network Home feed tabs (`e2e/state-audit/ustaad-feed-tabs.shots.ts`): For you / Following must swap in place
 * (no skeleton, nothing outside the list moves). Same mocked API and signed-in session as
 * `playwright.state-audit-api.config.ts`; the server runs the real-mode build from `NEXT_DIST_DIR` (default `.next-api`).
 */
const port = process.env.ROUND2_PORT ?? '3101';
export default defineConfig({
  testDir: './e2e/state-audit',
  testMatch: ['**/ustaad-feed-tabs.shots.ts', '**/prefetch-count.shots.ts'],
  fullyParallel: false,
  workers: 1,
  retries: 0,
  outputDir: 'test-results/ustaad-feed-raw',
  reporter: [['list']],
  use: { baseURL: `http://localhost:${port}`, trace: 'off', screenshot: 'off', ...devices['Desktop Chrome'] },
  globalSetup: './e2e/state-audit/api-mode/server-mock-shared.ts',
  projects: [{ name: 'ustaad-feed' }],
  webServer: {
    command: `pnpm exec next start --port ${port}`,
    env: { NEXT_DIST_DIR: process.env.NEXT_DIST_DIR ?? '.next-api' },
    url: `http://localhost:${port}`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
